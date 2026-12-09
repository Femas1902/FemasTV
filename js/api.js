/* Xtream-Codes-Schnittstelle (player_api.php) */
var Api = (function () {
  'use strict';
  var creds = { user: '', pass: '' };
  var selectedServer = '', availableServers = [], discoveryRequest = 0;
  var automaticLogin = null;

  function cancelAutomatic() {
    var attempt = automaticLogin;
    automaticLogin = null;
    if (attempt) {
      attempt.cancelled = true;
      if (typeof attempt.abort === 'function') { attempt.abort(); }
    }
  }

  function get(url, timeout, cb, maxLength) {
    var xhr = new XMLHttpRequest();
    var done = false;
    function finish(err, data) { if (done) { return; } done = true; cb(err, data); }
    try {
      xhr.open('GET', url, true);
      xhr.timeout = timeout || 20000;
      xhr.withCredentials = false;
    } catch (e) { return finish('network'); }
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4) { return; }
      if (xhr.status >= 200 && xhr.status < 300) {
        var data;
        if (maxLength && xhr.responseText.length > maxLength) { return finish('limit'); }
        try { data = JSON.parse(xhr.responseText); } catch (e) { return finish('parse'); }
        finish(null, data);
      } else if (xhr.status === 0) {
        /* Status 0 kommt auch bei Zeitüberschreitung; ontimeout soll Vorrang haben */
        setTimeout(function () { finish('network'); }, 0);
      } else {
        finish('http' + xhr.status);
      }
    };
    xhr.ontimeout = function () { finish('timeout'); };
    xhr.onerror = function () { setTimeout(function () { finish('network'); }, 0); };
    try { xhr.send(); } catch (e2) { finish('network'); }
    return function () {
      if (done) { return; }
      done = true;
      try { if (typeof xhr.abort === 'function') { xhr.abort(); } } catch (abortError) {}
    };
  }

  function configuredBase() { return String(APP_CONFIG.server || '').replace(/\/+$/, ''); }
  function base() { return selectedServer || configuredBase(); }

  /* Deliberately narrow URL grammar for anonymous discovery. Do not let browser
     URL coercion turn encoded/abbreviated numeric hosts into private addresses.
     Public DNS resolution/redirect targets still require platform enforcement. */
  function publicHost(host) {
    if (/^[0-9.]+$/.test(host)) {
      var parts = host.split('.'), ip = [], i;
      if (parts.length !== 4) { return false; }
      for (i = 0; i < parts.length; i++) {
        if (!/^(0|[1-9][0-9]{0,2})$/.test(parts[i]) || Number(parts[i]) > 255) { return false; }
        ip.push(Number(parts[i]));
      }
      if (ip[0] === 0 || ip[0] === 10 || ip[0] === 127 || ip[0] >= 224 ||
          (ip[0] === 100 && ip[1] >= 64 && ip[1] <= 127) ||
          (ip[0] === 169 && ip[1] === 254) ||
          (ip[0] === 172 && ip[1] >= 16 && ip[1] <= 31) ||
          (ip[0] === 192 && (ip[1] === 168 || (ip[1] === 0 && (ip[2] === 0 || ip[2] === 2)))) ||
          (ip[0] === 198 && (ip[1] === 18 || ip[1] === 19 || (ip[1] === 51 && ip[2] === 100))) ||
          (ip[0] === 203 && ip[1] === 0 && ip[2] === 113)) { return false; }
      return true;
    }
    if (host.length > 253 || !/^[a-z0-9.-]+$/.test(host)) { return false; }
    var labels = host.split('.');
    if (labels.length < 2 || !/^[a-z]{2,63}$/.test(labels[labels.length - 1])) { return false; }
    if (/\.(localhost|local|localdomain|internal|lan|home|test|invalid|onion)$/.test(host) || /(^|\.)localhost(\.|$)/.test(host)) { return false; }
    for (var j = 0; j < labels.length; j++) {
      if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(labels[j])) { return false; }
    }
    return true;
  }

  function publicUrl(value, allowPath) {
    if (typeof value !== 'string' || value.length > 2048 || /[^\x21-\x7e]/.test(value)) { return null; }
    var match = /^https:\/\/([a-z0-9.-]+)(?::([0-9]{1,5}))?(\/[^?#]*)?$/i.exec(value);
    if (!match) { return null; }
    var host = match[1].toLowerCase(), port = match[2] ? Number(match[2]) : 443;
    var path = match[3] || '';
    if (!publicHost(host) || port < 1 || port > 65535) { return null; }
    if (allowPath) {
      if (!/^\/[a-z0-9._~!$&'()*+,;=:@\/-]*$/i.test(path || '/')) { return null; }
      if (/(^|\/)\.{1,2}(\/|$)/.test(path)) { return null; }
    } else if (path && path !== '/') { return null; }
    var origin = 'https://' + host + (port === 443 ? '' : ':' + port);
    return allowPath ? origin + path : origin;
  }

  function loadServers(cb, owner) {
    if (owner !== automaticLogin || !owner) { cancelAutomatic(); }
    var request = ++discoveryRequest;
    availableServers = [];
    var url = publicUrl(APP_CONFIG.discoveryUrl, true);
    if (!url) { cb('discovery-config', []); return; }
    /* The endpoint receives neither login credentials nor authorization headers. */
    return get(url, 15000, function(err, data) {
      if (request !== discoveryRequest) { cb('discovery-stale', []); return; }
      if (err) { cb(err, []); return; }
      if (!data || !(data.status === true || data.status === 'true')) { cb('discovery-status', []); return; }
      if (!(data.data instanceof Array)) { cb('parse', []); return; }
      if (data.data.length > 64) { cb('limit', []); return; }
      var servers = [], seen = {};
      for (var i = 0; i < data.data.length; i++) {
        var entry = data.data[i];
        if (!entry || typeof entry.portal_type !== 'string' || entry.portal_type.toLowerCase() !== 'xc') { continue; }
        var origin = publicUrl(entry.baseUrl, false);
        if (!origin || seen[origin]) { continue; }
        seen[origin] = true;
        servers.push({url:origin,name:origin.slice(8)});
      }
      if (!servers.length) { cb('discovery-empty', []); return; }
      availableServers = servers.map(function(server) { return server.url; });
      cb(null, servers);
    }, 131072);
  }

  function setServer(url) {
    cancelAutomatic();
    /* Only the trusted configured default or an explicitly discovered origin
       may be selected. No selection performs a login or any network request. */
    var original = configuredBase();
    if (original && typeof url === 'string' && url.replace(/\/+$/, '') === original) { selectedServer = ''; return true; }
    var origin = publicUrl(url, false);
    if (!origin || availableServers.indexOf(origin) < 0) { return false; }
    selectedServer = origin;
    return true;
  }

  function apiUrl(action, extra) {
    var u = base() + '/player_api.php?username=' + encodeURIComponent(creds.user) +
      '&password=' + encodeURIComponent(creds.pass);
    if (action) { u += '&action=' + action; }
    if (extra) { u += extra; }
    return u;
  }

  function loginAutomatic(cb, onProgress) {
    cancelAutomatic();
    var attempt = {cancelled:false,abort:null,serial:0};
    automaticLogin = attempt;
    var account = {user:creds.user,pass:creds.pass};
    function current() { return automaticLogin === attempt && !attempt.cancelled; }
    function finish(err, info) {
      if (!current()) { return; }
      automaticLogin = null;
      attempt.abort = null;
      cb(err, info);
    }
    function cancel() { if (current()) { cancelAutomatic(); } }
    var allowed = [], configured = APP_CONFIG.automaticServerOrigins;
    if (Array.isArray(configured)) {
      for (var ai = 0; ai < configured.length; ai++) {
        var origin = publicUrl(configured[ai], false);
        if (origin && allowed.indexOf(origin) < 0) { allowed.push(origin); }
      }
    }
    if (!allowed.length || allowed.length > 8) { finish('auto-config'); return cancel; }
    var discoverySerial = ++attempt.serial;
    var abortDiscovery = loadServers(function(err, servers) {
      if (!current()) { return; }
      attempt.abort = null;
      if (err) { finish(err); return; }
      var candidates = servers.filter(function(server) { return allowed.indexOf(server.url) >= 0; });
      if (!candidates.length) { finish('auto-no-servers'); return; }
      var nextIndex = 0, authOnly = true, discovery = discoveryRequest;
      function next() {
        if (!current()) { return; }
        if (discovery !== discoveryRequest) { finish('discovery-stale'); return; }
        if (nextIndex >= candidates.length) { finish(authOnly ? 'auth' : 'auto-unavailable'); return; }
        var server = candidates[nextIndex++], serial = ++attempt.serial;
        if (typeof onProgress === 'function') { onProgress({index:nextIndex,total:candidates.length,server:server.url}); }
        if (!current()) { return; }
        var url = server.url + '/player_api.php?username=' + encodeURIComponent(account.user) +
          '&password=' + encodeURIComponent(account.pass);
        var abort = get(url, 10000, function(loginErr, data) {
          if (!current() || discovery !== discoveryRequest) { return; }
          attempt.abort = null;
          if (loginErr) { authOnly = false; next(); return; }
          var info = data && data.user_info;
          if (!info || String(info.auth) !== '1' || String(info.status || '').toLowerCase() !== 'active') { next(); return; }
          /* Commit the destination only after this exact account succeeded. */
          selectedServer = server.url;
          finish(null, info);
        }, 131072);
        if (current() && attempt.serial === serial) { attempt.abort = abort; }
      }
      next();
    }, attempt);
    if (current() && attempt.serial === discoverySerial) { attempt.abort = abortDiscovery; }
    return cancel;
  }

  return {
    server: function () { return base().replace(/^https?:\/\//, ''); },
    serverUrl: function () { return base(); },
    loadServers: loadServers,
    setServer: setServer,
    loginAutomatic: loginAutomatic,
    setCreds: function (u, p) { cancelAutomatic(); creds.user = u; creds.pass = p; },
    login: function (cb) {
      cancelAutomatic();
      get(apiUrl(), 15000, function (err, d) {
        if (err) { return cb(err); }
        if (!d || !d.user_info || String(d.user_info.auth) !== '1') { return cb('auth'); }
        var st = d.user_info.status;
        if (st && String(st).toLowerCase() !== 'active') { return cb('status:' + st); }
        cb(null, d.user_info);
      });
    },
    categories: function (cb) { get(apiUrl('get_live_categories'), 30000, cb); },
    streams: function (cb) { get(apiUrl('get_live_streams'), 90000, cb); },
    shortEpg: function (id, cb) {
      get(apiUrl('get_short_epg', '&stream_id=' + encodeURIComponent(id) + '&limit=12'), 10000, cb);
    },
    streamUrl: function (id, fmt) {
      return base() + '/live/' + encodeURIComponent(creds.user) + '/' +
        encodeURIComponent(creds.pass) + '/' + id + '.' + (fmt || 'ts');
    },
    /* Filme und Serien des Anbieters */
    vodCategories: function (cb) { get(apiUrl('get_vod_categories'), 30000, cb); },
    vodStreams: function (cat, cb) { get(apiUrl('get_vod_streams', cat === null ? '' : '&category_id=' + encodeURIComponent(cat)), 90000, cb); },
    vodInfo: function (id, cb) { get(apiUrl('get_vod_info', '&vod_id=' + encodeURIComponent(id)), 15000, cb); },
    seriesCategories: function (cb) { get(apiUrl('get_series_categories'), 30000, cb); },
    seriesList: function (cat, cb) { get(apiUrl('get_series', cat === null ? '' : '&category_id=' + encodeURIComponent(cat)), 90000, cb); },
    seriesInfo: function (id, cb) { get(apiUrl('get_series_info', '&series_id=' + encodeURIComponent(id)), 30000, cb); },
    movieUrl: function (id, ext) {
      return base() + '/movie/' + encodeURIComponent(creds.user) + '/' +
        encodeURIComponent(creds.pass) + '/' + id + '.' + (ext || 'mp4');
    },
    episodeUrl: function (id, ext) {
      return base() + '/series/' + encodeURIComponent(creds.user) + '/' +
        encodeURIComponent(creds.pass) + '/' + id + '.' + (ext || 'mp4');
    }
  };
})();
