/* Mediathek: Anbindung an Jellyfin auf dem NAS (Serien, Folgen, Fortschritt) */
var Jf = (function () {
  'use strict';
  var cfg = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.jellyfin) || {};
  var token = '', userId = '', generation = 0, loginWaiters = null;
  var TICKS = 10000; /* Jellyfin rechnet in 100-ns-Schritten: 10.000 pro Millisekunde */

  var deviceId = (function () {
    var k = 'flimmer.jfdev', v = null;
    try { v = localStorage.getItem(k); } catch (e) {}
    if (!v) {
      v = 'flimmer-' + new Date().getTime().toString(36) + Math.floor(Math.random() * 1e9).toString(36);
      try { localStorage.setItem(k, v); } catch (e2) {}
    }
    return v;
  })();

  function base() { return String(cfg.server || '').replace(/\/+$/, ''); }

  function authHeader() {
    return 'MediaBrowser Client="FEMAS", Device="Samsung TV", DeviceId="' + deviceId +
      '", Version="1.6.0"' + (token ? ', Token="' + token + '"' : '');
  }

  function req(method, path, body, timeout, cb) {
    var xhr = new XMLHttpRequest(), done = false, gen = generation, sentToken = token;
    function finish(err, data) { if (done) { return; } done = true; if (cb) { cb(err, data); } }
    try {
      xhr.open(method, base() + path, true);
      xhr.timeout = timeout || 20000;
      xhr.setRequestHeader('Authorization', authHeader());
      xhr.setRequestHeader('X-Emby-Authorization', authHeader());
      if (body) { xhr.setRequestHeader('Content-Type', 'application/json'); }
    } catch (e) { return finish('network'); }
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4) { return; }
      if (gen !== generation) { return; }
      if (xhr.status >= 200 && xhr.status < 300) {
        if (!xhr.responseText) { return finish(null, null); }
        var data;
        try { data = JSON.parse(xhr.responseText); } catch (e) { return finish('parse'); }
        finish(null, data);
      } else if (xhr.status === 0) {
        setTimeout(function () { finish('network'); }, 0);
      } else if (xhr.status === 401) {
        if (token === sentToken) { token = ''; }
        finish('auth');
      } else {
        finish('http' + xhr.status);
      }
    };
    xhr.ontimeout = function () { finish('timeout'); };
    xhr.onerror = function () { setTimeout(function () { finish('network'); }, 0); };
    try { xhr.send(body ? JSON.stringify(body) : null); } catch (e2) { finish('network'); }
  }

  /* Anfrage mit automatischer Anmeldung (und einer Wiederholung, falls das Token abgelaufen ist) */
  function authed(method, path, body, timeout, cb) {
    var gen = generation;
    function run(again) {
      if (gen !== generation) { return; }
      var sentToken = token;
      req(method, path.replace('{uid}', encodeURIComponent(userId)), body, timeout, function (err, d) {
        if (gen !== generation) { return; }
        if (err === 'auth' && again) {
          if (token && token !== sentToken) { return run(false); }
          return login(function (e2) { if (e2) { return cb(e2); } run(false); });
        }
        cb(err, d);
      });
    }
    if (!token) { return login(function (e) { if (e) { return cb(e); } run(false); }); }
    run(true);
  }

  function login(cb) {
    if (loginWaiters) { loginWaiters.push(cb); return; }
    var gen = generation;
    loginWaiters = [cb];
    token = ''; userId = '';
    req('POST', '/Users/AuthenticateByName', { Username: cfg.user || '', Pw: cfg.pass || '' }, 15000, function (err, d) {
      if (gen !== generation) { return; }
      if (!err && (!d || !d.AccessToken || !d.User || !d.User.Id)) { err = 'parse'; }
      if (!err) { token = d.AccessToken; userId = d.User.Id; }
      var waiters = loginWaiters || [];
      loginWaiters = null;
      for (var i = 0; i < waiters.length; i++) { waiters[i](err === 'http400' ? 'auth' : err); }
    });
  }

  /* Auflösung vor Wiedergabestart: die Quellen-ID ist nicht zwingend die Item-ID. */
  function subtitleList(ep, streams) {
    var out = [], image = 0;
    for (var i = 0; i < streams.length; i++) {
      var s = streams[i];
      if (!s || s.Type !== 'Subtitle') { continue; }
      var bitmap = s.IsTextSubtitleStream === false || /^(pgssub|hdmv_pgs_subtitle|dvdsub|dvd_subtitle|dvbsub)$/i.test(s.Codec || '');
      if (bitmap) { image += 1; }
      out.push({
        bitmap: bitmap, index: s.Index, lang: s.Language || '', title: s.Title || '', forced: !!s.IsForced, external: !!s.IsExternal,
        url: bitmap ? '' : base() + '/Videos/' + encodeURIComponent(ep.id) + '/' + encodeURIComponent(ep.mediaSourceId) + '/Subtitles/' +
          s.Index + '/0/Stream.vtt?api_key=' + encodeURIComponent(token)
      });
    }
    return { subs: out, imageSubs: image };
  }

  function prepare(ep, cb) {
    authed('GET', '/Items/' + encodeURIComponent(ep.id) + '/PlaybackInfo?UserId={uid}', null, 20000, function (err, d) {
      if (err) { return cb(err); }
      var sources = d && d.MediaSources instanceof Array ? d.MediaSources : [], source = null;
      for (var i = 0; i < sources.length; i++) {
        if (!sources[i] || !sources[i].Id) { continue; }
        if (!source || sources[i].Id === ep.mediaSourceId) { source = sources[i]; }
        if (sources[i].Id === ep.mediaSourceId) { break; }
      }
      if (!source) { return cb('source'); }
      ep.mediaSourceId = source.Id;
      ep.mediaStreams = source.MediaStreams || [];
      var firstAudio = null, selectedAudio = null;
      ep.displayAspect = 0;
      ep.needsVideoTranscode = false;
      for (var j = 0; j < ep.mediaStreams.length; j++) {
        var stream = ep.mediaStreams[j];
        if (stream.Type === 'Video') {
          ep.needsVideoTranscode = /^av1$/i.test(String(stream.Codec || ''));
          var ratio = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(stream.AspectRatio || '');
          if (ratio && Number(ratio[2]) > 0) { ep.displayAspect = Number(ratio[1]) / Number(ratio[2]); }
        }
        if (stream.Type !== 'Audio') { continue; }
        if (!firstAudio) { firstAudio = stream; }
        if (stream.Index === source.DefaultAudioStreamIndex || (!selectedAudio && stream.IsDefault)) { selectedAudio = stream; }
      }
      ep.needsAudioTranscode = /^(truehd|dts|dca|mlp|flac|opus|vorbis|pcm_)/i.test(String((selectedAudio || firstAudio || {}).Codec || ''));
      ep.playSessionId = d.PlaySessionId || (deviceId + '-' + new Date().getTime());
      cb(null);
    });
  }

  function img(id, tag, h) {
    if (!tag) { return ''; }
    return base() + '/Items/' + encodeURIComponent(id) + '/Images/Primary?maxHeight=' + h + '&quality=85&tag=' + encodeURIComponent(tag);
  }

  function num(n) { return n < 10 ? '0' + n : String(n); }

  function mapSeries(it) {
    return {
      kind: 'series', id: String(it.Id), tmdbId: String((it.ProviderIds || {}).Tmdb || ''), imdbId: (it.ProviderIds || {}).Imdb || '', tvdbId: String((it.ProviderIds || {}).Tvdb || ''), name: it.Name || 'Ohne Titel',
      year: it.ProductionYear || '', overview: it.Overview || '',
      added: Date.parse(it.DateCreated || '') || 0, lastPlayed: Date.parse(it.UserData && it.UserData.LastPlayedDate || '') || 0,
      genres: it.Genres instanceof Array ? it.Genres : [], played: !!(it.UserData && it.UserData.Played),
      thumb: img(it.Id, it.ImageTags && it.ImageTags.Primary, 120),
      poster: img(it.Id, it.ImageTags && it.ImageTags.Primary, 420),
      unplayed: (it.UserData && it.UserData.UnplayedItemCount) || 0
    };
  }

  function mapEpisode(it, show) {
    var s = it.ParentIndexNumber, e = it.IndexNumber, ud = it.UserData || {};
    var label = (s !== undefined && s !== null ? 'S' + num(s) : '') + (e !== undefined && e !== null ? 'E' + num(e) : '');
    var thumbTag = it.ImageTags && it.ImageTags.Primary;
    return {
      kind: 'ep', id: String(it.Id), name: it.Name || 'Folge', label: label || '–',
      season: s, episode: e, show: show,
      overview: it.Overview || '',
      durMs: it.RunTimeTicks ? Math.floor(it.RunTimeTicks / TICKS) : 0,
      posMs: ud.PlaybackPositionTicks ? Math.floor(ud.PlaybackPositionTicks / TICKS) : 0,
      played: !!ud.Played,
      still: thumbTag ? img(it.Id, thumbTag, 300) : ''
    };
  }

  function mapMovie(it) {
    var ud = it.UserData || {}, tag = it.ImageTags && it.ImageTags.Primary;
    return {
      kind: 'movie', id: String(it.Id), tmdbId: String((it.ProviderIds || {}).Tmdb || ''), imdbId: (it.ProviderIds || {}).Imdb || '', tvdbId: String((it.ProviderIds || {}).Tvdb || ''), name: it.Name || 'Ohne Titel', label: '',
      added: Date.parse(it.DateCreated || '') || 0, lastPlayed: Date.parse(ud.LastPlayedDate || '') || 0,
      year: it.ProductionYear || '', overview: it.Overview || '',
      genres: it.Genres instanceof Array ? it.Genres : [],
      thumb: img(it.Id, tag, 120), poster: img(it.Id, tag, 420),
      durMs: it.RunTimeTicks ? Math.floor(it.RunTimeTicks / TICKS) : 0,
      posMs: ud.PlaybackPositionTicks ? Math.floor(ud.PlaybackPositionTicks / TICKS) : 0,
      played: !!ud.Played
    };
  }

  function report(path, ep, posMs, paused, method) {
    if (!token) { return; }
    req('POST', path, {
      ItemId: ep.id, MediaSourceId: ep.mediaSourceId || ep.id, PlaySessionId: ep.playSessionId,
      PositionTicks: Math.floor(Math.max(0, posMs) * TICKS),
      IsPaused: !!paused, CanSeek: true, PlayMethod: method || 'DirectPlay'
    }, 10000, null);
  }

  return {
    prepare: prepare,
    enabled: function () { return !!(cfg.server && cfg.user); },
    series: function (cb) {
      authed('GET', '/Users/{uid}/Items?IncludeItemTypes=Series&Recursive=true&SortBy=SortName&SortOrder=Ascending' +
        '&Fields=Overview,Genres,DateCreated,ProviderIds&EnableImageTypes=Primary&ImageTypeLimit=1', null, 30000, function (err, d) {
        if (err) { return cb(err); }
        var items = (d && d.Items instanceof Array) ? d.Items : [], out = [];
        for (var i = 0; i < items.length; i++) { if (items[i] && items[i].Id) { out.push(mapSeries(items[i])); } }
        cb(null, out);
      });
    },
    movies: function (cb) {
      authed('GET', '/Users/{uid}/Items?IncludeItemTypes=Movie&Recursive=true&SortBy=SortName&SortOrder=Ascending' +
        '&Fields=Overview,Genres,DateCreated,ProviderIds&EnableImageTypes=Primary&ImageTypeLimit=1', null, 30000, function (err, d) {
        if (err) { return cb(err); }
        var items = (d && d.Items instanceof Array) ? d.Items : [], out = [];
        for (var i = 0; i < items.length; i++) { if (items[i] && items[i].Id) { out.push(mapMovie(items[i])); } }
        cb(null, out);
      });
    },
    episodes: function (show, cb) {
      authed('GET', '/Shows/' + encodeURIComponent(show.id) + '/Episodes?UserId={uid}&Fields=Overview', null, 30000, function (err, d) {
        if (err) { return cb(err); }
        var items = (d && d.Items instanceof Array) ? d.Items : [], out = [];
        for (var i = 0; i < items.length; i++) { if (items[i] && items[i].Id) { out.push(mapEpisode(items[i], show)); } }
        cb(null, out);
      });
    },
    /* Direkt abspielen: das NAS schickt die Datei unverändert, der TV dekodiert selbst */
    directUrl: function (ep) {
      return base() + '/Videos/' + encodeURIComponent(ep.id) + '/stream?static=true&mediaSourceId=' + encodeURIComponent(ep.mediaSourceId || ep.id) +
        '&deviceId=' + encodeURIComponent(deviceId) + '&api_key=' + encodeURIComponent(token);
    },
    /* Notlösung: Bild unverändert, nur der Ton wird umgewandelt (schafft auch die DS218play) */
    hlsUrl: function (ep, encodeVideo, subtitleIndex) {
      var burn = subtitleIndex != null && subtitleIndex >= 0;
      return base() + '/Videos/' + encodeURIComponent(ep.id) + '/master.m3u8?mediaSourceId=' + encodeURIComponent(ep.mediaSourceId || ep.id) +
        '&deviceId=' + encodeURIComponent(deviceId) + '&ApiKey=' + encodeURIComponent(token) +
        (encodeVideo || burn ? '&SegmentLength=1&VideoCodec=h264&AllowVideoStreamCopy=false&MaxWidth=1920&MaxHeight=1080&VideoBitrate=8000000' :
          '&VideoCodec=copy&AllowVideoStreamCopy=true') + '&AudioCodec=aac&AllowAudioStreamCopy=false' +
        (burn ? '&SubtitleStreamIndex=' + encodeURIComponent(subtitleIndex) + '&SubtitleMethod=Encode' : '') +
        '&TranscodingMaxAudioChannels=2&SegmentContainer=ts&PlaySessionId=' + encodeURIComponent(ep.playSessionId || deviceId);
    },
    /* Textspuren als WebVTT, Bildspuren über den Video-Transcoder. */
    subtitles: function (ep, cb) {
      if (ep.mediaStreams && ep.mediaStreams.length) { return cb(null, subtitleList(ep, ep.mediaStreams)); }
      authed('GET', '/Users/{uid}/Items/' + encodeURIComponent(ep.id), null, 15000, function (err, d) {
        if (err) { return cb(err); }
        var sources = d && d.MediaSources instanceof Array ? d.MediaSources : [], ms = null;
        for (var j = 0; j < sources.length; j++) {
          if (sources[j] && sources[j].Id === ep.mediaSourceId) { ms = sources[j]; break; }
        }
        cb(null, subtitleList(ep, ms && ms.MediaStreams || []));
      });
    },
    text: function (url, cb) {
      var xhr = new XMLHttpRequest(), done = false;
      function finish(err, t) { if (done) { return; } done = true; cb(err, t); }
      try {
        xhr.open('GET', url, true); xhr.timeout = 600000;
        xhr.setRequestHeader('Authorization', authHeader());
      xhr.setRequestHeader('X-Emby-Authorization', authHeader());
      } catch (e) { return finish('network'); }
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) { return; }
        if (xhr.status >= 200 && xhr.status < 300) { finish(null, xhr.responseText || ''); }
        else { setTimeout(function () { finish(xhr.status ? 'http' + xhr.status : 'network'); }, 0); }
      };
      xhr.ontimeout = function () { finish('timeout'); };
      try { xhr.send(); } catch (e2) { finish('network'); }
      return xhr;
    },
    started: function (ep, posMs, method) { report('/Sessions/Playing', ep, posMs, false, method); },
    progress: function (ep, posMs, paused, method) { report('/Sessions/Playing/Progress', ep, posMs, paused, method); },
    stopped: function (ep, posMs, method) { report('/Sessions/Playing/Stopped', ep, posMs, false, method); },
    reset: function () { generation += 1; token = ''; userId = ''; loginWaiters = null; }
  };
})();
