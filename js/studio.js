// ============================================================
// Tour Studio — creator app එක
// ------------------------------------------------------------
// Event organizer තැනට tour එකක් හදලා publish කරන එක:
//   1. Tour + stops + models/media හදන්න
//   2. 🚀 Publish → files Supabase Storage එකට, config එක
//      tours table එකට save වෙනවා
//   3. Printable QR එක ලැබෙනවා — scan කළාම player එක (?t=ID)
//      විවෘත වෙලා stops වලට ගිහින් animals බලන්න පුළුවන්
// GitHub විදිහටත් වැඩ කරනවා: config.js download කරලා repo
// එකට files එක්ක දාන්න පුළුවන්.
// ============================================================
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var DEG = Math.PI / 180;
  var EARTH_R = 6371000;
  var LS_DRAFT = 'tourStudio.draft.v1';
  var SUPA = window.SUPABASE_CONFIG || {};
  var LANG = 'si';
  function t(en, si) { return LANG === 'en' ? en : si; }
  // ---------- organizer session (Supabase Auth) ----------
  var LS_SESSION = 'tourStudio.session.v1';
  var session = null;
  function parseJwtExp(token) {
    try {
      var parts = String(token).split('.');
      if (parts.length < 2) return null;
      var b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      var payload = JSON.parse(atob(b64));
      return payload && payload.exp ? payload.exp : null;
    } catch (e) { return null; }
  }
  function loadSession() {
    try {
      var raw = localStorage.getItem(LS_SESSION);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return (parsed && parsed.access_token) ? parsed : null;
    } catch (e) { return null; }
  }
  function storeSession(next) {
    session = next;
    try {
      if (next) localStorage.setItem(LS_SESSION, JSON.stringify(next));
      else localStorage.removeItem(LS_SESSION);
    } catch (e) {}
  }
  function getSession() { return session; }
  function authHeaders(extra) {
    var h = {
      apikey: SUPA.anonKey,
      Authorization: 'Bearer ' + (session && session.access_token ? session.access_token : SUPA.anonKey)
    };
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fmt(n, dp) { return Number(n).toFixed(dp == null ? 1 : dp); }
  function numOrNull(v) { var n = parseFloat(v); return isFinite(n) ? n : null; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function slugify(s) {
    return String(s || 'tour').toLowerCase().trim()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'tour';
  }
  function sanitizeFileName(name) {
    return String(name || 'file').replace(/[^\w.\-]+/g, '-');
  }
  function haversine(a, b) {
    var dLat = (b.lat - a.lat) * DEG, dLon = (b.lon - a.lon) * DEG;
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(s)));
  }
  function offsetPos(p, bearingDeg, distM) {
    var brg = bearingDeg * DEG, d = distM / EARTH_R;
    var lat1 = p.lat * DEG, lon1 = p.lon * DEG;
    var lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brg));
    var lon2 = lon1 + Math.atan2(Math.sin(brg) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
    var lonDeg = lon2 / DEG;
    lonDeg = ((lonDeg % 360) + 540) % 360 - 180;
    return { lat: lat2 / DEG, lon: lonDeg };
  }

  // ---------- state ----------
  var state = null;
  var files = {};            // {'0:glb': File, '0:audio': File, 'map': File, ...}
  var selectedStop = 0;
  var saveTimer = null;
  var toastTimer = null;

  function defaultConfig() {
    return {
      location: { lat: 7.08839, lon: 79.92019 },
      radiusM: 80, yawOffsetDeg: 0, mirror: false, invertPitch: false, smooth: 0.22,
      tour: { id: 'my-tour', title: 'ඔබේ වීදියේ ඩයිනොසර්', subtitle: '', emoji: '', checkRadiusM: 10, mapImage: '', mapBounds: null, mapOpen: true, type: 'tour', talkingAnim: true },
      models: []
    };
  }
  function blankStop(n) {
    return {
      species: 'trike', name: 'Animal ' + n, title: '', color: 0xe0a458,
      lat: null, lon: null, yawDeg: null,
      glb: '', targetLengthM: 9, maxHeightM: 3.4, glbYawDeg: 90,
      desc: '', image: '', audio: '', voice: '', link: '', linkLabel: '', checkRadiusM: 0,
      animClip: '', animKeys: null,
      boardImage: '', boardText: '', boardColor: '#ffd23f', boardWidthM: 4,
      gamePoints: 0, gameAward: '', gameSay: '', autoSpeak: false, triggerRadiusM: 0, pickable: false,
      video: '', videoLink: '', guideTransport: '', guideTicket: '', guideHours: ''
    };
  }
  function normalizeImported(cfg) {
    var c = defaultConfig();
    if (!cfg || typeof cfg !== 'object') return c;
    ['radiusM', 'yawOffsetDeg', 'mirror', 'invertPitch', 'smooth'].forEach(function (k) {
      if (cfg[k] != null) c[k] = cfg[k];
    });
    if (cfg.location && isFinite(cfg.location.lat) && isFinite(cfg.location.lon)) {
      c.location = { lat: +cfg.location.lat, lon: +cfg.location.lon };
    }
    if (cfg.tour) Object.keys(cfg.tour).forEach(function (k) { c.tour[k] = cfg.tour[k]; });
    var models = Array.isArray(cfg.models) ? cfg.models : [];
    c.models = models.map(function (m) {
      var s = blankStop(1);
      s.species = m.species || 'trike';
      s.name = m.name || 'Animal';
      s.title = m.title || '';
      if (m.color != null) s.color = m.color;
      s.yawDeg = (m.yawDeg != null ? +m.yawDeg : null);
      s.glb = m.glb || '';
      s.targetLengthM = m.targetLengthM || 0;
      s.maxHeightM = m.maxHeightM || 0;
      s.glbYawDeg = m.glbYawDeg || 0;
      s.desc = m.desc || ''; s.image = m.image || ''; s.audio = m.audio || ''; s.voice = m.voice || '';
      s.link = m.link || ''; s.linkLabel = m.linkLabel || '';
      s.checkRadiusM = m.checkRadiusM || 0;
      s.animClip = m.animClip || '';
      s.animKeys = (m.animKeys && Array.isArray(m.animKeys.keys)) ? JSON.parse(JSON.stringify(m.animKeys)) : null;
      s.boardImage = m.boardImage || '';
      s.boardText = m.boardText || '';
      s.boardColor = m.boardColor || '#ffd23f';
      s.boardWidthM = +m.boardWidthM || 4;
      s.gamePoints = +m.gamePoints || 0;
      s.gameAward = m.gameAward || '';
      s.gameSay = m.gameSay || '';
      s.autoSpeak = !!m.autoSpeak;
      s.triggerRadiusM = +m.triggerRadiusM || 0;
      s.pickable = !!m.pickable;
      s.video = m.video || '';
      s.videoLink = m.videoLink || '';
      s.guideTransport = m.guideTransport || '';
      s.guideTicket = m.guideTicket || '';
      s.guideHours = m.guideHours || '';
      s.lat = (m.lat != null ? +m.lat : null);
      s.lon = (m.lon != null ? +m.lon : null);
      if (s.lat == null && m.bearingDeg != null && c.location) {
        var a = offsetPos(c.location, +m.bearingDeg, +(m.distanceM || 0));
        s.lat = a.lat; s.lon = a.lon;
      }
      return s;
    });
    return c;
  }

  // ---------- config builders (Publish / GitHub download දෙකටම) ----------
  function resolveAsset(i, field, current, mode, opts) {
    var f = opts.files ? opts.files[i + ':' + field] : null;
    if (f) {
      if (mode === 'remote') return opts.urlFor(i, field, f);
      return (field === 'glb' ? 'Models/' : 'Media/') + sanitizeFileName(f.name);
    }
    return current || '';
  }
  function resolveGuideValue(cfg, mode, opts) {
    var f = opts.files ? opts.files['guide'] : null;
    if (f) {
      if (mode === 'remote') return opts.urlFor('guide', 'glb', f);
      return 'Models/' + sanitizeFileName(f.name);
    }
    return (cfg.tour && cfg.tour.guideGlb) || '';
  }
  function resolveMapValue(cfg, mode, opts) {
    var f = opts.files ? opts.files['map'] : null;
    if (f) {
      if (mode === 'remote') return opts.urlFor('map', 'image', f);
      return 'Media/' + sanitizeFileName(f.name);
    }
    return (cfg.tour && cfg.tour.mapImage) || '';
  }
  function buildStop(m, i, mode, opts) {
    var s = { species: m.species || 'trike', name: m.name || 'Animal' };
    if (m.title) s.title = m.title;
    if (m.color != null) s.color = m.color;
    if (m.lat != null && m.lon != null && isFinite(m.lat) && isFinite(m.lon)) {
      s.lat = +m.lat; s.lon = +m.lon;
    } else if (m.bearingDeg != null) {
      s.bearingDeg = +m.bearingDeg; s.distanceM = +(m.distanceM || 0);
    }
    if (m.yawDeg != null && m.yawDeg !== '') s.yawDeg = +m.yawDeg;
    var glb = resolveAsset(i, 'glb', m.glb, mode, opts);
    if (glb) s.glb = glb;
    if (m.targetLengthM) s.targetLengthM = +m.targetLengthM;
    if (m.maxHeightM) s.maxHeightM = +m.maxHeightM;
    if (m.glbYawDeg) s.glbYawDeg = +m.glbYawDeg;
    if (m.desc) s.desc = m.desc;
    ['image', 'audio', 'voice'].forEach(function (f) {
      var v = resolveAsset(i, f, m[f], mode, opts);
      if (v) s[f] = v;
    });
    if (m.link) s.link = m.link;
    if (m.linkLabel) s.linkLabel = m.linkLabel;
    if (m.checkRadiusM) s.checkRadiusM = +m.checkRadiusM;
    if (m.animClip) s.animClip = m.animClip;
    if (m.animKeys && Array.isArray(m.animKeys.keys) && m.animKeys.keys.length) {
      try { s.animKeys = JSON.parse(JSON.stringify(m.animKeys)); } catch (e) {}
    }
    var boardV = resolveAsset(i, 'board', m.boardImage, mode, opts);
    if (boardV) s.boardImage = boardV;
    if (m.boardText) s.boardText = m.boardText;
    if (m.boardColor) s.boardColor = m.boardColor;
    if (m.boardWidthM) s.boardWidthM = +m.boardWidthM;
    if (m.gamePoints) s.gamePoints = +m.gamePoints;
    if (m.gameAward) s.gameAward = m.gameAward;
    if (m.gameSay) s.gameSay = m.gameSay;
    if (m.autoSpeak) s.autoSpeak = true;
    if (m.triggerRadiusM) s.triggerRadiusM = +m.triggerRadiusM;
    if (m.pickable) s.pickable = true;
    var videoV = resolveAsset(i, 'video', m.video, mode, opts);
    if (videoV) s.video = videoV;
    if (m.videoLink) s.videoLink = m.videoLink;
    if (m.guideTransport) s.guideTransport = m.guideTransport;
    if (m.guideTicket) s.guideTicket = m.guideTicket;
    if (m.guideHours) s.guideHours = m.guideHours;
    return s;
  }
  function buildConfig(cfg, mode, opts) {
    opts = opts || {};
    var tour = {
      id: (cfg.tour && cfg.tour.id) || 'tour',
      title: (cfg.tour && cfg.tour.title) || '',
      checkRadiusM: (cfg.tour && cfg.tour.checkRadiusM) || 10,
      mapImage: resolveMapValue(cfg, mode, opts),
      mapBounds: (cfg.tour && cfg.tour.mapBounds) || null,
      mapOpen: !cfg.tour || cfg.tour.mapOpen !== false,
      type: (cfg.tour && ['game', 'guide'].indexOf(cfg.tour.type) >= 0) ? cfg.tour.type : 'tour',
      guideGlb: resolveGuideValue(cfg, mode, opts),
      talkingAnim: !cfg.tour || cfg.tour.talkingAnim !== false
    };
    if (cfg.tour && cfg.tour.subtitle) tour.subtitle = cfg.tour.subtitle;
    if (cfg.tour && cfg.tour.emoji) tour.emoji = cfg.tour.emoji;
    return {
      location: { lat: +cfg.location.lat, lon: +cfg.location.lon },
      radiusM: cfg.radiusM || 80,
      yawOffsetDeg: 0, mirror: false, invertPitch: false, smooth: 0.22,
      tour: tour,
      models: (cfg.models || []).map(function (m, i) { return buildStop(m, i, mode, opts); })
    };
  }
  function configToJS(obj) {
    return 'window.DINO_CONFIG = ' + JSON.stringify(obj, null, 2) + ';\n';
  }

  // ---------- QR ----------
  function makeQrSvg(text) {
    var lib = (typeof window !== 'undefined' && window.qrcode) || null;
    if (!lib) return '';
    var qr = lib(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
  }
  function playerUrl(tourId) {
    var href = (window.location && window.location.href) || '';
    var base = href.split('studio.html')[0];
    if (!base || base === href && href.indexOf('studio.html') < 0) base = href.replace(/\/?[^/]*$/, '/');
    return base + 'index.html?t=' + encodeURIComponent(tourId);
  }

  // ---------- Supabase REST ----------
  function storagePath(tourId, key, field, file) {
    var safe = sanitizeFileName(file.name);
    if (key === 'map') return tourId + '/map/' + safe;
    return tourId + '/stops/' + (parseInt(key, 10) + 1) + '-' + field + '-' + safe;
  }
  function publicUrl(path) {
    return SUPA.url + '/storage/v1/object/public/tour-assets/' +
      path.split('/').map(encodeURIComponent).join('/');
  }
  function supaHeaders(extra) { return authHeaders(extra); }
  function uploadFile(path, file) {
    var url = SUPA.url + '/storage/v1/object/tour-assets/' +
      path.split('/').map(encodeURIComponent).join('/');
    return fetch(url, {
      method: 'POST',
      headers: supaHeaders({ 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'true' }),
      body: file
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) {
        throw new Error('File upload failed (' + r.status + '): ' + t.slice(0, 220));
      });
    });
  }
  function upsertTourRow(tourId, cfg) {
    return fetch(SUPA.url + '/rest/v1/tours', {
      method: 'POST',
      headers: supaHeaders({ 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify({ id: tourId, title: cfg.tour.title || tourId, config: cfg, updated_at: new Date().toISOString() })
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) {
        var low = String(t || '').toLowerCase();
        if (r.status === 403 || low.indexOf('permission denied') >= 0 || low.indexOf('42501') >= 0) {
          throw new Error('Tour save failed (403): database permission එක මදි — organizer account එකට save කරන්න අවසරය දීලා නැහැ. නැවත Publish කරන්න (තවමත් හරි නැත්නම් admin ට කියන්න)');
        }
        throw new Error('Tour save failed (' + r.status + '): ' + t.slice(0, 220));
      });
    });
  }

  // ---------- Supabase Auth (organizer login) ----------
  function authPost(path, body) {
    return fetch(SUPA.url + '/auth/v1/' + path, {
      method: 'POST',
      headers: { apikey: SUPA.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) {
          var msg = (j && (j.msg || j.message || j.error_description)) || ('HTTP ' + r.status);
          throw new Error(translateAuthError(msg, r.status));
        }
        return j;
      });
    });
  }
  function translateAuthError(msg, status) {
    var m = String(msg || '').toLowerCase();
    if (m.indexOf('invalid login credentials') >= 0) return 'Email එක හෝ password එක වැරදියි — account එකක් නැත්නම් මුලින්ම "අලුත් account එකක් හදන්න" ඔබන්න';
    if (m.indexOf('already registered') >= 0 || m.indexOf('already been registered') >= 0) return 'මේ email එකේ account එකක් දැනටමත් තියෙනවා — "Sign in" ඔබන්න';
    if (m.indexOf('email not confirmed') >= 0) return 'Email එක තාම තහවුරු වෙලා නැහැ — inbox එකේ confirm link එකෙන් තහවුරු කරලා sign in වෙන්න';
    if (m.indexOf('password should be') >= 0 || m.indexOf('at least 6') >= 0) return 'Password එක අඩුම අකුරු 6ක් ඕනේ';
    if (m.indexOf('invalid') >= 0 && m.indexOf('email') >= 0) return 'Email address එක වැරදියි — හරි email එකක් දාන්න';
    if (m.indexOf('signup') >= 0 && m.indexOf('disabled') >= 0) return 'දැනට අලුත් accounts හැදීම বন্ধයි — organizer ට කියන්න';
    if (m.indexOf('rate') >= 0 || m.indexOf('too many') >= 0) return 'උත්සාහ වැඩියි — ටික වෙලාවකින් ආයෙත් උත්සාහ කරන්න';
    if (status === 429) return 'උත්සාහ වැඩියි — ටික වෙලාවකින් ආයෙත් උත්සාහ කරන්න';
    return msg || ('HTTP ' + status);
  }
  function sessionFromResponse(j) {
    if (j && j.access_token) {
      return {
        access_token: j.access_token,
        refresh_token: j.refresh_token || null,
        expires_at: j.expires_in ? Math.floor(Date.now() / 1000) + j.expires_in : parseJwtExp(j.access_token),
        email: (j.user && j.user.email) || null
      };
    }
    return null;
  }
  function signIn(email, password) {
    return authPost('token?grant_type=password', { email: email, password: password }).then(function (j) {
      var next = sessionFromResponse(j);
      if (!next) throw new Error('Login වුණේ නැහැ');
      storeSession(next);
      return next;
    });
  }
  function signUp(email, password) {
    return authPost('signup', { email: email, password: password }).then(function (j) {
      var next = sessionFromResponse(j);
      if (next) { storeSession(next); return next; }
      var err = new Error('Account එක හැදුණා — email එකට ගිය confirm link එකෙන් තහවුරු කරලා sign in වෙන්න');
      err.needsConfirm = true;
      throw err;
    });
  }
  function refreshSession() {
    if (!session || !session.refresh_token) return Promise.resolve(session);
    return authPost('token?grant_type=refresh_token', { refresh_token: session.refresh_token }).then(function (j) {
      var next = sessionFromResponse(j);
      if (next) { next.email = next.email || session.email; storeSession(next); }
      return next || session;
    }).catch(function () { return session; });
  }
  function ensureFreshSession() {
    if (!session) return Promise.resolve(null);
    var exp = session.expires_at || parseJwtExp(session.access_token);
    if (exp && exp - Math.floor(Date.now() / 1000) < 120) return refreshSession();
    return Promise.resolve(session);
  }
  function signOut() { storeSession(null); }
  function changePassword(newPassword) {
    if (!session) return Promise.reject(new Error('මුලින්ම login වෙන්න'));
    if (!newPassword || newPassword.length < 6) return Promise.reject(new Error('Password එක අඩුම අකුරු 6ක් ඕනේ'));
    return fetch(SUPA.url + '/auth/v1/user', {
      method: 'PUT',
      headers: {
        apikey: SUPA.anonKey,
        Authorization: 'Bearer ' + session.access_token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ password: newPassword })
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) {
          var msg = (j && (j.msg || j.message || j.error_description)) || ('HTTP ' + r.status);
          throw new Error(translateAuthError(msg, r.status));
        }
        return j;
      });
    });
  }

  // ---------- UI helpers ----------
  function toast(msg) {
    var el = $('studioToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 3400);
  }
  function setStatus(msg, cls) {
    var el = $('publishStatus');
    if (!el) return;
    el.textContent = msg;
    el.className = 'readout' + (cls ? ' ' + cls : '');
  }
  function saveDraft() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(LS_DRAFT, JSON.stringify(state)); } catch (e) {}
    }, 250);
  }
  function loadDraft() {
    try {
      var raw = localStorage.getItem(LS_DRAFT);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return null;
  }
  function captureGps(cb) {
    if (!navigator.geolocation) { toast('📍 GPS සහාය නැහැ'); return; }
    navigator.geolocation.getCurrentPosition(function (pos) {
      cb(pos.coords.latitude, pos.coords.longitude);
    }, function () { toast('📍 GPS ලැබුණේ නැහැ — එළියට ගිහින් බලන්න'); },
      { enableHighAccuracy: true, timeout: 12000 });
  }
  function shortPath(p) {
    if (!p) return '';
    var parts = String(p).split('/');
    return parts.length > 2 ? '…/' + parts.slice(-2).join('/') : String(p);
  }

  // ---------- tour form ----------
  function toggleMapBoundsFields() {
    var auto = $('fMapAutoBounds').checked;
    ['fMinLat', 'fMaxLat', 'fMinLng', 'fMaxLng'].forEach(function (id) { $(id).disabled = auto; });
  }
  function applyTourTypeUI() {
    var tp = (state.tour && state.tour.type) || 'tour';
    var isGame = tp === 'game', isGuide = tp === 'guide';
    var tb = $('typeBtnTour'), gb = $('typeBtnGame'), ub = $('typeBtnGuide');
    if (tb) {
      tb.classList.toggle('active', tp === 'tour');
      if (!tb._typeWired) { tb._typeWired = true; tb.addEventListener('click', function () { setTourType('tour'); }); }
    }
    if (gb) {
      gb.classList.toggle('active', isGame);
      if (!gb._typeWired) { gb._typeWired = true; gb.addEventListener('click', function () { setTourType('game'); }); }
    }
    if (ub) {
      ub.classList.toggle('active', isGuide);
      if (!ub._typeWired) { ub._typeWired = true; ub.addEventListener('click', function () { setTourType('guide'); }); }
    }
    var gs = $('gameSettings');
    if (gs) gs.hidden = !isGame;
    var us = $('guideSettings');
    if (us) us.hidden = !isGuide;
    if (document.querySelectorAll) {
      document.querySelectorAll('.game-fields').forEach(function (n) { n.hidden = !isGame; });
      document.querySelectorAll('.guide-fields').forEach(function (n) { n.hidden = !isGuide; });
    }
  }
  function setTourType(tp) {
    state.tour.type = tp;
    applyTourTypeUI();
    renderStops();
    saveDraft();
    if (typeof toast === 'function') toast(tp === 'game' ? '🎮 Game mode ON — හැම stop එකකම game fields පිරවන්න' : (tp === 'guide' ? '🧭 Guide mode ON — හැම stop එකකම guide විස්තරය පිරවන්න' : '🎉 Tour mode — game/guide fields සැඟවී තියෙනවා'));
  }
  function syncTourForm() {
    $('fTourId').value = state.tour.id || '';
    $('fTourTitle').value = state.tour.title || '';
    $('fTourSubtitle').value = state.tour.subtitle || '';
    $('fTourEmoji').value = state.tour.emoji || '';
    $('fCheckRadius').value = state.tour.checkRadiusM || 10;
    $('fMapOpen').checked = state.tour.mapOpen !== false;
    $('fBaseLat').value = state.location.lat;
    $('fBaseLon').value = state.location.lon;
    var mb = state.tour.mapBounds;
    $('fMapAutoBounds').checked = !mb;
    toggleMapBoundsFields();
    applyTourTypeUI();
    if (mb) {
      $('fMinLat').value = mb.minLat; $('fMaxLat').value = mb.maxLat;
      $('fMinLng').value = mb.minLng; $('fMaxLng').value = mb.maxLng;
    }
    updateMapFileName();
    updateGuideFileName();
    var ta = $('fTalkingAnim'); if (ta) ta.checked = !(state.tour && state.tour.talkingAnim === false);
  }
  function updateGuideFileName() {
    var el = $('guideFileName');
    if (!el) return;
    var f = files['guide'];
    if (f) el.textContent = '🧍 ' + f.name;
    else if (state.tour && state.tour.guideGlb) el.textContent = '🧍 ' + shortPath(state.tour.guideGlb);
    else el.textContent = 'Character එකක් තෝරා නැහැ — තමන්ගේ model එක නැති stop වලට සාමාන්‍ය figure එක පෙන්වනවා';
    var rb = $('btnRemoveGuide');
    if (rb) rb.hidden = !(f || (state.tour && state.tour.guideGlb));
  }
  function updateMapFileName() {
    var el = $('mapFileName');
    if (!el) return;
    var f = files['map'];
    if (f) el.textContent = '🖼️ ' + f.name;
    else if (state.tour.mapImage) el.textContent = '🖼️ ' + shortPath(state.tour.mapImage);
    else el.textContent = 'රූපයක් තෝරා නැහැ — හිස් නම් auto සිතියමක් හැදෙනවා';
  }
  function readTourForm() {
    state.tour.id = $('fTourId').value.trim();
    state.tour.title = $('fTourTitle').value;
    state.tour.subtitle = $('fTourSubtitle').value;
    state.tour.emoji = $('fTourEmoji').value;
    state.tour.checkRadiusM = numOrNull($('fCheckRadius').value) || 10;
    state.tour.mapOpen = $('fMapOpen').checked;
    state.tour.talkingAnim = $('fTalkingAnim').checked;
    var la = numOrNull($('fBaseLat').value), lo = numOrNull($('fBaseLon').value);
    if (la != null && lo != null) state.location = { lat: la, lon: lo };
    if ($('fMapAutoBounds').checked) {
      state.tour.mapBounds = null;
    } else {
      var v = {
        minLat: numOrNull($('fMinLat').value), maxLat: numOrNull($('fMaxLat').value),
        minLng: numOrNull($('fMinLng').value), maxLng: numOrNull($('fMaxLng').value)
      };
      state.tour.mapBounds = (v.minLat != null && v.maxLat != null && v.minLng != null && v.maxLng != null &&
        v.maxLat > v.minLat && v.maxLng > v.minLng) ? v : null;
    }
  }

  // ---------- stops editor ----------
  var NUM_FIELDS = ['lat', 'lon', 'yawDeg', 'targetLengthM', 'maxHeightM', 'glbYawDeg', 'checkRadiusM', 'boardWidthM', 'gamePoints', 'triggerRadiusM'];
  var FILE_FIELDS = [
    { key: 'glb', labelEn: 'GLB model', labelSi: 'GLB model', accept: '.glb,model/gltf-binary' },
    { key: 'board', labelEn: 'Board image (PNG/GIF, animated ok)', labelSi: 'බෝඩ් image එක (PNG/GIF, animated පුළුවන්)', accept: 'image/png,image/gif,image/webp,image/apng,image/*' },
    { key: 'video', labelEn: 'Video (mp4/webm)', labelSi: 'වීඩියෝ එක (mp4/webm)', accept: 'video/mp4,video/webm,video/*,.mp4,.webm' },
    { key: 'image', labelEn: 'Photo', labelSi: 'ඡායාරූපය', accept: 'image/*' },
    { key: 'audio', labelEn: 'Animal sound (mp3)', labelSi: 'සතාගේ හඬ (mp3)', accept: 'audio/*' },
    { key: 'voice', labelEn: 'Narration voice (mp3)', labelSi: 'විස්තර හඬ (mp3)', accept: 'audio/*' }
  ];
  function fileLabel(i, field) {
    var f = files[i + ':' + field];
    if (f) return '📁 ' + f.name;
    var cur = state.models[i] && state.models[i][field];
    return cur ? '📁 ' + shortPath(cur) : 'file එකක් නැහැ';
  }
  function stopCardHtml(m, i) {
    var speciesOpts = ['rex', 'trike', 'raptor', 'stego'].map(function (sp) {
      return '<option value="' + sp + '"' + (m.species === sp ? ' selected' : '') + '>' + sp + '</option>';
    }).join('');
    var yawOpts = [0, 90, -90, 180].map(function (d) {
      return '<option value="' + d + '"' + ((+m.glbYawDeg || 0) === d ? ' selected' : '') + '>' + d + '°</option>';
    }).join('');
    var filesHtml = FILE_FIELDS.map(function (fd) {
      return '<label>' + t(fd.labelEn, fd.labelSi) +
        '<input type="file" class="f-file" data-file="' + fd.key + '" accept="' + fd.accept + '">' +
        '</label><div class="field-file-name" data-filename="' + fd.key + '">' + esc(fileLabel(i, fd.key)) + '</div>';
    }).join('');
    return '' +
      '<div class="stop-card-head">' +
        '<span class="stop-badge">' + (i + 1) + '</span>' +
        '<input type="text" class="f-name" data-field="name" value="' + esc(m.name) + '" placeholder="' + t('Animal name', 'සතාගේ නම') + '">' +
        '<button type="button" class="icon-btn" data-act="up" title="' + t('Move up', 'උඩට') + '">▲</button>' +
        '<button type="button" class="icon-btn" data-act="down" title="' + t('Move down', 'පහළට') + '">▼</button>' +
        '<button type="button" class="icon-btn danger" data-act="del" title="' + t('Delete', 'මකන්න') + '">🗑</button>' +
      '</div>' +
      '<div class="stop-fields">' +
        '<label>' + t('Card name (title)', 'කාඩ් එකේ නම (title)') + '<input type="text" class="f-title" data-field="title" value="' + esc(m.title) + '"></label>' +
        '<label>Fallback species<select class="f-species" data-field="species">' + speciesOpts + '</select></label>' +
        '<label>Latitude<input type="number" step="any" class="f-lat" data-field="lat" value="' + (m.lat == null ? '' : m.lat) + '"></label>' +
        '<label>Longitude<input type="number" step="any" class="f-lon" data-field="lon" value="' + (m.lon == null ? '' : m.lon) + '"></label>' +
        '<label class="wide">' + t('Heading yaw° (compass, empty = auto)', 'හිස දිශාව yaw° (compass, හිස් නම් auto)') +
          '<input type="number" step="any" class="f-yaw" data-field="yawDeg" value="' + (m.yawDeg == null ? '' : m.yawDeg) + '"></label>' +
        filesHtml +
        '<label>' + t('Board text (no image needed)', 'බෝඩ් text එක (image ඕනේ නැහැ)') + '<input type="text" class="f-boardtext" data-field="boardText" placeholder="Happy New Year · 50% OFF" value="' + esc(m.boardText || '') + '"></label>' +
        '<label>' + t('Board text color', 'Text පාට') + '<input type="color" class="f-boardcolor" data-field="boardColor" value="' + (m.boardColor || '#ffd23f') + '"></label>' +
        '<label>' + t('Board width (m)', 'බෝඩ් පළල (m)') + '<input type="number" step="any" min="0.5" class="f-boardwidth" data-field="boardWidthM" value="' + (m.boardWidthM || 4) + '"></label>' +
        '<div class="game-fields" ' + ((state.tour && state.tour.type === 'game') ? '' : 'hidden') + '>' +
        '<div class="game-fields-title">🎮 ' + t('Game — this stop', 'Game — මේ stop එක') + '</div>' +
        '<label>' + t('Points for this stop', 'මේ stop එකේ points') + '<input type="number" min="0" step="any" class="f-gamepoints" data-field="gamePoints" value="' + (m.gamePoints || 0) + '"></label>' +
        '<label>' + t('Award (🏆)', 'Award එක') + '<input type="text" class="f-gameaward" data-field="gameAward" placeholder="🏆 Gold Medal" value="' + esc(m.gameAward || '') + '"></label>' +
        '<label>' + t('Character says on arrival', 'ළඟට ආපු ගමන් character කියන දේ') + '<input type="text" class="f-gamesay" data-field="gameSay" placeholder="ආයුබෝවන්! ..." value="' + esc(m.gameSay || '') + '"></label>' +
        '<label>' + t('Trigger radius (m, 0 = stop radius)', 'Trigger දුර (m, 0 = stop දුර)') + '<input type="number" min="0" step="any" class="f-trigger" data-field="triggerRadiusM" value="' + (m.triggerRadiusM || 0) + '"></label>' +
        '<label class="check-row"><input type="checkbox" class="f-autospeak" data-field="autoSpeak"' + (m.autoSpeak ? ' checked' : '') + '> ' + t('Character speaks automatically on arrival (🎙️ voice file above, or the text)', 'ළඟට ආපු ගමන් character auto කතා කරනවා (ඉහළ 🎙️ voice file එක, නැත්නම් text එක)') + '</label>' +
        '<label class="check-row"><input type="checkbox" class="f-pickable" data-field="pickable"' + (m.pickable ? ' checked' : '') + '> ' + t('Collect by tapping the model in AR', 'AR එකේදි model එක tap කරලා collect කරනවා') + '</label>' +
        '</div>' +
        '<div class="guide-fields" ' + ((state.tour && state.tour.type === 'guide') ? '' : 'hidden') + '>' +
        '<div class="guide-fields-title">🧭 ' + t('Guide — this stop', 'Guide — මේ stop එක') + '</div>' +
        '<label>' + t('How to get to the next place (bus / train)', 'ඊළඟ තැනට යන විදිහ (බස් / ට්‍රේන්)') + '<input type="text" class="f-gtransport" data-field="guideTransport" placeholder="219 bus to Kandy · 2 km walk" value="' + esc(m.guideTransport || '') + '"></label>' +
        '<label>' + t('Ticket price', 'ටිකට් ගාණ') + '<input type="text" class="f-gticket" data-field="guideTicket" placeholder="Rs 500 · children free" value="' + esc(m.guideTicket || '') + '"></label>' +
        '<label>' + t('Opening hours / best time', 'විවෘත වෙලාවල් / හොඳම වෙලාව') + '<input type="text" class="f-ghours" data-field="guideHours" placeholder="9 am – 5 pm · sunrise is best" value="' + esc(m.guideHours || '') + '"></label>' +
        '<label>' + t('Video link (YouTube, optional — or use the Video file above)', 'වීඩියෝ link එක (YouTube, කැමති නම් — නැත්නම් ඉහළ Video file එක)') + '<input type="text" class="f-videolink" data-field="videoLink" placeholder="https://youtu.be/..." value="' + esc(m.videoLink || '') + '"></label>' +
        '<label class="check-row"><input type="checkbox" class="f-autospeak-g" data-field="autoSpeak"' + (m.autoSpeak ? ' checked' : '') + '> ' + t('Narrate automatically on arrival (🎙️ voice file + 🧭 card)', 'ළඟට ආපු ගමන් auto විස්තර කරනවා (🎙️ voice file එක + 🧭 card එක)') + '</label>' +
        '<label>' + t('Trigger radius (m, 0 = stop radius)', 'Trigger දුර (m, 0 = stop දුර)') + '<input type="number" min="0" step="any" class="f-trigger-g" data-field="triggerRadiusM" value="' + (m.triggerRadiusM || 0) + '"></label>' +
        '</div>' +
        '<label>' + t('Length target (m)', 'දිග target (m)') + '<input type="number" step="any" class="f-tlen" data-field="targetLengthM" value="' + (m.targetLengthM || '') + '"></label>' +
        '<label>' + t('Max height (m)', 'උස උපරිම max (m)') + '<input type="number" step="any" class="f-maxh" data-field="maxHeightM" value="' + (m.maxHeightM || '') + '"></label>' +
        '<label>' + t('Rotate GLB head', 'GLB හිස හරවන්න') + '<select class="f-gyaw" data-field="glbYawDeg">' + yawOpts + '</select></label>' +
        '<label>' + t('Check radius (m, empty = tour default)', 'Check radius (m, හිස් නම් tour default)') + '<input type="number" step="any" class="f-check" data-field="checkRadiusM" value="' + (m.checkRadiusM || '') + '"></label>' +
        '<label class="wide">' + t('Description', 'විස්තරය') + '<textarea class="f-desc" data-field="desc">' + esc(m.desc) + '</textarea></label>' +
        '<label>Link<input type="url" class="f-link" data-field="link" value="' + esc(m.link) + '" placeholder="https://…"></label>' +
        '<label>' + t('Link label', 'Link නම') + '<input type="text" class="f-linklabel" data-field="linkLabel" value="' + esc(m.linkLabel) + '"></label>' +
        '<div class="wide"><button type="button" class="btn small gps-btn" data-act="gps">' + t('📍 Use my location for this stop', '📍 දැන් ඉන්න තැන මේ stop එකට ගන්න') + '</button> <button type="button" class="btn small ghost map-pick-btn" data-act="map">' + t('🗺️ Pick on map', '🗺️ Map එකෙන් තෝරන්න') + '</button></div>' +
      '</div>';
  }
  function renderStopTabs() {
    var tabs = $('stopTabs');
    if (!tabs) return;
    tabs.innerHTML = '';
    state.models.forEach(function (m, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.className = 'stop-tab' + (i === selectedStop ? ' active' : '');
      b.innerHTML = '<span class="stop-tab-num">' + (i + 1) + '</span><span class="stop-tab-label">' + esc(m.title || m.name || ('Animal ' + (i + 1))) + '</span>';
      (function (idx) {
        b.addEventListener('click', function () { selectStop(idx, true); });
      })(i);
      tabs.appendChild(b);
    });
  }
  function syncStopTabLabel(i) {
    var tabs = $('stopTabs');
    if (!tabs || !tabs.children[i] || !tabs.children[i].querySelector) return;
    var lab = tabs.children[i].querySelector('.stop-tab-label');
    if (lab) lab.textContent = state.models[i].title || state.models[i].name || ('Animal ' + (i + 1));
  }
  function selectStop(i, loadPrev) {
    selectedStop = clamp(i, 0, Math.max(0, state.models.length - 1));
    var wrap = $('stopListEditor');
    if (wrap) {
      for (var k = 0; k < wrap.children.length; k++) {
        wrap.children[k].classList.toggle('selected', k === selectedStop);
      }
    }
    var tabs = $('stopTabs');
    if (tabs) {
      for (var t = 0; t < tabs.children.length; t++) {
        tabs.children[t].classList.toggle('active', t === selectedStop);
      }
    }
    if (loadPrev) loadPreviewForStop(selectedStop);
  }
  function remapFiles(fn) {
    var nf = {};
    Object.keys(files).forEach(function (k) {
      if (k === 'map') { nf[k] = files[k]; return; }
      var p = k.split(':');
      var ni = fn(parseInt(p[0], 10));
      if (ni == null) return;
      nf[ni + ':' + p[1]] = files[k];
    });
    files = nf;
  }
  function renderStops() {
    var wrap = $('stopListEditor');
    if (!wrap) return;
    $('stopCount').textContent = String(state.models.length);
    wrap.innerHTML = '';
    state.models.forEach(function (m, i) {
      var card = document.createElement('div');
      card.className = 'stop-card' + (i === selectedStop ? ' selected' : '');
      card.innerHTML = stopCardHtml(m, i);
      wireStopCard(card, i);
      wrap.appendChild(card);
    });
    renderStopTabs();
    renderLibraryLists();
  }
  function wireStopCard(card, i) {
    card.addEventListener('focusin', function () { selectStop(i, false); });
    var head = card.querySelector('.stop-card-head');
    if (head) head.addEventListener('click', function () { selectStop(i, true); });
    card.querySelectorAll('[data-field]').forEach(function (el) {
      var onFieldInput = function () {
        var field = el.getAttribute('data-field');
        var v = el.type === 'checkbox' ? el.checked : el.value;
        state.models[i][field] = NUM_FIELDS.indexOf(field) >= 0 ? numOrNull(v) : v;
        if (field === 'name' || field === 'title') syncStopTabLabel(i);
        if (field.indexOf('board') === 0 && !state.models[i].glb && !files[i + ':glb']) loadPreviewForStop(i);
        saveDraft();
      };
      el.addEventListener('input', onFieldInput);
      el.addEventListener('change', onFieldInput);
      el.addEventListener('input', function () {
      });
      el.addEventListener('change', function () {
        var field = el.getAttribute('data-field');
        if (field === 'glbYawDeg') {
          state.models[i].glbYawDeg = parseInt(el.value, 10) || 0;
          markYawButtons(state.models[i].glbYawDeg);
          loadPreviewForStop(i);
        }
        if (field === 'species') saveDraft();
      });
    });
    card.querySelectorAll('[data-file]').forEach(function (el) {
      el.addEventListener('change', function () {
        var field = el.getAttribute('data-file');
        var f = el.files && el.files[0];
        if (!f) return;
        files[i + ':' + field] = f;
        var lab = card.querySelector('[data-filename="' + field + '"]');
        if (lab) lab.textContent = '📁 ' + f.name;
        if (field === 'glb' || field === 'board') { selectStop(i, false); loadPreviewForStop(i); }
        saveDraft();
      });
    });
    card.querySelectorAll('[data-act]').forEach(function (el) {
      el.addEventListener('click', function () {
        var act = el.getAttribute('data-act');
        if (act === 'up') moveStop(i, -1);
        else if (act === 'down') moveStop(i, 1);
        else if (act === 'del') removeStop(i);
        else if (act === 'gps') captureGps(function (lat, lon) {
          state.models[i].lat = lat; state.models[i].lon = lon;
          var la = card.querySelector('.f-lat'), lo = card.querySelector('.f-lon');
          if (la) la.value = String(lat);
          if (lo) lo.value = String(lon);
          saveDraft(); toast('📍 Stop ' + (i + 1) + ' තැන ගත්තා');
        });
        else if (act === 'map') openMapPickerForStop(i);
      });
    });
  }
  function moveStop(i, dir) {
    var j = i + dir;
    if (j < 0 || j >= state.models.length) return;
    var tmp = state.models[i]; state.models[i] = state.models[j]; state.models[j] = tmp;
    remapFiles(function (idx) { return idx === i ? j : (idx === j ? i : idx); });
    selectedStop = j;
    renderStops(); saveDraft(); loadPreviewForStop(j);
  }
  function removeStop(i) {
    state.models.splice(i, 1);
    remapFiles(function (idx) { return idx < i ? idx : (idx > i ? idx - 1 : null); });
    selectedStop = clamp(selectedStop, 0, Math.max(0, state.models.length - 1));
    renderStops(); saveDraft(); loadPreviewForStop(selectedStop);
  }
  function addStop() {
    var ns = blankStop(state.models.length + 1);
    if (state.tour && state.tour.type === 'guide') ns.autoSpeak = true; // guide mode එකේ narration default ON
    state.models.push(ns);
    selectedStop = state.models.length - 1;
    renderStops(); saveDraft();
    toast('➕ Stop ' + state.models.length + ' එකතු කළා');
  }

  // ---------- library: Models / Lessons tabs (reuse earlier models) ----------
  var publishedTours = [];
  function libStopLabel(spec, idx) {
    return (spec && (spec.title || spec.name)) || ('Animal ' + (idx + 1));
  }
  function hasLessonContent(spec) {
    return !!(spec && (spec.desc || spec.image || spec.audio || spec.voice || spec.link));
  }
  function lessonSub(spec) {
    var bits = [];
    if (spec.desc) bits.push('📝');
    if (spec.image) bits.push('🖼️');
    if (spec.audio) bits.push('🔊');
    if (spec.voice) bits.push('🎙️');
    if (spec.link) bits.push('🔗');
    return bits.join(' ');
  }
  function cloneStopAsNew(spec, filesIndex, overrides) {
    var c = blankStop(state.models.length + 1);
    var copy = {};
    try { copy = JSON.parse(JSON.stringify(spec || {})); } catch (e) { copy = {}; }
    Object.keys(copy).forEach(function (k) { c[k] = copy[k]; });
    if (overrides) {
      if (overrides.animClip != null) c.animClip = overrides.animClip;
      if (overrides.animKeys) { try { c.animKeys = JSON.parse(JSON.stringify(overrides.animKeys)); } catch (e) {} }
    }
    c.lat = null; c.lon = null; c.yawDeg = null; // GPS තැන අලුත් event එකට හදන්න ඕනේ
    var ni = state.models.length;
    ['glb', 'image', 'audio', 'voice', 'board', 'video'].forEach(function (f) {
      if (filesIndex != null && files[filesIndex + ':' + f]) files[ni + ':' + f] = files[filesIndex + ':' + f];
    });
    state.models.push(c);
    selectedStop = ni;
    renderStops(); saveDraft(); loadPreviewForStop(ni);
    toast('🦕 ' + libStopLabel(c, ni) + ' — ' + t('new stop added. Pin its GPS location.', 'අලුත් stop එකක් හැදුණා. දැන් 📍 බොත්තමෙන් තැන දෙන්න'));
    return ni;
  }
  function applyLessonToStop(spec, filesIndex, targetIdx) {
    var tgt = state.models[targetIdx];
    if (!tgt) return false;
    ['desc', 'image', 'audio', 'voice', 'link', 'linkLabel'].forEach(function (f) {
      tgt[f] = (spec && spec[f]) || '';
    });
    ['image', 'audio', 'voice'].forEach(function (f) {
      if (filesIndex != null && files[filesIndex + ':' + f]) files[targetIdx + ':' + f] = files[filesIndex + ':' + f];
      else delete files[targetIdx + ':' + f];
    });
    saveDraft(); renderStops();
    toast('📚 ' + t('Content applied to stop ', 'Content එක stop ') + (targetIdx + 1) + t('.', ' එකට දැම්මා'));
    return true;
  }
  function libItemEl(name, sub) {
    var row = document.createElement('div'); row.className = 'lib-item';
    var mid = document.createElement('div');
    var nm = document.createElement('div'); nm.className = 'lib-name'; nm.textContent = name;
    var sb = document.createElement('div'); sb.className = 'lib-sub'; sb.textContent = sub || '';
    mid.appendChild(nm); mid.appendChild(sb);
    var acts = document.createElement('div'); acts.className = 'lib-actions';
    row.appendChild(mid); row.appendChild(acts);
    return { row: row, acts: acts };
  }
  function libButton(text, cls, fn) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'btn small ' + cls; b.textContent = text;
    b.addEventListener('click', fn);
    return b;
  }
  function libEmptyEl(text) {
    var d = document.createElement('div'); d.className = 'lib-empty'; d.textContent = text; return d;
  }
  var LS_LIBRARY = 'tourStudio.library.v1';
  var libStore = { groups: [], assign: {}, hiddenGroups: [], thumbs: {}, clips: {}, keys: {} };
  var libFilterGroup = 'All';
  var libPreviewKey = null;
  function loadLibStore() {
    try {
      var raw = localStorage.getItem(LS_LIBRARY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        libStore.groups = Array.isArray(parsed.groups) ? parsed.groups : [];
        libStore.assign = parsed.assign || {};
        libStore.hiddenGroups = Array.isArray(parsed.hiddenGroups) ? parsed.hiddenGroups : [];
        libStore.thumbs = parsed.thumbs || {};
        libStore.clips = parsed.clips || {};
        libStore.keys = parsed.keys || {};
      }
    } catch (e) {}
  }
  function saveLibStore() {
    try { localStorage.setItem(LS_LIBRARY, JSON.stringify(libStore)); } catch (e) {}
  }
  function inferGroup(spec) {
    var hay = (((spec && spec.title) || '') + ' ' + ((spec && spec.name) || '') + ' ' + ((spec && spec.species) || '')).toLowerCase();
    if (/(dino|saurus|triceratop|ankylosaurus|gallimimus|raptor|rex|stego|brachio|pteranodon)/.test(hay)) return 'Dinosaurs';
    if (/(super|hero|spider|batman|superman|wonder|avenger|captain)/.test(hay)) return 'Super Heroes';
    if (/(commercial|promo|brand|product)/.test(hay) || /(^|\s)ad(\s|$)/.test(hay)) return 'Ads';
    if (/(lion|tiger|elephant|deer|horse|animal|bird|fish|turtle|monkey|bear|wolf|fox|zebra|giraffe)/.test(hay)) return 'Animals';
    return 'General';
  }
  function modelEmoji(spec) {
    if (spec && !spec.glb && (spec.boardText || spec.boardImage)) return '🪧';
    var hay = (((spec && spec.title) || '') + ' ' + ((spec && spec.name) || '') + ' ' + ((spec && spec.species) || '')).toLowerCase();
    if (/triceratop/.test(hay)) return '🦏';
    if (/(ankylosaurus|stego|saurus|dino)/.test(hay)) return '🦕';
    if (/(raptor|rex|gallimimus|veloci)/.test(hay)) return '🦖';
    if (/(super|hero|spider|batman|superman|captain|avenger)/.test(hay)) return '🦸';
    if (/(lion|tiger|elephant|deer|horse|zebra|giraffe|bear|wolf|fox|monkey)/.test(hay)) return '🐾';
    if (/(commercial|promo|brand|product)/.test(hay)) return '📣';
    return '🧩';
  }
  function libEntries() {
    var entries = [];
    var tourId = (state.tour && state.tour.id) || 'tour';
    state.models.forEach(function (m, i) {
      entries.push({
        key: 'cur:' + tourId + ':' + i + ':' + (m.name || i),
        spec: m, filesIndex: i,
        source: t('this tour', 'මේ tour එක')
      });
    });
    publishedTours.forEach(function (row) {
      var models = (row.config && row.config.models) || [];
      models.forEach(function (m, j) {
        entries.push({
          key: 'pub:' + row.id + ':' + j + ':' + (m.name || j),
          spec: m, filesIndex: null,
          source: row.title || row.id
        });
      });
    });
    return entries;
  }
  function curLibKey(i, m) {
    return 'cur:' + ((state.tour && state.tour.id) || 'tour') + ':' + i + ':' + ((m && m.name) || i);
  }
  function thumbKeyFor(spec, fallbackKey) {
    return (spec && spec.glb) ? ('url:' + spec.glb) : (fallbackKey || null);
  }
  function entryGroup(entry) {
    if (libStore.assign[entry.key]) return libStore.assign[entry.key];
    var g = inferGroup(entry.spec);
    if (g !== 'General' && libStore.hiddenGroups.indexOf(g) >= 0) return 'General';
    return g;
  }
  function allGroups(entries) {
    var out = [];
    function add(g) { if (g && out.indexOf(g) < 0) out.push(g); }
    libStore.groups.forEach(function (g) { if (libStore.hiddenGroups.indexOf(g) < 0) add(g); });
    entries.forEach(function (e) { add(entryGroup(e)); });
    return out;
  }
  function ensureGroup(name) {
    var g = String(name || '').trim();
    if (!g) return null;
    var changed = false;
    if (libStore.groups.indexOf(g) < 0) { libStore.groups.push(g); changed = true; }
    var hi = libStore.hiddenGroups.indexOf(g);
    if (hi >= 0) { libStore.hiddenGroups.splice(hi, 1); changed = true; }
    if (changed) saveLibStore();
    return g;
  }
  function libCardEl(entry) {
    var spec = entry.spec || {};
    var card = document.createElement('div');
    card.className = 'lib-card' + (entry.key === libPreviewKey ? ' active' : '');
    var main = document.createElement('button');
    main.type = 'button'; main.className = 'lib-card-main';
    var thumb = document.createElement('span'); thumb.className = 'lib-thumb';
    var thumbSrc = spec.image || spec.boardImage || (libStore.thumbs && (libStore.thumbs[thumbKeyFor(spec, entry.key)] || libStore.thumbs[entry.key])) || '';
    if (thumbSrc) {
      var im = document.createElement('img'); im.src = thumbSrc; im.alt = '';
      thumb.appendChild(im);
    } else {
      thumb.textContent = modelEmoji(spec);
    }
    var nm = document.createElement('span'); nm.className = 'lib-card-name';
    nm.textContent = libStopLabel(spec, 0);
    var sb = document.createElement('span'); sb.className = 'lib-card-sub';
    sb.textContent = 'GLB model · ' + entryGroup(entry) + (entry.source ? ' · ' + entry.source : '');
    main.appendChild(thumb); main.appendChild(nm); main.appendChild(sb);
    main.addEventListener('click', function () {
      libPreviewKey = entry.key;
      var grid = $('libModelGrid');
      if (grid) for (var k = 0; k < grid.children.length; k++) grid.children[k].classList.toggle('active', grid.children[k] === card);
      previewLibrarySpec(spec, entry.filesIndex, entry.key);
    });
    var add = document.createElement('button');
    add.type = 'button'; add.className = 'lib-card-add'; add.textContent = '+';
    add.title = t('Add as a new stop (pin GPS after)', 'අලුත් stop එකක් විදිහට එක් කරන්න (පස්සේ GPS දෙන්න)');
    add.addEventListener('click', function () {
      var ov = null;
      var cClip = libStore.clips && libStore.clips[entry.key];
      var cKeys = libStore.keys && libStore.keys[entry.key];
      if (cClip || cKeys) {
        ov = {};
        if (cClip) ov.animClip = cClip;
        if (cKeys) { try { ov.animKeys = JSON.parse(JSON.stringify(cKeys)); } catch (e) {} }
      }
      cloneStopAsNew(spec, entry.filesIndex, ov);
    });
    var sel = document.createElement('select');
    sel.className = 'lib-card-group';
    sel.setAttribute('aria-label', t('Group', 'Group එක'));
    var opts = allGroups(libEntries());
    var curG = entryGroup(entry);
    if (opts.indexOf(curG) < 0) opts.push(curG);
    opts.forEach(function (g) {
      var o = document.createElement('option');
      o.value = g; o.textContent = g;
      if (g === curG) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', function () {
      libStore.assign[entry.key] = sel.value;
      saveLibStore();
      libFilterGroup = sel.value;
      renderLibraryLists();
    });
    card.appendChild(main); card.appendChild(add); card.appendChild(sel);
    return card;
  }
  function renderLibraryLists() {
    var grid = $('libModelGrid'), chips = $('libGroupChips');
    var cl = $('libCurrentLessons'), pl = $('libPublishedLessons');
    var delBtn = $('btnLibDeleteGroup');
    if (!grid || !chips || !cl || !pl) return;
    var entries = libEntries();
    var groups = allGroups(entries);
    if (libFilterGroup !== 'All' && groups.indexOf(libFilterGroup) < 0 && libStore.groups.indexOf(libFilterGroup) < 0) libFilterGroup = 'All';
    chips.innerHTML = '';
    ['All'].concat(groups).forEach(function (g) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'lib-chip' + (g === libFilterGroup ? ' active' : '');
      chip.textContent = g;
      (function (gg) {
        chip.addEventListener('click', function () { libFilterGroup = gg; renderLibraryLists(); });
      })(g);
      chips.appendChild(chip);
    });
    var newG = document.createElement('button');
    newG.type = 'button'; newG.className = 'lib-chip lib-chip-new';
    newG.textContent = '+ ' + t('New group', 'අලුත් group එක');
    newG.addEventListener('click', function () {
      var ask = (window.prompt || function () { return null; }).call(window, t('New group name (e.g. Dinosaurs):', 'අලුත් group එකේ නම (උදා: Dinosaurs):'));
      if (!ask) return;
      var g2 = ensureGroup(ask);
      if (g2) { libFilterGroup = g2; renderLibraryLists(); }
    });
    chips.appendChild(newG);
    if (delBtn) { delBtn.hidden = false; delBtn.disabled = !libFilterGroup || libFilterGroup === 'All'; }
    grid.innerHTML = '';
    var shown = entries.filter(function (e2) {
      return libFilterGroup === 'All' || entryGroup(e2) === libFilterGroup;
    });
    if (!shown.length) grid.appendChild(libEmptyEl(t('No models in this group yet.', 'මේ group එකේ තවම models නැහැ.')));
    shown.forEach(function (e2) { grid.appendChild(libCardEl(e2)); });
    // lessons lists (unchanged behaviour)
    cl.innerHTML = ''; pl.innerHTML = '';
    state.models.forEach(function (m, i) {
      if (!hasLessonContent(m)) return;
      var lt = libItemEl('📚 ' + libStopLabel(m, i), lessonSub(m));
      lt.acts.appendChild(libButton('▶ ' + t('Apply to selected', 'තෝරපු stop එකට'), 'ghost', function () { applyLessonToStop(m, i, selectedStop); }));
      lt.acts.appendChild(libButton('➕ ' + t('New stop', 'අලුත් stop එක'), 'primary', function () { cloneStopAsNew(m, i); }));
      cl.appendChild(lt.row);
    });
    if (!cl.children.length) cl.appendChild(libEmptyEl(t('No content yet (description / media).', 'තවම content නැහැ (විස්තරය / හඬ / ඡායාරූපය).')));
    publishedTours.forEach(function (row) {
      var models = (row.config && row.config.models) || [];
      models.forEach(function (m, j) {
        if (!hasLessonContent(m)) return;
        var src = (row.title || row.id || 'tour') + ' · ' + row.id;
        var lt = libItemEl('📚 ' + libStopLabel(m, j), src + ' · ' + lessonSub(m));
        lt.acts.appendChild(libButton('▶ ' + t('Apply to selected', 'තෝරපු stop එකට'), 'ghost', function () { applyLessonToStop(m, null, selectedStop); }));
        lt.acts.appendChild(libButton('➕ ' + t('New stop', 'අලුත් stop එක'), 'primary', function () { cloneStopAsNew(m, null); }));
        pl.appendChild(lt.row);
      });
    });
    if (!pl.children.length) pl.appendChild(libEmptyEl(t('No published content yet.', 'තවම published content නැහැ.')));
  }
  function fetchPublishedTours() {
    if (!SUPA.url) return Promise.resolve([]);
    return fetch(SUPA.url + '/rest/v1/tours?select=id,title,config&order=updated_at.desc&limit=20', {
      headers: authHeaders()
    }).then(function (r) {
      if (!r.ok) return [];
      return r.json();
    }).then(function (rows) {
      publishedTours = Array.isArray(rows) ? rows : [];
      renderLibraryLists();
      return publishedTours;
    }).catch(function () {
      publishedTours = [];
      renderLibraryLists();
      return [];
    });
  }

  // ---------- GLB preview ----------
  var pv = { ready: false, renderer: null, scene: null, camera: null, turn: null, mixer: null, yaw: 0, target: null, animG: null, actions: {}, clips: [], curClip: null, board: null };
  function computeGLBBounds(scene) {
    var total = new THREE.Box3(); var found = false;
    scene.traverse(function (o) {
      var attrs = o.geometry && o.geometry.attributes;
      if (o.isSkinnedMesh && o.skeleton && attrs && attrs.position && attrs.skinIndex && attrs.skinWeight) {
        o.skeleton.update();
        var posA = attrs.position.array, idxA = attrs.skinIndex.array, wA = attrs.skinWeight.array;
        var bindInv = new THREE.Matrix4().copy(o.bindMatrix).invert();
        var bm = new THREE.Matrix4(), v = new THREE.Vector3(), tmp = new THREE.Vector3(), acc = new THREE.Vector3();
        var count = attrs.position.count;
        for (var i2 = 0; i2 < count; i2++) {
          v.set(posA[i2 * 3], posA[i2 * 3 + 1], posA[i2 * 3 + 2]);
          acc.set(0, 0, 0);
          for (var k = 0; k < 4; k++) {
            var bi = idxA[i2 * 4 + k], w = wA[i2 * 4 + k];
            if (!w) continue;
            bm.fromArray(o.skeleton.boneMatrices, bi * 16);
            tmp.copy(v).applyMatrix4(bm);
            acc.addScaledVector(tmp, w);
          }
          acc.applyMatrix4(bindInv).applyMatrix4(o.matrixWorld);
          total.expandByPoint(acc); found = true;
        }
      } else if (o.isMesh && o.geometry) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        var gb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
        if (!found) total.copy(gb); else total.union(gb);
        found = true;
      }
    });
    return (found && !total.isEmpty()) ? total : null;
  }
  function setPreviewInfo(msg) {
    var el = $('previewInfo');
    if (el) el.textContent = msg;
  }
  function markYawButtons(deg) {
    document.querySelectorAll('.yaw-btn').forEach(function (b) {
      b.classList.toggle('active', parseInt(b.getAttribute('data-deg'), 10) === (+deg || 0));
    });
  }
  function zoomCameraBy(factor) {
    if (!pv.ready || !pv.camera || !pv.target || !window.THREE || !THREE.Vector3) return;
    if (!(factor > 0) || factor === 1) return;
    var dir = new THREE.Vector3().subVectors(pv.camera.position, pv.target);
    var dist = dir.length();
    if (!dist) return;
    var nd = Math.min(Math.max(dist * factor, 0.3), 300);
    dir.setLength(nd);
    pv.camera.position.copy(pv.target).add(dir);
    pv.camera.lookAt(pv.target);
  }
  function initPreview() {
    if (pv.ready) return true;
    if (!window.THREE || !THREE.GLTFLoader) { setPreviewInfo('Preview වලට Three.js ඕනේ'); return false; }
    var wrap = $('previewCanvasWrap');
    if (!wrap) return false;
    pv.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    if (THREE.sRGBEncoding) pv.renderer.outputEncoding = THREE.sRGBEncoding;
    var w = wrap.clientWidth || 420;
    var h = wrap.clientHeight || wrap.clientWidth || 280;
    pv.renderer.setSize(w, h);
    pv.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    wrap.appendChild(pv.renderer.domElement);
    pv.scene = new THREE.Scene();
    pv.camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 2000);
    pv.target = new THREE.Vector3(0, 1, 0);
    pv.camera.position.set(5, 3.5, 7);
    pv.camera.lookAt(pv.target);
    var hemi = new THREE.HemisphereLight(0xffffff, 0xd9d3ef, 1.5);
    pv.scene.add(hemi);
    var sun = new THREE.DirectionalLight(0xffffff, 1.35);
    sun.position.set(6, 10, 4);
    pv.scene.add(sun);
    var fill = new THREE.DirectionalLight(0xffffff, 0.7);
    fill.position.set(-6, 4, -6);
    pv.scene.add(fill);
    var grid = new THREE.GridHelper(40, 40, 0xb9b0dd, 0xdcd6f2);
    if (grid.material) { grid.material.transparent = true; grid.material.opacity = 0.55; }
    grid.position.y = -0.02;
    pv.scene.add(grid);
    pv.disc = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 0.09, 48),
      new THREE.MeshStandardMaterial({ color: 0xf6f3ff, roughness: 0.9, metalness: 0 })
    );
    pv.disc.position.y = -0.045;
    pv.scene.add(pv.disc);
    pv.turn = new THREE.Group();
    pv.scene.add(pv.turn);
    var dragging = false, lx = 0, ly = 0;
    var dom = pv.renderer.domElement;
    dom.addEventListener('pointerdown', function (e) {
      dragging = true; lx = e.clientX; ly = e.clientY;
      if (dom.setPointerCapture && e.pointerId != null) { try { dom.setPointerCapture(e.pointerId); } catch (err) {} }
    });
    var pinching = false;
    dom.addEventListener('pointermove', function (e) {
      if (!dragging || pinching) return;
      pv.turn.rotation.y += (e.clientX - lx) * 0.01;
      pv.camera.position.y = clamp(pv.camera.position.y + (e.clientY - ly) * 0.02, 0.4, 30);
      pv.camera.lookAt(pv.target);
      lx = e.clientX; ly = e.clientY;
    });
    dom.addEventListener('pointerup', function () { dragging = false; });
    dom.addEventListener('wheel', function (e) {
      if (e && e.preventDefault) e.preventDefault();
      if (!e || !e.deltaY) return;
      zoomCameraBy(e.deltaY > 0 ? 1.12 : 1 / 1.12);
    }, { passive: false });
    var pinchDist = 0;
    dom.addEventListener('touchstart', function (e) {
      if (e.touches && e.touches.length === 2) {
        pinching = true;
        pinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) || 0;
      }
    });
    dom.addEventListener('touchmove', function (e) {
      if (!e.touches || e.touches.length !== 2 || !pinchDist) return;
      if (e.preventDefault) e.preventDefault();
      var nd = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      if (nd > 0) zoomCameraBy(pinchDist / nd);
      pinchDist = nd;
    }, { passive: false });
    dom.addEventListener('touchend', function (e) {
      if (!e.touches || e.touches.length < 2) { pinching = false; pinchDist = 0; }
    });
    pv.renderer.setAnimationLoop(function () {
      if (pv.mixer) pv.mixer.update(0.016);
      if (pv.board && pv.board.img) {
        try { drawBoardImageCanvas(pv.board.ctx, pv.board.canvas.width, pv.board.canvas.height, pv.board.img); pv.board.tex.needsUpdate = true; } catch (e) {}
      }
      if (PVTL.playing) {
        var pvNow = (window.performance && performance.now) ? performance.now() : Date.now();
        var pvDt = Math.min(Math.max((pvNow - (PVTL.lastTs || pvNow)) / 1000, 0), 0.1);
        PVTL.lastTs = pvNow;
        PVTL.time = (PVTL.time + pvDt) % PVTL.duration;
        applyTlPose(PVTL.keys.length ? poseAtKeys(PVTL.keys, PVTL.duration, PVTL.time) : PVTL.cur);
        syncTlScrub();
      }
      pv.renderer.render(pv.scene, pv.camera);
    });
    pv.ready = true;
    return true;
  }
  function loadPreviewForStop(i) {
    var m = state.models[i];
    if (!m) return;
    var useM = m, f = files[i + ':glb'];
    if (!f && !m.glb && state.tour && state.tour.type === 'guide' && (files['guide'] || state.tour.guideGlb)) {
      useM = Object.assign({}, m, { glb: state.tour.guideGlb || '', guideFit: true });
      f = files['guide'] || null;
    }
    loadModelIntoPreview(useM, f, i, { kind: 'stop', index: i, key: curLibKey(i, m) }, files[i + ':board']);
  }
  function previewLibrarySpec(spec, filesIndex, entryKey) {
    var f = filesIndex != null ? files[filesIndex + ':glb'] : null;
    var bf = filesIndex != null ? files[filesIndex + ':board'] : null;
    loadModelIntoPreview(spec || {}, f, null, entryKey ? { kind: 'lib', key: entryKey } : null, bf);
  }
  function loadModelIntoPreview(m, f, idxForMsg, target, boardFile) {
    if (!initPreview()) return;
    if (!m) return;
    PVTL.target = target || null;
    PVTL.time = 0; PVTL.playing = false; syncTlPlayBtn();
    setTlTarget(m);
    var thumbKey = thumbKeyFor(m, target && target.key ? target.key : (idxForMsg != null ? curLibKey(idxForMsg, m) : null));
    markYawButtons(m.glbYawDeg || 0);
    var url = null, revoke = false;
    if (f) { url = URL.createObjectURL(f); revoke = true; }
    else if (m.glb) url = m.glb;
    else if (boardFile || m.boardImage || m.boardText) { loadBoardIntoPreview(m, boardFile, thumbKey); return; }
    else {
      pv.actions = {}; pv.clips = []; pv.curClip = null; renderPvClips();
      setPreviewInfo(idxForMsg != null ? ('Stop ' + (idxForMsg + 1) + ': GLB file එකක් තෝරන්න — preview එක මෙතන පේනවා') : t('This model has no GLB file.', 'මේ model එකට GLB file එකක් නැහැ.'));
      return;
    }
    while (pv.turn.children.length) pv.turn.remove(pv.turn.children[0]);
    pv.mixer = null;
    pv.animG = null; pv.actions = {}; pv.clips = []; pv.curClip = null;
    renderPvClips();
    new THREE.GLTFLoader().load(url, function (gltf) {
      if (revoke) URL.revokeObjectURL(url);
      var scene = gltf.scene;
      scene.traverse(function (o) {
        if (o.isMesh) {
          o.frustumCulled = false;
          var mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach(function (mm) {
            if (!mm) return;
            mm.side = THREE.DoubleSide;
            if ('metalness' in mm) mm.metalness = Math.min(mm.metalness || 0, 0.15);
            if ('roughness' in mm) mm.roughness = Math.max(mm.roughness || 0, 0.65);
            if (mm.map && THREE.sRGBEncoding) mm.map.encoding = THREE.sRGBEncoding;
          });
        }
      });
      scene.updateMatrixWorld(true);
      scene.traverse(function (o) {
        if (o.isSkinnedMesh && o.skeleton) o.bind(o.skeleton, o.matrixWorld);
      });
      var box = computeGLBBounds(scene);
      if (!box) { setPreviewInfo('Model එකේ bounds හදන්න බැරි වුණා'); return; }
      var size = box.getSize(new THREE.Vector3());
      var center = box.getCenter(new THREE.Vector3());
      var len = Math.max(size.x, size.z) || 1;
      var s = m.targetLengthM ? m.targetLengthM / len : 1;
      if (m.guideFit && size.y) s = 1.75 / size.y;
      else {
        var maxH = m.maxHeightM || 3.8;
        if (size.y * s > maxH) s = maxH / (size.y || 1);
      }
      scene.position.set(-center.x, -box.min.y, -center.z);
      var wrapG = new THREE.Group();
      wrapG.add(scene);
      wrapG.scale.set(s, s, s);
      wrapG.rotation.y = (m.glbYawDeg || 0) * DEG;
      var animG = new THREE.Group();
      animG.name = 'pvAnimG';
      animG.add(wrapG);
      pv.animG = animG;
      pv.turn.add(animG);
      applyTlPose(PVTL.keys.length ? poseAtKeys(PVTL.keys, PVTL.duration, 0) : PVTL.cur);
      var fitH = size.y * s, fitL = len * s;
      if (pv.disc) { var dr = Math.max(fitL * 0.62, fitH * 0.9, 1.6); pv.disc.scale.set(dr, 1, dr); }
      pv.target.set(0, fitH / 2, 0);
      var R = Math.max(fitL * 0.85, fitH, 2.5);
      pv.camera.position.set(R * 0.85, fitH * 0.75 + 1, R * 1.25);
      pv.camera.lookAt(pv.target);
      pv.turn.rotation.set(0, 0, 0);
      pv.actions = {}; pv.clips = []; pv.curClip = null; pv.board = null;
      if (gltf.animations && gltf.animations.length && THREE.AnimationMixer) {
        pv.mixer = new THREE.AnimationMixer(scene);
        pv.clips = gltf.animations.slice();
        pv.clips.forEach(function (clip, ci) {
          pv.actions[clip.name || ('clip' + ci)] = pv.mixer.clipAction(clip);
        });
        playPreviewClip(pickClipName(Object.keys(pv.actions), targetClipName(m)), false);
      }
      renderPvClips();
      setPreviewInfo('🦕 ' + (m.title || m.name) +
        '\nඇත්ත bounds: ' + fmt(size.x, 2) + ' × ' + fmt(size.y, 2) + ' × ' + fmt(size.z, 2) + ' m' +
        '\nPlayer fit: දිග ≈ ' + fmt(fitL, 1) + ' m · උස ≈ ' + fmt(fitH, 1) + ' m');
      capturePreviewThumb(thumbKey);
    }, undefined, function (err) {
      if (revoke) URL.revokeObjectURL(url);
      setPreviewInfo('Preview load වුණේ නැහැ: ' + ((err && err.message) || err));
    });
  }

  function clearPreview() {
    pv.mixer = null;
    if (pv.turn) {
      while (pv.turn.children.length) {
        var child = pv.turn.children[0];
        pv.turn.remove(child);
        try {
          child.traverse(function (o) {
            if (o.geometry && o.geometry.dispose) o.geometry.dispose();
            var mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
            mats.forEach(function (mm) {
              if (!mm) return;
              ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach(function (k) {
                if (mm[k] && mm[k].dispose) mm[k].dispose();
              });
              if (mm.dispose) mm.dispose();
            });
          });
        } catch (e) {}
      }
      pv.turn.rotation.set(0, 0, 0);
    }
    libPreviewKey = null;
    var grid = $('libModelGrid');
    if (grid) for (var k = 0; k < grid.children.length; k++) grid.children[k].classList.remove('active');
    pv.animG = null; pv.actions = {}; pv.clips = []; pv.curClip = null;
    pv.board = null;
    PVTL.playing = false; PVTL.target = null; PVTL.keys = []; PVTL.time = 0;
    syncTlPlayBtn(); renderPvClips(); renderTlKeys();
    applyTlPose({ x: 0, y: 0, z: 0, rot: 0, scale: 1 });
    setPreviewInfo(t('Preview cleared — model removed from here only (not from the group or the tour). Click a model card or select a stop to preview again.', 'Preview එක හිස් කළා — model එක අයින් කළේ මෙතනින් විතරයි (group එකෙන්වත් tour එකෙන්වත් නෙවෙයි). model card එකක් click කරන්න නැත්නම් stop එකක් තෝරන්න, preview එක නැවත එනවා.'));
  }

  // ---------- preview thumbnails, clip picker, keyframe timeline ----------
  var PVTL = { duration: 5, keys: [], time: 0, playing: false, lastTs: 0, cur: { x: 0, y: 0, z: 0, rot: 0, scale: 1 }, target: null };
  function poseAtKeys(keys, duration, t) {
    var empty = { x: 0, y: 0, z: 0, rot: 0, scale: 1 };
    if (!keys || !keys.length) return empty;
    var dur = Math.max(+duration || 5, 0.1);
    var tt = ((+t % dur) + dur) % dur;
    var ks = keys.slice().sort(function (a, b) { return (+a.t || 0) - (+b.t || 0); });
    function poseOf(k) {
      return { x: +k.x || 0, y: +k.y || 0, z: +k.z || 0, rot: +k.rot || 0, scale: (+k.scale > 0 ? +k.scale : 1) };
    }
    if (ks.length === 1) return poseOf(ks[0]);
    var prev = null;
    for (var j = 0; j < ks.length; j++) { if ((+ks[j].t || 0) <= tt) prev = ks[j]; }
    var next;
    if (prev) next = ks[(ks.indexOf(prev) + 1) % ks.length];
    else { prev = ks[ks.length - 1]; next = ks[0]; }
    var pt = +prev.t || 0, nt = +next.t || 0;
    if (prev === ks[ks.length - 1] && nt <= pt) nt += dur;
    if (prev === next) return poseOf(prev);
    var span = nt - pt;
    if (!(span > 0)) return poseOf(next);
    var at = tt < pt ? tt + dur : tt;
    var f = Math.min(Math.max((at - pt) / span, 0), 1);
    var A = poseOf(prev), B = poseOf(next);
    return {
      x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f, z: A.z + (B.z - A.z) * f,
      rot: A.rot + (B.rot - A.rot) * f, scale: A.scale + (B.scale - A.scale) * f
    };
  }
  function capturePreviewThumb(key) {
    if (!key || !pv.ready || !pv.renderer || !pv.renderer.domElement || !pv.scene || !pv.camera) return;
    try {
      pv.renderer.render(pv.scene, pv.camera);
      var src = pv.renderer.domElement;
      if (!src.width || !src.height) return;
      var cw = 288, ch = 216;
      var c = document.createElement('canvas'); c.width = cw; c.height = ch;
      var ctx = c.getContext && c.getContext('2d');
      if (!ctx) return;
      var sr = src.width / src.height, tr = cw / ch, sw, sh, sx, sy;
      if (sr > tr) { sh = src.height; sw = sh * tr; sx = (src.width - sw) / 2; sy = 0; }
      else { sw = src.width; sh = sw / tr; sx = 0; sy = (src.height - sh) / 2; }
      ctx.fillStyle = '#efeaf9'; ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, cw, ch);
      var url = c.toDataURL('image/jpeg', 0.72);
      if (!url || url.indexOf('data:') !== 0) return;
      if (!libStore.thumbs) libStore.thumbs = {};
      libStore.thumbs[key] = url;
      saveLibStore();
      try { renderLibraryLists(); } catch (e) {}
    } catch (e) {}
  }
  function pickClipName(names, preferred) {
    if (!names || !names.length) return null;
    if (preferred && names.indexOf(preferred) >= 0) return preferred;
    for (var i = 0; i < names.length; i++) if (/idle|rest|stand/i.test(names[i])) return names[i];
    return names[0];
  }
  function targetClipName(spec) {
    var tg = PVTL.target;
    if (tg && tg.kind === 'lib' && tg.key && libStore.clips && libStore.clips[tg.key]) return libStore.clips[tg.key];
    return (spec && spec.animClip) || '';
  }
  function saveTargetClip(name) {
    var tg = PVTL.target;
    if (!tg) return;
    if (tg.kind === 'stop' && tg.index != null && state.models[tg.index]) {
      state.models[tg.index].animClip = name;
      saveDraft();
    } else if (tg.kind === 'lib' && tg.key) {
      if (!libStore.clips) libStore.clips = {};
      libStore.clips[tg.key] = name;
      saveLibStore();
    }
  }
  function playPreviewClip(name, save) {
    if (!pv.mixer || !pv.actions || !pv.actions[name]) return;
    Object.keys(pv.actions).forEach(function (k) {
      var a = pv.actions[k];
      if (!a) return;
      if (k === name) {
        if (a.reset) a.reset();
        if (a.setLoop && window.THREE && THREE.LoopRepeat != null) { try { a.setLoop(THREE.LoopRepeat, Infinity); } catch (e) {} }
        a.play();
      } else if (a.stop) a.stop();
    });
    pv.curClip = name;
    renderPvClips();
    if (save) saveTargetClip(name);
  }
  function renderPvClips() {
    var row = $('pvClipsRow'), box = $('pvClips');
    if (!box) return;
    box.innerHTML = '';
    var names = Object.keys(pv.actions || {});
    if (row) row.hidden = !names.length;
    names.forEach(function (nm) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn small ghost pv-clip-btn' + (nm === pv.curClip ? ' active' : '');
      b.textContent = '🎬 ' + nm;
      b.addEventListener('click', function () { playPreviewClip(nm, true); });
      box.appendChild(b);
    });
  }
  function targetTlData(spec) {
    var tg = PVTL.target, src = null;
    if (tg && tg.kind === 'lib' && tg.key && libStore.keys && libStore.keys[tg.key]) src = libStore.keys[tg.key];
    else if (spec && spec.animKeys) src = spec.animKeys;
    var keys = (src && Array.isArray(src.keys)) ? JSON.parse(JSON.stringify(src.keys)) : [];
    return { duration: (src && +src.duration > 0) ? +src.duration : 5, keys: keys };
  }
  function saveTlTarget() {
    var tg = PVTL.target;
    if (!tg) return;
    var data = { duration: PVTL.duration, keys: JSON.parse(JSON.stringify(PVTL.keys)) };
    if (tg.kind === 'stop' && tg.index != null && state.models[tg.index]) {
      if (data.keys.length) state.models[tg.index].animKeys = data; else delete state.models[tg.index].animKeys;
      saveDraft();
    } else if (tg.kind === 'lib' && tg.key) {
      if (!libStore.keys) libStore.keys = {};
      if (data.keys.length) libStore.keys[tg.key] = data; else delete libStore.keys[tg.key];
      saveLibStore();
    }
  }
  function syncTlPlayBtn() { var b = $('btnTlPlay'); if (b) b.textContent = PVTL.playing ? '⏸' : '▶'; }
  function syncTlSliders(p) {
    var ex = $('tlX'), ey = $('tlY'), ez = $('tlZ'), er = $('tlRot'), es = $('tlScale');
    if (ex) ex.value = p.x; if (ey) ey.value = p.y; if (ez) ez.value = p.z; if (er) er.value = p.rot; if (es) es.value = p.scale;
    var vx = $('tlXVal'), vy = $('tlYVal'), vz = $('tlZVal'), vr = $('tlRotVal'), vs = $('tlScaleVal');
    if (vx) vx.textContent = (+p.x).toFixed(1);
    if (vy) vy.textContent = (+p.y).toFixed(1);
    if (vz) vz.textContent = (+p.z).toFixed(1);
    if (vr) vr.textContent = Math.round(+p.rot) + '°';
    if (vs) vs.textContent = (+p.scale).toFixed(2) + '×';
  }
  function readTlSliders() {
    function num(id, fb) { var el = $(id); var v = el ? parseFloat(el.value) : NaN; return isFinite(v) ? v : fb; }
    return {
      x: num('tlX', PVTL.cur.x), y: num('tlY', PVTL.cur.y), z: num('tlZ', PVTL.cur.z),
      rot: num('tlRot', PVTL.cur.rot), scale: Math.max(num('tlScale', PVTL.cur.scale), 0.05)
    };
  }
  function applyTlPose(p) {
    if (!p) p = { x: 0, y: 0, z: 0, rot: 0, scale: 1 };
    PVTL.cur = { x: +p.x || 0, y: +p.y || 0, z: +p.z || 0, rot: +p.rot || 0, scale: (+p.scale > 0 ? +p.scale : 1) };
    if (pv.animG) {
      pv.animG.position.set(PVTL.cur.x, PVTL.cur.y, PVTL.cur.z);
      pv.animG.rotation.y = PVTL.cur.rot * DEG;
      pv.animG.scale.set(PVTL.cur.scale, PVTL.cur.scale, PVTL.cur.scale);
    }
    syncTlSliders(PVTL.cur);
  }
  function syncTlScrub() {
    var sc = $('tlScrub');
    if (sc) sc.value = Math.round((PVTL.duration > 0 ? PVTL.time / PVTL.duration : 0) * 1000);
    var lab = $('tlTimeLabel');
    if (lab) lab.textContent = (+PVTL.time).toFixed(1) + 's / ' + (+PVTL.duration) + 's';
  }
  function renderTlKeys() {
    var box = $('tlKeys');
    if (!box) return;
    box.innerHTML = '';
    PVTL.keys.forEach(function (k) {
      var chip = document.createElement('span'); chip.className = 'tl-key-chip';
      var jump = document.createElement('button'); jump.type = 'button'; jump.className = 'tl-key-jump';
      jump.textContent = '◆ ' + (+k.t || 0).toFixed(1) + 's';
      jump.title = t('Jump to this keyframe', 'මේ keyframe එකට යන්න');
      (function (kk) {
        jump.addEventListener('click', function () {
          PVTL.time = +kk.t || 0; PVTL.playing = false; syncTlPlayBtn();
          applyTlPose(PVTL.keys.length ? poseAtKeys(PVTL.keys, PVTL.duration, PVTL.time) : PVTL.cur);
          syncTlScrub();
        });
      })(k);
      var del = document.createElement('button'); del.type = 'button'; del.className = 'tl-key-del'; del.textContent = '✖';
      del.title = t('Delete keyframe', 'Keyframe එක මකන්න');
      (function (kk) {
        del.addEventListener('click', function () {
          PVTL.keys = PVTL.keys.filter(function (x) { return x !== kk; });
          saveTlTarget(); renderTlKeys();
        });
      })(k);
      chip.appendChild(jump); chip.appendChild(del);
      box.appendChild(chip);
    });
  }
  function setTlTarget(spec) {
    var d = targetTlData(spec);
    PVTL.duration = d.duration; PVTL.keys = d.keys; PVTL.time = 0; PVTL.playing = false;
    PVTL.cur = { x: 0, y: 0, z: 0, rot: 0, scale: 1 };
    syncTlPlayBtn();
    var durEl = $('tlDur'); if (durEl) durEl.value = PVTL.duration;
    applyTlPose(PVTL.cur);
    syncTlScrub();
    renderTlKeys();
  }
  function addTlKeyframe() {
    if (!PVTL.target) { toast(t('Preview a model first.', 'කලින් model එකක් preview කරන්න.')); return; }
    var cur = readTlSliders();
    function r1(v) { return Math.round(v * 10) / 10; }
    var tt = Math.round(PVTL.time * 10) / 10;
    var key = {
      t: tt, x: r1(cur.x), y: r1(cur.y), z: r1(cur.z),
      rot: Math.round(cur.rot), scale: Math.round(cur.scale * 100) / 100
    };
    PVTL.keys = PVTL.keys.filter(function (k) { return Math.abs((+k.t || 0) - tt) > 0.001; });
    PVTL.keys.push(key);
    PVTL.keys.sort(function (a, b) { return a.t - b.t; });
    saveTlTarget(); renderTlKeys();
    toast('🎞 ' + t('Keyframe added at ', 'Keyframe එක දැම්මා: ') + tt.toFixed(1) + 's');
  }

  // ---------- map location picker (Leaflet vendored; OSM street + Esri satellite) ----------
  var MAP_PICK = { map: null, marker: null, street: null, sat: null, target: null, layer: 'street' };
  function mapPickIcon() {
    return L.icon({
      iconUrl: 'css/vendor/leaflet/images/marker-icon.png',
      iconRetinaUrl: 'css/vendor/leaflet/images/marker-icon-2x.png',
      shadowUrl: 'css/vendor/leaflet/images/marker-shadow.png',
      iconSize: [25, 41], iconAnchor: [12, 41], shadowSize: [41, 41]
    });
  }
  function ensureMapInit() {
    if (MAP_PICK.map) return true;
    if (typeof L === 'undefined' || !L.map) return false;
    var el = $('mapPick');
    if (!el) return false;
    MAP_PICK.map = L.map(el, { zoomControl: true });
    MAP_PICK.street = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    });
    MAP_PICK.sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19, attribution: 'Tiles \u00a9 Esri \u2014 Source: Esri, Maxar, Earthstar Geographics'
    });
    MAP_PICK.street.addTo(MAP_PICK.map);
    MAP_PICK.marker = L.marker([7.8731, 80.7718], { icon: mapPickIcon(), draggable: true }).addTo(MAP_PICK.map);
    MAP_PICK.map.on('click', function (e) {
      if (e && e.latlng) setPickedCoords(e.latlng.lat, e.latlng.lng);
    });
    MAP_PICK.marker.on('dragend', function () {
      var ll = MAP_PICK.marker && MAP_PICK.marker.getLatLng && MAP_PICK.marker.getLatLng();
      if (ll) setPickedCoords(ll.lat, ll.lng);
    });
    return true;
  }
  function setMapLayer(which) {
    if (!MAP_PICK.map || !MAP_PICK.street || !MAP_PICK.sat) return;
    MAP_PICK.layer = which;
    if (which === 'sat') {
      MAP_PICK.map.removeLayer(MAP_PICK.street);
      MAP_PICK.sat.addTo(MAP_PICK.map);
    } else {
      MAP_PICK.map.removeLayer(MAP_PICK.sat);
      MAP_PICK.street.addTo(MAP_PICK.map);
    }
    var bs = $('btnMapStreet'), bt = $('btnMapSat');
    if (bs) bs.classList.toggle('ghost', which !== 'street');
    if (bt) bt.classList.toggle('ghost', which !== 'sat');
  }
  function mapTargetCoords(target) {
    if (!target) return null;
    if (target.kind === 'stop' && state.models[target.index]) {
      var m = state.models[target.index];
      return (isFinite(m.lat) && isFinite(m.lon)) ? { lat: +m.lat, lon: +m.lon } : null;
    }
    if (target.kind === 'base' && state.location) {
      return (isFinite(state.location.lat) && isFinite(state.location.lon)) ? { lat: +state.location.lat, lon: +state.location.lon } : null;
    }
    return null;
  }
  function setPickedCoords(lat, lon) {
    lat = +lat; lon = +lon;
    if (!isFinite(lat) || !isFinite(lon)) return;
    if (MAP_PICK.marker && MAP_PICK.marker.setLatLng) {
      try { MAP_PICK.marker.setLatLng([lat, lon]); } catch (e) {}
    }
    var rc = $('mapPickCoords');
    if (rc) rc.textContent = fmt(lat, 6) + ', ' + fmt(lon, 6);
    var tg = MAP_PICK.target;
    if (!tg) return;
    if (tg.kind === 'stop' && state.models[tg.index]) {
      var m = state.models[tg.index];
      m.lat = lat; m.lon = lon;
      var wrap = $('stopListEditor');
      var card = wrap && wrap.children[tg.index];
      var la = card && card.querySelector && card.querySelector('.f-lat');
      var lo = card && card.querySelector && card.querySelector('.f-lon');
      if (la) la.value = String(lat);
      if (lo) lo.value = String(lon);
      saveDraft();
    } else if (tg.kind === 'base') {
      if (!state.location) state.location = { lat: lat, lon: lon };
      state.location.lat = lat; state.location.lon = lon;
      var bl = $('fBaseLat'), bo = $('fBaseLon');
      if (bl) bl.value = String(lat);
      if (bo) bo.value = String(lon);
      saveDraft();
    }
  }
  function openMapPicker(target) {
    MAP_PICK.target = target || null;
    var modal = $('mapModal');
    if (!modal) return;
    modal.hidden = false;
    var cur = mapTargetCoords(MAP_PICK.target);
    var fb = $('mapFallback');
    if (!ensureMapInit()) {
      if (fb) fb.hidden = false;
      var fla = $('mapFbLat'), flo = $('mapFbLon');
      if (fla) fla.value = cur ? String(cur.lat) : '';
      if (flo) flo.value = cur ? String(cur.lon) : '';
      var rc0 = $('mapPickCoords');
      if (rc0) rc0.textContent = cur ? (fmt(cur.lat, 6) + ', ' + fmt(cur.lon, 6)) : '';
      return;
    }
    if (fb) fb.hidden = true;
    setTimeout(function () {
      try { MAP_PICK.map.invalidateSize(); } catch (e) {}
      if (cur) {
        try { MAP_PICK.map.setView([cur.lat, cur.lon], 16); } catch (e) {}
        setPickedCoords(cur.lat, cur.lon);
      } else {
        try { MAP_PICK.map.setView([7.8731, 80.7718], 8); } catch (e) {}
      }
    }, 60);
  }
  function openMapPickerForStop(i) { openMapPicker({ kind: 'stop', index: i }); }
  function openMapPickerForBase() { openMapPicker({ kind: 'base' }); }

  // ---------- image/text boards (animated PNG/GIF or generated text) ----------
  function drawBoardTextCanvas(ctx, W, H, m) {
    ctx.clearRect(0, 0, W, H);
    var text = String((m && m.boardText) || '');
    if (!text) return;
    var size = 150;
    ctx.font = '800 ' + size + 'px Arial, sans-serif';
    while (ctx.measureText(text).width > W - 40 && size > 24) { size -= 8; ctx.font = '800 ' + size + 'px Arial, sans-serif'; }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(size / 8, 6);
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.lineJoin = 'round';
    ctx.strokeText(text, W / 2, H / 2);
    ctx.fillStyle = (m && m.boardColor) || '#ffd23f';
    ctx.fillText(text, W / 2, H / 2);
  }
  function drawBoardImageCanvas(ctx, W, H, img) {
    if (!img) return;
    ctx.clearRect(0, 0, W, H);
    var iw = img.naturalWidth || img.width || W;
    var ih = img.naturalHeight || img.height || H;
    if (!iw || !ih) return;
    var sc = Math.min(W / iw, H / ih);
    var dw = iw * sc, dh = ih * sc;
    ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }
  function loadBoardIntoPreview(m, boardFile, thumbKey) {
    if (!initPreview()) return;
    while (pv.turn.children.length) pv.turn.remove(pv.turn.children[0]);
    pv.mixer = null;
    pv.animG = null; pv.actions = {}; pv.clips = []; pv.curClip = null; renderPvClips();
    pv.board = null;
    var W = 640, H = 320;
    var canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    var tex = new THREE.CanvasTexture(canvas);
    var bw = Math.max(+m.boardWidthM || 4, 0.5);
    var bh = bw * H / W;
    var mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), mat);
    mesh.position.y = bh / 2;
    var animG = new THREE.Group(); animG.name = 'pvAnimG';
    animG.add(mesh);
    pv.animG = animG;
    pv.turn.add(animG);
    pv.board = { canvas: canvas, ctx: ctx, tex: tex, img: null, type: 'text' };
    var url = boardFile ? URL.createObjectURL(boardFile) : (m.boardImage || '');
    if (url) {
      var img = new Image();
      pv.board.img = img; pv.board.type = 'image';
      img.onload = function () {
        drawBoardImageCanvas(ctx, W, H, img);
        tex.needsUpdate = true;
        if (boardFile) { try { URL.revokeObjectURL(url); } catch (e) {} }
        capturePreviewThumb(thumbKey);
      };
      img.src = url;
    } else {
      drawBoardTextCanvas(ctx, W, H, m);
      tex.needsUpdate = true;
    }
    if (pv.disc) { var dr = Math.max(bw * 0.62, bh * 0.9, 1.6); pv.disc.scale.set(dr, 1, dr); }
    pv.target.set(0, bh / 2, 0);
    var R = Math.max(bw * 0.85, bh, 2.5);
    pv.camera.position.set(R * 0.85, bh * 0.75 + 1, R * 1.25);
    pv.camera.lookAt(pv.target);
    pv.turn.rotation.set(0, 0, 0);
    applyTlPose(PVTL.keys.length ? poseAtKeys(PVTL.keys, PVTL.duration, 0) : PVTL.cur);
    setPreviewInfo('🪧 ' + (m.title || m.name) + '\n' + (m.boardText && !url ? t('Text board', 'Text බෝඩ් එක') : t('Image board', 'Image බෝඩ් එක')) + ' · ' + t('width', 'පළල') + ' ≈ ' + fmt(bw, 1) + ' m · ' + t('height', 'උස') + ' ≈ ' + fmt(bh, 1) + ' m');
    if (!url) capturePreviewThumb(thumbKey);
  }

  // ---------- Publish ----------
  function showQr(tourId, cfg) {
    var url = playerUrl(tourId);
    var svg = makeQrSvg(url);
    $('qrBox').hidden = false;
    $('qrSvg').innerHTML = svg;
    $('qrUrlText').textContent = url;
    var open = $('qrOpenPlayer'); if (open) open.href = url;
    var prev = $('btnPlayerPreview'); if (prev) prev.href = url;
    var pt = $('printQrTitle'); if (pt) pt.textContent = cfg.tour.title || tourId;
    var ps = $('printQrSvg'); if (ps) ps.innerHTML = svg;
    var pu = $('printQrUrlText'); if (pu) pu.textContent = url;
    var pst = $('printQrStops');
    if (pst) {
      pst.innerHTML = cfg.models.map(function (m, i) {
        var d = '';
        if (m.lat != null && cfg.location) d = ' — ' + fmt(haversine(cfg.location, { lat: m.lat, lon: m.lon }), 0) + ' m';
        return (i + 1) + '. ' + esc(m.title || m.name) + esc(d);
      }).join('<br>');
    }
    return url;
  }
  function publishTour() {
    if (!session) {
      setStatus('❌ මුලින්ම login වෙන්න — tour publish කරන්න පුළුවන් organizer ට විතරයි', 'err');
      var ag = $('authGate'); if (ag) ag.hidden = false;
      return;
    }
    readTourForm();
    if (!SUPA.url || !SUPA.anonKey) {
      setStatus('❌ Supabase config නැහැ — js/supabase-config.js බලන්න', 'err');
      return;
    }
    var tourId = slugify(state.tour.id || state.tour.title || 'tour');
    state.tour.id = tourId;
    $('fTourId').value = tourId;
    if (!state.models.length) { setStatus('❌ මුලින්ම stop එකක් එකතු කරන්න', 'err'); return; }
    var bad = -1;
    state.models.forEach(function (m, i) {
      if (bad < 0 && m.lat == null && m.lon == null && m.bearingDeg == null) bad = i;
    });
    if (bad >= 0) {
      setStatus('❌ Stop ' + (bad + 1) + ' (' + (state.models[bad].name || '') + ') ට location එකක් නැහැ — 📍 GPS බොත්තමෙන් තැන ගන්න', 'err');
      return;
    }
    var btn = $('btnPublish');
    btn.disabled = true;
    var entries = Object.keys(files);
    var chain = ensureFreshSession().then(function () { return null; });
    entries.forEach(function (key) {
      chain = chain.then(function () {
        var f = files[key];
        var path;
        if (key === 'map') path = storagePath(tourId, 'map', 'image', f);
        else {
          var parts = key.split(':');
          path = storagePath(tourId, parts[0], parts[1], f);
        }
        setStatus('⬆️ Uploading ' + f.name + ' …');
        return uploadFile(path, f);
      });
    });
    chain = chain.then(function () {
      setStatus('💾 Tour එක save කරනවා …');
      var cfg = buildConfig(state, 'remote', {
        files: files,
        urlFor: function (i, field, f) { return publicUrl(storagePath(tourId, i, field, f)); }
      });
      return upsertTourRow(tourId, cfg).then(function () { return cfg; });
    }).then(function (cfg) {
      var url = showQr(tourId, cfg);
      // state එකේ paths අලුත් URLs වලට යාවත්කාලීන කරනවා (නැවත publish එකට)
      state = normalizeImported(cfg);
      files = {};
      syncTourForm();
      renderStops();
      saveDraft();
      setStatus(t('✅ Published!', '✅ Publish වුණා!') + '\n' + url + '\n' + t('Print the QR and place it at the venues.', 'QR එක print කරලා තැන් වල තියන්න.'), 'ok');
      toast('🚀 Publish වුණා — QR එක ලෑස්තියි');
    }).catch(function (err) {
      setStatus('❌ ' + ((err && err.message) || err), 'err');
    }).then(function () {
      btn.disabled = false;
    });
  }
  function downloadConfig() {
    readTourForm();
    var cfg = buildConfig(state, 'local', { files: files });
    var text = configToJS(cfg);
    var blob = new Blob([text], { type: 'text/javascript' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'config.js';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    toast('⬇️ config.js download කළා — files Models/ Media/ වලට දාන්න');
  }
  function importConfigText(text) {
    var w = {};
    new Function('window', text)(w);
    if (!w.DINO_CONFIG) throw new Error('DINO_CONFIG හමුවුණේ නැහැ');
    state = normalizeImported(w.DINO_CONFIG);
    files = {};
    selectedStop = 0;
    if (!state.models.length) state.models.push(blankStop(1));
    syncTourForm();
    renderStops();
    saveDraft();
    loadPreviewForStop(0);
    toast('✅ Config import කළා');
  }

  // ---------- boot ----------
  var LS_LANG = 'tourStudio.lang.v1';
  function loadLang() {
    try {
      var v = localStorage.getItem(LS_LANG);
      if (v === 'en' || v === 'si') LANG = v;
    } catch (e) {}
  }
  function applyLang(lang) {
    LANG = lang === 'en' ? 'en' : 'si';
    try { localStorage.setItem(LS_LANG, LANG); } catch (e) {}
    if (document.querySelectorAll) {
      document.querySelectorAll('[data-en]').forEach(function (el) {
        var txt = LANG === 'en' ? el.getAttribute('data-en') : el.getAttribute('data-si');
        if (txt == null) return;
        var done = false;
        if (el.childNodes) {
          for (var i = 0; i < el.childNodes.length; i++) {
            var nd = el.childNodes[i];
            if (nd.nodeType === 3) { nd.nodeValue = txt; done = true; break; }
          }
        }
        if (!done) el.textContent = txt;
      });
      document.querySelectorAll('[data-en-ph]').forEach(function (el) {
        var ph = LANG === 'en' ? el.getAttribute('data-en-ph') : el.getAttribute('data-si-ph');
        if (ph != null) el.setAttribute('placeholder', ph);
      });
    }
    var bl = $('btnLang');
    if (bl) bl.textContent = LANG === 'en' ? '🌐 සිංහල' : '🌐 English';
  }
  var bootedMain = false;
  function applyAuthVisibility() {
    var loggedIn = !!session;
    var gate = $('authGate'), main = $('studioMain');
    if (gate) gate.hidden = loggedIn;
    if (main) main.hidden = !loggedIn;
    var info = $('authUserInfo'), outBtn = $('btnLogout');
    if (info) { info.hidden = !loggedIn; info.textContent = loggedIn ? ('👤 ' + (session.email || 'organizer')) : ''; }
    if (outBtn) outBtn.hidden = !loggedIn;
    var pwBtn = $('btnChangePw');
    if (pwBtn) pwBtn.hidden = !loggedIn;
    ['btnNewTour', 'btnImportCfg', 'btnShareTop'].forEach(function (id) {
      var b = $(id);
      if (b) b.hidden = !loggedIn;
    });
  }
  function setAuthStatus(msg, cls) {
    var el = $('authStatus');
    if (el) { el.textContent = msg; el.className = 'readout' + (cls ? ' ' + cls : ''); }
  }
  function bootStudio() {
    loadLang();
    applyLang(LANG);
    loadLibStore();
    var btnLang = $('btnLang');
    if (btnLang) btnLang.addEventListener('click', function () {
      applyLang(LANG === 'en' ? 'si' : 'en');
      renderStops();
      renderLibraryLists();
    });
    session = loadSession();
    applyAuthVisibility();
    var btnIn = $('btnSignIn'), btnOut = $('btnLogout');
    if (btnIn) btnIn.addEventListener('click', function () {
      var em = $('authEmail').value.trim(), pw = $('authPassword').value;
      if (!em || !pw) { setAuthStatus('❌ Email එකයි password එකයි දාන්න', 'err'); return; }
      setAuthStatus('⏳ Sign in වෙනවා…');
      signIn(em, pw).then(function (sess) {
        applyAuthVisibility();
        bootStudioMain();
        toast('👋 ආයුබෝවන්, ' + (sess.email || 'organizer'));
      }).catch(function (e) { setAuthStatus('❌ ' + e.message, 'err'); });
    });
    var btnPw = $('btnChangePw');
    if (btnPw) btnPw.addEventListener('click', function () {
      var ask = (window.prompt || function () { return null; }).call(window, 'ඔයාගේ අලුත් password එක දාන්න (අඩුම අකුරු 6ක්):');
      if (ask == null) return;
      var ask2 = (window.prompt || function () { return null; }).call(window, 'ඒ password එකම ආයෙත් දාන්න (තහවුරු කරන්න):');
      if (ask2 == null) return;
      if (ask !== ask2) { toast('❌ Password දෙක සමාන නැහැ'); return; }
      changePassword(ask).then(function () {
        toast('✅ Password එක වෙනස් කළා — ඊළඟ පාර මේකෙන් sign in වෙන්න');
      }).catch(function (e) { toast('❌ ' + e.message); });
    });
    if (btnOut) btnOut.addEventListener('click', function () {
      signOut();
      applyAuthVisibility();
      setAuthStatus('Logout වුණා — නැවත sign in වෙන්න');
    });
    var toolTabs = document.querySelectorAll('.tool-tab');
    if (toolTabs) toolTabs.forEach(function (b) {
      b.addEventListener('click', function () {
        var tab = b.getAttribute('data-tab');
        toolTabs.forEach(function (x) { x.classList.toggle('active', x === b); });
        ['tour', 'models', 'lessons'].forEach(function (k) {
          var pg = $('toolTab' + (k === 'tour' ? 'Tour' : k === 'models' ? 'Models' : 'Lessons'));
          if (pg) pg.hidden = k !== tab;
        });
        if (tab !== 'tour') renderLibraryLists();
      });
    });
    var btnRefreshLib = $('btnRefreshLibrary');
    if (btnRefreshLib) btnRefreshLib.addEventListener('click', function () {
      btnRefreshLib.disabled = true;
      fetchPublishedTours().then(function (rows) {
        btnRefreshLib.disabled = false;
        toast('🔄 ' + t('Published tours loaded: ', 'Published tours load වුණා: ') + rows.length);
      });
    });
    var btnLibUpload = $('btnLibUpload'), libUploadGlb = $('libUploadGlb');
    if (btnLibUpload && libUploadGlb) btnLibUpload.addEventListener('click', function () { libUploadGlb.click(); });
    if (libUploadGlb) libUploadGlb.addEventListener('change', function () {
      var f = libUploadGlb.files && libUploadGlb.files[0];
      libUploadGlb.value = '';
      if (!f) return;
      var ni = cloneStopAsNew(blankStop(state.models.length + 1), null);
      files[ni + ':glb'] = f;
      var base = f.name.replace(/\.glb$/i, '').replace(/[^a-zA-Z0-9 _-]/g, ' ').trim();
      if (base) state.models[ni].name = base;
      saveDraft(); renderStops(); loadPreviewForStop(ni);
      var ask = (window.prompt || function () { return null; }).call(window,
        t('Group for this model (e.g. Dinosaurs):', 'මේ model එකට group එක (උදා: Dinosaurs):'),
        libFilterGroup !== 'All' ? libFilterGroup : 'Dinosaurs');
      if (ask) {
        var g3 = ensureGroup(ask);
        if (g3) {
          libStore.assign['cur:' + ((state.tour && state.tour.id) || 'tour') + ':' + ni + ':' + state.models[ni].name] = g3;
          saveLibStore();
          libFilterGroup = g3;
          renderLibraryLists();
        }
      }
    });
    var btnDelGroup = $('btnLibDeleteGroup');
    if (btnDelGroup) btnDelGroup.addEventListener('click', function () {
      var g4 = libFilterGroup;
      if (!g4 || g4 === 'All') {
        toast(t('Select a group chip first, then delete it.', 'කලින් group chip එකක් තෝරන්න, ඊට පස්සේ එක මකන්න.'));
        return;
      }
      var okDel = (window.confirm || function () { return true; }).call(window,
        t('Delete group "', 'Group එක මකන්නද: "') + g4 + '"' + t('?\nIts models will move to their default group.', '?\nඒකේ models default group එකට යනවා.'));
      if (!okDel) return;
      libStore.groups = libStore.groups.filter(function (x) { return x !== g4; });
      Object.keys(libStore.assign).forEach(function (k) { if (libStore.assign[k] === g4) delete libStore.assign[k]; });
      if (g4 !== 'General' && libStore.hiddenGroups.indexOf(g4) < 0) libStore.hiddenGroups.push(g4);
      saveLibStore();
      libFilterGroup = 'All';
      renderLibraryLists();
      toast('🗑 ' + t('Group deleted: ', 'Group එක මකුවුණා: ') + g4);
    });
    if (session) bootStudioMain();
  }
  function bootStudioMain() {
    if (bootedMain) return;
    bootedMain = true;
    var draft = loadDraft();
    state = draft ? normalizeImported(draft) : (window.DINO_CONFIG ? normalizeImported(window.DINO_CONFIG) : defaultConfig());
    if (!state.models.length) state.models.push(blankStop(1));
    files = {};
    selectedStop = 0;

    $('tourPanel').addEventListener('input', function () { readTourForm(); saveDraft(); });
    $('tourPanel').addEventListener('change', function () { readTourForm(); saveDraft(); });
    $('fMapAutoBounds').addEventListener('change', function () { toggleMapBoundsFields(); readTourForm(); saveDraft(); });
    $('fMapFile').addEventListener('change', function () {
      var f = this.files && this.files[0];
      if (f) { files['map'] = f; updateMapFileName(); saveDraft(); }
    });
    $('fGuideFile').addEventListener('change', function () {
      var f = this.files && this.files[0];
      if (f) { files['guide'] = f; updateGuideFileName(); saveDraft(); loadPreviewForStop(selectedStop); }
    });
    var btnRemoveGuide = $('btnRemoveGuide');
    if (btnRemoveGuide) btnRemoveGuide.addEventListener('click', function () {
      delete files['guide'];
      state.tour.guideGlb = '';
      var gi = $('fGuideFile'); if (gi) gi.value = '';
      updateGuideFileName();
      saveDraft();
      loadPreviewForStop(selectedStop);
      if (typeof toast === 'function') toast('🗑️ Guide character අයින් කළා');
    });
    $('btnBaseGps').addEventListener('click', function () {
      captureGps(function (lat, lon) {
        $('fBaseLat').value = String(lat);
        $('fBaseLon').value = String(lon);
        readTourForm(); saveDraft();
        toast('📍 Base තැන ගත්තා: ' + fmt(lat, 6) + ', ' + fmt(lon, 6));
      });
    });
    var btnBaseMap = $('btnBaseMap');
    if (btnBaseMap) btnBaseMap.addEventListener('click', function () { openMapPickerForBase(); });
    var btnMapClose2 = $('btnMapClose');
    if (btnMapClose2) btnMapClose2.addEventListener('click', function () {
      var mm = $('mapModal'); if (mm) mm.hidden = true;
    });
    var mapModalEl = $('mapModal');
    if (mapModalEl) mapModalEl.addEventListener('click', function (e) {
      if (e.target === mapModalEl) mapModalEl.hidden = true;
    });
    var btnMapStreet = $('btnMapStreet');
    if (btnMapStreet) btnMapStreet.addEventListener('click', function () { setMapLayer('street'); });
    var btnMapSat = $('btnMapSat');
    if (btnMapSat) btnMapSat.addEventListener('click', function () { setMapLayer('sat'); });
    var btnMapMyLoc = $('btnMapMyLoc');
    if (btnMapMyLoc) btnMapMyLoc.addEventListener('click', function () {
      captureGps(function (lat, lon) {
        setPickedCoords(lat, lon);
        if (MAP_PICK.map && MAP_PICK.map.setView) { try { MAP_PICK.map.setView([lat, lon], 17); } catch (e) {} }
      });
    });
    var btnMapFbUse = $('btnMapFbUse');
    if (btnMapFbUse) btnMapFbUse.addEventListener('click', function () {
      var laEl = $('mapFbLat'), loEl = $('mapFbLon');
      var la2 = laEl ? parseFloat(laEl.value) : NaN;
      var lo2 = loEl ? parseFloat(loEl.value) : NaN;
      if (!isFinite(la2) || !isFinite(lo2)) {
        toast(t('Enter both coordinates.', 'Coordinates දෙකම දාන්න.'));
        return;
      }
      setPickedCoords(la2, lo2);
      toast('📍 ' + fmt(la2, 6) + ', ' + fmt(lo2, 6));
    });
    $('btnAddStop').addEventListener('click', addStop);
    document.querySelectorAll('.yaw-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        var deg = parseInt(b.getAttribute('data-deg'), 10) || 0;
        var m = state.models[selectedStop];
        if (!m) return;
        m.glbYawDeg = deg;
        var wrap = $('stopListEditor');
        var card = wrap && wrap.children[selectedStop];
        var sel = card && card.querySelector('.f-gyaw');
        if (sel) sel.value = String(deg);
        markYawButtons(deg);
        saveDraft();
        loadPreviewForStop(selectedStop);
      });
    });
    var btnClearPreview = $('btnClearPreview');
    if (btnClearPreview) btnClearPreview.addEventListener('click', clearPreview);
    var btnTlPlay = $('btnTlPlay');
    if (btnTlPlay) btnTlPlay.addEventListener('click', function () {
      PVTL.playing = !PVTL.playing;
      PVTL.lastTs = (window.performance && performance.now) ? performance.now() : Date.now();
      syncTlPlayBtn();
    });
    var tlScrubEl = $('tlScrub');
    if (tlScrubEl) tlScrubEl.addEventListener('input', function () {
      var fr = Math.min(Math.max((parseFloat(tlScrubEl.value) || 0) / 1000, 0), 1);
      PVTL.time = PVTL.duration * fr;
      applyTlPose(PVTL.keys.length ? poseAtKeys(PVTL.keys, PVTL.duration, PVTL.time) : PVTL.cur);
      syncTlScrub();
    });
    ['tlX', 'tlY', 'tlZ', 'tlRot', 'tlScale'].forEach(function (id) {
      var elx = $(id);
      if (elx) elx.addEventListener('input', function () {
        PVTL.playing = false; syncTlPlayBtn();
        applyTlPose(readTlSliders());
      });
    });
    var btnTlReset = $('btnTlReset');
    if (btnTlReset) btnTlReset.addEventListener('click', function () {
      PVTL.playing = false; syncTlPlayBtn();
      applyTlPose({ x: 0, y: 0, z: 0, rot: 0, scale: 1 });
    });
    var btnTlKey = $('btnTlKey');
    if (btnTlKey) btnTlKey.addEventListener('click', addTlKeyframe);
    var btnTlClear = $('btnTlClear');
    if (btnTlClear) btnTlClear.addEventListener('click', function () {
      if (!PVTL.keys.length) return;
      var okClear = (window.confirm || function () { return true; }).call(window, t('Delete all keyframes?', 'සියලුම keyframes මකන්නද?'));
      if (!okClear) return;
      PVTL.keys = [];
      saveTlTarget(); renderTlKeys();
      toast('🗑 ' + t('Keyframes deleted.', 'Keyframes මැකුවා.'));
    });
    var tlDurEl = $('tlDur');
    if (tlDurEl) tlDurEl.addEventListener('change', function () {
      var d = Math.min(Math.max(parseFloat(tlDurEl.value) || 5, 1), 30);
      PVTL.duration = d; tlDurEl.value = d;
      PVTL.keys = PVTL.keys.filter(function (k) { return (+k.t || 0) <= d; });
      if (PVTL.time > d) PVTL.time = 0;
      saveTlTarget(); renderTlKeys();
      applyTlPose(PVTL.keys.length ? poseAtKeys(PVTL.keys, PVTL.duration, PVTL.time) : PVTL.cur);
      syncTlScrub();
    });
    $('btnPublish').addEventListener('click', publishTour);
    $('btnDownloadConfig').addEventListener('click', downloadConfig);
    $('btnPrintQr').addEventListener('click', function () { window.print(); });
    $('btnCopyQrLink').addEventListener('click', function () {
      var url = $('qrUrlText').textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { toast('🔗 Link copy කළා'); });
      }
    });
    $('btnNewTour').addEventListener('click', function () {
      state = defaultConfig();
      state.models.push(blankStop(1));
      files = {};
      selectedStop = 0;
      syncTourForm();
      renderStops();
      saveDraft();
      $('qrBox').hidden = true;
      setStatus('අලුත් tour එකක් පටන් ගත්තා.');
      toast('➕ අලුත් tour එකක්');
    });
    $('btnImportCfg').addEventListener('click', function () { $('fileImportCfg').click(); });
    $('fileImportCfg').addEventListener('change', function () {
      var f = this.files && this.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        try { importConfigText(String(reader.result)); }
        catch (e) { toast('❌ Import වුණේ නැහැ: ' + e.message); setStatus('❌ ' + e.message, 'err'); }
      };
      reader.readAsText(f);
      this.value = '';
    });

    syncTourForm();
    renderStops();
    selectStop(0, true);
  }

  window.TourStudio = {
    buildConfig: buildConfig,
    buildLocalConfig: function (cfg, filesMap) { return buildConfig(cfg, 'local', { files: filesMap || {} }); },
    buildRemoteConfig: function (cfg, filesMap, urlFor) { return buildConfig(cfg, 'remote', { files: filesMap || {}, urlFor: urlFor }); },
    configToJS: configToJS,
    makeQrSvg: makeQrSvg,
    playerUrl: playerUrl,
    slugify: slugify,
    sanitizeFileName: sanitizeFileName,
    normalizeImported: normalizeImported,
    storagePath: storagePath,
    getState: function () { return state; },
    publishTour: publishTour,
    i18n: {
      applyLang: applyLang,
      getLang: function () { return LANG; },
      t: t
    },
    mapPicker: {
      openForStop: openMapPickerForStop,
      openForBase: openMapPickerForBase,
      setPickedCoords: setPickedCoords
    },
    library: {
      cloneStopAsNew: cloneStopAsNew,
      applyLessonToStop: applyLessonToStop,
      fetchPublishedTours: fetchPublishedTours,
      renderLibraryLists: renderLibraryLists,
      previewLibrarySpec: previewLibrarySpec,
      clearPreview: clearPreview,
      poseAtKeys: poseAtKeys,
      getPublishedTours: function () { return publishedTours; }
    },
    auth: {
      signIn: signIn, signUp: signUp, signOut: signOut, changePassword: changePassword,
      getSession: getSession,
      setSessionForTest: function (sess) { storeSession(sess); },
      parseJwtExp: parseJwtExp,
      translateAuthError: translateAuthError,
      uploadFile: uploadFile,
      upsertTourRow: upsertTourRow,
      ensureFreshSession: ensureFreshSession
    }
  };

  if (typeof document !== 'undefined' && document.getElementById &&
      document.createElement('div').querySelectorAll) {
    bootStudio();
  }
})();
