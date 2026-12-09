/* Wiedergabe: Samsung AVPlay auf dem Fernseher, HTML5-Video im Browser zum Testen.
   Dekodiert wird immer vom Fernseher selbst – er spielt, was seine Hardware kann
   (H.264, H.265/HEVC, VP9, MPEG-2; AAC, AC3, E-AC3, MP3 …). */
var Player = (function () {
  'use strict';
  function nativePlayer() {
    try { return typeof webapis !== 'undefined' && webapis.avplay ? webapis.avplay : null; } catch (e) { return null; }
  }
  var av = nativePlayer(), htmlActive = false;
  var video = document.getElementById('html5-player');
  var object = document.getElementById('av-player');
  var token = 0, paused = false;
  var view = null;          /* null = Vollbild, sonst {x, y, w, h} (Vorschaufenster) */
  var mediaAspect = 0;
  var aspect = 'auto';      /* auto | 16:9 | 4:3 | zoom */
  var textOn = false;       /* eingebettete Untertitel des Players sichtbar? */
  var subHandler = null;    /* function (text, durationMs) */
  var pendingTimer = null, activeFailure = null;
  var diag = { engine: av ? 'AVPlay' : 'HTML5', phase: 'idle', error: '', buffer: 0, clock: false, videoTracks: null, rect: null };

  function errorCode(e) {
    var code = e && e.name ? e.name : typeof e === 'string' ? e : 'playback-error';
    /* Fehlertexte können komplette Stream-URLs mit Zugangsdaten enthalten. */
    return /^[A-Za-z0-9_-]{1,80}$/.test(code) ? code : 'playback-error';
  }
  function clearPending() {
    if (pendingTimer !== null && typeof clearTimeout === 'function') { clearTimeout(pendingTimer); }
    pendingTimer = null;
  }
  function watch(ms, callback) {
    clearPending();
    if (typeof setTimeout === 'function') { pendingTimer = setTimeout(callback, ms); }
  }

  if (!av) {
    var o = document.getElementById('av-player'); if (o) { o.style.display = 'none'; }
    /* Im Browser schwarzer Hintergrund, auf dem TV muss er transparent bleiben (AVPlay liegt dahinter) */
    document.documentElement.style.background = '#000';
  }

  function avState() { try { return av.getState(); } catch (e) { return ''; } }

  function stopHtml() {
    if (!htmlActive) { return; }
    htmlActive = false;
    video.onplaying = video.onresize = video.onloadedmetadata = null;
    video.onwaiting = video.onerror = video.onended = null;
    try { video.pause(); video.removeAttribute('src'); video.load(); } catch (e) {}
    video.style.display = 'none';
  }

  function nativeVideoTracks() {
    try {
      var tracks = av.getTotalTrackInfo() || [], count = 0;
      if (!tracks.length) { return null; }
      for (var i = 0; i < tracks.length; i++) {
        if (tracks[i].type === 'VIDEO') { count += 1; }
      }
      return count;
    } catch (e) { return null; }
  }

  function stopAv() {
    if (!av) { return; }
    var st = avState();
    if (st === 'NONE') { return; }
    if (st !== 'IDLE') { try { av.stop(); } catch (e) {} }
    try { av.close(); } catch (e2) {}
  }

  /* Position und Format des Bildes anwenden (geht auch während der Wiedergabe) */
  function applyView() {
    var r = [0, 0, 1920, 1080], mode = 'PLAYER_DISPLAY_MODE_LETTER_BOX', fit = 'contain';
    if (view) {
      r = [view.x, view.y, view.w, view.h];
    } else if (aspect === 'cinema') {
      r = [0, 140, 1920, 800];
      mode = 'PLAYER_DISPLAY_MODE_FULL_SCREEN'; fit = 'fill';
    } else if (aspect === 'letterbox') {
      mode = 'PLAYER_DISPLAY_MODE_LETTER_BOX'; fit = 'contain';
      if (mediaAspect > 16 / 9 && mediaAspect < 4) {
        var height = Math.round(1920 / mediaAspect / 2) * 2;
        r = [0, Math.round((1080 - height) / 2), 1920, height];
      }
    } else if (aspect === '16:9') {
      mode = 'PLAYER_DISPLAY_MODE_FULL_SCREEN'; fit = 'fill';
    } else if (aspect === '4:3') {
      mode = 'PLAYER_DISPLAY_MODE_FULL_SCREEN'; fit = 'fill'; r = [240, 0, 1440, 1080];
    } else if (aspect === 'zoom') {
      mode = 'PLAYER_DISPLAY_MODE_CROPPED_FULL'; fit = 'cover';
    } else {
      mode = 'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO';
    }
    /* Samsung verlangt auch beim Wechsel während der Wiedergabe passende
       DOM-Objektmaße, nicht nur setDisplayRect (Vorschau <-> Vollbild). */
    if (object && av) {
      object.style.left = r[0] + 'px'; object.style.top = r[1] + 'px';
      object.style.width = r[2] + 'px'; object.style.height = r[3] + 'px';
      /* The preview has its own bounds and can sit above the guide. */
      object.style.zIndex = view ? '16' : '';
      object.style.pointerEvents = 'none';
    }
    diag.rect = { x: r[0], y: r[1], w: r[2], h: r[3] };
    if (av) {
      if (avState() === 'NONE') { return true; }
      try { av.setDisplayMethod(mode); } catch (e) {
        /* ältere Fernseher kennen nicht alle Modi */
        try { av.setDisplayMethod(mode === 'PLAYER_DISPLAY_MODE_CROPPED_FULL' ? 'PLAYER_DISPLAY_MODE_FULL_SCREEN' : 'PLAYER_DISPLAY_MODE_LETTER_BOX'); } catch (e2) {}
      }
      try { av.setDisplayRect(r[0], r[1], r[2], r[3]); } catch (e3) {
        diag.error = 'display-' + errorCode(e3);
        return false;
      }
      return true;
    }
    video.style.left = r[0] + 'px'; video.style.top = r[1] + 'px';
    video.style.width = r[2] + 'px'; video.style.height = r[3] + 'px';
    video.style.objectFit = fit;
    video.style.zIndex = view ? '16' : '';
    video.style.pointerEvents = 'none';
    return true;
  }

  /* h: { buffering(on), playing(), error(e), ended() }  opts: { startMs } */
  function play(url, h, opts) {
    clearPending();
    token += 1;
    var my = token;
    h = h || {};
    opts = opts || {};
    paused = false;
    textOn = false;
    var startMs = opts.startMs > 0 ? Math.floor(opts.startMs) : 0, failed = false, didStart = false;
    var prebuffered = false;
    var native = av || nativePlayer();
    var webPreview = !!(opts.webPreview && opts.live && view && native &&
      /\.m3u8(?:[?#]|$)/i.test(url) && video.canPlayType &&
      (video.canPlayType('application/vnd.apple.mpegurl') || video.canPlayType('application/x-mpegURL')));
    stopHtml();
    if (webPreview && av) { stopAv(); }
    av = webPreview ? null : native;
    diag.engine = av ? 'AVPlay' : 'HTML5'; diag.phase = 'opening'; diag.error = ''; diag.buffer = 0; diag.clock = false; diag.videoTracks = null;
    function cur() { return my === token && !failed; }
    function fail(e) {
      if (!cur()) { return; }
      failed = true; clearPending(); activeFailure = null;
      diag.phase = 'error'; diag.error = errorCode(e);
      if (av) { stopAv(); }
      else { stopHtml(); }
      if (prebuffered && !didStart) {
        return play(url, h, { fastVod: true, startMs: startMs, skipPrebuffer: true });
      }
      if (webPreview) {
        play(url, h, { live: opts.live, fastLive: opts.fastLive, startMs: opts.startMs });
        return;
      }
      if (h.buffering) { h.buffering(false); }
      if (h.error) { h.error(diag.error); }
    }
    activeFailure = fail;
    function ended() { if (!cur()) { return; } if (h.ended) { h.ended(); } else { fail('ended'); } }
    function started() {
      if (!cur() || paused) { return; }
      clearPending(); diag.phase = 'playing';
      if (h.buffering) { h.buffering(false); }
      if (!didStart) { didStart = true; if (h.playing) { h.playing(); } }
    }
    if (h.buffering) { h.buffering(true); }

    if (av) {
      if (object) { object.style.display = 'block'; }
      video.style.display = 'none';
      if (document.documentElement) { document.documentElement.style.background = 'transparent'; }
      stopAv();
      try {
        av.open(url);
        if (opts.fastVod && startMs && !opts.skipPrebuffer && av.setStreamingProperty) {
          try {
            av.setStreamingProperty('PREBUFFER_MODE', String(startMs));
            prebuffered = true;
          } catch (unsupported) {}
        }
        /* Samsung verlangt mindestens vier Sekunden. Stabil/VOD stellt die Werte zurück. */
        var fast = (opts.live && opts.fastLive !== false) || opts.fastVod === true;
        try { av.setBufferingParam('PLAYER_BUFFER_FOR_PLAY', 'PLAYER_BUFFER_SIZE_IN_SECOND', fast ? 4 : 10); } catch (bufferError) {}
        try { av.setBufferingParam('PLAYER_BUFFER_FOR_RESUME', 'PLAYER_BUFFER_SIZE_IN_SECOND', opts.fastVod ? 4 : fast ? 8 : 15); } catch (resumeError) {}
        if (!applyView()) { fail(diag.error); return; }
        av.setListener({
          onbufferingstart: function () {
            if (!cur() || paused) { return; }
            diag.phase = 'buffering';
            if (h.buffering) { h.buffering(true); }
            watch(30000, function () { fail('buffer-timeout'); });
          },
          onbufferingprogress: function (percent) { if (cur()) { diag.buffer = Math.max(0, Math.min(100, parseInt(percent, 10) || 0)); } },
          onbufferingcomplete: function () { if (cur() && h.buffering) { h.buffering(false); } },
          onstreamcompleted: ended,
          oncurrentplaytime: function (currentTime) {
            if (!cur() || paused || !(Number(currentTime) > 0)) { return; }
            /* Einige Firmwarestände aktivieren die Videoebene erst asynchron
               nach play(). Das gewünschte Fenster dann einmal nachziehen. */
            if (!didStart && !applyView()) { fail(diag.error); return; }
            if (!didStart && opts.live && view) {
              var tracks = nativeVideoTracks();
              if (tracks !== null) { diag.videoTracks = tracks; }
              if (diag.videoTracks === 0) { fail('no-video-track'); return; }
            }
            diag.clock = true; started();
          },
          onevent: function () {},
          onerror: fail,
          onerrormsg: function (code) { fail(code); },
          ondrmevent: function () {},
          onsubtitlechange: function (duration, text) {
            if (cur() && textOn && subHandler) { subHandler(String(text || ''), parseInt(duration, 10) || 3000); }
          }
        });
        diag.phase = 'preparing';
        watch(30000, function () { fail('prepare-timeout'); });
        av.prepareAsync(function () {
          if (!cur()) { return; }
          /* Einige Modelle setzen das Vorschaufenster während prepareAsync zurück. */
          diag.phase = 'ready';
          if (!applyView()) { fail(diag.error); return; }
          diag.videoTracks = nativeVideoTracks();
          /* Untertitel zunächst aus – nur auf Wunsch einschalten */
          try { av.setSilentSubtitle(true); } catch (e6) {}
          function go() {
            if (!cur()) { return; }
            try {
              diag.phase = 'starting';
              watch(20000, function () { fail('start-timeout'); });
              av.play();
              if (!applyView()) { fail(diag.error); }
              /* av.play() allein bestätigt weder Bild noch Datenfluss.
                 Erst oncurrentplaytime bestätigt einen laufenden Player. */
            } catch (e1) { fail(e1); }
          }
          if (startMs && !prebuffered) {
            function seekFailed(e) { if (cur() && h.seekError) { h.seekError(e); } go(); }
            try { av.seekTo(startMs, go, seekFailed); } catch (e4) { seekFailed(e4); }
          } else { go(); }
        }, fail);
      } catch (e3) {
        fail(e3);
      }
      return;
    }

    if (!webPreview && typeof tizen !== 'undefined' && tizen.application) {
      /* Samsung ohne AVPlay darf nicht unbemerkt MPEG-TS an HTML5 übergeben. */
      fail('avplay-unavailable');
      return;
    }

    applyView();
    if (object) { object.style.display = 'none'; }
    video.style.display = 'block';
    htmlActive = true;
    function htmlPlaying() {
      if (webPreview && !(video.videoWidth > 0 && video.videoHeight > 0)) { return; }
      started();
    }
    video.onplaying = htmlPlaying;
    video.onresize = webPreview ? function () {
      if (video.readyState >= 2 && !video.paused) { htmlPlaying(); }
    } : null;
    video.onwaiting = function () {
      if (!cur() || paused) { return; }
      diag.phase = 'buffering';
      if (h.buffering) { h.buffering(true); }
      watch(webPreview ? 7000 : 30000, function () { fail('buffer-timeout'); });
    };
    video.onerror = function () { fail('video'); };
    video.onended = ended;
    video.onloadedmetadata = startMs ? function () {
      if (cur()) { try { video.currentTime = startMs / 1000; } catch (e5) {} }
    } : null;
    video.src = url;
    diag.phase = 'starting';
    watch(webPreview ? 7000 : 30000, function () { fail('start-timeout'); });
    try {
      var p = video.play();
      if (p && p['catch']) { p['catch'](fail); }
    } catch (error) { fail(error); }
  }

  function stop() {
    clearPending(); activeFailure = null; diag.phase = 'idle';
    token += 1;
    paused = false;
    textOn = false;
    if (av) { stopAv(); }
    stopHtml();
    if (object) { object.style.display = 'none'; }
  }

  /* Position und Länge in Millisekunden (0, wenn unbekannt) */
  function time() {
    if (av) { try { return av.getCurrentTime() || 0; } catch (e) { return 0; } }
    return Math.floor((video.currentTime || 0) * 1000);
  }

  function duration() {
    if (av) { try { return av.getDuration() || 0; } catch (e) { return 0; } }
    var d = video.duration;
    return (d && isFinite(d)) ? Math.floor(d * 1000) : 0;
  }

  function setPaused(p) {
    var previous = paused, fail = activeFailure;
    try {
      /* Vor nativen Aufrufen setzen: sie können synchron Events auslösen. */
      paused = !!p;
      if (paused) {
        if (av) { av.pause(); } else { video.pause(); }
        clearPending(); diag.phase = 'paused';
      } else {
        diag.phase = 'starting';
        if (fail) { watch(20000, function () { fail('resume-timeout'); }); }
        if (av) { av.play(); }
        else {
          var r = video.play();
          if (r && r['catch']) {
            r['catch'](function (e) { if (!paused && fail && activeFailure === fail) { fail(e); } });
          }
        }
      }
    } catch (e) {
      paused = previous;
      if (!p && fail) { fail(e); }
    }
    return paused;
  }

  function seekTo(ms, cb, error) {
    var d = duration();
    ms = Math.max(0, Math.floor(ms));
    if (d && ms > d - 3000) { ms = Math.max(0, d - 3000); }
    function done() { if (cb) { cb(); } }
    function failed(e) { if (error) { error(e); } }
    if (av) {
      try { av.seekTo(ms, done, failed); } catch (e) { failed(e); }
      return;
    }
    try { video.currentTime = ms / 1000; } catch (e2) { failed(e2); return; }
    done();
  }

  /* Ton- und Untertitelspuren des laufenden Videos */
  function parseExtra(s) {
    if (!s) { return {}; }
    if (typeof s === 'object') { return s; }
    try { return JSON.parse(s); } catch (e) { return {}; }
  }

  function tracks() {
    var out = { audio: [], text: [] };
    if (av) {
      var all = [], cs = [], curA = -1, curT = -1, i;
      try { all = av.getTotalTrackInfo() || []; } catch (e) {}
      try { cs = av.getCurrentStreamInfo() || []; } catch (e2) {}
      for (i = 0; i < cs.length; i++) {
        if (cs[i].type === 'AUDIO') { curA = cs[i].index; } else if (cs[i].type === 'TEXT') { curT = cs[i].index; }
      }
      for (i = 0; i < all.length; i++) {
        var t = all[i], ex = parseExtra(t.extra_info);
        if (t.type === 'AUDIO') {
          out.audio.push({ index: t.index, lang: ex.language || '', codec: ex.fourCC || '', channels: parseInt(ex.channels, 10) || 0, selected: t.index === curA });
        } else if (t.type === 'TEXT') {
          out.text.push({ index: t.index, lang: ex.track_lang || ex.language || '', codec: ex.subtitle_type || '', selected: textOn && t.index === curT });
        }
      }
      return out;
    }
    var at = video.audioTracks, tt = video.textTracks, j;
    if (at) { for (j = 0; j < at.length; j++) { out.audio.push({ index: j, lang: at[j].language || '', codec: '', channels: 0, selected: !!at[j].enabled }); } }
    if (tt) { for (j = 0; j < tt.length; j++) { out.text.push({ index: j, lang: tt[j].language || '', codec: '', selected: tt[j].mode === 'showing' }); } }
    return out;
  }

  function selectAudio(index) {
    if (av) { try { av.setSelectTrack('AUDIO', index); return true; } catch (e) { return false; } }
    var at = video.audioTracks;
    if (!at) { return false; }
    for (var j = 0; j < at.length; j++) { at[j].enabled = j === index; }
    return true;
  }

  /* index < 0 schaltet die eingebetteten Untertitel aus */
  function selectText(index) {
    if (av) {
      try {
        if (index < 0) { av.setSilentSubtitle(true); textOn = false; return true; }
        av.setSelectTrack('TEXT', index);
        av.setSilentSubtitle(false);
        textOn = true;
        return true;
      } catch (e) { return false; }
    }
    var tt = video.textTracks;
    if (!tt) { return false; }
    for (var j = 0; j < tt.length; j++) { tt[j].mode = j === index ? 'showing' : 'disabled'; }
    textOn = index >= 0;
    return true;
  }

  return {
    play: play, stop: stop, time: time, duration: duration,
    setPaused: setPaused, isPaused: function () { return paused; },
    seekTo: seekTo, isTv: !!av,
    /* Vorschaufenster (rect) oder Vollbild (null) */
    setView: function (rect) { view = rect || null; if (!applyView() && activeFailure) { activeFailure(diag.error); } },
    setAspect: function (a) { aspect = a; applyView(); },
    setMediaAspect: function (a) { mediaAspect = Number(a) || 0; applyView(); },
    tracks: tracks, selectAudio: selectAudio, selectText: selectText,
    onSubtitle: function (fn) { subHandler = fn; },
    /* Absichtlich keine URL, Benutzerkennung oder ungefilterte Fehlertexte. */
    diagnostics: function () {
      return { engine: diag.engine, phase: diag.phase, state: av ? avState() : video.paused ? 'PAUSED' : 'PLAYING',
        error: diag.error, buffer: diag.buffer, clock: diag.clock, videoTracks: diag.videoTracks,
        rect: diag.rect ? {x:diag.rect.x,y:diag.rect.y,w:diag.rect.w,h:diag.rect.h} : null };
    }
  };
})();
