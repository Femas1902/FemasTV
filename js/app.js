/* FEMAS: Programmführer, Mediathek, Wiedergabe mit Bild-, Ton- und Untertitel-Optionen */
(function () {
  'use strict';

  var KEY = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13,
    BACK: 10009, ESC: 27, BACKSPACE: 8,
    CH_UP: 427, CH_DOWN: 428, RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406,
    CH_LIST: 10073, INFO: 457,
    PAGE_UP: 33, PAGE_DOWN: 34,
    IME_DONE: 65376, IME_CANCEL: 65385,
    PLAY: 415, PAUSE: 19, PLAYPAUSE: 10252, STOP: 413, FF: 417, RW: 412
  };

  /* Programmführer-Maße (siehe css/style.css) */
  var PREVIEW = { x: 1080, y: 44, w: 792, h: 442 };
  var CH_W = 792, PX_MIN = 10, WIN_MIN = 120, ROWS = 5, ROW_H = 82;

  /* ---------- Helfer ---------- */
  function $(id) { return document.getElementById(id); }
  function cls(el, c, on) { if (on) { el.classList.add(c); } else { el.classList.remove(c); } }
  function hide(el, h) { cls(el, 'hidden', h); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function fmtTime(ms) {
    var s = Math.max(0, Math.floor((ms || 0) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
    s = s % 60;
    return h ? h + ':' + pad(m) + ':' + pad(s) : m + ':' + pad(s);
  }
  function hhmm(t) { var d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function now() { return new Date().getTime(); }
  function b64(s) {
    if (!s) { return ''; }
    try { return decodeURIComponent(escape(atob(s))); } catch (e) {
      try { return atob(s); } catch (e2) { return s; }
    }
  }
  var DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  function dayName(t) {
    var a = new Date(t), b = new Date();
    if (a.toDateString() === b.toDateString()) { return 'Heute'; }
    b.setDate(b.getDate() + 1);
    if (a.toDateString() === b.toDateString()) { return 'Morgen'; }
    return DAYS[a.getDay()];
  }
  function floor30(t) { var d = new Date(t); d.setSeconds(0, 0); d.setMinutes(d.getMinutes() < 30 ? 0 : 30); return d.getTime(); }

  var LANGS = {
    ger: 'Deutsch', deu: 'Deutsch', de: 'Deutsch', eng: 'Englisch', en: 'Englisch',
    fre: 'Französisch', fra: 'Französisch', fr: 'Französisch', spa: 'Spanisch', es: 'Spanisch',
    ita: 'Italienisch', it: 'Italienisch', tur: 'Türkisch', tr: 'Türkisch', pol: 'Polnisch', pl: 'Polnisch',
    rus: 'Russisch', ru: 'Russisch', dut: 'Niederländisch', nld: 'Niederländisch', nl: 'Niederländisch',
    por: 'Portugiesisch', pt: 'Portugiesisch', jpn: 'Japanisch', ja: 'Japanisch', ara: 'Arabisch', ar: 'Arabisch',
    gre: 'Griechisch', ell: 'Griechisch', swe: 'Schwedisch', dan: 'Dänisch', nor: 'Norwegisch', fin: 'Finnisch',
    hrv: 'Kroatisch', srp: 'Serbisch', bos: 'Bosnisch', alb: 'Albanisch', sqi: 'Albanisch', kor: 'Koreanisch', chi: 'Chinesisch', zho: 'Chinesisch'
  };
  function langName(c) {
    c = String(c || '').toLowerCase();
    if (!c || c === 'und' || c === 'unknown') { return ''; }
    return LANGS[c] || LANGS[c.slice(0, 3)] || c.toUpperCase();
  }
  function codecName(c) {
    c = String(c || '').toLowerCase();
    if (!c) { return ''; }
    if (c.indexOf('eac3') >= 0 || c.indexOf('ec-3') >= 0) { return 'Dolby Digital Plus'; }
    if (c.indexOf('ac3') >= 0 || c.indexOf('ac-3') >= 0) { return 'Dolby Digital'; }
    if (c.indexOf('aac') >= 0 || c.indexOf('mp4a') >= 0) { return 'AAC'; }
    if (c.indexOf('mp3') >= 0 || c.indexOf('mpga') >= 0 || c.indexOf('mpeg') >= 0) { return 'MPEG'; }
    if (c.indexOf('dts') >= 0) { return 'DTS'; }
    return c.toUpperCase();
  }

  var store = {
    get: function (k, d) {
      try { var v = localStorage.getItem('flimmer.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
    },
    set: function (k, v) { try { localStorage.setItem('flimmer.' + k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem('flimmer.' + k); } catch (e) {} }
  };

  function validFavs(v) {
    var out = [];
    if (!(v instanceof Array)) { return out; }
    for (var i = 0; i < v.length; i++) {
      if ((typeof v[i] === 'string' || typeof v[i] === 'number') && out.indexOf(String(v[i])) < 0) { out.push(String(v[i])); }
    }
    return out;
  }

  /* Wiedergabe-Vorlieben: Bildformat, Untertitelgröße, bevorzugte Ton-/Untertitelsprache */
  var ASPECTS = { 'auto': 'Automatisch', 'letterbox': 'Originalformat (mit Balken)', 'cinema': 'Kino-Breitbild (2,40:1)', '16:9': '16:9 (Bild füllen)', '4:3': '4:3', 'zoom': 'Zoom' };
  var SIZES = { s: 'Klein', m: 'Mittel', l: 'Groß' };
  var prefs = (function () {
    var p = store.get('prefs', {});
    if (!p || typeof p !== 'object') { p = {}; }
    return {
      aspect: ASPECTS[p.aspect] ? p.aspect : 'auto',
      subSize: SIZES[p.subSize] ? p.subSize : 'm',
      audioLang: typeof p.audioLang === 'string' ? p.audioLang : '',
      subForced: p.subForced === true,
      autoGermanForced: p.autoGermanForced !== false,
      subLang: typeof p.subLang === 'string' ? p.subLang : ''
    };
  })();
  function savePrefs() { store.set('prefs', prefs); }

  /* Logos, die nicht laden, merken – sonst würden sie bei jedem Neuzeichnen erneut angefragt */
  var badLogo = {};
  window.flimmerBadLogo = function (id) { badLogo[id] = true; };
  function logoImg(c, onErr) {
    var key = String(c.id).replace(/[^A-Za-z0-9_-]/g, '_');
    if (!c.logo || badLogo[key]) { return ''; }
    return '<img src="' + esc(c.logo) + '" onerror="' + onErr + ';flimmerBadLogo(\'' + key + '\')">';
  }
  function mediaImg(src) {
    return src ? '<img src="' + esc(src) + '" onerror="this.style.display=\'none\'">' : '';
  }

  /* ---------- Zustand ---------- */
  function newXt() {
    return { xmov: { state: 'idle', err: '', cats: [] }, xser: { state: 'idle', err: '', cats: [] }, path: [] };
  }

  /* Wiedergabe-Stand für blackstarr-Videos wird nur auf dem TV gespeichert */
  var xpos = (function () {
    var m = store.get('xpos', {});
    return m && typeof m === 'object' && !(m instanceof Array) ? m : {};
  })();
  function xposGet(id) { var e = xpos[id]; return e && typeof e === 'object' ? e : null; }
  function xposSet(id, pos, played) {
    delete xpos[id];
    xpos[id] = { p: Math.round(pos || 0), d: played ? 1 : 0 };
    var keys = Object.keys(xpos);
    for (var i = 0; i < keys.length - 400; i++) { delete xpos[keys[i]]; }
    store.set('xpos', xpos);
  }

  var watched = store.get('watched', {});
  if (!watched || typeof watched !== 'object' || watched instanceof Array) { watched = {}; }
  function lastWatched(c) { return Math.max(c.lastPlayed || 0, Number(watched[(c.src === 'xt' ? 'xt:' : 'jf:') + c.id]) || 0); }
  function rememberWatched(c) {
    var item = c.show || c, key = (item.src === 'xt' ? 'xt:' : 'jf:') + item.id;
    watched[key] = now(); item.lastPlayed = watched[key];
    var keys = Object.keys(watched).sort(function(a,b){return watched[b]-watched[a];});
    for (var i = 400; i < keys.length; i++) { delete watched[keys[i]]; }
    store.set('watched', watched);
  }
  function collection(items, filter) {
    var out = items.slice(0);
    for (var j = 0; j < out.length; j++) {
      if (out[j].src === 'xt' && out[j].kind === 'movie') {
        var saved = xposGet(out[j].id);
        if (saved) { out[j].posMs = saved.d ? 0 : saved.p; out[j].played = !!saved.d; }
      }
    }
    if (filter === 'recent') { out = out.filter(function(c){return lastWatched(c) > 0;}); out.sort(function(a,b){return lastWatched(b)-lastWatched(a);}); }
    if (filter === 'new') { out.sort(function(a,b){return (b.added || 0)-(a.added || 0);}); }
    return out;
  }

  var S = {
    view: 'login',
    editing: null,
    user: null,
    iptv: false,
    nasFilter: {}, mediaLoading: false, mediaError: '',
    groups: [],
    all: [],
    byId: {},
    byNum: {},
    favs: validFavs(store.get('favs', [])),
    fmt: store.get('fmt', 'ts') === 'm3u8' ? 'm3u8' : 'ts',
    panel: true,
    zone: 'grid',            /* side | head | grid | list | detail */
    catIdx: 0,
    list: [],
    g: { idx: 0, top: 0, t0: 0, ft: 0 },
    detailIdx: 0,
    detailBtns: 0,
    playing: null,
    playList: [],
    playIdx: -1,
    playCat: 'all',
    lib: { state: 'idle', err: '', series: [], movies: [], show: null, eps: [] },
    /* Filme/Serien von blackstarr: Kategorien, darunter geöffnete Ebenen (Kategorie → Serie → Folgen) */
    xt: newXt(),
    vod: null,
    opts: null,
    sub: { kind: 'off', key: '', cues: null, pos: 0 }
  };

  var seasonChoice = null, seasonFocus = false;
  function seasonKey(ep) { return ep.season == null ? 'unknown' : String(ep.season); }
  function seasonNumbers(items) {
    var result = [];
    items.forEach(function (ep) { var key = seasonKey(ep); if (result.indexOf(key) < 0) { result.push(key); } });
    return result.sort(function (a, b) { return a === 'unknown' ? 1 : b === 'unknown' ? -1 : Number(a) - Number(b); });
  }
  function setEpisodes(items, focused) {
    var selected = items.filter(function (ep) { return ep.id === focused; })[0];
    var seasons = seasonNumbers(items);
    if (selected) { seasonChoice = seasonKey(selected); }
    else if (seasons.indexOf(seasonChoice) < 0) { seasonChoice = seasons[0]; }
    var visible = items.filter(function (ep) { return seasonKey(ep) === seasonChoice; });
    libView.set(visible, Math.max(0, visible.indexOf(selected)));
  }
  function seasonMove(direction) {
    var seasons = seasonNumbers(S.list), i = seasons.indexOf(seasonChoice);
    seasonChoice = seasons[Math.max(0, Math.min(seasons.length - 1, i + direction))];
    setEpisodes(S.list);
    drawInfo(); updateHints();
  }

  /* ---------- Liste mit nur sichtbaren Zeilen ---------- */
  function ListView(el, rowH, render) {
    this.el = el; this.rowH = rowH; this.render = render;
    this.items = []; this.idx = 0; this.top = 0; this.active = false;
  }
  ListView.prototype.rows = function () {
    var n = Math.floor(this.el.clientHeight / this.rowH);
    return n > 0 ? n : 6;
  };
  ListView.prototype.set = function (items, idx) {
    this.items = items; this.idx = Math.max(0, Math.min(idx || 0, items.length - 1)); this.top = 0; this.draw();
  };
  ListView.prototype.move = function (d) {
    if (!this.items.length) { return false; }
    var n = Math.max(0, Math.min(this.items.length - 1, this.idx + d));
    if (n === this.idx) { return false; }
    this.idx = n; this.draw(); return true;
  };
  ListView.prototype.current = function () { return this.items[this.idx]; };
  ListView.prototype.draw = function () {
    var n = this.rows(), m = 1;
    if (this.idx - m < this.top) { this.top = this.idx - m; }
    if (this.idx + m >= this.top + n) { this.top = this.idx + m - n + 1; }
    var maxTop = Math.max(0, this.items.length - n);
    if (this.top > maxTop) { this.top = maxTop; }
    if (this.top < 0) { this.top = 0; }
    var html = '', end = Math.min(this.items.length, this.top + n);
    for (var i = this.top; i < end; i++) { html += this.render(this.items[i], i === this.idx, this.active); }
    this.el.innerHTML = html;
  };

  /* Coverraster: nur die sichtbare Reihe rendern, auch bei großen Bibliotheken. */
  function MediaView(el, rowH, render) { ListView.call(this, el, rowH, render); }
  MediaView.prototype = Object.create(ListView.prototype);
  MediaView.prototype.constructor = MediaView;
  MediaView.prototype.columns = function () {
    var c = this.items[0];
    return c && (c.kind === 'movie' || c.kind === 'series') ? 6 : 1;
  };
  MediaView.prototype.rows = function () {
    return this.columns() > 1 ? this.columns() * (S.zone === 'detail' ? 1 : 2) : ListView.prototype.rows.call(this);
  };
  MediaView.prototype.draw = function () {
    var cols = this.columns();
    if (openedShow() && this.items.length && this.items[0].kind === 'ep') {
      cls(this.el, 'cover-grid', false);
      var seasons = seasonNumbers(S.list), activeSeason = seasons.indexOf(seasonChoice);
      var firstSeason = Math.max(0, Math.min(activeSeason - 2, seasons.length - 5));
      var html = '<div class="season-list">';
      for (var j = firstSeason; j < Math.min(seasons.length, firstSeason + 5); j++) {
        var seasonEpisodes = S.list.filter(function (item) { return seasonKey(item) === seasons[j]; });
        var watched = seasonEpisodes.filter(function (item) { return !!item.played; }).length;
        html += '<button data-season="' + esc(seasons[j]) + '" class="season-button' +
          (seasons[j] === seasonChoice ? ' is-selected' : '') +
          (seasons[j] === seasonChoice && seasonFocus ? ' is-focus' : '') + '">' +
          (seasons[j] === 'unknown' ? 'Weitere Folgen' : seasons[j] === '0' ? 'Extras' : 'Staffel ' + esc(seasons[j])) +
          '<span class="season-watched">' + seasonEpisodes.length + (seasonEpisodes.length === 1 ? ' Folge' : ' Folgen') + ' · ' + watched + ' gesehen</span></button>';
      }
      html += '</div><div class="episode-cards">';
      this.top = Math.max(0, Math.min(this.idx - 1, this.items.length - 4));
      for (var k = this.top; k < Math.min(this.items.length, this.top + 4); k++) {
        var ep = this.items[k], pic = ep.still || ep.show.poster;
        var percent = ep.durMs > 0 && ep.posMs > 0 ? Math.min(100, ep.posMs / ep.durMs * 100) : 0;
        var status = ep.played ? '<span class="episode-watched">✓ Gesehen</span>' :
          percent ? '<span class="episode-progress"><i style="width:' + percent.toFixed(1) + '%"></i></span>' : '';
        html += '<button data-episode="' + k + '" class="episode-card' + (k === this.idx && this.active && !seasonFocus ? ' is-focus' : '') + '">' +
          '<span class="episode-picture">' + mediaImg(pic) + status + '</span><span class="episode-caption">' +
          esc(ep.label || 'Folge') + ' · ' + esc(ep.name) + '</span></button>';
      }
      this.el.innerHTML = html + '</div>';
      return;
    }
    cls(this.el, 'cover-grid', cols > 1);
    if (cols === 1) { return ListView.prototype.draw.call(this); }
    var visibleRows = S.zone === 'detail' ? 1 : 2;
    var row = Math.floor(this.idx / cols), topRow = Math.floor(this.top / cols);
    if (row < topRow) { topRow = row; }
    if (row >= topRow + visibleRows) { topRow = row - visibleRows + 1; }
    this.top = Math.max(0, topRow) * cols;
    var html = '', end = Math.min(this.items.length, this.top + cols * visibleRows);
    for (var i = this.top; i < end; i++) { html += coverCard(this.items[i], i === this.idx, this.active); }
    this.el.innerHTML = html;
  };

  function coverCard(c, selected, active) {
    var image = c.poster || c.thumb || '', meta = c.kind === 'series' ? 'Serie' : 'Film';
    if (c.year) { meta += ' · ' + c.year; }
    var progress = c.posMs && c.durMs ? Math.min(100, c.posMs / c.durMs * 100) : 0;
    return '<div class="lrow cover-card' + rowState(selected, active) + '">' +
      '<div class="cover-art"><span class="cover-empty">Kein Cover verfügbar</span>' + mediaImg(image) +
      (c.unplayed ? '<span class="cover-badge">' + c.unplayed + ' ungesehen</span>' : c.played ? '<span class="cover-badge">Gesehen</span>' : '') +
      '</div><span class="cover-name">' + esc(c.name) + '</span><span class="cover-meta">' + esc(meta) + '</span>' +
      (progress ? '<span class="cover-progress"><i style="width:' + progress.toFixed(1) + '%"></i></span>' : '') + '</div>';
  }

  function rowState(sel, active) { return sel ? (active ? ' is-focus' : ' is-sel') : ''; }

  function isFav(id) { return S.favs.indexOf(id) >= 0; }
  function favItems() {
    var out = [];
    for (var i = 0; i < S.favs.length; i++) { if (S.byId[S.favs[i]]) { out.push(S.byId[S.favs[i]]); } }
    return out;
  }
  function groupItems(g) {
    if (g.id === 'fav') { return favItems(); }
    if (g.id === 'lib') { return S.lib.show ? S.lib.eps : nasItems(g); }
    if (g.id === 'mov') { return nasItems(g); }
    if (isXtGroup(g)) { var p = S.xt.path; return p.length ? p[p.length - 1].items : []; }
    return g.items;
  }
  function curGroup() { return S.groups[S.catIdx]; }
  function sidebarGroups() {
    if (inXt()) { return S.xt[curGroup().id].cats; }
    if (inLib()) { return nasCategories(curGroup()); }
    var groups = [];
    for (var i = 0; i < S.groups.length; i++) { if (!isLibGroup(S.groups[i])) { groups.push(S.groups[i]); } }
    return groups;
  }
  function nasCategories(g) {
    var all = g.id === 'mov' ? S.lib.movies : S.lib.series;
    var prefix = 'nas:' + g.id + ':', nodes = [
      {kind:'ncat',id:prefix+'all',name:g.id === 'mov' ? 'Alle Filme' : 'Alle Serien',filter:'all'},
      {kind:'ncat',id:prefix+'recent',name:'Zuletzt geschaut',filter:'recent'},
      {kind:'ncat',id:prefix+'new',name:'Neu hinzugefügt',filter:'new'},
      {kind:'ncat',id:prefix+'continue',name:'Weiterschauen',filter:'continue'},
      {kind:'ncat',id:prefix+'unwatched',name:'Ungesehen',filter:'unwatched'}
    ], genres = Object.create(null), names = [];
    for (var i = 0; i < all.length; i++) {
      var tags = all[i].genres || [];
      for (var j = 0; j < tags.length; j++) { if (tags[j] && !genres[tags[j]]) { genres[tags[j]] = true; names.push(String(tags[j])); } }
    }
    names.sort(function(a,b){return a.localeCompare(b);});
    for (var k = 0; k < names.length; k++) { nodes.push({kind:'ncat',id:prefix+'genre:'+names[k],name:names[k],filter:'genre',genre:names[k]}); }
    return nodes;
  }
  function filterNas(g, category) {
    var all = g.id === 'mov' ? S.lib.movies : S.lib.series, out = [];
    if (category && (category.filter === 'recent' || category.filter === 'new')) { return collection(all, category.filter); }
    for (var i = 0; i < all.length; i++) {
      var c = all[i];
      if (!category || category.filter === 'all' || (category.filter === 'continue' && c.posMs > 0) ||
          (category.filter === 'unwatched' && !c.played) || (category.filter === 'genre' && (c.genres || []).indexOf(category.genre) >= 0)) { out.push(c); }
    }
    return out;
  }
  function nasItems(g) {
    var cats = nasCategories(g), chosen = null;
    for (var i = 0; i < cats.length; i++) { if (cats[i].id === S.nasFilter[g.id]) { chosen = cats[i]; break; } }
    return filterNas(g, chosen);
  }
  function syncSidebar() {
    var groups = sidebarGroups(), id = curGroup() ? curGroup().id : '', selected = 0;
    if (inXt()) { id = S.xt[curGroup().id].activeCatId; }
    else if (inLib()) { id = S.nasFilter[curGroup().id] || (groups[0] && groups[0].id); }
    for (var i = 0; i < groups.length; i++) { if (groups[i].id === id) { selected = i; break; } }
    catsView.set(groups, selected);
  }
  function selectMediaCategory(node, focusList) {
    if (!node) { return; }
    if (node.kind === 'ncat') {
      showReq += 1; S.lib.show = null; S.lib.eps = [];
      S.nasFilter[curGroup().id] = node.id;
      S.list = nasItems(curGroup());
      showBody(); libView.set(S.list, 0); syncSidebar(); drawHead();
      setZone(focusList ? 'list' : 'side');
    } else if (node.kind === 'xcat') {
      S.xt[curGroup().id].activeCatId = node.id;
      S.xt.path = []; S.list = []; S.mediaLoading = true; S.mediaError = '';
      showBody(); libView.set([], 0); syncSidebar(); drawHead();
      setZone(focusList ? 'list' : 'side');
      xtOpen(node, !focusList);
    }
  }
  function chooseSidebar(node, focusList) {
    if (node && (node.kind === 'xcat' || node.kind === 'ncat')) { selectMediaCategory(node, focusList); }
    else if (node) { selectGroup(groupIndex(node.id)); if (focusList) { setZone(bodyZone()); } }
  }

  function isXtGroup(g) { return !!g && (g.id === 'xmov' || g.id === 'xser'); }
  function isLibGroup(g) { return !!g && (g.id === 'lib' || g.id === 'mov' || isXtGroup(g)); }
  function inLib() { return isLibGroup(curGroup()); }
  function inXt() { return isXtGroup(curGroup()); }
  function inMovies() { var g = curGroup(); return !!g && (g.id === 'mov' || g.id === 'xmov'); }
  /* in einer Liste, deren OK-Taste direkt abspielt (Filme, Folgen) */
  function inPlayList() {
    if (inXt()) { var c = libView.current(); return !!c && (c.kind === 'movie' || c.kind === 'ep'); }
    return !!S.lib.show || inMovies();
  }

  var catsView = new ListView($('list-cats'), 68, function (g, sel, active) {
    var n = '';
    if (g.kind === 'xcat') { n = g.items ? g.items.length : ''; }
    else if (g.kind === 'ncat') { n = filterNas(curGroup(), g).length; }
    else if (g.id === 'lib' || g.id === 'mov') { n = S.lib.state === 'ready' ? (g.id === 'mov' ? S.lib.movies : S.lib.series).length : ''; }
    else if (!isXtGroup(g)) { n = groupItems(g).length; }
    return '<div class="row row-cat' + (isLibGroup(g) ? ' row-lib' : '') + rowState(sel, active) + '"><span class="name">' + esc(g.name) +
      (g.src ? '<span class="src">' + esc(g.src) + '</span>' : '') + '</span><span class="count">' + n + '</span></div>';
  });

  var libView = new MediaView($('g-list'), 80, function (c, sel, active) {
    if (c.kind === 'xcat') {
      return '<div class="lrow lrow-cat' + rowState(sel, active) + '"><span class="name">' + esc(c.name) + '</span>' +
        (c.items ? '<span class="meta">' + c.items.length + '</span>' : '') + '</div>';
    }
    if (c.kind === 'series') {
      return '<div class="lrow' + rowState(sel, active) + '"><span class="poster">' + mediaImg(c.thumb) + '</span>' +
        '<span class="name">' + esc(c.name) + '</span>' +
        (c.unplayed ? '<span class="badge">' + c.unplayed + '</span>' : (c.year ? '<span class="meta">' + esc(c.year) + '</span>' : '')) + '</div>';
    }
    var prog = (!c.played && c.posMs && c.durMs) ? Math.min(100, c.posMs / c.durMs * 100) : 0;
    if (c.kind === 'movie') {
      return '<div class="lrow' + rowState(sel, active) + (S.vod && S.vod.ep.id === c.id ? ' is-playing' : '') + '"><span class="poster">' + mediaImg(c.thumb) + '</span>' +
        '<span class="name">' + esc(c.name) + '</span>' +
        (c.played ? '<span class="seen">✓</span>' : (c.year ? '<span class="meta">' + esc(c.year) + '</span>' : '')) +
        (prog ? '<i class="ep-prog" style="width:' + prog.toFixed(1) + '%"></i>' : '') + '</div>';
    }
    return '<div class="lrow' + rowState(sel, active) + (S.vod && S.vod.ep.id === c.id ? ' is-playing' : '') + '">' +
      '<span class="num">' + esc(c.label) + '</span><span class="name">' + esc(c.name) + '</span>' +
      (c.played ? '<span class="seen">✓</span>' : (c.durMs ? '<span class="meta">' + Math.round(c.durMs / 60000) + ' Min.</span>' : '')) +
      (prog ? '<i class="ep-prog" style="width:' + prog.toFixed(1) + '%"></i>' : '') + '</div>';
  });

  /* ---------- Bildschirme ---------- */
  function showScreen(name) {
    if (name !== 'loading' && cancelAutoLogin) { cancelAutoLogin(); cancelAutoLogin = null; }
    if (name !== 'login' && serverPicker) {
      serverPicker = null; serverPickerSeq += 1; hide($('server-picker'),true);
    }
    actionIndex = -1;
    S.view = name;
    hide($('screen-login'), name !== 'login');
    hide($('screen-loading'), name !== 'loading');
    hide($('screen-home'), name !== 'home');
    hide($('screen-trend'), name !== 'trend');
    hide($('settings'), name !== 'settings');
    if (name === 'login' || name === 'loading' || name === 'home') {
      hide($('panel'), true); infobar(false); closeOpts();
    }
  }

  /* ---------- Anmeldung ---------- */
  var login = { idx: 0, items: [$('f-user'), $('f-pass'), $('btn-login'), $('btn-remember'), $('btn-nas')] };
  /* Vom Nutzer ausdrücklich gewünschte Speicherung einmalig aktivieren.
     Eine spätere Änderung über den Schalter bleibt danach erhalten. */
  if (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.rememberIptv === true && store.get('rememberConsentVersion', 0) < 1) {
    store.set('remember', true);
    store.set('rememberConsentVersion', 1);
  }
  var rememberLogin = store.get('remember', false) === true;
  var fastLive = store.get('fastLive', true) !== false;

  var serverPicker = null, serverPickerSeq = 0, cancelAutoLogin = null;
  var automaticServerMode = APP_CONFIG.autoServerSelection === true;
  function serverChoiceEnabled() { return !!APP_CONFIG.discoveryUrl; }
  function automaticOrigins() {
    var rows = APP_CONFIG.automaticServerOrigins;
    return Array.isArray(rows) ? rows.map(function(url){return String(url).replace(/\/+$/, '');}) : [];
  }
  function automaticAvailable() {
    return serverChoiceEnabled() && automaticOrigins().length > 0 && typeof Api.loginAutomatic === 'function';
  }
  function automaticBindingMatches(c) {
    return c.serverMode === 'auto' && c.discoveryUrl === APP_CONFIG.discoveryUrl &&
      Array.isArray(c.serverOrigins) && JSON.stringify(c.serverOrigins) === JSON.stringify(automaticOrigins());
  }
  function selectedServerUrl() { return typeof Api.serverUrl === 'function' ? Api.serverUrl() : String(APP_CONFIG.server || '').replace(/\/+$/, ''); }
  function updateServerLabel() {
    $('login-server').textContent = automaticServerMode && automaticAvailable() ? 'Automatische Auswahl: erster gültiger Server aus der Anbieter-Liste' : 'Verbindet mit ' + Api.server();
    $('btn-server').textContent = automaticServerMode && automaticAvailable() ? 'Server: Automatisch · Ändern' : 'Server: ' + Api.server() + ' · Ändern';
  }
  function drawServerPicker() {
    if (!serverPicker) { return; }
    var html = '';
    var first = Math.max(0,serverPicker.idx-4), last = Math.min(serverPicker.rows.length,first+6);
    for (var i = first; i < last; i++) {
      var row = serverPicker.rows[i];
      html += '<button type="button" class="server-option' + (i === serverPicker.idx ? ' is-focus' : '') + '" data-server-index="'+i+'">' + (row.auto ? 'Automatisch · ersten gültigen Server verwenden' : esc(row.url) + (row.original ? ' · Bisheriger Server' : '')) + '</button>';
    }
    $('server-options').innerHTML = html;
  }
  function openServerPicker() {
    if (S.view !== 'login' || !serverChoiceEnabled() || typeof Api.loadServers !== 'function') { return; }
    if (S.editing) { endEdit(false); }
    var sequence = ++serverPickerSeq;
    var original = String(APP_CONFIG.server).replace(/\/+$/, '');
    serverPicker = {idx:0,rows:[{url:original,original:true}]};
    if (automaticAvailable()) { serverPicker.rows.unshift({auto:true}); }
    hide($('server-picker'),false); drawServerPicker();
    $('server-status').textContent = 'Serverliste wird geladen …';
    Api.loadServers(function(err, rows) {
      if (!serverPicker || sequence !== serverPickerSeq || S.view !== 'login') { return; }
      if (err) { $('server-status').textContent = 'Serverliste nicht erreichbar. Der bisherige Server bleibt verfügbar.'; return; }
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].url !== original) { serverPicker.rows.push(rows[i]); }
      }
      $('server-status').textContent = rows.length ? 'Wähle den Server, für den dein Zugang gilt.' : 'Keine kompatiblen Server gefunden.';
      drawServerPicker();
    });
  }
  function closeServerPicker() {
    serverPicker = null; serverPickerSeq += 1; hide($('server-picker'),true); loginFocus(-1);
  }
  function chooseServer() {
    var row = serverPicker && serverPicker.rows[serverPicker.idx];
    if (!row || (!row.auto && !Api.setServer(row.url))) { $('server-status').textContent = 'Dieser Server ist nicht mehr in der aktuellen Liste. Bitte erneut öffnen.'; return; }
    automaticServerMode = !!row.auto;
    closeServerPicker(); updateServerLabel(); loginError(row.auto ? 'Automatische Serverwahl aktiviert. Drücke IPTV verbinden.' : 'Server ausgewählt. Prüfe die Adresse und drücke IPTV verbinden.'); loginFocus(0);
  }
  function serverPickerKey(k) {
    if (k === KEY.BACK || k === KEY.ESC || k === KEY.BACKSPACE) { closeServerPicker(); }
    else if (k === KEY.UP) { serverPicker.idx = Math.max(0,serverPicker.idx-1); drawServerPicker(); }
    else if (k === KEY.DOWN) { serverPicker.idx = Math.min(serverPicker.rows.length-1,serverPicker.idx+1); drawServerPicker(); }
    else if (k === KEY.ENTER) { chooseServer(); }
  }
  function changeProvider() {
    if (!serverChoiceEnabled()) { return; }
    var old = S.user ? {u:S.user.name,p:S.user.pass} : store.get('creds',null);
    resetSession(); sessionToken += 1;
    S.iptv = false; S.user = null; Jf.reset();
    S.lib = {state:'idle',err:'',series:[],movies:[],show:null,eps:[]}; S.xt = newXt();
    Api.setCreds('','');
    $('in-user').value = old && typeof old.u === 'string' ? old.u : '';
    $('in-pass').value = old && typeof old.p === 'string' ? old.p : '';
    showScreen('login'); updateServerLabel(); loginError('Server auswählen und anschließend IPTV verbinden.');
    openServerPicker();
  }
  $('btn-server').addEventListener('click',openServerPicker);

  function loginFocus(i) {
    login.idx = i;
    for (var j = 0; j < login.items.length; j++) { cls(login.items[j], 'is-focus', j === i); }
    cls($('btn-server'),'is-focus',i === -1);
  }
  function loginError(t) { $('login-error').textContent = t || ''; }

  function editInput(inp) { S.editing = inp; inp.focus(); }
  function endEdit(next) {
    var inp = S.editing;
    S.editing = null;
    if (inp) { inp.blur(); }
    if (next && S.view === 'login') {
      if (login.idx === 1) { loginFocus(2); doLogin(); } else { loginFocus(login.idx + 1); }
    }
  }

  ['in-user', 'in-pass'].forEach(function (id, i) {
    var inp = $(id);
    inp.addEventListener('focus', function () { S.editing = inp; loginFocus(i); });
    inp.addEventListener('blur', function () { if (S.editing === inp) { S.editing = null; } });
  });
  $('btn-login').addEventListener('click', function () { doLogin(); });
  $('btn-nas').addEventListener('click', enterNas);
  $('btn-remember').addEventListener('click', toggleRemember);

  function toggleRemember() {
    rememberLogin = !rememberLogin; store.set('remember', rememberLogin);
    if (!rememberLogin) { store.del('creds'); }
    $('btn-remember').textContent = 'Zugang merken: ' + (rememberLogin ? 'Ein' : 'Aus');
    $('btn-remember').setAttribute('aria-pressed', rememberLogin ? 'true' : 'false');
  }

  function loginKey(k) {
    if (k === KEY.UP) { loginFocus(Math.max(serverChoiceEnabled() ? -1 : 0, login.idx - 1)); }
    else if (k === KEY.DOWN) { loginFocus(Math.min(Jf.enabled() ? 4 : 3, login.idx + 1)); }
    else if (k === KEY.ENTER) {
      if (login.idx === -1) { openServerPicker(); }
      else if (login.idx === 2) { doLogin(); }
      else if (login.idx === 3) { toggleRemember(); }
      else if (login.idx === 4) { enterNas(); }
      else { editInput(login.items[login.idx].querySelector('input')); }
    }
    else if (k === KEY.BACK) { exitApp(); }
  }

  function errText(err) {
    err = String(err || '');
    if (err === 'auto-unavailable') { return 'Keiner der Anbieter-Server konnte dich anmelden. Prüfe Zugang und Verbindung oder wähle einen Server manuell.'; }
    if (err === 'auto-config' || err === 'auto-no-servers') { return 'Keine freigegebenen Anbieter-Server verfügbar. Wähle einen Server manuell.'; }
    if (err.indexOf('discovery-') === 0) { return 'Die Anbieter-Serverliste konnte nicht geladen werden. Erneut versuchen oder einen Server manuell wählen.'; }
    if (err === 'auth') { return 'Benutzername oder Passwort ist falsch.'; }
    if (err === 'status:Expired') { return 'Dein Zugang ist abgelaufen.'; }
    if (err === 'status:Banned' || err === 'status:Disabled') { return 'Dein Zugang ist gesperrt.'; }
    if (err.indexOf('status:') === 0) { return 'Dein Zugang ist nicht aktiv (' + err.slice(7) + ').'; }
    if (err === 'network') { return 'Server nicht erreichbar. Prüf die Internetverbindung und die Server-Adresse.'; }
    if (err === 'timeout') { return 'Der Server antwortet nicht. Versuch es gleich noch einmal.'; }
    if (err === 'parse') { return 'Der Server hat eine unerwartete Antwort geschickt.'; }
    if (err.indexOf('http') === 0) { return 'Der Server meldet einen Fehler (' + err.slice(4) + ').'; }
    return 'Anmeldung fehlgeschlagen.';
  }

  function doLogin() {
    var u = $('in-user').value.replace(/^\s+|\s+$/g, ''), p = $('in-pass').value;
    if (!u || !p) { return loginError('Gib Benutzername und Passwort ein.'); }
    loginError('');
    startSession(u, p);
  }

  function setLoading(t) { $('loading-text').textContent = t; }

  function stopPlayback() {
    liveAttempt += 1;
    releaseLivePreview();
    clearTimeout(zapTimer); clearTimeout(retry.timer);
    subOff();
    Player.stop();
    setBuffering(false);
  }

  function resetSession() {
    if (cancelAutoLogin) { cancelAutoLogin(); cancelAutoLogin = null; }
    showReq += 1; xtReq += 1;
    if (S.vod) { stopVod(false); }
    stopPlayback();
    closeOpts();
    clearTimeout(numTimer); clearTimeout(infoTimer);
    numBuf = '';
    hide($('numinput'), true); infobar(false);
    S.playing = null; S.playList = []; S.playIdx = -1;
    updatePreview();
  }

  function sessionFailed(u, p, err) {
    S.iptv = false;
    $('in-user').value = u; $('in-pass').value = p;
    showScreen('login'); loginFocus(2);
    loginError(errText(err));
  }

  function isNetErr(err) { return err === 'network' || err === 'timeout'; }

  var sessionToken = 0;

  /* tries: automatische Wiederholungen bei Netzwerkfehlern (z. B. WLAN beim TV-Start noch nicht bereit) */
  function startSession(u, p, tries) {
    resetSession();
    Jf.reset();
    S.lib = { state: 'idle', err: '', series: [], movies: [], show: null, eps: [] };
    S.xt = newXt();
    Api.setCreds(u, p);
    showScreen('loading');
    setLoading('Anmeldung läuft');
    var mySession = ++sessionToken;
    function stale() { return mySession !== sessionToken || S.view !== 'loading'; }
    function retryOr(err) {
      if (tries > 0 && isNetErr(err)) {
        setLoading('Warte auf Verbindung zum Server');
        setTimeout(function () { if (!stale()) { startSession(u, p, tries - 1); } }, 4000);
        return;
      }
      sessionFailed(u, p, err);
    }
    var useAutomatic = automaticServerMode && automaticAvailable();
    function loggedIn(err, info) {
      cancelAutoLogin = null;
      if (stale()) { return; }
      if (err) { return useAutomatic ? sessionFailed(u,p,err) : retryOr(err); }
      S.iptv = true;
      S.user = { name: u, pass: p, info: info };
      if (rememberLogin) {
        var remembered = {u:u,p:p,server:selectedServerUrl(),serverMode:useAutomatic ? 'auto' : 'manual'};
        if (useAutomatic) { remembered.discoveryUrl = APP_CONFIG.discoveryUrl; remembered.serverOrigins = automaticOrigins(); }
        store.set('creds',remembered);
      }
      else { store.del('creds'); }
      setLoading('Senderliste wird geladen');
      loadChannels(function (err2) {
        if (stale()) { return; }
        if (err2) { return retryOr(err2); }
        enterMain();
      });
    }
    if (useAutomatic) {
      var finished = false;
      var cancel = Api.loginAutomatic(function(err,info){finished = true; loggedIn(err,info);},function(progress){
        if (!stale()) { setLoading('Prüfe Server ' + progress.index + ' von ' + progress.total + ': ' + progress.server); }
      });
      cancelAutoLogin = finished ? null : cancel;
    } else { Api.login(loggedIn); }
  }

  var channelReq = 0;
  function loadChannels(cb) {
    var session = sessionToken, request = ++channelReq;
    Api.categories(function (err, cats) {
      if (session !== sessionToken || request !== channelReq) { return; }
      if (err) { return cb(err); }
      Api.streams(function (err2, streams) {
        if (session !== sessionToken || request !== channelReq) { return; }
        if (err2) { return cb(err2); }
        var currentId = curGroup() && curGroup().id;
        buildData(cats instanceof Array ? cats : [], streams instanceof Array ? streams : []);
        var currentIndex = groupIndex(currentId);
        S.catIdx = currentIndex >= 0 ? currentIndex : allIndex();
        cb(null);
      });
    });
  }

  function buildData(cats, streams) {
    var map = {}, groups = [], list = [], i;
    for (i = 0; i < cats.length; i++) {
      if (!cats[i]) { continue; }
      var g = { id: String(cats[i].category_id), name: cats[i].category_name || 'Ohne Namen', items: [] };
      map[g.id] = g; groups.push(g);
    }
    var other = { id: 'other', name: 'Sonstige', items: [] };
    S.byId = {}; S.byNum = {};
    for (i = 0; i < streams.length; i++) {
      var s = streams[i];
      if (!s) { continue; }
      var catId = s.category_id !== null && s.category_id !== undefined ? s.category_id :
        (s.category_ids && s.category_ids.length ? s.category_ids[0] : '');
      var ch = {
        id: String(s.stream_id),
        num: parseInt(s.num, 10) || (i + 1),
        name: s.name || ('Sender ' + (i + 1)),
        logo: s.stream_icon || '',
        cat: String(catId)
      };
      list.push(ch);
      S.byId[ch.id] = ch;
      if (!S.byNum[ch.num]) { S.byNum[ch.num] = ch; }
      (map[ch.cat] || other).items.push(ch);
    }
    list.sort(function (a, b) { return a.num - b.num; });
    S.all = list;
    /* oben: Filme/Serien von blackstarr, dann vom eigenen NAS, darunter Live-TV */
    S.groups = S.iptv ? [
      { id: 'xmov', name: 'Filme', src: 'IPTV', items: null },
      { id: 'xser', name: 'Serien', src: 'IPTV', items: null }
    ] : [];
    if (Jf.enabled()) {
      S.groups.push({ id: 'mov', name: 'Filme', src: librarySource(), items: null }, { id: 'lib', name: 'Serien', src: librarySource(), items: null });
    }
    if (S.iptv) { S.groups.unshift({ id: 'all', name: 'Live-TV', items: list }, { id: 'fav', name: 'Favoriten', items: null }); }
    for (i = 0; i < groups.length; i++) { if (groups[i].items.length) { S.groups.push(groups[i]); } }
    if (other.items.length) { S.groups.push(other); }
  }

  function groupIndex(id) {
    for (var i = 0; i < S.groups.length; i++) { if (S.groups[i].id === id) { return i; } }
    return -1;
  }
  function allIndex() { var i = groupIndex('all'); return i < 0 ? 0 : i; }

  /* ---------- Hauptansicht ---------- */
  function enterMain() {
    showHome();
    if (Jf.enabled()) { ensureLib(); }
  }

  var homeIdx = 0;
  function librarySource() {
    return (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.jellyfin && APP_CONFIG.jellyfin.label) || 'Jellyfin';
  }

  function homeTiles() {
    return [
      { id: 'all', title: 'Live-TV', text: 'Deine Sender. Jetzt live.', source: 'LIVE', available: S.iptv },
      { id: 'xmov', title: 'Filme', text: 'Film auswählen und zurücklehnen.', source: 'IPTV', available: S.iptv },
      { id: 'xser', title: 'Serien', text: 'Zeit für die nächste Folge.', source: 'IPTV', available: S.iptv },
      { id: 'mov', title: 'Filme (' + librarySource() + ')', text: 'Deine persönliche Filmsammlung.', source: 'JELLYFIN', available: Jf.enabled() },
      { id: 'trend', title: 'Trend', text: 'Beliebte Filme und Serien.', source: 'STREAMING', available: true },
      { id: 'lib', title: 'Serien (' + librarySource() + ')', text: 'Deine Serien. Bei dir zu Hause.', source: 'JELLYFIN', available: Jf.enabled() }
    ];
  }

  function drawHome() {
    var tiles = homeTiles(), top = '', bottom = '';
    for (var i = 0; i < tiles.length; i++) {
      var t = tiles[i];
      var html = '<button type="button" class="home-tile' + (i === homeIdx ? ' is-focus' : '') +
        (!t.available ? ' is-unavailable' : '') + '" data-home="' + t.id + '" aria-disabled="' + (!t.available ? 'true' : 'false') + '">' +
        '<span class="home-source">' + t.source + '</span><span class="home-number">0' + (i + 1) + '</span>' +
        '<span class="home-title">' + t.title + '</span><span class="home-description">' +
        (t.available ? t.text : i < 3 ? 'IPTV-Anmeldung erforderlich' : 'Jellyfin noch nicht eingerichtet') + '</span></button>';
      if (i < 3) { top += html; } else { bottom += html; }
    }
    $('home-primary').innerHTML = top;
    $('home-nas').innerHTML = bottom;
    $('home-clock').textContent = hhmm(now());
    drawActions();
  }

  function showHome() {
    if (S.vod) { stopVod(false); }
    stopPlayback(); closeOpts();
    showReq += 1; xtReq += 1;
    S.playing = null; S.panel = false;
    clearTimeout(numTimer); numBuf = ''; hide($('numinput'), true);
    showScreen('home'); drawHome();
  }

  function openHomeTile(id) {
    var tiles = homeTiles(), tile = null;
    for (var i = 0; i < tiles.length; i++) { if (tiles[i].id === id) { tile = tiles[i]; homeIdx = i; break; } }
    if (!tile || !tile.available) { return toast(tile && id !== 'mov' && id !== 'lib' ? 'Bitte zuerst bei IPTV anmelden.' : 'Bitte zuerst Jellyfin in der Konfiguration einrichten.'); }
    if (id === 'trend') { return openTrend(); }
    var gi = groupIndex(id);
    if (gi < 0) { return; }
    showScreen('main');
    resetGuideTime();
    openPanel();
    selectGroup(gi);
    setZone('side');
  }

  function homeKey(k) {
    if (k === KEY.YELLOW) { openSearch(); return; }
    if (actionKey(k)) { return; }
    if (k === KEY.LEFT) { if (homeIdx !== 0 && homeIdx !== 3) { homeIdx -= 1; } }
    else if (k === KEY.RIGHT) { if (homeIdx !== 2 && homeIdx !== 5) { homeIdx += 1; } }
    else if (k === KEY.DOWN) { if (homeIdx < 3) { homeIdx += 3; } else { return enterActions(); } }
    else if (k === KEY.UP) { if (homeIdx >= 3) { homeIdx -= 3; } else { return enterActions(); } }
    else if (k === KEY.ENTER) { return openHomeTile(homeTiles()[homeIdx].id); }
    else if (k === KEY.BLUE) { return openSettings(); }
    else if (k === KEY.BACK) { return exitApp(); }
    drawHome();
  }

  var trend = { type: 'movie', row: -1, col: 0, menu: 0, rows: [], title: null, closing: false, request: 0, status: null };

  function openTrend() {
    trend.title = null;
    trend.row = -1;
    trend.menu = trend.type === 'movie' ? 0 : 1;
    showScreen('trend');
    hide($('trend-detail'), true);
    ensureLib();
    drawTrend();
    trendRequest('/charts', null, function (data) {
      if (!data || !Array.isArray(data.rows)) { return; }
      window.FEMAS_TRENDS = data;
      if (S.view === 'trend' && trend.row < 0 && !trend.title) { drawTrend(); }
    });
  }

  function trendRequest(path, body, done) {
    var cfg = APP_CONFIG.trend;
    if (!cfg || !cfg.server || !cfg.key) { done(null); return; }
    var xhr = new XMLHttpRequest(), completed = false;
    function finish(result) { if (!completed) { completed = true; done(result); } }
    try {
      xhr.open(body ? 'POST' : 'GET', cfg.server + path, true);
      xhr.timeout = 35000;
      xhr.setRequestHeader('X-Femas-Key', cfg.key);
      if (body) { xhr.setRequestHeader('Content-Type', 'application/json'); }
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) { return; }
        var data;
        try { data = JSON.parse(xhr.responseText); } catch (e) { data = null; }
        finish(data);
      };
      xhr.onerror = xhr.ontimeout = function () { finish(null); };
      xhr.send(body ? JSON.stringify(body) : null);
    } catch (e) { finish(null); }
  }

  function drawTrend() {
    var data = typeof FEMAS_TRENDS === 'undefined' ? null : FEMAS_TRENDS;
    $('trend-heading').textContent = trend.type === 'movie' ? 'Top 10 Filme' : 'Top 10 Serien';
    $('trend-source').textContent = data ? 'Stand · ' + data.source + ' · ' + data.date : 'Keine Trend-Daten verfügbar.';
    trend.rows = [];
    var html = '';
    if (data) {
      for (var i = 0; i < data.rows.length; i++) {
        var provider = data.rows[i], titles = [], cards = '';
        for (var j = 0; j < provider.items.length; j++) {
          var item = provider.items[j];
          if (item.kind !== trend.type) { continue; }
          var key = trend.rows.length + ':' + titles.length;
          titles.push(item);
          cards += '<button type="button" class="trend-card" data-trend-card="' + key + '">' +
            mediaImg(item.poster) + '<span class="trend-rank">' + (item.rank || titles.length) + '</span>' +
            '<span class="trend-name">' + esc(item.name) + '</span></button>';
        }
        if (!titles.length) { continue; }
        trend.rows.push(titles);
        html += '<section class="trend-row"><h2>' + esc(provider.provider) + (provider.ranked ? '' : ' · Beliebt') + '</h2><div class="trend-rail">' + cards + '</div></section>';
      }
    }
    $('trend-rows').innerHTML = html;
    focusTrend();
  }

  function focusTrend() {
    drawActions();
    if (actionIndex >= 0) { return; }
    var screen = $('screen-trend');
    if (!screen.querySelector) { return; }
    var old = screen.querySelector('.is-focus');
    if (old) { cls(old, 'is-focus', false); }
    var target;
    if (trend.title) { target = $(trend.closing ? 'trend-close' : 'trend-play'); }
    else if (trend.row >= 0) { target = screen.querySelector('[data-trend-card="' + trend.row + ':' + trend.col + '"]'); }
    else { target = screen.querySelector('[data-trend-type="' + (trend.menu === 0 ? 'movie' : 'tv') + '"]'); }
    if (target) { cls(target, 'is-focus', true); target.focus(); }
  }

  function findTrendMatch(item) {
    var list = item.kind === 'movie' ? S.lib.movies : S.lib.series;
    for (var i = 0; i < list.length; i++) {
      var entry = list[i], status = trend.status;
      if (entry.tmdbId && entry.tmdbId === item.id) { return entry; }
      if (status && ((status.imdbId && status.imdbId === entry.imdbId) ||
          (status.tmdbId && String(status.tmdbId) === entry.tmdbId) ||
          (item.kind === 'tv' && status.tvdbId && String(status.tvdbId) === entry.tvdbId))) { return entry; }
    }
    return null;
  }

  function trendCanDownload() {
    return trend.status && trend.status.status === 'ready' && S.lib.state === 'ready' && !findTrendMatch(trend.title);
  }

  function trendActionAvailable() {
    return trend.title && (findTrendMatch(trend.title) || trendCanDownload());
  }

  function drawTrendDetail() {
    var item = trend.title, match = findTrendMatch(item), status = trend.status && trend.status.status;
    var backend = item.kind === 'movie' ? 'Radarr' : 'Sonarr';
    $('trend-title').textContent = item.name;
    var text;
    if (match) { text = 'In Jellyfin vorhanden'; }
    else if (status === 'requested' || status === 'existing') { text = 'Bereits bei ' + backend + ' angefordert'; }
    else if (status === 'submitting') { text = 'Anfrage wird gesendet …'; }
    else if (S.lib.state === 'loading' || status === 'loading') { text = 'Verfügbarkeit wird geprüft …'; }
    else if (S.lib.state !== 'ready') { text = 'Jellyfin-Katalog konnte nicht geprüft werden.'; }
    else if (status === 'ready') { text = 'Fehlt in Jellyfin · Suche über ' + backend; }
    else if (status === 'no-match') { text = backend + ' findet keinen eindeutigen Treffer.'; }
    else { text = backend + ' ist gerade nicht erreichbar.'; }
    $('trend-availability').textContent = text;
    $('trend-play').textContent = match ? 'In Jellyfin öffnen' : 'Herunterladen';
    hide($('trend-play'), !trendActionAvailable());
    if (!trendActionAvailable()) { trend.closing = true; }
    hide($('trend-detail'), false);
    focusTrend();
  }

  function runTrendAction() {
    if (findTrendMatch(trend.title)) { openTrendMatch(); return; }
    if (!trendCanDownload()) { return; }
    var request = ++trend.request, item = trend.title;
    trend.status = { status: 'submitting' };
    drawTrendDetail();
    trendRequest('/request', { id: item.id }, function (data) {
      if (request !== trend.request || S.view !== 'trend' || !trend.title) { return; }
      trend.status = data || { status: 'error' };
      drawTrendDetail();
    });
  }

  function selectTrendType(type) {
    actionIndex = -1;
    trend.type = type;
    trend.row = -1;
    trend.menu = type === 'movie' ? 0 : 1;
    drawTrend();
  }

  function chooseTrendCard(row, col) {
    actionIndex = -1;
    var items = trend.rows[row];
    if (!items || !items[col]) { return; }
    trend.row = row;
    trend.col = col;
    trend.title = items[col];
    trend.closing = false;
    trend.status = { status: 'loading' };
    var request = ++trend.request;
    drawTrendDetail();
    trendRequest('/status?id=' + encodeURIComponent(trend.title.id), null, function (data) {
      if (request !== trend.request || S.view !== 'trend' || !trend.title) { return; }
      trend.status = data || { status: 'error' };
      if (trendActionAvailable()) { trend.closing = false; }
      drawTrendDetail();
    });
  }

  function closeTrendDetail() {
    trend.request += 1;
    trend.title = null;
    hide($('trend-detail'), true);
    focusTrend();
  }

  function openTrendMatch() {
    var match = trend.title && findTrendMatch(trend.title);
    if (!match) { return; }
    openHomeTile(match.kind === 'movie' ? 'mov' : 'lib');
    selectGroup(S.catIdx, match.id);
    if (match.kind === 'series') { openShow(match); } else { setZone('detail'); }
  }

  function trendKey(k) {
    if (trend.title) {
      if (k === KEY.BACK) { return closeTrendDetail(); }
      if (k === KEY.ENTER) { return trend.closing ? closeTrendDetail() : runTrendAction(); }
      if (trendActionAvailable() && (k === KEY.UP || k === KEY.DOWN)) {
        trend.closing = k === KEY.DOWN; focusTrend();
      }
      return;
    }
    if (actionKey(k)) { return; }
    if (k === KEY.UP && trend.row < 0 && trend.menu === 0) { return enterActions(); }
    if (k === KEY.DOWN && (trend.row < 0 ? trend.menu === 1 : trend.row === trend.rows.length - 1)) { return enterActions(); }
    if (k === KEY.BACK) { return showHome(); }
    if (trend.row < 0) {
      if (k === KEY.UP) { trend.menu = Math.max(0, trend.menu - 1); }
      if (k === KEY.DOWN) { trend.menu = Math.min(1, trend.menu + 1); }
      if (k === KEY.RIGHT && trend.rows.length) { trend.row = 0; trend.col = 0; }
      if (k === KEY.ENTER) {
        return selectTrendType(trend.menu === 0 ? 'movie' : 'tv');
      }
    } else {
      if (k === KEY.LEFT) {
        if (trend.col > 0) { trend.col -= 1; } else { trend.row = -1; }
      }
      if (k === KEY.RIGHT) { trend.col = Math.min(trend.rows[trend.row].length - 1, trend.col + 1); }
      if (k === KEY.UP || k === KEY.DOWN) {
        trend.row = Math.max(0, Math.min(trend.rows.length - 1, trend.row + (k === KEY.UP ? -1 : 1)));
        trend.col = Math.min(trend.col, trend.rows[trend.row].length - 1);
      }
      if (k === KEY.ENTER) { return chooseTrendCard(trend.row, trend.col); }
    }
    focusTrend();
  }

  function enterNas() {
    if (!Jf.enabled()) { return; }
    resetSession(); sessionToken += 1;
    Jf.reset();
    S.lib = { state: 'idle', err: '', series: [], movies: [], show: null, eps: [] };
    S.xt = newXt();
    S.iptv = false;
    S.user = null;
    buildData([], []);
    enterMain();
  }

  /* keepShow: in der Mediathek die geöffnete Serie beibehalten */
  function selectGroup(gi, focusId, keepShow) {
    showReq += 1;
    S.catIdx = gi;
    var g = S.groups[gi];
    if (isLibGroup(g)) { clearTimeout(numTimer); numBuf = ''; hide($('numinput'), true); }
    S.mediaLoading = false; S.mediaError = '';
    syncSidebar();
    if (isXtGroup(g)) {
      if (!keepShow) { S.xt.path = []; xtReq += 1; }
      ensureXt(g.id);
    } else if (isLibGroup(g)) {
      if (!keepShow || g.id === 'mov') { S.lib.show = null; }
      ensureLib();
    }
    S.list = groupItems(g);
    var idx = 0;
    if (focusId) {
      for (var i = 0; i < S.list.length; i++) { if (S.list[i].id === focusId) { idx = i; break; } }
    }
    showBody();
    if (isLibGroup(g)) {
      if (openedShow() && S.list.length) { setEpisodes(S.list, focusId); } else { libView.set(S.list, idx); }
    } else {
      S.g.idx = Math.max(0, Math.min(idx, S.list.length - 1));
      S.g.top = 0;
      drawGuide();
    }
    drawHead();
    drawInfo();
    if (inXt() && !keepShow && S.xt[g.id].state === 'ready' && S.xt[g.id].cats.length) {
      var b = S.xt[g.id], cat = b.cats[0];
      for (var ci = 0; ci < b.cats.length; ci++) { if (b.cats[ci].id === b.activeCatId) { cat = b.cats[ci]; break; } }
      selectMediaCategory(cat, false);
    }
  }

  function goBack() {
    if (S.vod) { return stopVod(true); }
    if (inXt() && S.xt.path.length) { return xtBack(); }
    if (S.lib.show && !inXt()) { return closeShow(); }
    showHome();
  }

  function showBody() {
    var lib = inLib();
    cls($('panel'), 'is-library', lib);
    cls($('panel'), 'has-show', lib && !!openedShow());
    if (lib && S.playing) { stopPlayback(); S.playing = null; }
    hide($('g-times'), lib); hide($('g-rows'), lib); hide($('g-now'), lib);
    hide($('g-list'), !lib);
  }

  function drawHead() {
    var g = curGroup();
    var t = g ? g.name : '';
    if (isXtGroup(g)) {
      t = g.name + ' · IPTV';
      for (var i = 0; i < S.xt.path.length; i++) { t += ' › ' + S.xt.path[i].node.name; }
    } else if (isLibGroup(g)) {
      t = g.name + ' · ' + librarySource() + (S.lib.show ? ' › ' + S.lib.show.name : '');
    }
    if (inLib() && !inXt() && !S.lib.show) {
      var categories = nasCategories(g);
      for (var nc = 0; nc < categories.length; nc++) { if (categories[nc].id === S.nasFilter[g.id]) { t += ' · ' + categories[nc].name; break; } }
    }
    $('g-group').textContent = t;
  }

  function setZone(z) {
    actionIndex = -1;
    if (z === 'list') { seasonFocus = false; }
    S.zone = z;
    cls($('panel'), 'is-detail', inLib() && z === 'detail');
    hide($('sidebar'), false);
    catsView.active = z === 'side';
    libView.active = z === 'list';
    catsView.draw();
    if (inLib()) { libView.draw(); } else { drawGuide(); }
    if (z === 'detail') { S.detailIdx = 0; }
    drawInfo();
    updateHints();
  }

  function openPanel() {
    S.panel = true;
    hide($('panel'), false);
    infobar(false);
    hideSubs();
    Player.setView(PREVIEW);
    cls($('buffering'), 'in-preview', true);
    updatePreview();
  }

  function closePanel() {
    if (!S.playing) { return; }
    S.panel = false;
    hide($('panel'), true);
    Player.setView(null);
    cls($('buffering'), 'in-preview', false);
    showInfobar();
  }

  function openPanelAtPlaying() {
    openPanel();
    resetGuideTime();
    if (S.playing) {
      var gi = groupIndex(S.playCat);
      if (gi < 0 || isLibGroup(S.groups[gi])) { gi = allIndex(); }
      selectGroup(gi, S.playing.id);
    }
    setZone(inLib() ? 'list' : 'grid');
  }

  function updatePreview() {
    var live = !!S.playing && !!S.liveReady;
    cls($('g-preview'), 'is-live', live);
    hide($('g-preview-empty'), live);
    if (S.playing && !live) { $('g-preview-empty').innerHTML = 'Sender wird geladen …<br><span>Die Wiedergabe startet automatisch</span>'; }
  }

  var actionIndex = -1;
  var actionLabels = {back:['←','Zurück'], play:['▶','Abspielen'], open:['▶','Öffnen'], details:['ⓘ','Details'], search:['⌕','Suchen'], refresh:['↻','Aktualisieren'], settings:['⚙','Einstellungen']};

  function actionIds() {
    var ids = ['back'];
    if (S.view === 'main' && S.panel && S.list.length) {
      var item = inLib() && libView.current();
      ids.push(item && item.kind !== 'movie' && item.kind !== 'ep' ? 'open' : 'play');
      if (item) { ids.push('details'); }
    }
    return ids.concat(['search','refresh','settings']);
  }

  function drawActions() {
    var home = S.view === 'home', charts = S.view === 'trend';
    if (!home && !charts && S.view !== 'main') { return; }
    var ids = actionIds();
    actionIndex = Math.min(actionIndex, ids.length - 1);
    var bar = $(home ? 'home-actions' : charts ? 'trend-actions' : 'panel-hints');
    cls($(home ? 'screen-home' : charts ? 'screen-trend' : 'panel'), 'actions-focused', actionIndex >= 0);
    bar.innerHTML = ids.map(function (id, i) {
      var label = actionLabels[id];
      return '<button type="button" id="' + (charts ? 'trend-' : home ? 'btn-home-' : 'btn-') + id +
        '" data-action="' + id + '" class="' + (i === actionIndex ? 'is-focus' : '') + '"><b aria-hidden="true">' +
        label[0] + '</b>' + label[1] + '</button>';
    }).join('');
    if (actionIndex >= 0 && bar.children && bar.children[actionIndex]) { bar.children[actionIndex].focus(); }
  }

  function updateHints() { drawActions(); }
  function enterActions() { actionIndex = 0; drawActions(); }

  function actionKey(k) {
    if (actionIndex < 0) { return false; }
    var ids = actionIds();
    if (k === KEY.LEFT) { actionIndex = Math.max(0, actionIndex - 1); }
    else if (k === KEY.RIGHT) { actionIndex = Math.min(ids.length - 1, actionIndex + 1); }
    else if (k === KEY.ENTER) { runAction(ids[actionIndex]); return true; }
    else if (k === KEY.UP || k === KEY.DOWN || k === KEY.BACK) { actionIndex = -1; }
    drawActions();
    return true;
  }

  function runAction(id) {
    actionIndex = -1; drawActions();
    if (id === 'back') { return S.view === 'home' ? exitApp() : S.view === 'trend' ? showHome() : goBack(); }
    if (id === 'search') { return openSearch(); }
    if (id === 'refresh') { return S.view === 'trend' ? openTrend() : refreshContent(); }
    if (id === 'settings') { return openSettings(); }
    if (id === 'details') { return setZone('detail'); }
    if (id === 'play' || id === 'open') {
      if (inLib()) { activateItem(libView.current(), 0); } else { activateChannel(S.list[S.g.idx]); }
    }
  }

  /* ---------- Programmführer (Zeitleiste) ---------- */
  function earliest() { return floor30(now()); }
  function guideEnd() { return S.g.t0 + WIN_MIN * 60000; }
  function resetGuideTime() { S.g.t0 = earliest(); S.g.ft = now(); }
  function xOf(t) { return CH_W + Math.round((t - S.g.t0) / 60000 * PX_MIN); }

  function epgOf(ch) { var c = epgCache[ch.id]; return c ? c.d : null; }

  /* Sendung eines Senders zu einem Zeitpunkt – oder eine Lücke ohne Programminfo */
  function progAt(ch, t) {
    var items = epgOf(ch) || [], gapS = -Infinity, gapE = Infinity, i;
    for (i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.start <= t && it.end > t) { return it; }
      if (it.end <= t && it.end > gapS) { gapS = it.end; }
      if (it.start > t && it.start < gapE) { gapE = it.start; }
    }
    return {
      none: true, loading: !epgOf(ch),
      start: gapS === -Infinity ? Math.min(earliest(), t) : gapS,
      end: gapE === Infinity ? Infinity : gapE
    };
  }

  function segments(ch) {
    var t0 = S.g.t0, t1 = guideEnd(), items = epgOf(ch), out = [], cur = t0, i;
    if (items) {
      for (i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.end <= t0 || it.start >= t1) { continue; }
        if (it.start > cur + 60000) { out.push({ none: true, start: cur, end: it.start }); }
        out.push(it);
        if (it.end > cur) { cur = it.end; }
      }
    }
    if (cur < t1) { out.push({ none: true, loading: !items, start: cur, end: Infinity }); }
    return out;
  }

  function drawGuide() {
    if (inLib()) { return; }
    var n = S.list.length, g = S.g, html = '', t = now();
    g.top = Math.max(0, Math.min(g.top, Math.max(0, n - ROWS)));
    if (g.idx < g.top) { g.top = g.idx; }
    if (g.idx >= g.top + ROWS) { g.top = g.idx - ROWS + 1; }
    if (!n) { html = '<p class="gi-empty" style="margin:40px 0 0 24px">' + (curGroup() && curGroup().id === 'fav' ? 'Noch keine Favoriten. Markiere Sender mit der roten Taste.' : 'Diese Kategorie ist leer.') + '</p>'; }
    for (var i = g.top; i < Math.min(n, g.top + ROWS); i++) {
      var ch = S.list[i], selected = i === g.idx, p = progAt(ch, t);
      html += '<div class="g-row' + (selected ? ' is-cur' : '') + (S.playing && S.playing.id === ch.id ? ' is-playing' : '') + '" style="top:' + ((i - g.top) * ROW_H) + 'px">' +
        '<div class="g-ch"><span class="num">' + ch.num + '</span><span class="logo">' + logoImg(ch, "this.style.display='none'") + '</span><span class="name">' + esc(ch.name) + '</span>' + (isFav(ch.id) ? '<span class="star">★</span>' : '') + '</div>' +
        '<div class="prog now-program' + (selected && S.zone === 'grid' ? ' is-focus' : '') + '"><span class="p-title">' + esc(p.none ? (p.loading ? 'Programminfo wird geladen …' : 'Keine Information zur laufenden Sendung') : p.title) + '</span>' +
        (p.none ? '' : '<span class="p-time">' + hhmm(p.start) + ' – ' + hhmm(p.end) + ' · noch ' + Math.max(1, Math.ceil((p.end - t) / 60000)) + ' Min.</span>') + '</div></div>';
    }
    $('g-rows').innerHTML = html;
    drawTimes(); requestVisibleEpg();
  }

  function drawTimes() {
    $('g-times').innerHTML = '<span class="t-day">Sender</span><span class="now-label">Jetzt läuft</span>';
    hide($('g-now'), true);
  }

  /* Programminfos nur für die sichtbaren Sender laden */
  var epgPending = {}, epgReqTimer = null, guideRedrawTimer = null;

  function requestVisibleEpg() {
    clearTimeout(epgReqTimer);
    epgReqTimer = setTimeout(function () {
      if (inLib()) { return; }
      for (var i = S.g.top; i < Math.min(S.list.length, S.g.top + ROWS); i++) {
        (function (ch) {
          if ((epgCache[ch.id] && now() - epgCache[ch.id].t < 300000) || epgPending[ch.id]) { return; }
          epgPending[ch.id] = true;
          getEpg(ch.id, function () { delete epgPending[ch.id]; scheduleGuideRedraw(); });
        })(S.list[i]);
      }
    }, 200);
  }

  function scheduleGuideRedraw() {
    clearTimeout(guideRedrawTimer);
    guideRedrawTimer = setTimeout(function () {
      if (S.view === 'main' && S.panel && !inLib()) { drawGuide(); drawInfo(); }
    }, 120);
  }

  function gMove(d) {
    var n = S.list.length;
    if (!n) { return; }
    var i = Math.max(0, Math.min(n - 1, S.g.idx + d));
    if (i === S.g.idx) { return; }
    S.g.idx = i;
    drawGuide(); drawInfo(); updateHints();
  }

  /* Links/Rechts: zur vorigen/nächsten Sendung; ganz links öffnet die Gruppenleiste */
  function gTime(dir) {
    if (dir < 0) { setZone('side'); }
    else if (S.playing) { openOpts(); }
  }

  /* ---------- Info-Bereich oben links ---------- */
  function drawInfo() {
    if (inLib()) { return libInfo(); }
    var el = $('g-info'), ch = S.list[S.g.idx];
    if (!ch) { el.innerHTML = '<p class="gi-empty">' + (curGroup() && curGroup().id === 'fav' ? 'Noch keine Favoriten.' : 'Diese Gruppe ist leer.') + '</p>'; return; }
    var p = progAt(ch, now()), t = now(), playing = S.playing && S.playing.id === ch.id;
    var head = '<p class="gi-chan">' + logoImg(ch, 'this.style.display=\'none\'') + ch.num + ' · ' + esc(ch.name) +
      (playing ? '<span class="live-tag">' + (S.liveReady ? 'Läuft in der Vorschau' : 'Wird geladen') + '</span>' : '') + '</p>';
    if (p.none) {
      el.innerHTML = head + '<h3 class="gi-title">' + (p.loading ? 'Programm wird geladen' : esc(ch.name)) + '</h3>' +
        (p.loading ? '' : '<p class="gi-time">Für diese Zeit gibt es keine Programminfo.</p>');
      return;
    }
    var time = dayName(p.start) + ', ' + hhmm(p.start) + ' – ' + hhmm(p.end);
    if (p.start <= t && p.end > t) {
      var pr = Math.max(0, Math.min(100, (t - p.start) / (p.end - p.start) * 100));
      time += ' · noch ' + Math.max(1, Math.round((p.end - t) / 60000)) + ' Min.' +
        '<span class="progress"><i style="width:' + pr.toFixed(1) + '%"></i></span>';
    } else if (p.start > t) {
      var mins = Math.round((p.start - t) / 60000);
      time += mins < 120 ? ' · in ' + mins + ' Min.' : '';
    }
    el.innerHTML = head + '<h3 class="gi-title">' + esc(p.title) + '</h3><p class="gi-time">' + time + '</p>' +
      (p.desc ? '<p class="gi-desc">' + esc(p.desc) + '</p>' : '');
  }

  function detailButtons(labels) {
    S.detailBtns = labels.length;
    if (S.detailIdx >= labels.length) { S.detailIdx = labels.length - 1; }
    var bh = '';
    for (var i = 0; i < labels.length; i++) {
      bh += '<span data-detail="' + i + '" class="btn' + (S.zone === 'detail' && S.detailIdx === i ? ' is-focus' : '') + '">' + esc(labels[i]) + '</span>';
    }
    return '<div class="gi-btns">' + bh + '</div>';
  }

  /* ---------- EPG ---------- */
  var epgCache = {}, epgCount = 0;

  function getEpg(id, cb) {
    var c = epgCache[id];
    if (c && now() - c.t < 300000) { return cb(c.d); }
    Api.shortEpg(id, function (err, d) {
      var items = [];
      var l = (!err && d && d.epg_listings instanceof Array) ? d.epg_listings : [];
      for (var i = 0; i < l.length; i++) {
        if (!l[i]) { continue; }
        var st = parseInt(l[i].start_timestamp, 10) * 1000, en = parseInt(l[i].stop_timestamp, 10) * 1000;
        if (!st || !en || en <= st) { continue; }
        items.push({ title: b64(l[i].title) || 'Ohne Titel', desc: b64(l[i].description), start: st, end: en });
      }
      items.sort(function (a, b) { return a.start - b.start; });
      if (++epgCount > 400) { epgCache = {}; epgCount = 0; }
      /* Fehler nur kurz merken, damit die Programminfo bald erneut versucht wird */
      epgCache[id] = { t: err ? now() - 270000 : now(), d: items };
      cb(items);
    });
  }

  function nowNext(items) {
    var t = now(), cur = null, next = null;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.end <= t) { continue; }
      if (!cur && it.start <= t) { cur = it; } else if (!next && it.start > t) { next = it; }
    }
    return { cur: cur, next: next };
  }

  function epgHtml(items) {
    var nn = nowNext(items);
    if (!nn.cur) { return '<p class="epg-none">Keine Information zur laufenden Sendung.</p>'; }
    var h = '';
    if (nn.cur) {
      var p = Math.max(0, Math.min(100, (now() - nn.cur.start) / (nn.cur.end - nn.cur.start) * 100));
      h += '<div class="epg-now"><p class="epg-label">Jetzt</p>' +
        '<p class="epg-title">' + esc(nn.cur.title) + '</p>' +
        '<div class="progress"><i style="width:' + p.toFixed(1) + '%"></i></div></div>';
    }
    return h;
  }

  /* ---------- Infoleiste im Vollbild ---------- */
  var infoTimer = null;

  function infobar(on) {
    hide($('infobar'), !on);
    cls($('subs'), 'is-up', on);
  }

  function showInfobar() {
    var c = S.playing;
    if (!c || S.panel) { return; }
    var el = $('infobar');
    el.innerHTML =
      '<div class="ib-num">' + c.num + '</div>' +
      '<div class="ib-logo">' + logoImg(c, 'this.style.display=\'none\'') + '</div>' +
      '<div class="ib-main"><p class="ib-name">' + esc(c.name) + (isFav(c.id) ? ' <span class="star">★</span>' : '') + '</p>' +
      '<div class="ib-epg" id="ib-epg"></div></div>' +
      '<div class="ib-clock">' + hhmm(now()) + '</div>' +
      '<div class="ib-hint">▶ Bild · Ton · Untertitel</div>';
    infobar(true);
    var id = c.id;
    getEpg(id, function (items) {
      if (S.playing && S.playing.id === id && $('ib-epg')) { $('ib-epg').innerHTML = epgHtml(items); }
    });
    clearTimeout(infoTimer);
    infoTimer = setTimeout(function () { infobar(false); }, 6000);
  }

  /* ---------- Live-Wiedergabe ---------- */
  var zapTimer = null;

  function setBuffering(on) { hide($('buffering'), !on); }

  function setPlaying(ch, list) {
    S.playing = ch;
    S.liveReady = false;
    S.playList = list;
    S.playIdx = list.indexOf(ch);
    store.set('lastCh', ch.id);
    store.set('lastCat', S.playCat);
  }

  /* Bei Abbruch oder Fehler bis zu 3-mal neu verbinden, erst dann einen Hinweis zeigen */
  var retry = { n: 0, timer: null, okAt: 0, format: null };
  var liveAttempt = 0, livePreviewToken = '', livePreviewPending = false;

  function releaseLivePreview(done) {
    var old = livePreviewToken;
    livePreviewToken = '';
    livePreviewPending = false;
    if (old) { trendRequest('/preview-stop', {token:old}, function () { if (done) { done(); } }); }
    else if (done) { done(); }
  }

  function startPlayback(isRetry) {
    clearTimeout(retry.timer);
    if (isRetry !== true) { retry.n = 0; retry.okAt = 0; retry.format = Player.isTv && S.panel ? 'm3u8' : S.fmt; }
    var ch = S.playing;
    if (!ch || document.hidden || S.vod) { return; }
    var failed = false, applied = false, attempt = ++liveAttempt, startedAt = now();
    function current() { return attempt === liveAttempt && S.playing === ch && !S.vod; }
    S.liveReady = false; updatePreview();
    subOff();
    function direct() {
      if (current()) { playLive(Api.streamUrl(ch.id, retry.format || S.fmt), false); }
    }
    function playLive(url, relay) {
      Player.play(url, {
        buffering: function(on) { if (current()) { setBuffering(on); } },
        playing: function () {
          if (!current()) { return; }
          if (relay) { trendRequest('/log', {event:'preview_playing', elapsed_ms:now() - startedAt}, function () {}); }
          S.liveReady = true; updatePreview();
          if (S.panel && !inLib()) { drawInfo(); }
          setBuffering(false); retry.okAt = now();
          if (!applied) { applied = true; applyAudioPref(); }
        },
        error: function () {
          if (failed || !current()) { return; }
          if (relay) {
            releaseLivePreview(direct);
            return;
          }
          failed = true;
          if (retry.okAt && now() - retry.okAt > 20000) { retry.n = 0; }
          retry.okAt = 0;
          if (retry.n < 3) {
            retry.n += 1;
            if (retry.n === 1) { retry.format = (retry.format || S.fmt) === 'ts' ? 'm3u8' : 'ts'; }
            setBuffering(true);
            retry.timer = setTimeout(function () {
              if (current() && !document.hidden) { startPlayback(true); }
            }, 800 * retry.n);
            return;
          }
          Player.stop();
          setBuffering(false);
          S.playing = null; updatePreview();
          if (S.panel && !inLib()) { drawInfo(); }
          $('g-preview-empty').innerHTML = 'Sender nicht erreichbar<br><span>Anderen Sender wählen oder OK zum erneuten Versuch</span>';
          toast(ch.name + ' lässt sich gerade weder mit TS noch HLS abspielen.');
        }
      }, { live: true, fastLive: fastLive, webPreview: Player.isTv && S.panel });
    }

    var cfg = APP_CONFIG.trend;
    var source = Player.isTv && S.panel && isRetry !== true && cfg && cfg.server && cfg.key ? Api.streamUrl(ch.id, 'ts') : '';
    var useRelay = false;
    if (!useRelay && !livePreviewToken && !livePreviewPending) { direct(); return; }
    Player.stop();
    setBuffering(true);
    releaseLivePreview(function () {
      if (!current()) { return; }
      if (!useRelay) { direct(); return; }
      livePreviewPending = true;
      trendRequest('/preview', {url:source}, function (data) {
        var token = data && /^[a-f0-9]{48}$/.test(data.token) ? data.token : '';
        if (!current()) {
          if (token) { trendRequest('/preview-stop', {token:token}, function () {}); }
          return;
        }
        livePreviewPending = false;
        if (!token) { direct(); return; }
        livePreviewToken = token;
        playLive(cfg.server + '/preview-stream/' + token + '/index.m3u8', true);
      });
    });
  }

  function playChannel(ch, list) {
    clearTimeout(zapTimer);
    setPlaying(ch, list);
    startPlayback();
    updatePreview();
    if (S.panel) { drawGuide(); drawInfo(); updateHints(); }
  }

  function zap(d) {
    if (!S.playing || !S.playList.length) { return; }
    var n = S.playList.length;
    var i = ((S.playIdx < 0 ? 0 : S.playIdx) + d + n) % n;
    setPlaying(S.playList[i], S.playList);
    subOff();
    showInfobar();
    clearTimeout(zapTimer);
    zapTimer = setTimeout(function () { startPlayback(); }, 120);
  }

  function activateChannel(c) {
    if (!c) { return; }
    if (S.playing && S.playing.id === c.id) { closePanel(); return; }
    S.playCat = curGroup().id;
    /* erster Druck: Vorschau oben rechts, zweiter Druck: Vollbild */
    playChannel(c, S.list);
  }

  /* ---------- Favoriten ---------- */
  function toggleFav(c) {
    if (!c || c.kind) { return; }
    var i = S.favs.indexOf(c.id);
    if (i >= 0) { S.favs.splice(i, 1); toast(c.name + ' aus Favoriten entfernt.'); }
    else { S.favs.push(c.id); toast(c.name + ' zu Favoriten hinzugefügt.'); }
    store.set('favs', S.favs);
    if (curGroup() && curGroup().id === 'fav') {
      S.list = favItems();
      S.g.idx = Math.max(0, Math.min(S.g.idx, S.list.length - 1));
    }
    catsView.draw();
    if (S.panel) { drawGuide(); drawInfo(); } else { showInfobar(); }
  }

  /* ---------- Kanalnummer per Ziffern ---------- */
  var numBuf = '', numTimer = null;

  function numKey(dgt) {
    if (inLib() || S.view !== 'main') { return; }
    var session = sessionToken;
    numBuf = (numBuf + dgt).slice(-4);
    var el = $('numinput');
    el.textContent = numBuf;
    hide(el, false);
    clearTimeout(numTimer);
    numTimer = setTimeout(function () {
      if (session !== sessionToken || S.view !== 'main' || inLib()) { return; }
      var n = parseInt(numBuf, 10);
      numBuf = '';
      hide(el, true);
      var ch = S.byNum[n];
      if (!ch) { return toast('Es gibt keinen Sender mit der Nummer ' + n + '.'); }
      S.playCat = 'all';
      playChannel(ch, S.all);
      if (S.panel) { resetGuideTime(); selectGroup(allIndex(), ch.id); setZone('grid'); } else { showInfobar(); }
    }, 1500);
  }

  /* ---------- Mediathek (Jellyfin) ---------- */
  function libErrText(err) {
    err = String(err || '');
    if (err === 'auth') { return 'Anmeldung bei Jellyfin fehlgeschlagen. Prüf Benutzer und Passwort in js/config.js.'; }
    if (isNetErr(err)) { return 'Jellyfin ist nicht erreichbar. Prüfe, ob der Server läuft und die Adresse stimmt.'; }
    return 'Die Mediathek konnte nicht geladen werden (' + err + ').';
  }

  function ensureLib() {
    if (!Jf.enabled() || S.lib.state === 'loading' || S.lib.state === 'ready') { return; }
    var lib = S.lib, session = sessionToken;
    lib.state = 'loading';
    var left = 2, firstErr = null;
    function done(err) {
      if (S.lib !== lib || session !== sessionToken) { return; }
      if (err && !firstErr) { firstErr = err; }
      if (--left) { return; }
      if (firstErr) { S.lib.state = 'error'; S.lib.err = firstErr; } else { S.lib.state = 'ready'; }
      if (S.view === 'trend' && trend.title) { drawTrendDetail(); }
      if (lib.refreshing) { toast(firstErr ? libErrText(firstErr) : 'Mediathek aktualisiert'); }
      if (S.view === 'main' && S.panel && inLib() && !inXt() && !S.lib.show) {
        S.list = groupItems(curGroup());
        libView.set(S.list, 0);
        syncSidebar(); drawHead(); drawInfo(); updateHints();
      }
      catsView.draw();
    }
    Jf.series(function (err, list) { if (S.lib !== lib || session !== sessionToken) { return; } if (!err) { lib.series = list; } done(err); });
    Jf.movies(function (err, list) { if (S.lib !== lib || session !== sessionToken) { return; } if (!err) { lib.movies = list; } done(err); });
  }

  /* ---------- Filme und Serien von blackstarr (Xtream) ---------- */
  var xtReq = 0;

  function xtErrText(err) {
    if (isNetErr(err)) { return 'Dein IPTV-Anbieter antwortet gerade nicht. Versuch es gleich noch einmal.'; }
    return 'Die Liste konnte nicht geladen werden (' + err + ').';
  }

  function xtRefresh() {
    if (S.view !== 'main' || !S.panel || !inXt()) { return; }
    S.list = groupItems(curGroup());
    libView.set(S.list, 0);
    drawHead(); drawInfo(); updateHints();
  }

  function ensureXt(id) {
    var b = S.xt[id], session = sessionToken;
    if (b.state === 'loading' || b.state === 'ready') { return; }
    b.state = 'loading';
    (id === 'xmov' ? Api.vodCategories : Api.seriesCategories)(function (err, d) {
      if (session !== sessionToken || S.xt[id] !== b) { return; }
      if (err) { b.state = 'error'; b.err = err; }
      else {
        b.state = 'ready'; b.cats = [];
        var l = d instanceof Array ? d : [];
        for (var i = 0; i < l.length; i++) {
          if (!l[i] || l[i].category_id === undefined) { continue; }
          b.cats.push({ kind: 'xcat', type: id, id: id + ':' + l[i].category_id, cid: String(l[i].category_id),
            name: l[i].category_name || 'Ohne Namen', items: null });
        }
      }
      if (!err) {
        b.cats.push({kind:'xcat',type:id,id:id+':recent',name:'Zuletzt geschaut',filter:'recent'});
        b.cats.push({kind:'xcat',type:id,id:id+':new',name:'Neu hinzugefügt',filter:'new'});
      }
      if (S.view === 'main' && curGroup() && curGroup().id === id && !S.xt.path.length) {
        if (err) { S.mediaLoading = false; S.mediaError = xtErrText(err); }
        syncSidebar();
        if (!err && b.cats.length) {
          var selected = b.cats[0];
          for (var ci = 0; ci < b.cats.length; ci++) { if (b.cats[ci].id === b.activeCatId) { selected = b.cats[ci]; break; } }
          selectMediaCategory(selected, S.zone !== 'side' && S.zone !== 'refresh');
        }
        else { xtRefresh(); }
      }
    });
  }

  function yearOf(o) {
    var y = String(o.year || o.releaseDate || o.releasedate || '').match(/(19|20)\d\d/);
    if (!y) { y = String(o.name || '').match(/\((19|20)\d\d\)\s*$/); if (y) { y = [y[0].replace(/\D/g, '')]; } }
    return y ? y[0] : '';
  }

  function xtMovie(s) {
    var id = 'xm' + s.stream_id, pg = xposGet(id);
    var nm = String(s.name || '').replace(/\s*\((19|20)\d\d\)\s*$/, '') || 'Ohne Titel';
    return { kind: 'movie', src: 'xt', id: id, sid: s.stream_id, name: nm, year: yearOf(s),
      added: (parseInt(s.added, 10) || 0) * 1000,
      thumb: s.stream_icon || '', poster: s.stream_icon || '', ext: s.container_extension || 'mp4',
      overview: '', durMs: 0, posMs: pg && !pg.d ? pg.p : 0, played: !!(pg && pg.d), infoLoaded: false };
  }

  function xtSeries(s) {
    return { kind: 'series', src: 'xt', id: 'xs' + s.series_id, sid: s.series_id, name: s.name || 'Ohne Titel', year: yearOf(s),
      added: (parseInt(s.added || s.last_modified, 10) || 0) * 1000,
      thumb: s.cover || '', poster: s.cover || '', overview: s.plot || '', unplayed: 0, eps: null };
  }

  function xtEpisodes(show, d) {
    var raw = d && d.episodes, all = [], k, i;
    if (raw instanceof Array) {
      for (i = 0; i < raw.length; i++) { all = all.concat(raw[i] instanceof Array ? raw[i] : [raw[i]]); }
    } else if (raw && typeof raw === 'object') {
      for (k in raw) { if (raw.hasOwnProperty(k) && raw[k] instanceof Array) { all = all.concat(raw[k]); } }
    }
    var eps = [];
    for (i = 0; i < all.length; i++) {
      var e = all[i];
      if (!e || e.id === undefined) { continue; }
      var info = e.info || {}, se = parseInt(e.season, 10), en = parseInt(e.episode_num, 10);
      var id = 'xe' + e.id, pg = xposGet(id);
      eps.push({ kind: 'ep', src: 'xt', id: id, sid: e.id, name: e.title || ('Folge ' + (en || i + 1)),
        season: isNaN(se) ? null : se, episode: isNaN(en) ? null : en,
        label: 'S' + pad(isNaN(se) ? 0 : se) + 'E' + pad(isNaN(en) ? i + 1 : en),
        ext: e.container_extension || 'mp4', durMs: (parseInt(info.duration_secs, 10) || 0) * 1000,
        overview: info.plot || '', posMs: pg && !pg.d ? pg.p : 0, played: !!(pg && pg.d), show: show });
    }
    eps.sort(function (a, b) { return ((a.season || 0) - (b.season || 0)) || ((a.episode || 0) - (b.episode || 0)); });
    return eps;
  }

  /* eine Ebene tiefer: Kategorie → Filme/Serien, Serie → Folgen */
  function xtOpen(node, keepSide) {
    var my = ++xtReq;
    function enter(items, focus) {
      if (my !== xtReq || !inXt()) { return; }
      hide($('toast'), true);
      if (!items.length && node.kind === 'series') { return toast('Zu ' + node.name + ' gibt es noch keine Folgen.'); }
      S.mediaLoading = false; S.mediaError = '';
      if (node.kind === 'xcat') { S.xt.path = [{node:node,items:items}]; }
      else { S.xt.path.push({ node: node, items: items }); }
      S.list = items;
      showBody();
      if (node.kind === 'series') { seasonChoice = null; setEpisodes(items, focus && focus.id); }
      else { libView.set(items, Math.max(0, items.indexOf(focus))); }
      drawHead(); syncSidebar();
      setZone(keepSide && S.zone === 'side' ? 'side' : 'list');
      if (S.xt[curGroup().id].refreshing) { S.xt[curGroup().id].refreshing = false; toast('Inhalte aktualisiert'); }
    }
    if (node.kind === 'xcat') {
      if (node.filter) {
        ensureCatalog(node.type, function(err, items) {
          if (my !== xtReq) { return; }
          if (err) { S.mediaLoading = false; S.mediaError = xtErrText(err); drawInfo(); return; }
          enter(collection(items, node.filter));
        });
        return;
      }
      if (node.items) { return enter(node.items); }
      toast('Wird geladen');
      (node.type === 'xmov' ? Api.vodStreams : Api.seriesList)(node.cid, function (err, d) {
        if (my !== xtReq) { return; }
        if (err) { S.mediaLoading = false; S.mediaError = xtErrText(err); drawInfo(); return toast(S.mediaError); }
        var l = d instanceof Array ? d : [], out = [];
        for (var i = 0; i < l.length; i++) {
          if (!l[i]) { continue; }
          if (node.type === 'xmov' && l[i].stream_id !== undefined) { out.push(xtMovie(l[i])); }
          if (node.type === 'xser' && l[i].series_id !== undefined) { out.push(xtSeries(l[i])); }
        }
        node.items = out;
        enter(out);
      });
    } else if (node.kind === 'series') {
      if (node.eps) { return enter(node.eps, firstUnplayed(node.eps)); }
      toast('Folgen werden geladen');
      Api.seriesInfo(node.sid, function (err, d) {
        if (my !== xtReq) { return; }
        if (err) { return toast(xtErrText(err)); }
        if (d && d.info) {
          if (!node.overview && d.info.plot) { node.overview = d.info.plot; }
          if (!node.poster && d.info.cover) { node.poster = node.thumb = d.info.cover; }
        }
        node.eps = xtEpisodes(node, d);
        enter(node.eps, firstUnplayed(node.eps));
      });
    }
  }

  function firstUnplayed(eps) {
    for (var i = 0; i < eps.length; i++) { if (!eps[i].played) { return eps[i]; } }
    return eps[0];
  }

  function openedShow() {
    if (!inLib()) { return null; }
    if (!inXt()) { return S.lib.show; }
    var p = S.xt.path;
    return p.length && p[p.length - 1].node.kind === 'series' ? p[p.length - 1].node : null;
  }

  function refreshContent() {
    if (S.vod || (S.view !== 'home' && S.view !== 'main')) { return; }
    var home = S.view === 'home', g = curGroup(), id = g && g.id, session = sessionToken;
    toast('Inhalte werden aktualisiert …');
    if (home || (inLib() && !inXt())) {
      showReq += 1;
      S.lib = {state:'idle',err:'',series:[],movies:[],show:null,eps:[],refreshing:true};
      Jf.reset();
      if (!home) { S.list = []; libView.set([], 0); showBody(); setZone('side'); }
      ensureLib();
    }
    if (home) { xtReq += 1; S.xt = newXt(); }
    else if (inXt()) {
      var selected = S.xt[id].activeCatId;
      xtReq += 1; S.xt[id] = {state:'idle',err:'',cats:[],activeCatId:selected,refreshing:true};
      S.xt.path = []; S.list = []; S.mediaLoading = true; S.mediaError = '';
      libView.set([],0); showBody(); setZone('side'); ensureXt(id);
    }
    if (S.iptv && (home || !inLib())) {
      epgCache = {}; epgCount = 0; badLogo = {};
      loadChannels(function(err) {
        if (session !== sessionToken) { return; }
        if (err) { toast(errText(err)); return; }
        if (!home && S.view === 'main' && !inLib() && (curGroup().id === id || groupIndex(id) < 0)) {
          var index = groupIndex(id);
          selectGroup(index >= 0 ? index : allIndex()); setZone('side');
        }
        toast('Senderliste aktualisiert');
      });
    }
  }

  /* Vollständiger Katalog wird nur für Suche/Datumsansichten einmal geladen. */
  function ensureCatalog(id, cb) {
    var b = S.xt[id], session = sessionToken;
    if (b.catalog) { cb(null, b.catalog); return; }
    if (b.waiters) { b.waiters.push(cb); return; }
    b.waiters = [cb];
    (id === 'xmov' ? Api.vodStreams : Api.seriesList)(null, function(err, data) {
      if (session !== sessionToken || S.xt[id] !== b) { return; }
      var items = [], rows = data instanceof Array ? data : [];
      for (var i = 0; i < rows.length; i++) {
        if (!rows[i]) { continue; }
        if (id === 'xmov' && rows[i].stream_id !== undefined) { items.push(xtMovie(rows[i])); }
        if (id === 'xser' && rows[i].series_id !== undefined) { items.push(xtSeries(rows[i])); }
      }
      if (!err) { b.catalog = items; }
      var waiters = b.waiters; b.waiters = null;
      for (var j = 0; j < waiters.length; j++) { waiters[j](err, items); }
    });
  }

  var search = null, searchSeq = 0;
  function openSearch() {
    var live = S.view === 'main' && !inLib();
    var scope = S.view !== 'main' ? 'all' : live ? 'live' : curGroup().id;
    search = {scope:scope,items:[],results:[],idx:0,input:true,pending:0,errors:0,token:++searchSeq};
    hide($('search'), false);
    $('search-title').textContent = live ? 'Live-TV durchsuchen' : 'Filme und Serien suchen';
    $('search-input').value = '';
    if (live) { search.items = S.all.slice(0); renderSearch(); }
    else {
      if ((scope === 'all' || scope === 'xmov') && S.iptv) { search.pending += 1; }
      if ((scope === 'all' || scope === 'xser') && S.iptv) { search.pending += 1; }
      if ((scope === 'all' || scope === 'mov' || scope === 'lib') && Jf.enabled()) { search.pending += 1; }
      var token = search.token;
      function add(err, items) {
        if (!search || search.token !== token) { return; }
        search.pending -= 1; if (err) { search.errors += 1; }
        search.items = search.items.concat(items || []); renderSearch();
      }
      if ((scope === 'all' || scope === 'xmov') && S.iptv) { ensureCatalog('xmov', add); }
      if ((scope === 'all' || scope === 'xser') && S.iptv) { ensureCatalog('xser', add); }
      if ((scope === 'all' || scope === 'mov' || scope === 'lib') && Jf.enabled()) {
        ensureLib();
        function waitLib() {
          if (!search || search.token !== token) { return; }
          if (S.lib.state === 'loading') { setTimeout(waitLib, 100); return; }
          add(S.lib.state === 'error', scope === 'mov' ? S.lib.movies : scope === 'lib' ? S.lib.series : S.lib.movies.concat(S.lib.series));
        }
        waitLib();
      }
      renderSearch();
    }
    $('search-input').focus();
  }
  function renderSearch() {
    if (!search) { return; }
    var q = $('search-input').value.toLocaleLowerCase().replace(/^\s+|\s+$/g, '');
    search.results = q ? search.items.filter(function(c){return c.name.toLocaleLowerCase().indexOf(q) >= 0;}) : [];
    search.idx = Math.max(0, Math.min(search.idx, search.results.length - 1));
    var start = Math.floor(search.idx / 5) * 5, html = '';
    for (var i = start; i < Math.min(start + 5, search.results.length); i++) {
      var c = search.results[i];
      html += '<button type="button" class="search-row' + (!search.input && i === search.idx ? ' is-focus' : '') + '" data-search="'+i+'">' +
        mediaImg(c.poster || c.logo) + '<strong>' + esc(c.name) + '</strong><span>' +
        (search.scope === 'live' ? 'LIVE-TV' : (c.src === 'xt' ? 'IPTV' : 'JELLYFIN') + ' · ' + (c.kind === 'movie' ? 'Film' : 'Serie')) + '</span></button>';
    }
    $('search-results').innerHTML = html;
    $('search-status').textContent = (search.pending ? 'Kataloge werden geladen … · ' : '') +
      (q ? search.results.length + ' Treffer' : 'Suchbegriff eingeben') + (search.errors ? ' · Eine Quelle ist nicht erreichbar.' : '');
    cls($('search-input'), 'is-focus', search.input);
  }
  function closeSearch() { search = null; searchSeq += 1; $('search-input').blur(); hide($('search'), true); }
  function chooseSearchResult() {
    if (!search) { return; }
    var c = search.results[search.idx], live = search.scope === 'live';
    if (!c) { return; }
    closeSearch();
    if (live) { selectGroup(allIndex(), c.id); setZone('grid'); playChannel(c, S.list); return; }
    var id = c.src === 'xt' ? (c.kind === 'movie' ? 'xmov' : 'xser') : (c.kind === 'movie' ? 'mov' : 'lib');
    showScreen('main'); openPanel(); selectGroup(groupIndex(id));
    if (c.src === 'xt') {
      xtReq += 1;
      var node = {kind:'xcat',type:id,id:id+':search',name:'Suchergebnis',items:[c]};
      S.xt.path = [{node:node,items:[c]}]; S.mediaLoading = false;
    }
    S.list = [c]; showBody(); libView.set([c], 0); drawHead();
    if (c.kind === 'series') { activateItem(c,0); } else { setZone('detail'); }
  }
  function searchKey(k) {
    if (k === KEY.BACK || k === KEY.ESC || k === KEY.IME_CANCEL) { closeSearch(); return true; }
    if (search.input) {
      if (k === KEY.DOWN || k === KEY.ENTER || k === KEY.IME_DONE) { search.input = false; $('search-input').blur(); renderSearch(); return true; }
      return false;
    }
    if (k === KEY.UP) { if (search.idx > 0) { search.idx -= 1; } else { search.input = true; $('search-input').focus(); } }
    else if (k === KEY.DOWN) { search.idx = Math.min(search.results.length-1,search.idx+1); }
    else if (k === KEY.ENTER) { chooseSearchResult(); return true; }
    renderSearch(); return true;
  }
  $('search-input').addEventListener('input', function(){if (search) { search.idx = 0; renderSearch(); }});

  function xtBack() {
    xtReq += 1;
    if (S.xt.path.length <= 1) { showHome(); return; }
    var top = S.xt.path.pop();
    S.list = groupItems(curGroup());
    showBody();
    libView.set(S.list, Math.max(0, S.list.indexOf(top.node)));
    drawHead();
    setZone('list');
  }

  /* Beschreibung und Laufzeit eines Films erst bei Bedarf nachladen */
  var vodInfoTimer = null;
  function xtMovieInfo(c) {
    clearTimeout(vodInfoTimer);
    if (!c || c.src !== 'xt' || c.kind !== 'movie' || c.infoLoaded) { return; }
    vodInfoTimer = setTimeout(function () {
      c.infoLoaded = true;
      Api.vodInfo(c.sid, function (err, d) {
        if (err) { c.infoLoaded = false; return; }
        var info = (d && d.info) || {};
        c.overview = info.plot || info.description || '';
        c.durMs = (parseInt(info.duration_secs, 10) || 0) * 1000;
        if (!c.year) { c.year = yearOf(info); }
        if (info.movie_image && !c.poster) { c.poster = info.movie_image; }
        if (S.view === 'main' && S.panel && libView.current() === c) { drawInfo(); }
      });
    }, 400);
  }

  function libInfo() {
    var el = $('g-info');
    var c = (S.zone === 'list' || S.zone === 'detail' || openedShow()) ? libView.current() : null;
    if (!S.list.length) {
      var message = 'Diese Kategorie ist leer.';
      if (inXt()) {
        var bucket = S.xt[curGroup().id];
        if (bucket.state === 'loading' || bucket.state === 'idle' || S.mediaLoading) { message = 'Inhalte werden geladen …'; }
        else if (S.mediaError) { message = S.mediaError; }
        else if (bucket.state === 'error') { message = xtErrText(bucket.err); }
      } else if (S.lib.state === 'loading' || S.lib.state === 'idle') { message = 'Mediathek wird geladen …'; }
      else if (S.lib.state === 'error') { message = libErrText(S.lib.err); }
      $('g-list').innerHTML = '<p class="media-empty">' + esc(message) + '</p>';
    }
    var st = S.lib.state;
    if (inXt()) {
      var b = S.xt[curGroup().id], mv = curGroup().id === 'xmov';
      if (!c) {
        var xm = b.state === 'loading' || b.state === 'idle' ? 'Wird geladen …' :
          b.state === 'error' ? xtErrText(b.err) :
          b.cats.length ? (b.cats.length === 1 ? '1 Kategorie' : b.cats.length + ' Kategorien') + '. Drück OK, um sie zu öffnen.' : 'Dein IPTV-Anbieter bietet hier keine Inhalte an.';
        el.innerHTML = '<h3 class="gi-title">' + (mv ? 'Filme' : 'Serien') + ' vom IPTV-Anbieter</h3><p class="gi-empty">' + esc(xm) + '</p>';
        return;
      }
      if (c.kind === 'xcat') {
        el.innerHTML = '<p class="gi-chan">' + (mv ? 'Filme' : 'Serien') + ' · IPTV</p><h3 class="gi-title">' + esc(c.name) + '</h3>' +
          (c.items ? '<p class="gi-time">' + c.items.length + (mv ? ' Filme' : ' Serien') + '</p>' : '') + detailButtons(['Öffnen']);
        return;
      }
      xtMovieInfo(c);
    }
    if (!c) {
      var mov = inMovies(), n = (mov ? S.lib.movies : S.lib.series).length;
      var msg = st === 'loading' || st === 'idle' ? 'Mediathek wird geladen …' :
        st === 'error' ? libErrText(S.lib.err) :
        n ? (mov ? (n === 1 ? '1 Film' : n + ' Filme') : (n === 1 ? '1 Serie' : n + ' Serien')) + ' in Jellyfin. Drück OK, um sie zu öffnen.' :
        (mov ? 'Noch keine Filme. Prüfe die Filmbibliothek in Jellyfin.' :
          'Noch keine Serien. Prüfe die Serienbibliothek in Jellyfin.');
      el.innerHTML = '<h3 class="gi-title">' + (mov ? 'Filme' : 'Serien') + '</h3><p class="gi-empty">' + esc(msg) + '</p>';
      return;
    }
    if (c.kind === 'series') {
      el.innerHTML = '<div class="gi-media"><div class="gi-poster">' + mediaImg(c.poster) + '</div>' +
        '<p class="gi-chan">' + esc(c.year) + (c.unplayed ? (c.year ? ' · ' : '') + c.unplayed + ' ungesehen' : '') + '</p>' +
        '<h3 class="gi-title">' + esc(c.name) + '</h3>' +
        (c.overview ? '<p class="gi-desc">' + esc(c.overview) + '</p>' : '') +
        detailButtons(['Folgen anzeigen']) + '</div>';
      return;
    }
    if (c.kind === 'movie') {
      var mres = c.posMs > 0, mm = [];
      if (c.year) { mm.push(c.year); }
      if (c.durMs) { mm.push(Math.round(c.durMs / 60000) + ' Min.'); }
      el.innerHTML = '<div class="gi-media"><div class="gi-poster">' + mediaImg(c.poster) + '</div>' +
        '<p class="gi-chan">Film' + (mm.length ? ' · ' + esc(mm.join(' · ')) : '') + (c.played ? '<span class="live-tag">Gesehen</span>' : '') + '</p>' +
        '<h3 class="gi-title">' + esc(c.name) + '</h3>' +
        (mres && c.durMs ? '<p class="gi-time">Angesehen bis ' + fmtTime(c.posMs) +
          '<span class="progress"><i style="width:' + Math.min(100, c.posMs / c.durMs * 100).toFixed(1) + '%"></i></span></p>' : '') +
        (c.overview ? '<p class="gi-desc">' + esc(c.overview) + '</p>' : '') +
        detailButtons(mres ? ['Fortsetzen ab ' + fmtTime(c.posMs), 'Von vorne'] : ['Abspielen']) + '</div>';
      return;
    }
    var resume = c.posMs > 0, meta = [c.show.name];
    if (c.season !== undefined && c.season !== null) { meta.push('Staffel ' + c.season); }
    if (c.episode !== undefined && c.episode !== null) { meta.push('Folge ' + c.episode); }
    if (c.durMs) { meta.push(Math.round(c.durMs / 60000) + ' Min.'); }
    el.innerHTML = '<div class="gi-media"><div class="gi-poster">' + mediaImg(c.show.poster) + '</div>' +
      '<p class="gi-chan">' + esc(meta.join(' · ')) + (c.played ? '<span class="live-tag">Gesehen</span>' : '') + '</p>' +
      '<h3 class="gi-title">' + esc(c.show.name) + '</h3>' +
      (resume && c.durMs ? '<p class="gi-time">Angesehen bis ' + fmtTime(c.posMs) +
        '<span class="progress"><i style="width:' + Math.min(100, c.posMs / c.durMs * 100).toFixed(1) + '%"></i></span></p>' : '') +
      '<p class="gi-desc">' + esc(c.show.overview || c.overview || 'Keine Beschreibung verfügbar.') + '</p>' +
      detailButtons(resume ? ['Fortsetzen ab ' + fmtTime(c.posMs), 'Von vorne'] : ['Abspielen']) + '</div>';
  }

  var showReq = 0;

  function openShow(series) {
    var my = ++showReq, group = curGroup(), session = sessionToken;
    toast('Folgen werden geladen');
    Jf.episodes(series, function (err, eps) {
      if (my !== showReq || session !== sessionToken || curGroup() !== group || group.id !== 'lib' || S.lib.show) { return; }
      hide($('toast'), true);
      if (err) { return toast(libErrText(err)); }
      if (!eps.length) { return toast('Für ' + series.name + ' liegen noch keine Folgen in Jellyfin.'); }
      S.lib.show = series; S.lib.eps = eps; seasonChoice = null; seasonFocus = false;
      var focus = eps[0].id;
      for (var i = 0; i < eps.length; i++) { if (!eps[i].played) { focus = eps[i].id; break; } }
      selectGroup(S.catIdx, focus, true);
      setZone('list');
    });
  }

  function closeShow() {
    var id = S.lib.show ? S.lib.show.id : null;
    showReq += 1;
    S.lib.show = null; S.lib.eps = []; seasonChoice = null; seasonFocus = false;
    selectGroup(S.catIdx, id, true);
    setZone('list');
  }

  function activateItem(c, idx) {
    if (!c) { return; }
    if (c.kind === 'xcat' || (c.kind === 'series' && c.src === 'xt')) { return xtOpen(c); }
    if (c.kind === 'series') { return openShow(c); }
    if (c.kind === 'ep' || c.kind === 'movie') {
      var resume = c.posMs > 0;
      return playVod(c, resume && idx !== 1 ? c.posMs : 0);
    }
  }

  /* ---------- Video aus der Mediathek ---------- */
  var vodTick = null, seekTimer = null;

  function logPlayback(event, v, error) {
    if (!v || v.ep.src === 'xt') { return; }
    var diagnostic = Player.diagnostics ? Player.diagnostics() : {};
    var streams = v.ep.mediaStreams || [], video = '', audio = '';
    for (var i = 0; i < streams.length; i++) {
      if (!video && streams[i].Type === 'Video') { video = streams[i].Codec || ''; }
      if (!audio && streams[i].Type === 'Audio') { audio = streams[i].Codec || ''; }
    }
    var clean = function (value) {
      value = String(value || '');
      return /^[A-Za-z0-9_.:-]{1,80}$/.test(value) ? value : '';
    };
    trendRequest('/log', {
      event: event, item: clean(v.ep.id), method: clean(v.burnIndex != null ? 'Transcode' : v.method),
      error: clean(error), phase: clean(diagnostic.phase), engine: clean(diagnostic.engine),
      state: clean(diagnostic.state), video: clean(video), audio: clean(audio),
      elapsed_ms: event.indexOf('jellyfin_seek_') === 0 ? (v.seekElapsed || 0) : (v.startedAt ? Math.max(0, now() - v.startedAt) : 0)
    }, function () {});
  }
  function vodUrl(v) {
    var e = v.ep;
    if (e.src === 'xt') { return e.kind === 'movie' ? Api.movieUrl(e.sid, e.ext) : Api.episodeUrl(e.sid, e.ext); }
    return v.method === 'DirectPlay' && v.burnIndex == null ? Jf.directUrl(e) : Jf.hlsUrl(e, v.encodeVideo, v.burnIndex);
  }

  /* Wiedergabestand melden: Jellyfin bekommt ihn, blackstarr-Videos merkt sich der TV selbst */
  function vodReport(what, v, pos, paused) {
    var e = v.ep;
    if (e.src === 'xt') {
      if (what === 'progress') { xposSet(e.id, pos, false); }
      else if (what === 'stop') { xposSet(e.id, e.played ? 0 : pos, e.played); }
      return;
    }
    var method = v.burnIndex != null ? 'Transcode' : v.method;
    if (what === 'start') { Jf.started(e, pos, method); }
    else if (what === 'progress') { Jf.progress(e, pos, !!paused, method); }
    else { Jf.stopped(e, pos, method); }
  }

  function playVod(ep, startMs) {
    if (S.vod) { stopVod(false); }
    clearTimeout(zapTimer); clearTimeout(retry.timer); clearTimeout(numTimer);
    numBuf = ''; hide($('numinput'), true);
    S.playing = null;
    if (Player.setMediaAspect) { Player.setMediaAspect(0); }
    subOff();
    S.vod = { ep: ep, list: ep.kind === 'movie' ? [ep] : (ep.src === 'xt' ? ep.show.eps : S.lib.eps), startMs: startMs || 0, pos: startMs || 0, method: 'DirectPlay',
      paused: false, ready: ep.src === 'xt', seekTarget: null, reported: false, lastReport: 0, subs: null, imageSubs: 0, applied: false };
    S.panel = false;
    hide($('panel'), true);
    Player.setView(null);
    cls($('buffering'), 'in-preview', false);
    updatePreview();
    var v = S.vod;
    v.startedAt = now();
    logPlayback('jellyfin_selected', v);
    if (ep.src === 'xt') { loadVodSubs(v); startVod(); return; }
    setBuffering(true);
    Player.stop();
    Jf.prepare(ep, function (err) {
      if (S.vod !== v) { return; }
      if (err) { logPlayback('jellyfin_prepare_error', v, err); toast(libErrText(err)); stopVod(true); return; }
      if (Player.setMediaAspect) { Player.setMediaAspect(ep.displayAspect); }
      if (ep.needsAudioTranscode || ep.needsVideoTranscode) { v.method = 'Transcode'; }
      if (ep.needsVideoTranscode) { v.encodeVideo = true; }
      logPlayback('jellyfin_prepared', v);
      v.ready = true;
      loadVodSubs(v);
      v.startRequested = true;
      startVod();
    });
  }

  function loadVodSubs(v) {
    if (v.ep.src === 'xt') { v.subs = []; v.imageSubs = 0; return; }
    Jf.subtitles(v.ep, function (err, res) {
      if (S.vod !== v) { return; }
      v.subs = err ? [] : res.subs;
      if (err) { logPlayback('jellyfin_subtitle_list_error', v, err); }
      v.subs.sort(function (a, b) { return Number(a.forced) - Number(b.forced); });
      v.imageSubs = err ? 0 : res.imageSubs;
      if (S.opts && (S.opts.level === 'sub' || S.opts.level === 'main')) { drawOpts(); }
      /* bevorzugte Untertitelsprache automatisch einschalten */
      var language = prefs.subLang || (prefs.autoGermanForced ? 'deu' : '');
      var forced = prefs.subLang ? prefs.subForced : true;
      if (language && S.sub.kind === 'off') {
        for (var i = 0; i < v.subs.length; i++) {
          var s = v.subs[i];
          if (langName(s.lang) === langName(language) && !!s.forced === forced) {
            selectSub(subOption(s), true); break;
          }
        }
      }
    });
  }

  function startVod() {
    var v = S.vod;
    if (!v || !v.ready || document.hidden) { return; }
    clearTimeout(seekTimer);
    v.activeSeek = null; v.seekTarget = null;
    var failed = false;
    var keepPaused = v.paused, firstStart = true;
    if (S.sub.kind === 'int') { subOff(); }
    logPlayback('jellyfin_start', v);
    Player.play(vodUrl(v), {
      buffering: setBuffering,
      playing: function () {
        if (S.vod !== v) { return; }
        logPlayback('jellyfin_playing', v);
        rememberWatched(v.ep);
        setBuffering(false);
        var restorePause = firstStart && keepPaused;
        firstStart = false;
        if (restorePause) { v.paused = Player.setPaused(true); }
        if (!v.reported) { v.reported = true; vodReport('start', v, v.startMs); }
        if (restorePause) { vodReport('progress', v, v.pos, v.paused); }
        if (!v.applied) { v.applied = true; applyAudioPref(); }
        clearInterval(vodTick);
        vodTick = setInterval(vodTickFn, 1000);
        if (S.sub.kind === 'ext' && S.sub.cues) { startSubTick(); }
        showVodOsd();
      },
      ended: function () { if (S.vod === v) { vodEnded(); } },
      seekError: function () {
        if (S.vod !== v) { return; }
        v.pos = Player.time(); v.startMs = v.pos;
        toast('Die gespeicherte Position konnte nicht erreicht werden.');
      },
      error: function (error) {
        logPlayback('jellyfin_player_error', v, error);
        if (failed || S.vod !== v) { return; }
        failed = true;
        clearInterval(vodTick);
        if (v.burnIndex != null) {
          v.burnIndex = null; subOff();
          toast('Jellyfin konnte die Bilduntertitel nicht einblenden. Wiedergabe ohne Untertitel.');
          v.startMs = v.pos;
          return startVod();
        }
        if (v.ep.src !== 'xt' && !v.encodeVideo) {
          v.encodeVideo = v.method === 'Transcode';
          v.method = 'Transcode';
          v.startMs = Math.max(v.startMs, v.pos);
          v.applied = false;
          return startVod();
        }
        toast(v.ep.name + ' lässt sich nicht abspielen.');
        stopVod(true);
      }
    }, { startMs: v.startMs, fastVod: v.ep.src !== 'xt' });
    showVodOsd();
  }

  function vodTickFn() {
    var v = S.vod;
    if (!v || v.paused) { return; }
    var t = Player.time();
    if (t > 0) { v.pos = t; }
    if (!$('infobar').classList.contains('hidden')) { showVodOsd(true); }
    if (now() - v.lastReport > 10000) { v.lastReport = now(); vodReport('progress', v, v.pos, false); }
  }

  function countUnplayed(v) {
    if (!v.list.length || !v.ep.show) { return; }
    var n = 0;
    for (var i = 0; i < v.list.length; i++) { if (!v.list[i].played) { n += 1; } }
    v.ep.show.unplayed = n;
  }

  function saveVodPos(v, pos) {
    if (v.reported || pos > 0) { rememberWatched(v.ep); }
    var dur = Player.duration() || v.ep.durMs;
    if (dur && pos > dur * 0.9) { v.ep.played = true; v.ep.posMs = 0; }
    else if (pos > 0) { v.ep.posMs = pos; v.ep.played = false; }
    countUnplayed(v);
    if (v.reported) { vodReport('stop', v, pos); }
  }

  function stopVod(backToList) {
    if (Player.setMediaAspect) { Player.setMediaAspect(0); }
    var v = S.vod;
    if (!v) { return; }
    clearInterval(vodTick); clearTimeout(seekTimer); clearTimeout(infoTimer);
    closeOpts();
    var t = Player.time();
    saveVodPos(v, t > 0 ? t : v.pos);
    S.vod = null;
    subOff();
    Player.stop();
    setBuffering(false);
    infobar(false);
    if (backToList) { returnToEpisode(v.ep); }
  }

  function returnToEpisode(ep) {
    if (S.view !== 'main') { return; }
    openPanel();
    var gi = groupIndex(ep.src === 'xt' ? (ep.kind === 'movie' ? 'xmov' : 'xser') : (ep.kind === 'movie' ? 'mov' : 'lib'));
    if (gi < 0) { return setZone('side'); }
    if (ep.src !== 'xt' && ep.kind !== 'movie' && S.lib.eps.indexOf(ep) >= 0) { S.lib.show = ep.show; }
    selectGroup(gi, ep.id, true);
    setZone('list');
  }

  function vodEnded() {
    var v = S.vod;
    clearInterval(vodTick);
    var list = v.list, i = list.indexOf(v.ep), next = i >= 0 ? list[i + 1] : null;
    v.ep.played = true; v.ep.posMs = 0;
    countUnplayed(v);
    if (v.reported) { vodReport('stop', v, Player.duration() || v.ep.durMs || v.pos); }
    v.reported = false;
    if (next) {
      toast('Nächste Folge: ' + next.label + ' ' + next.name);
      S.vod = null;
      playVod(next, 0);
    } else {
      S.vod = null;
      subOff();
      Player.stop();
      infobar(false);
      toast(v.ep.kind === 'movie' ? 'Film zu Ende.' : 'Das war die letzte Folge.');
      returnToEpisode(v.ep);
    }
  }

  function showVodOsd(keep) {
    var v = S.vod;
    if (!v) { return; }
    var el = $('infobar');
    var dur = Player.duration() || v.ep.durMs;
    var pos = v.seekTarget !== null ? v.seekTarget : v.pos;
    var p = dur ? Math.max(0, Math.min(100, pos / dur * 100)) : 0;
    el.innerHTML =
      '<div class="vod-icon ' + (v.paused ? 'is-paused' : 'is-playing') + '"></div>' +
      '<div class="ib-main ib-vod"><p class="vod-show">' + esc(v.ep.kind === 'movie' ? 'Film' + (v.ep.year ? ' · ' + v.ep.year : '') : v.ep.show.name) + '</p>' +
      '<p class="ib-name">' + esc(v.ep.kind === 'movie' ? v.ep.name : v.ep.label + ' · ' + v.ep.name) + '</p>' +
      '<div class="vod-bar"><div class="progress vod-progress"><i style="width:' + p.toFixed(2) + '%"></i></div>' +
      '<span class="vod-time">' + fmtTime(pos) + ' / ' + (dur ? fmtTime(dur) : '–') + '</span></div></div>' +
      '<div class="ib-clock">' + hhmm(now()) + '</div>' +
      '<div class="ib-hint">▼ Bild · Ton · Untertitel</div>';
    infobar(true);
    if (keep) { return; }
    clearTimeout(infoTimer);
    if (!v.paused) { infoTimer = setTimeout(function () { infobar(false); }, 4000); }
  }

  function vodSeek(delta) {
    var v = S.vod;
    var dur = Player.duration() || v.ep.durMs;
    var from = v.seekTarget !== null ? v.seekTarget : (Player.time() || v.pos);
    v.seekTarget = Math.max(0, from + delta);
    if (dur) { v.seekTarget = Math.min(v.seekTarget, Math.max(0, dur - 3000)); }
    showVodOsd();
    clearTimeout(seekTimer);
    seekTimer = setTimeout(function () { dispatchVodSeek(v); }, 140);
  }

  function dispatchVodSeek(v) {
    if (S.vod !== v || v.activeSeek || v.seekTarget === null) { return; }
    var move = { target: v.seekTarget, started: now() };
    v.activeSeek = move;
    v.seekElapsed = 0;
    logPlayback('jellyfin_seek_start', v);
    function finish(error) {
      if (S.vod !== v || v.activeSeek !== move) { return; }
      v.activeSeek = null;
      v.seekElapsed = now() - move.started;
      logPlayback(error ? 'jellyfin_seek_error' : 'jellyfin_seek_complete', v);
      v.pos = error ? Player.time() : move.target;
      if (v.seekTarget !== move.target) { return dispatchVodSeek(v); }
      v.seekTarget = null;
      if (error) { toast('Diese Position lässt sich nicht anspringen.'); }
      if (S.sub.kind === 'ext') { S.sub.pos = 0; subTick(); }
      showVodOsd();
    }
    Player.seekTo(move.target, function () { finish(false); }, function () { finish(true); });
  }

  function vodKey(k) {
    var v = S.vod;
    if (k === KEY.ENTER || k === KEY.PLAYPAUSE || k === KEY.PLAY || k === KEY.PAUSE) {
      var want = k === KEY.PLAY ? false : k === KEY.PAUSE ? true : !v.paused;
      if (want !== v.paused) {
        v.pos = Player.time() || v.pos;
        v.paused = Player.setPaused(want);
        vodReport('progress', v, v.pos, v.paused);
      }
      showVodOsd();
    }
    else if (k === KEY.LEFT || k === KEY.RW) { vodSeek(-10000); }
    else if (k === KEY.RIGHT || k === KEY.FF) { vodSeek(30000); }
    else if (k === KEY.DOWN || k === KEY.GREEN) { openOpts(); }
    else if (k === KEY.UP || k === KEY.INFO) { showVodOsd(); }
    else if (k === KEY.BACK || k === KEY.STOP) { stopVod(true); }
  }

  /* ---------- Untertitel ---------- */
  var subTimer = null, subHide = null;

  function applySubSize() {
    var el = $('subs');
    cls(el, 'size-s', prefs.subSize === 's');
    cls(el, 'size-l', prefs.subSize === 'l');
  }

  function hideSubs() { hide($('subs'), true); }

  function showSubText(text) {
    var el = $('subs');
    var lines = String(text || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/\{\\[^}]*\}/g, '')
      .replace(/\\N/g, '\n').split('\n'), out = [];
    for (var i = 0; i < lines.length; i++) { var l = lines[i].replace(/^\s+|\s+$/g, ''); if (l) { out.push(esc(l)); } }
    if (!out.length || S.panel) { el.innerHTML = ''; hideSubs(); return; }
    el.innerHTML = '<span>' + out.join('<br>') + '</span>';
    hide(el, false);
  }

  function subOff() {
    clearInterval(subTimer); clearTimeout(subHide);
    if (S.sub.request) { S.sub.request.abort(); }
    if (S.sub.kind === 'int') { Player.selectText(-1); }
    S.sub = { kind: 'off', key: '', cues: null, pos: 0 };
    $('subs').innerHTML = ''; hideSubs();
  }

  /* eingebettete Untertitel kommen vom Player, mit Anzeigedauer */
  Player.onSubtitle(function (text, dur) {
    if (S.sub.kind !== 'int') { return; }
    showSubText(text);
    clearTimeout(subHide);
    subHide = setTimeout(function () { showSubText(''); }, Math.max(500, dur));
  });

  function t2ms(s) {
    var p = String(s).replace(/^\s+/, '').split(/\s/)[0].replace(',', '.').split(':');
    var sec = parseFloat(p.pop()) || 0, m = parseInt(p.pop() || '0', 10), h = parseInt(p.pop() || '0', 10);
    return Math.round(((h * 60 + m) * 60 + sec) * 1000);
  }

  function parseVtt(txt) {
    var blocks = String(txt || '').replace(/\r/g, '').split(/\n\s*\n/), cues = [];
    for (var i = 0; i < blocks.length; i++) {
      var lines = blocks[i].split('\n'), j = 0;
      while (j < lines.length && lines[j].indexOf('-->') < 0) { j++; }
      if (j >= lines.length) { continue; }
      var parts = lines[j].split('-->');
      var text = lines.slice(j + 1).join('\n');
      if (!text) { continue; }
      cues.push({ s: t2ms(parts[0]), e: t2ms(parts[1]), t: text });
    }
    cues.sort(function (a, b) { return a.s - b.s; });
    return cues;
  }

  function subTick() {
    var s = S.sub;
    if (s.kind !== 'ext' || !s.cues || !s.cues.length) { return; }
    var t = Player.time(), c = s.cues, i = s.pos;
    if (i >= c.length || c[i].s > t) { i = 0; }
    while (i + 1 < c.length && c[i + 1].s <= t) { i++; }
    s.pos = i;
    var txt = [], k;
    for (k = i; k >= 0 && k > i - 4; k--) { if (c[k].s <= t && c[k].e > t) { txt.unshift(c[k].t); } }
    showSubText(txt.join('\n'));
  }

  function startSubTick() { clearInterval(subTimer); subTimer = setInterval(subTick, 200); subTick(); }

  /* o: { kind: 'off' | 'int' | 'ext', index, url, lang } */
  function selectSub(o, auto) {
    var v = S.vod;
    var nextIndex = o.kind === 'burn' ? o.streamIndex : null;
    if (v && (v.burnIndex != null || nextIndex != null)) {
      var changed = v.burnIndex !== nextIndex;
      subOff();
      if (changed && v.startRequested) {
        var position = v.seekTarget != null ? v.seekTarget : Player.time() || v.pos;
        if (v.reported) { vodReport('stop', v, position); v.reported = false; }
        v.ep.playSessionId = new Date().getTime().toString(16) + '-' + Math.random().toString(16).slice(2);
        v.startMs = position;
      }
      v.burnIndex = nextIndex;
      if (nextIndex != null) { S.sub = { kind: 'burn', key: nextIndex }; }
      if (changed && v.startRequested) {
        clearTimeout(seekTimer);
        v.seekTarget = null; v.pos = v.startMs; v.applied = false;
        startVod();
      }
    }
    if (!auto) {
      prefs.autoGermanForced = false; prefs.subForced = !!o.forced;
      prefs.subLang = o.lang || ''; savePrefs();
    }
    if (o.kind === 'burn') { return; }
    if (o.kind === 'off') {
      subOff();
      return;
    }
    subOff();
    if (o.kind === 'int') {
      if (!Player.selectText(o.index)) { return toast('Diese Untertitel lassen sich nicht einschalten.'); }
      S.sub = { kind: 'int', key: 'int' + o.index, cues: null, pos: 0 };
    } else {
      var my = { kind: 'ext', key: o.url, cues: null, pos: 0 };
      S.sub = my;
      if (v && v.method === 'DirectPlay' && o.streamIndex != null) {
        var embedded = (v.ep.mediaStreams || []).filter(function (s) { return s.Type === 'Subtitle' && !s.IsExternal; });
        var native = Player.tracks().text;
        if (embedded.length === native.length && embedded.every(function (s, i) {
          return langName(s.Language) && langName(s.Language) === langName(native[i].lang);
        })) {
          for (var n = 0; n < embedded.length; n++) {
            if (embedded[n].Index === o.streamIndex && Player.selectText(native[n].index)) {
              S.sub = { kind: 'int', key: 'int' + native[n].index, cues: null, pos: 0 };
              logPlayback('jellyfin_subtitle_native', v);
              return;
            }
          }
        }
      }
      if (!auto) { toast('Jellyfin lädt die Untertitel …'); }
      my.request = Jf.text(o.url, function (err, txt) {
        if (S.sub !== my) { return; }
        my.request = null;
        if (err) {
          var tracks = Player.tracks().text, match = null, count = 0;
          for (var i = 0; i < tracks.length; i++) {
            if (o.lang && langName(tracks[i].lang) === langName(o.lang)) { match = tracks[i]; count++; }
          }
          if (S.vod) { logPlayback('jellyfin_subtitle_error', S.vod, err); }
          if (count === 1 && Player.selectText(match.index)) {
            S.sub = { kind: 'int', key: 'int' + match.index, cues: null, pos: 0 };
            return toast('Untertitel über den Fernseher aktiviert.');
          }
          toast('Untertitel konnten nicht geladen werden. Versuche die Spur mit „TV“.');
          return subOff();
        }
        my.cues = parseVtt(txt);
        if (!my.cues.length) { toast('Die Untertitel-Datei ist leer.'); return subOff(); }
        if (S.vod) { logPlayback('jellyfin_subtitle_ready', S.vod); }
        startSubTick();
      });
    }
  }

  /* ---------- Tonspur ---------- */
  function audioLabel(t, i) {
    var n = langName(t.lang) || ('Tonspur ' + (i + 1)), x = [];
    if (t.codec) { x.push(codecName(t.codec)); }
    if (t.channels > 2) { x.push(t.channels >= 6 ? '5.1' : t.channels + ' Kanäle'); }
    return n + (x.length ? ' · ' + x.join(' ') : '');
  }

  function applyAudioPref() {
    if (!prefs.audioLang) { return; }
    var a = Player.tracks().audio, want = langName(prefs.audioLang), i;
    if (a.length < 2) { return; }
    for (i = 0; i < a.length; i++) { if (a[i].selected && langName(a[i].lang) === want) { return; } }
    for (i = 0; i < a.length; i++) { if (langName(a[i].lang) === want) { Player.selectAudio(a[i].index); return; } }
  }

  /* ---------- Wiedergabe-Optionen (Bild, Ton, Untertitel) ---------- */
  var OPT_TITLES = { main: 'Wiedergabe', aspect: 'Bildformat', audio: 'Tonspur', sub: 'Untertitel', size: 'Untertitelgröße' };

  function openOpts() {
    if (!S.playing && !S.vod) { return; }
    S.opts = { level: 'main', idx: 0 };
    clearTimeout(infoTimer); infobar(false);
    drawOpts();
    hide($('opts'), false);
  }

  function closeOpts() { S.opts = null; hide($('opts'), true); }

  function subOption(s) {
    return { kind: s.bitmap ? 'burn' : 'ext', url: s.url, lang: s.lang, forced: s.forced, streamIndex: s.index };
  }

  function subChoices() {
    var out = [], i, v = S.vod;
    if (v && v.subs && v.subs.length) {
      for (i = 0; i < v.subs.length; i++) {
        var s = v.subs[i];
        var label = (langName(s.lang) || s.title || 'Untertitel ' + (i + 1)) +
          (s.forced ? ' (nur Fremdsprache)' : '') + (s.title && langName(s.lang) ? ' · ' + s.title : '');
        var option = subOption(s);
        option.label = label;
        option.on = option.kind === S.sub.kind && S.sub.key === (s.bitmap ? s.index : s.url);
        out.push(option);
        if (!s.bitmap) {
          var burned = subOption(s);
          burned.kind = 'burn';
          burned.label = label + ' · Eingeblendet';
          burned.on = S.sub.kind === 'burn' && S.sub.key === s.index;
          out.push(burned);
        }
      }
    }
    var tt = v && v.burnIndex != null ? [] : Player.tracks().text;
    for (i = 0; i < tt.length; i++) {
      out.push({ kind: 'int', index: tt[i].index, lang: tt[i].lang, label: (langName(tt[i].lang) || 'Untertitel ' + (i + 1)) + (v && v.subs && v.subs.length ? ' · TV' : ''),
        on: S.sub.kind === 'int' && S.sub.key === 'int' + tt[i].index });
    }
    return out;
  }

  function optItems() {
    var o = S.opts, items = [], i;
    function back() { o.level = 'main'; o.idx = 0; drawOpts(); }
    if (o.level === 'main') {
      var a = Player.tracks().audio, curA = '';
      for (i = 0; i < a.length; i++) { if (a[i].selected) { curA = audioLabel(a[i], i); } }
      var curS = 'Aus', sc = subChoices();
      for (i = 0; i < sc.length; i++) { if (sc[i].on) { curS = sc[i].label; } }
      items = [
        { label: 'Bildformat', val: ASPECTS[prefs.aspect], act: function () { o.level = 'aspect'; o.idx = 0; drawOpts(); } },
        { label: 'Tonspur', val: curA || (a.length ? '' : 'Standard'), act: function () { o.level = 'audio'; o.idx = 0; drawOpts(); } },
        { label: 'Untertitel', val: curS, act: function () { o.level = 'sub'; o.idx = 0; drawOpts(); } },
        { label: 'Untertitelgröße', val: SIZES[prefs.subSize], act: function () { o.level = 'size'; o.idx = 0; drawOpts(); } }
      ];
      var germanForced = sc.filter(function (choice) {
        return choice.forced && langName(choice.lang) === 'Deutsch';
      })[0];
      if (germanForced) {
        items.unshift({ label: 'Deutsch · nur Fremdsprache', on: germanForced.on, act: function () {
          selectSub(germanForced); closeOpts();
        } });
      }
      if (S.vod && S.vod.ep.src !== 'xt' && S.vod.method === 'DirectPlay') {
        items.push({ label: 'Kein Ton? AAC-Ton versuchen', act: function () {
          var v = S.vod;
          v.startMs = Player.time() || v.pos; v.pos = v.startMs;
          v.method = 'Transcode'; v.applied = false;
          closeOpts(); startVod();
        } });
      }
    } else if (o.level === 'aspect') {
      Object.keys(ASPECTS).forEach(function (k) {
        items.push({ label: ASPECTS[k], on: prefs.aspect === k, act: function () {
          prefs.aspect = k; savePrefs(); Player.setAspect(k); back();
        } });
      });
    } else if (o.level === 'audio') {
      var tr = Player.tracks().audio;
      tr.forEach(function (t, j) {
        items.push({ label: audioLabel(t, j), on: t.selected, act: function () {
          if (!Player.selectAudio(t.index)) { toast('Diese Tonspur lässt sich nicht auswählen.'); }
          if (t.lang) { prefs.audioLang = t.lang; savePrefs(); }
          back();
        } });
      });
      if (!tr.length) { items.push({ label: 'Nur eine Tonspur', off: true }); }
    } else if (o.level === 'sub') {
      items.push({ label: 'Aus', on: S.sub.kind === 'off', act: function () { selectSub({ kind: 'off' }); back(); } });
      if (S.vod && S.vod.subs === null) { items.push({ label: 'Wird geladen …', off: true }); }
      subChoices().forEach(function (c) {
        items.push({ label: c.label, on: c.on, act: function () { selectSub(c); back(); } });
      });
    } else if (o.level === 'size') {
      ['s', 'm', 'l'].forEach(function (k) {
        items.push({ label: SIZES[k], on: prefs.subSize === k, act: function () {
          prefs.subSize = k; savePrefs(); applySubSize(); back();
        } });
      });
    }
    return items;
  }

  function drawOpts() {
    var o = S.opts;
    if (!o) { return; }
    var items = optItems();
    o.items = items;
    if (o.idx >= items.length) { o.idx = items.length - 1; }
    var h = '<h2 class="op-title">' + OPT_TITLES[o.level] + '</h2>';
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      h += '<div class="op-row' + (i === o.idx ? ' is-focus' : '') + (it.on ? ' is-on' : '') + (it.off ? ' is-off' : '') + '">' +
        esc(it.label) + (it.val !== undefined ? '<span class="op-val">' + esc(it.val) + '</span>' : '') + '</div>';
    }
    if (o.level === 'sub' && S.vod && S.vod.imageSubs) {
      h += '<p class="op-note">' + S.vod.imageSubs + ' Bildspuren kann Jellyfin direkt ins Video einblenden.</p>';
    }
    if (o.level === 'sub' && !S.vod && !subChoices().length) {
      h += '<p class="op-note">Dieser Sender liefert keine Untertitel.</p>';
    }
    if (o.level === 'main') {
      h += '<p class="op-note">Bildformat und Untertitelgröße gelten für alle Sender und Videos.</p>';
    }
    var panel = $('opts');
    panel.innerHTML = h;
    var row = panel.querySelector && panel.querySelector('.op-row.is-focus');
    if (row && row.offsetTop + row.offsetHeight > panel.scrollTop + panel.clientHeight) {
      panel.scrollTop = row.offsetTop + row.offsetHeight - panel.clientHeight;
    } else if (!o.idx) { panel.scrollTop = 0; }
    else if (row && row.offsetTop < panel.scrollTop) { panel.scrollTop = row.offsetTop; }
  }

  function optsKey(k) {
    var o = S.opts, items = o.items || [];
    if (k === KEY.UP) { o.idx = Math.max(0, o.idx - 1); drawOpts(); }
    else if (k === KEY.DOWN) { o.idx = Math.min(items.length - 1, o.idx + 1); drawOpts(); }
    else if (k === KEY.ENTER || (k === KEY.RIGHT && o.level === 'main')) {
      var it = items[o.idx];
      if (it && !it.off && it.act) { it.act(); }
    }
    else if (k === KEY.BACK || k === KEY.LEFT) {
      if (o.level !== 'main') { o.level = 'main'; o.idx = 0; drawOpts(); } else { closeOpts(); }
    }
    else if (k === KEY.GREEN) { closeOpts(); }
  }

  /* ---------- Einstellungen ---------- */
  var settings = { idx: 0, items: [] };

  function fmtDate(ts) {
    var t = parseInt(ts, 10);
    if (!t) { return 'unbegrenzt'; }
    var d = new Date(t * 1000);
    return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear();
  }

  function openSettings() {
    settings.returnView = S.view;
    var info = (S.user && S.user.info) || {};
    var diagnostic = Player.diagnostics ? Player.diagnostics() : null;
    $('settings-info').innerHTML =
      '<dl class="info">' +
      '<dt>Server</dt><dd>' + esc(S.iptv ? Api.server() : 'Jellyfin · ' + librarySource()) + '</dd>' +
      '<dt>Benutzer</dt><dd>' + esc(S.user ? S.user.name : 'Jellyfin-Mediathek') + '</dd>' +
      '<dt>Gültig bis</dt><dd>' + fmtDate(info.exp_date) + '</dd>' +
      '<dt>Verbindungen</dt><dd>' + esc(info.max_connections || '1') + ' gleichzeitig</dd>' +
      (diagnostic ? '<dt>Playerstatus</dt><dd>' + esc(diagnostic.engine + ' · ' + diagnostic.phase + ' · ' + diagnostic.state) + '</dd>' : '') +
      (diagnostic && diagnostic.error ? '<dt>Playerfehler</dt><dd>' + esc(diagnostic.error) + '</dd>' : '') +
      '</dl>';
    settings.idx = 0;
    hide($('toast'), true);
    closeOpts();
    showScreen('settings');
    drawSettings();
  }

  function drawSettings() {
    settings.items = [
      { label: 'Stream-Format: ' + (S.fmt === 'ts' ? 'MPEG-TS' : 'HLS'), act: function () {
        S.fmt = S.fmt === 'ts' ? 'm3u8' : 'ts'; store.set('fmt', S.fmt); drawSettings();
        if (S.playing) { startPlayback(); }
      } },
      { label: 'Bildformat: ' + ASPECTS[prefs.aspect], act: function () {
        var keys = Object.keys(ASPECTS);
        prefs.aspect = keys[(keys.indexOf(prefs.aspect) + 1) % keys.length]; savePrefs();
        Player.setAspect(prefs.aspect); drawSettings();
      } },
      { label: 'Live-Start: ' + (fastLive ? 'Schnell' : 'Stabil'), act: function () {
        fastLive = !fastLive; store.set('fastLive', fastLive); drawSettings();
      } },
      { label: 'Inhalte aktualisieren', act: function () {
        closeSettings(); refreshContent();
      } },
      { label: 'Abmelden', act: logout },
      { label: 'Schließen', act: closeSettings }
    ];
    if (serverChoiceEnabled()) { settings.items.splice(settings.items.length-2,0,{label:'IPTV-Server auswählen',act:changeProvider}); }
    var h = '';
    for (var i = 0; i < settings.items.length; i++) {
      h += '<div class="btn btn-wide' + (i === settings.idx ? ' is-focus' : '') + '">' + esc(settings.items[i].label) + '</div>';
    }
    $('settings-list').innerHTML = h;
  }

  function closeSettings() {
    if (settings.returnView === 'trend') { showScreen('trend'); drawTrend(); return; }
    if (settings.returnView === 'home') { showScreen('home'); drawHome(); return; }
    S.view = 'main';
    hide($('settings'), true);
    if (S.panel) { setZone(S.zone); }
  }

  function settingsKey(k) {
    if (k === KEY.UP) { settings.idx = Math.max(0, settings.idx - 1); drawSettings(); }
    else if (k === KEY.DOWN) { settings.idx = Math.min(settings.items.length - 1, settings.idx + 1); drawSettings(); }
    else if (k === KEY.ENTER) { settings.items[settings.idx].act(); }
    else if (k === KEY.BACK || k === KEY.BLUE) { closeSettings(); }
  }

  function logout() {
    resetSession();
    sessionToken += 1;
    S.iptv = false;
    Jf.reset();
    S.lib = { state: 'idle', err: '', series: [], movies: [], show: null, eps: [] };
    S.xt = newXt();
    store.del('creds');
    store.del('lastCh');
    S.user = null;
    $('in-user').value = ''; $('in-pass').value = '';
    loginError('');
    showScreen('login');
    loginFocus(0);
  }

  /* ---------- Beenden ---------- */
  var exitArmed = 0;

  function exitApp() {
    if (now() - exitArmed < 2500) {
      if (S.vod) { stopVod(false); }
      stopPlayback();
      try { tizen.application.getCurrentApplication().exit(); } catch (e) { window.close(); }
      return;
    }
    exitArmed = now();
    toast('Zum Beenden noch einmal Zurück drücken.');
  }

  /* ---------- Hinweise ---------- */
  var toastTimer = null;

  function toast(t) {
    var el = $('toast');
    el.textContent = t;
    hide(el, false);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { hide(el, true); }, 3200);
  }

  /* ---------- Tasten ---------- */
  function mainKey(k) {
    if (S.opts) { return optsKey(k); }
    if (S.vod && !S.panel) { return vodKey(k); }
    if (k >= 48 && k <= 57) { return numKey(String(k - 48)); }
    if (k >= 96 && k <= 105) { return numKey(String(k - 96)); }
    if (k === KEY.BLUE) { return openSettings(); }
    if (k === KEY.GREEN) { return openOpts(); }
    if (k === KEY.RED) {
      if (!S.panel) { return toggleFav(S.playing); }
      if (S.zone === 'grid') { return toggleFav(S.list[S.g.idx]); }
      return;
    }
    if (!S.panel) { return fullKey(k); }
    panelKey(k);
  }

  /* Maus in der PC-Vorschau; auf dem TV bleibt die Fernbedienung maßgeblich. */
  document.addEventListener('click', function (e) {
    var el = e.target, row = null;
    while (el && el !== document.body) {
      var selectedSeason = el.getAttribute && el.getAttribute('data-season');
      var selectedEpisode = el.getAttribute && el.getAttribute('data-episode');
      if (selectedSeason !== null && selectedSeason !== false && selectedSeason !== undefined && openedShow()) {
        seasonChoice = selectedSeason; seasonFocus = true; setEpisodes(S.list); setZone('season'); return;
      }
      if (selectedEpisode !== null && selectedEpisode !== false && selectedEpisode !== undefined && openedShow()) {
        libView.idx = Number(selectedEpisode); seasonFocus = false; setZone('list'); activateItem(libView.current(), 0); return;
      }
      var action = el.getAttribute && el.getAttribute('data-action');
      if (action && !search && !S.opts && (S.view !== 'trend' || !trend.title)) { runAction(action); return; }
      if (serverPicker && el.getAttribute && el.getAttribute('data-server-index') !== null) {
        serverPicker.idx = parseInt(el.getAttribute('data-server-index'),10); chooseServer(); return;
      }
      if (S.view === 'trend' && el.getAttribute) {
        if (el.id === 'trend-close') { closeTrendDetail(); return; }
        if (el.id === 'trend-play') { runTrendAction(); return; }
        var type = el.getAttribute('data-trend-type'), card = el.getAttribute('data-trend-card');
        if (type) { selectTrendType(type); return; }
        if (card) {
          var coordinates = card.split(':');
          chooseTrendCard(Number(coordinates[0]), Number(coordinates[1])); return;
        }
      }
      if (search && el.id === 'search-input') { search.input = true; renderSearch(); return; }
      if (search && el.getAttribute && el.getAttribute('data-search') !== null) { search.idx = parseInt(el.getAttribute('data-search'),10); chooseSearchResult(); return; }
      if (S.view === 'main' && S.panel && !S.opts && el.getAttribute && el.getAttribute('data-detail') !== null) {
        activateItem(libView.current(), parseInt(el.getAttribute('data-detail'), 10) || 0); return;
      }
      if (S.view === 'home' && el.getAttribute && el.getAttribute('data-home')) { openHomeTile(el.getAttribute('data-home')); return; }
      if (el.classList && (el.classList.contains('row-cat') || el.classList.contains('lrow') ||
          el.classList.contains('g-row') || el.classList.contains('op-row') ||
          (el.classList.contains('btn') && el.parentNode.id === 'settings-list'))) { row = el; break; }
      el = el.parentNode;
    }
    if (!row) { return; }
    actionIndex = -1;
    var index = Array.prototype.indexOf.call(row.parentNode.children, row);
    if (row.classList.contains('op-row') && S.opts) {
      S.opts.idx = index; optsKey(KEY.ENTER); return;
    }
    if (S.view === 'settings' && row.parentNode.id === 'settings-list') {
      settings.idx = index; settingsKey(KEY.ENTER); return;
    }
    if (S.view !== 'main' || !S.panel || S.opts) { return; }
    if (row.classList.contains('row-cat')) {
      var group = catsView.items[catsView.top + index];
      if (group) { chooseSidebar(group, true); }
    } else if (row.classList.contains('lrow')) {
      libView.idx = libView.top + index; setZone('list');
      if (libView.current().kind === 'movie') { setZone('detail'); } else { activateItem(libView.current(), 0); }
    } else if (row.classList.contains('g-row')) {
      S.g.idx = S.g.top + index; setZone('grid'); activateChannel(S.list[S.g.idx]);
    }
  });

  function fullKey(k) {
    if (k === KEY.UP || k === KEY.CH_UP) { zap(1); }
    else if (k === KEY.DOWN || k === KEY.CH_DOWN) { zap(-1); }
    else if (k === KEY.ENTER || k === KEY.CH_LIST || k === KEY.BACK) { openPanelAtPlaying(); }
    else if (k === KEY.RIGHT) { openOpts(); }
    else if (k === KEY.LEFT || k === KEY.INFO) { showInfobar(); }
  }

  function bodyZone() { return inLib() ? 'list' : 'grid'; }

  function panelKey(k) {
    if (k === KEY.YELLOW) { openSearch(); return; }
    if (k === KEY.CH_LIST && S.playing) { return closePanel(); }
    if (actionKey(k)) { return; }
    var z = S.zone;

    if (z === 'side') {
      if (k === KEY.UP) { if (catsView.move(-1)) { resetGuideTime(); chooseSidebar(catsView.current(), false); updateHints(); } else { enterActions(); } }
      else if (k === KEY.DOWN) {
        if (catsView.move(1)) { resetGuideTime(); chooseSidebar(catsView.current(), false); updateHints(); } else { enterActions(); }
      }
      else if (k === KEY.ENTER || k === KEY.RIGHT) {
        if (S.list.length || inLib()) { setZone(bodyZone()); }
        else { toast('Diese Gruppe ist leer.'); }
      }
      else if (k === KEY.BACK) { goBack(); }
      return;
    }

    if (z === 'grid') {
      if (k === KEY.UP) { gMove(-1); }
      else if (k === KEY.DOWN) { if (S.g.idx + 1 >= S.list.length) { enterActions(); } else { gMove(1); } }
      else if (k === KEY.CH_UP || k === KEY.PAGE_UP) { gMove(-(ROWS - 1)); }
      else if (k === KEY.CH_DOWN || k === KEY.PAGE_DOWN) { gMove(ROWS - 1); }
      else if (k === KEY.LEFT) { gTime(-1); }
      else if (k === KEY.RIGHT) { gTime(1); }
      else if (k === KEY.BACK) { setZone('side'); }
      else if (k === KEY.ENTER || k === KEY.PLAY || k === KEY.PLAYPAUSE) {
        var ch = S.list[S.g.idx];
        if (!ch) { return; }
        activateChannel(ch);
      }
      return;
    }

    if (openedShow() && (z === 'list' || z === 'season')) {
      if (k === KEY.BACK) { seasonFocus = false; return inXt() ? xtBack() : closeShow(); }
      if (z === 'season') {
        if (k === KEY.UP) { seasonMove(-1); }
        else if (k === KEY.DOWN) { seasonMove(1); }
        else if (k === KEY.RIGHT || k === KEY.ENTER) { seasonFocus = false; setZone('list'); }
        else if (k === KEY.LEFT) { seasonFocus = false; setZone('side'); }
      } else if (k === KEY.LEFT) {
        if (libView.idx > 0) { libView.move(-1); drawInfo(); }
        else { seasonFocus = true; setZone('season'); }
      } else if (k === KEY.RIGHT) { if (libView.move(1)) { drawInfo(); } }
      else if (k === KEY.UP) { setZone('detail'); }
      else if (k === KEY.DOWN) { enterActions(); }
      else if (k === KEY.ENTER || k === KEY.PLAY || k === KEY.PLAYPAUSE) { activateItem(libView.current(), 0); }
      return;
    }
    if (z === 'list') {
      var cols = libView.columns();
      if (cols > 1 && (k === KEY.LEFT || k === KEY.RIGHT || k === KEY.UP || k === KEY.DOWN)) {
        if (k === KEY.LEFT) {
          if (libView.idx % cols) { libView.move(-1); drawInfo(); } else { setZone('side'); }
        } else if (k === KEY.RIGHT) {
          if (libView.idx % cols < cols - 1) { libView.move(1); drawInfo(); }
        } else if (k === KEY.UP) {
          if (libView.idx >= cols) { libView.move(-cols); drawInfo(); } else if (libView.current()) { setZone('detail'); }
        } else if (Math.floor(libView.idx / cols) < Math.floor((libView.items.length - 1) / cols)) {
          libView.move(cols); drawInfo();
        } else { enterActions(); }
        return;
      }
      if (k === KEY.UP) { if (libView.move(-1)) { drawInfo(); } else if (libView.current()) { setZone('detail'); } }
      else if (k === KEY.DOWN) { if (libView.move(1)) { drawInfo(); } else { enterActions(); } }
      else if (k === KEY.CH_UP || k === KEY.PAGE_UP) { libView.move(-(cols > 1 ? cols : libView.rows() - 1)); drawInfo(); }
      else if (k === KEY.CH_DOWN || k === KEY.PAGE_DOWN) { libView.move(cols > 1 ? cols : libView.rows() - 1); drawInfo(); }
      else if (k === KEY.RIGHT) { if (libView.current()) { setZone('detail'); } }
      else if (k === KEY.LEFT || k === KEY.BACK) {
        if (inXt() && S.xt.path.length > 1) { xtBack(); } else if (S.lib.show) { closeShow(); } else { setZone('side'); }
      }
      else if (k === KEY.ENTER || k === KEY.PLAY || k === KEY.PLAYPAUSE) {
        if (k === KEY.ENTER && libView.current() && libView.current().kind === 'movie' && cols > 1) { setZone('detail'); }
        else { activateItem(libView.current(), 0); }
      }
      return;
    }

    if (z === 'detail') {
      if (k === KEY.RIGHT) { S.detailIdx = Math.min(Math.max(0, S.detailBtns - 1), S.detailIdx + 1); drawInfo(); }
      else if (k === KEY.LEFT) { if (S.detailIdx > 0) { S.detailIdx -= 1; drawInfo(); } else { setZone('list'); } }
      else if (k === KEY.DOWN || k === KEY.BACK) { setZone('list'); }
      else if (k === KEY.ENTER) { activateItem(libView.current(), S.detailIdx); }
    }
  }

  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    if (serverPicker) { e.preventDefault(); serverPickerKey(k); return; }
    if (search) {
      if (searchKey(k)) { e.preventDefault(); }
      return;
    }
    if (S.editing) {
      if (k === KEY.IME_DONE || k === KEY.ENTER) { e.preventDefault(); endEdit(true); }
      else if (k === KEY.IME_CANCEL || k === KEY.BACK || k === KEY.ESC) { e.preventDefault(); endEdit(false); }
      return;
    }
    if (k === KEY.ESC || k === KEY.BACKSPACE) { k = KEY.BACK; }
    e.preventDefault();
    if (S.view === 'login') { loginKey(k); }
    else if (S.view === 'home') { homeKey(k); }
    else if (S.view === 'trend') { trendKey(k); }
    else if (S.view === 'loading') { if (k === KEY.BACK) { exitApp(); } }
    else if (S.view === 'settings') { settingsKey(k); }
    else if (S.view === 'main') { mainKey(k); }
  });

  function registerKeys() {
    if (typeof tizen === 'undefined' || !tizen.tvinputdevice) { return; }
    var keys = ['ChannelUp', 'ChannelDown', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue', 'ChannelList', 'Info',
      '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
      'MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind'];
    for (var i = 0; i < keys.length; i++) {
      try { tizen.tvinputdevice.registerKey(keys[i]); } catch (e) {}
    }
  }

  /* App in den Hintergrund: anhalten; beim Zurückkommen weitermachen */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (S.vod) {
        clearInterval(vodTick); clearTimeout(seekTimer);
        var t = Player.time();
        if (t > 0) { S.vod.pos = t; }
        S.vod.startMs = S.vod.pos; S.vod.seekTarget = null; S.vod.applied = false;
        if (S.vod.reported) { vodReport('progress', S.vod, S.vod.pos, true); }
        clearInterval(subTimer);
        Player.stop(); setBuffering(false);
        return;
      }
      stopPlayback();
    }
    else if (S.vod && S.view === 'main') { startVod(); }
    else if (S.playing && (S.view === 'main' || S.view === 'settings')) { startPlayback(); }
  });

  function tickClock() {
    $('clock').textContent = hhmm(now());
    $('home-clock').textContent = hhmm(now());
    if (S.view === 'main' && S.panel && !inLib()) {
      /* läuft die Zeit aus dem Fenster, rückt die Zeitleiste mit */
      if (S.g.t0 < earliest()) { S.g.t0 = earliest(); if (S.g.ft < now()) { S.g.ft = now(); } drawGuide(); drawInfo(); }
      else { drawGuide(); drawInfo(); }
    }
  }

  /* ---------- Start ---------- */
  function init() {
    registerKeys();
    applySubSize();
    Player.setAspect(prefs.aspect);
    tickClock();
    setInterval(tickClock, 20000);
    updateServerLabel(); hide($('btn-server'),!serverChoiceEnabled()); cls($('screen-login'),'has-discovery',serverChoiceEnabled());
    hide($('btn-nas'), !Jf.enabled());
    $('btn-remember').textContent = 'Zugang merken: ' + (rememberLogin ? 'Ein' : 'Aus');
    $('btn-remember').setAttribute('aria-pressed', rememberLogin ? 'true' : 'false');
    if (!rememberLogin) { store.del('creds'); }
    var c = rememberLogin ? store.get('creds', null) : null;
    if (c && typeof c.u === 'string' && typeof c.p === 'string' && c.u && c.p && c.serverMode === 'auto' && automaticAvailable() && automaticBindingMatches(c)) {
      automaticServerMode = true; updateServerLabel(); startSession(c.u,c.p,0);
    }
    else if (c && typeof c.u === 'string' && typeof c.p === 'string' && c.u && c.p && c.serverMode !== 'auto' && c.server === selectedServerUrl()) {
      automaticServerMode = false; updateServerLabel(); startSession(c.u, c.p, 3);
    }
    else if (rememberLogin && APP_CONFIG.iptvLogin &&
             APP_CONFIG.iptvLogin.server === selectedServerUrl() &&
             store.get('configuredIptvServer', '') !== APP_CONFIG.iptvLogin.server &&
             APP_CONFIG.iptvLogin.user && APP_CONFIG.iptvLogin.pass) {
      store.set('configuredIptvServer', APP_CONFIG.iptvLogin.server);
      automaticServerMode = false;
      updateServerLabel();
      startSession(APP_CONFIG.iptvLogin.user, APP_CONFIG.iptvLogin.pass, 3);
    }
    else if (c && typeof c.u === 'string' && typeof c.p === 'string' && c.u && c.p) {
      $('in-user').value = c.u; $('in-pass').value = c.p;
      showScreen('login'); loginFocus(0);
      loginError(c.server ? 'Der gemerkte Zugang gehört zu einem anderen Server. Bitte zuerst den passenden Server auswählen.' : 'Der gemerkte Zugang hat keine Serverbindung. Bitte Server prüfen und erneut verbinden.');
    }
    else { showScreen('login'); loginFocus(0); }
  }

  init();
})();
