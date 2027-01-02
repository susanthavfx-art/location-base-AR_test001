// ============================================================
// ඔබේ වීදියේ ඩයිනොසර් — ප්‍රධාන logic එක
// ------------------------------------------------------------
// ★ වැදගත්ම අදහස (anchoring):
//   හැම ඩයිනොසර් කෙනෙකුටම එක absolute GPS anchor එකක් තියෙනවා:
//       anchor = offsetPos(baseLat, baseLon, bearingDeg, distanceM)
//   ඒ anchor එක හදපු මොහොතේ සිට කවදාවත් වෙනස් වෙන්නේ නැහැ.
//   හැම frame එකකදීම කරන්නේ:
//       d   = haversine(smoothPos, anchor)
//       brg = bearingTo(smoothPos, anchor)
//       group.position.set(d*sin(brg), 0, -d*cos(brg))   // ENU: x=නැගෙනහිර, z=දකුණ, −z=උතුර
//       group.rotation.y = fixedYaw (anchor වගේම එකවරක් lock කළ අගය —
//       ඔබ වටේ ඇවිදද්දීත් මොඩලය ලෝකයේ එක දිශාවකටම හැරිලා තියෙනවා)
//   මොඩලය කවදාවත් camera එකේ child කෙනෙක් නොවෙයි —
//   ඒ නිසා දුරකථනය ගියත්/හැරුණත් වෙනස් වෙන්නේ ඇඟට සාපේක්ෂ
//   දුරයි දිශාවයි විතරයි. GPS හැලුණාට anchor එක හෙල්ලෙන්නේ නැහැ.
// ============================================================
(function () {
  'use strict';

  var cfg = window.DINO_CONFIG || {};
  // මේ derived අගයන් boot වෙනකොට applyConfig() වලින් config එකෙන් පුරවනවා
  // (?t=TOUR_ID remote tour එකක් එනතුරු boot එක පස්සට දාලා තියෙන නිසා.)
  var RADIUS_M = 80;
  var SMOOTH = 0.18;
  var LS_LOC = 'dino.location';
  var LS_YAW = 'dino.yawOffset';
  // ---------- event සංචාරය (tour) සැකසුම් ----------
  var tourCfg = {};
  var TOUR_ID = 'default';
  var LS_VISITED = 'dinoAR.visited.default';
  var CHECK_RADIUS = 10;
  var visitedIds = new Set();
  var mapBoundsCache = null;    // සිතියම් මායිම් (buildMinimap වලින් හදනවා)
  var mapOpen = true;
  var navMode = false;        // full-screen nav map එක පෙන්වනවද
  var navHold = false;        // user අතින් nav එකෙන් පිටත් වුණා නම් auto-enter නවතනවා
  var lastNavTarget = -1;
  var navTarget = -1;         // nav mode එකේ යන stop එක (explicit)
  var stopRowEls = [];          // minimap ලිස්ට් එකේ පේළි references
  var markerEls = [];           // minimap marker references
  var routeCache = null;        // {key, pts:[{lat,lon}], src, at, origin} — road route එක
  var routeFetchBusy = false;
  var routeNextCheckAt = 0;
  var routeGroup = null, routeMesh = null;   // AR බිම් රේඛාව (worldGroup එකේ child)
  var leafletMap = null, leafletRouteLine = null, leafletUserMarker = null, leafletStopMarkers = [];
  var leafletFitted = false;
  var GAME_MODE = false;        // tourCfg.type === 'game' නම් true
  var GUIDE_MODE = false;       // tourCfg.type === 'guide' නම් true
  var GUIDE_TALKING = false;    // guide කතා කරනකොට jaw/head හෙලවෙනවාද (tourCfg.talkingAnim)
  var LS_GAME = 'dinoAR.game.default';
  var gameState = { points: 0, collected: {}, awards: [] };
  var spokenIds = new Set();    // character කතා කරපු stops (ළඟින් ගියාම ආයෙත් arm වෙනවා)
  var mediaPlayer = (typeof Audio !== 'undefined') ? new Audio() : null;
  var mediaKind = null;
  var popupKind = null;           // media popup එකේ දැනට විවෘත kind එක         // 'audio' | 'voice' | null
  var mediaUrl = null;          // දැනට පූරණය වෙලා තියෙන හඬ file එක
  var toastTimer = null;
  var DEG = Math.PI / 180;
  var EARTH_R = 6371000;

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function norm360(d) { d = d % 360; return d < 0 ? d + 360 : d; }
  function norm180(d) { d = norm360(d); return d > 180 ? d - 360 : d; }
  function lerpAngle(a, b, t) { return norm360(a + norm180(b - a) * t); }
  function fmt(n, dp) { return Number(n).toFixed(dp == null ? 1 : dp); }

  // ---------- භූගෝලීය ගණනයන් ----------
  function haversine(a, b) {
    var dLat = (b.lat - a.lat) * DEG;
    var dLon = (b.lon - a.lon) * DEG;
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  function bearingTo(a, b) {
    var y = Math.sin((b.lon - a.lon) * DEG) * Math.cos(b.lat * DEG);
    var x = Math.cos(a.lat * DEG) * Math.sin(b.lat * DEG) -
      Math.sin(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.cos((b.lon - a.lon) * DEG);
    return norm360(Math.atan2(y, x) / DEG);
  }

  function offsetPos(p, bearingDeg, distM) {
    var brg = bearingDeg * DEG;
    var d = distM / EARTH_R;
    var lat1 = p.lat * DEG, lon1 = p.lon * DEG;
    var lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brg));
    var lon2 = lon1 + Math.atan2(Math.sin(brg) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
    return { lat: lat2 / DEG, lon: norm360(lon2 / DEG + 540) - 180 };
  }

  function validLoc(p) {
    return p && isFinite(p.lat) && isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
  }

  // ---------- state එක ----------
  var state = {
    started: false,
    baseLoc: null,          // anchors හදන මූල ස්ථානය (lock වුණාම වෙනස් නොවෙයි)
    baseSource: null,       // 'saved' | 'config' | 'phone-lock'
    smoothPos: null,        // smoothing කළ පරිශීලක ස්ථානය
    rawPos: null,
    gpsAccuracy: null,
    headingDeg: null,       // 0 = උතුර, clockwise
    pitchDeg: 0,
    yawOffsetDeg: 0,
    useManualLook: false,
    manualYaw: 0,
    manualPitch: 0,
    xrActive: false,
    camOn: false,
    camStream: null,
    showHuman: false,       // 6ft මනුස්ස reference එක පෙන්වනවද
    humanRef: null          // {group, update} — lazily හදනවා
  };

  function buildModelSpecs(c) {
    return ((c && c.models) || []).map(function (m, idx) {
    return {
      species: m.species || 'rex',
      name: m.name || m.species || 'Dino',
      title: m.title || null,
      color: m.color == null ? 0x7fb069 : m.color,
      bearingDeg: m.bearingDeg || 0,
      distanceM: m.distanceM == null ? 18 : m.distanceM,
      yawDeg: (m.yawDeg == null ? null : m.yawDeg),
      glb: m.glb || null,
      targetLengthM: m.targetLengthM || 0,
      maxHeightM: m.maxHeightM || 0,
      glbYawDeg: m.glbYawDeg || 0,
      // event/tour අතිරේක (config එකේ තිබුණොත් විතරක්)
      id: m.id || ('stop' + (idx + 1)),
      desc: m.desc || null,
      image: m.image || null,
      audio: m.audio || null,
      voice: m.voice || null,
      link: m.link || null,
      linkLabel: m.linkLabel || null,
      checkRadiusM: m.checkRadiusM || 0,
      lat: (m.lat != null ? m.lat : null),
      lon: (m.lon != null ? m.lon : null),
      animClip: m.animClip || null,
      animKeys: m.animKeys || null,
      boardImage: m.boardImage || null,
      boardText: m.boardText || null,
      boardColor: m.boardColor || null,
      boardWidthM: m.boardWidthM || 0,
      video: m.video || null,
      videoLink: m.videoLink || null,
      guideTransport: m.guideTransport || null,
      guideTicket: m.guideTicket || null,
      guideHours: m.guideHours || null,
      gamePoints: +m.gamePoints || 0,
      gameAward: m.gameAward || null,
      gameSay: m.gameSay || null,
      autoSpeak: !!m.autoSpeak,
      triggerRadiusM: +m.triggerRadiusM || 0,
      pickable: !!m.pickable
    };
    });
  }
  var modelSpecs = [];
  // Boot එකට කලින් config එකෙන් හැම derived අගයක්ම පුරවනවා
  function applyConfig(c) {
    cfg = c || {};
    RADIUS_M = cfg.radiusM || 80;
    SMOOTH = (cfg.smooth != null ? cfg.smooth : 0.18);
    tourCfg = cfg.tour || {};
    TOUR_ID = tourCfg.id || 'default';
    LS_VISITED = 'dinoAR.visited.' + TOUR_ID;
    GAME_MODE = tourCfg.type === 'game';
    GUIDE_MODE = tourCfg.type === 'guide';
    GUIDE_TALKING = GUIDE_MODE && tourCfg.talkingAnim !== false;
    LS_GAME = 'dinoAR.game.' + TOUR_ID;
    loadGameState();
    CHECK_RADIUS = tourCfg.checkRadiusM || 10;
    visitedIds = new Set(loadVisitedIds());
    mapOpen = tourCfg.mapOpen !== false;
    if (window.innerWidth && window.innerWidth < 640) mapOpen = false; // phone එකේ map එක වැහුවෙන් පටන් ගන්නවා (🗺️ බොත්තමෙන් අරින්න පුළුවන්)
    modelSpecs = buildModelSpecs(cfg);
  }
  var dinos = [];           // {dino, group, anchor, name, species, color, distance, bearing}
  var selected = -1;

  // ---------- Three.js සැකසුම ----------
  var container = $('gl');
  var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
  container.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x9fc8a8, 60, 220);

  var camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 600);
  camera.rotation.order = 'YXZ';            // yaw → pitch; roll (z) සෑමවිටම 0
  camera.position.set(0, 1.6, 0);
  scene.add(camera);

  var hemi = new THREE.HemisphereLight(0xd8f3dc, 0x2d4a32, 0.95);
  scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xffffff, 0.85);
  sun.position.set(18, 30, 10);
  sun.castShadow = true;
  sun.shadow.camera.left = -40; sun.shadow.camera.right = 40;
  sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -40;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);
  var fill = new THREE.DirectionalLight(0xbfe3ff, 0.25);
  fill.position.set(-12, 8, -14);
  scene.add(fill);

  // ලෝකය: ENU — x = නැගෙනහිර, z = දකුණ, −z = උතුර. camera එක මෙහි origin එකේ.
  var worldGroup = new THREE.Group();
  scene.add(worldGroup);

  // පරිශීලකයාට පහළින් අර්ධ විනිවිදින පොළොවක් (කොහේ සිටියත් මේක තියෙනවා)
  var ground = new THREE.Mesh(
    new THREE.CircleGeometry(RADIUS_M + 25, 48),
    new THREE.MeshBasicMaterial({ color: 0x3f7a45, transparent: true, opacity: 0.16, depthWrite: false })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  worldGroup.add(ground);

  // උතුරු දිශාව පෙන්වන කොළ රතු ඊතලය (දිශාව පරීක්ෂා කරන්න)
  var northMark = new THREE.Group();
  var shaft = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.05, 10),
    new THREE.MeshBasicMaterial({ color: 0xff6b6b, transparent: true, opacity: 0.55 }));
  shaft.position.set(0, 0.03, -5);
  northMark.add(shaft);
  var tip = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.6, 4),
    new THREE.MeshBasicMaterial({ color: 0xff6b6b, transparent: true, opacity: 0.55 }));
  tip.rotation.x = -Math.PI / 2;
  tip.position.set(0, 0.03, -10.6);
  northMark.add(tip);
  worldGroup.add(northMark);

  var clock = new THREE.Clock();

  // ---------- ඩයිනොසර්වන් සිටුවීම ----------
  function clearDinos() {
    dinos.forEach(function (d) {
      worldGroup.remove(d.group);
    });
    dinos = [];
    selected = -1;
    buildMinimap();
  }

  // ---------- මොඩලය හදනයි (GLB හෝ procedural fallback) ----------
  function friendlyAnimLabel(name) {
    var clean = String(name || 'clip').split('|').pop().replace(/_/g, ' ').trim() || 'clip';
    var n = clean.toLowerCase();
    if (n.indexOf('eat') >= 0 || n.indexOf('graze') >= 0 || n.indexOf('feed') >= 0) return '🌿 ' + clean;
    if (n.indexOf('roar') >= 0 || n.indexOf('attack') >= 0 || n.indexOf('bite') >= 0 || n.indexOf('call') >= 0) return '🦁 ' + clean;
    if (n.indexOf('lying') >= 0 || n.indexOf('sleep') >= 0) return '🛌 ' + clean;
    if (n.indexOf('walk') >= 0) return '🚶 ' + clean;
    if (n.indexOf('idle') >= 0 || n.indexOf('rest') >= 0 || n.indexOf('stand') >= 0) return '🧍 ' + clean;
    return '🎬 ' + clean;
  }

  function addDino(spec) {
    if (!state.baseLoc) return null;
    // ★ anchor එක මෙතනදී එකවරක් හදලා lock කරනවා — ඊට පස්සේ කිසිදා වෙනස් වෙන්නේ නැහැ
    // Studio pin එකක් (lat/lon) තිබුණොත් ඒකම anchor එක; නැත්නම් bearing/distance
    var anchor = (spec.lat != null && spec.lon != null && isFinite(spec.lat) && isFinite(spec.lon))
      ? { lat: spec.lat, lon: spec.lon }
      : offsetPos(state.baseLoc, spec.bearingDeg, spec.distanceM);
    // ★ හිස දිශාවත් anchor එක වගේම එකවරක් lock කරනවා. මොඩලය හිස +X:
    //   rotation.y = (90 − faceDeg) විට හිස faceDeg compass දිශාවට යනවා.
    var faceDeg = (spec.yawDeg == null ? norm360(spec.bearingDeg + 90) : spec.yawDeg);
    var fixedYawRad = (90 - faceDeg) * DEG + dinos.length * 0.12;

    var holder = new THREE.Group();          // world එකේ තියෙන group එක (anchor තැන)
    var fallback = window.DinoFactory.create(spec.species, { name: spec.name, color: spec.color });
    holder.add(fallback.group);               // GLB එනතුරු procedural මොඩලය පෙන්වනවා

    var model = {
      group: holder,
      species: spec.species,
      height: fallback.height || 3,
      radius: fallback.radius || 2.5,
      color: spec.color,
      clipNames: [],
      activeClip: null,
      mixer: null,
      actions: {},
      glbRing: null,
      loaded: false,
      setAnimation: function (name) {
        if (!this.mixer || !this.actions[name]) return;
        var cur = this.activeClip ? this.actions[this.activeClip] : null;
        var next = this.actions[name];
        if (cur && cur !== next) cur.fadeOut(0.3);
        next.reset(); next.setLoop(THREE.LoopRepeat, Infinity); next.fadeIn(0.3); next.play();
        this.activeClip = name;
        refreshAnimBar();
      },
      update: function (t, focused, dt) {
        if (this.mixer) this.mixer.update(dt || 0.016);
        else fallback.update(t, focused);
        if (this.glbRing) {
          var target = focused ? 0.9 : 0;
          this.glbRing.material.opacity += (target - this.glbRing.material.opacity) * 0.12;
        }
      }
    };

    holder.userData.dinoIndex = dinos.length;
    holder.rotation.y = fixedYawRad;
    worldGroup.add(holder);

    var entry = {
      dino: model,
      group: holder,
      anchor: anchor,
      name: spec.name,
      species: spec.species,
      color: spec.color,
      id: spec.id || ('stop' + (dinos.length + 1)),
      spec: spec,
      checkRadiusM: spec.checkRadiusM || 0,
      bearingDeg: spec.bearingDeg,
      distanceM: spec.distanceM,
      faceDeg: faceDeg,
      fixedYawRad: fixedYawRad,
      heightM: model.height,
      collected: !!(gameState.collected && gameState.collected[spec.id]),
      distance: Infinity,
      bearing: 0
    };
    dinos.push(entry);

    if (spec.glb) loadGLBModel(spec, model, fallback, entry);
    else if (spec.boardImage || spec.boardText) loadBoard(spec, model, fallback, entry);
    else if (GUIDE_MODE && tourCfg.guideGlb) {
      var gs = Object.assign({}, spec, { glb: tourCfg.guideGlb, guideFit: true, targetLengthM: 0, maxHeightM: 3.8 });
      loadGLBModel(gs, model, fallback, entry);
    }
    return entry;
  }

  // Skinned GLB එකේ ඇත්ත (bind pose) world bounds එක CPU එකෙන් හදනවා.
  // සාමාන්‍ය Box3.setFromObject එක skinned mesh වලට වැරදියි (geometry
  // local axes ≠ bone space axes) — ඒ නිසා model එකේ scale/තැන වැරදෙනවා.
  function computeGLBBounds(scene) {
    var total = new THREE.Box3();
    var found = false;
    scene.traverse(function (o) {
      var attrs = o.geometry && o.geometry.attributes;
      if (o.isSkinnedMesh && o.skeleton && attrs && attrs.position && attrs.skinIndex && attrs.skinWeight) {
        o.skeleton.update();
        var posA = attrs.position.array, idxA = attrs.skinIndex.array, wA = attrs.skinWeight.array;
        var bindInv = new THREE.Matrix4().copy(o.bindMatrix).invert();
        var bm = new THREE.Matrix4(), v = new THREE.Vector3(), tmp = new THREE.Vector3(), acc = new THREE.Vector3();
        var count = attrs.position.count;
        for (var i = 0; i < count; i++) {
          v.set(posA[i * 3], posA[i * 3 + 1], posA[i * 3 + 2]);
          acc.set(0, 0, 0);
          for (var k = 0; k < 4; k++) {
            var bi = idxA[i * 4 + k], w = wA[i * 4 + k];
            if (!w) continue;
            bm.fromArray(o.skeleton.boneMatrices, bi * 16);
            tmp.copy(v).applyMatrix4(bm);
            acc.addScaledVector(tmp, w);
          }
          acc.applyMatrix4(bindInv).applyMatrix4(o.matrixWorld);
          total.expandByPoint(acc);
          found = true;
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

  // GLB එක load කරලා ඇත්ත ප්‍රමාණයට scale කරලා, පොළොවෙහි තියලා,
  // animations බොත්තම් වලට හදනවා. Load fail නම් procedural fallback එක එහෙමම තියෙනවා.
  // Studio timeline keyframes එක interpolate කරනවා (loop වෙනවා).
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
  // ---------- බෝඩ් එක: animated PNG/GIF image එක හරි text එක හරි තැනක තියනවා ----------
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
  function loadBoard(spec, model, fallback, entry) {
    var W = 640, H = 320;
    var canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    var tex = new THREE.CanvasTexture(canvas);
    var bw = Math.max(+spec.boardWidthM || 4, 0.5);
    var bh = bw * H / W;
    var mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), mat);
    mesh.position.y = bh / 2;
    var img = null;
    function drawImage() {
      drawBoardImageCanvas(ctx, W, H, img);
      tex.needsUpdate = true;
    }
    if (spec.boardImage) {
      img = new Image();
      img.onload = function () { drawImage(); };
      img.src = spec.boardImage;
      entry.boardImg = img;
      entry.boardDraw = drawImage;
    } else {
      drawBoardTextCanvas(ctx, W, H, spec);
      tex.needsUpdate = true;
    }
    model.group.remove(fallback.group);
    model.group.add(mesh);
    model.loaded = true;
    model.height = bh;
    entry.heightM = bh;
    model.radius = Math.max(bw * 0.4, 1.2);
    entry.boardMesh = mesh;
    refreshAnimBar();
    updateFocusCard();
  }
  function loadGLBModel(spec, model, fallback, entry) {
    if (!THREE.GLTFLoader) return;
    var loader = new THREE.GLTFLoader();
    loader.load(spec.glb, function (gltf) {
      var scene = gltf.scene;
      scene.traverse(function (o) {
        if (o.isMesh) {
          o.castShadow = true;
          o.frustumCulled = false;   // ★ skinned mesh bounding sphere එක වැරදි නම් මුළු model එකම කැපෙනවා
          var mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach(function (m) { if (m) m.side = THREE.DoubleSide; });
        }
      });
      scene.updateMatrixWorld(true);
      // ★ r128 GLTFLoader එක skinned mesh bind කරන්නේ identity matrix එකකින් —
      //   ඒ නිසා model එක වැරදි scale/rotation එකකින් render වෙනවා.
      //   ඇත්ත matrixWorld එකෙන් නැවත bind කරනවා (අලුත් three වල හැටි මේකයි).
      scene.traverse(function (o) {
        if (o.isSkinnedMesh && o.skeleton) o.bind(o.skeleton, o.matrixWorld);
      });

      // ඇත්ත bounds එකෙන් scale කරනවා: දිග targetLengthM, උස උපරිම maxHeightM
      var box = computeGLBBounds(scene) || new THREE.Box3().setFromObject(scene);
      var size = box.getSize(new THREE.Vector3());
      var center = box.getCenter(new THREE.Vector3());
      var len = Math.max(size.x, size.z) || 1;
      var s = spec.targetLengthM ? spec.targetLengthM / len : 1;
      if (spec.guideFit && size.y) s = 1.75 / size.y;
      else {
        var maxH = spec.maxHeightM || 3.8;
        if (size.y * s > maxH) s = maxH / (size.y || 1);
      }
      scene.position.set(-center.x, -box.min.y, -center.z);   // මැද + පොළොවෙහි (y=0)

      var wrap = new THREE.Group();
      wrap.add(scene);
      wrap.scale.set(s, s, s);
      wrap.rotation.y = (spec.glbYawDeg || 0) * DEG;
      var animG = new THREE.Group();
      animG.add(wrap);
      model.group.remove(fallback.group);
      model.group.add(animG);
      entry.animG = animG;
      if (spec.guideFit) {
        scene.traverse(function (o) {
          if (!o.isBone) return;
          if (!entry.talkJaw && /jaw|chin|mouth/i.test(o.name || '')) entry.talkJaw = o;
          if (!entry.talkHead && /head|neck/i.test(o.name || '')) entry.talkHead = o;
        });
        if (entry.talkJaw) entry.talkJawBaseX = entry.talkJaw.rotation.x || 0;
        if (entry.talkHead) entry.talkHeadBaseX = entry.talkHead.rotation.x || 0;
      }
      entry.animKeys = (spec.animKeys && Array.isArray(spec.animKeys.keys) && spec.animKeys.keys.length) ? spec.animKeys : null;
      model.loaded = true;
      model.height = size.y * s;
      entry.heightM = model.height;
      model.radius = Math.max(Math.min(size.x, size.z) * s * 0.6, 1.2);

      // පොළොවේ සෙවණැලි කවය + තේරූ වළල්ල (holder එකේ, world මීටර් වලින්)
      var baseR = Math.max(len * s * 0.42, 1.2);
      var shadow = new THREE.Mesh(new THREE.CircleGeometry(baseR, 32),
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28 }));
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.02;
      model.group.add(shadow);
      var ring = new THREE.Mesh(new THREE.RingGeometry(baseR * 1.05, baseR * 1.22, 44),
        new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      model.group.add(ring);
      model.glbRing = ring;

      var clips = gltf.animations || [];
      if (clips.length && THREE.AnimationMixer) {
        model.mixer = new THREE.AnimationMixer(scene);
        clips.forEach(function (clip, idx) {
          var nm = clip.name || ('clip' + idx);
          model.clipNames.push(nm);
          model.actions[nm] = model.mixer.clipAction(clip);
        });
        // ප්‍රධාන clips මුලින්: Idle, Eat, Roar, Walk, Lying…
        var order = ['idle', 'eat', 'roar', 'walk', 'lying'];
        var scoreOf = function (nm) {
          var c = String(nm).split('|').pop().toLowerCase();
          for (var k = 0; k < order.length; k++) {
            if (c === order[k]) return k;               // හරියටම ගැලපෙන ප්‍රධාන clips මුලින්
          }
          for (var k2 = 0; k2 < order.length; k2++) {
            if (c.indexOf(order[k2]) === 0) return 50 + k2;  // variants (Idle_Left…) ඊට පස්සේ
          }
          return 100;
        };
        model.clipNames.sort(function (a, b) { return scoreOf(a) - scoreOf(b); });
        var def = null;
        if (spec.animClip && model.clipNames.indexOf(spec.animClip) >= 0) def = spec.animClip;
        if (!def) {
          def = model.clipNames[0];
          for (var i = 0; i < model.clipNames.length; i++) {
            if (/idle|rest|stand/i.test(model.clipNames[i])) { def = model.clipNames[i]; break; }
          }
        }
        model.setAnimation(def);
      }
      refreshAnimBar();
      updateFocusCard();
      updateLocReadout();
    }, undefined, function (err) {
      if (window.console) console.warn('GLB load failed, procedural fallback පාවිච්චි කරනවා:', spec.glb, err);
    });
  }

  // 🎬 icon එක පෙන්වනවාද කියලා refresh කරනවා (clips තියෙනවා නම් විතරයි).
  // Clip ලැයිස්තුව තියෙන්නේ popup එකේ — setAnimation ඇතුලේ මේක call වෙනවා.
  function refreshAnimBar() {
    var ic = $('icAnim');
    var d = (selected >= 0 && selected < dinos.length) ? dinos[selected] : null;
    var names = d && d.dino ? (d.dino.clipNames || []) : [];
    if (ic) ic.hidden = !names.length;
    syncIconRail();
    if (popupKind === 'anim' && d) renderAnimPopupBody(d);
  }

  function placeDinos() {
    clearDinos();
    if (!state.baseLoc) { updateFocusCard(); return; }
    modelSpecs.forEach(addDino);
    if (dinos.length) selected = 0;
    updateFocusCard();
    updateLocReadout();
    buildMinimap();
  }

  function updateDinos(t, dt) {
    if (!state.smoothPos) return;
    for (var i = 0; i < dinos.length; i++) {
      var d = dinos[i];
      // ★ හැම frame එකකම anchor එකෙන්ම දුරයි දිශාවයි ගන්නවා.
      //   මුලදී base එක lock වුණාම (හෝ calibration වලින්)
      //   anchor එක වෙනස් වෙන්නේ නැහැ — මේක තමයි anti-drift එක.
      var dist = haversine(state.smoothPos, d.anchor);
      var brg = bearingTo(state.smoothPos, d.anchor);
      d.distance = dist;
      d.bearing = brg;
      var br = brg * DEG;
      // ENU → Three: x = d·sin(brg) (නැගෙනහිර), z = −d·cos(brg) (උතුර −z)
      // y සෑමවිටම 0 — පාද පොළොවෙහිම තියෙනවා (GPS/පිහිටීමෙන් උස වෙනස් වෙන්නේ නැහැ).
      d.group.position.set(dist * Math.sin(br), 0, -dist * Math.cos(br));
      // ★ දිශාව fixed: ඔබ වටේ ඇවිද්දට මොඩලය ඔබ දිහා හැරෙන්නේ නැහැ.
      //   ඉදිරිය/පැත්ත/පිටුපස දැකීමෙන් වටේ ඇවිදින හැඟීම ලැබෙනවා.
      d.group.rotation.y = d.fixedYawRad;
      if (d.animG && d.animKeys) {
        var kPose = poseAtKeys(d.animKeys.keys, d.animKeys.duration || 5, t || 0);
        d.animG.position.set(kPose.x || 0, kPose.y || 0, kPose.z || 0);
        d.animG.rotation.y = (kPose.rot || 0) * DEG;
        var kScale = kPose.scale || 1;
        d.animG.scale.set(kScale, kScale, kScale);
      }
      d.group.visible = dist <= RADIUS_M && !d.collected;
      if (d.group.visible && d.boardImg && d.boardDraw) { try { d.boardDraw(); } catch (e) {} }
      d.dino.update(t, i === selected && d.group.visible, dt);
    }
    updateHumanRef(t);
  }

  // 6ft මනුස්සයා: තේරුණු ඩයිනොසර් කෙනාගේ පැත්තේම, පොළොවෙහි සිටගෙන ඉන්නවා.
  // anchor එක වෙනස් නොවෙන නිසා ඔබ වටේ ගියත් මනුස්සයා ඩයිනොසර් ළඟම තියෙනවා.
  function ensureHumanRef() {
    if (state.humanRef) return state.humanRef;
    if (!window.DinoFactory.createHuman) return null;
    state.humanRef = window.DinoFactory.createHuman({});
    worldGroup.add(state.humanRef.group);
    return state.humanRef;
  }
  function updateHumanRef(t) {
    var h = state.humanRef;
    if (!h) return;
    var d = (selected >= 0 && selected < dinos.length) ? dinos[selected] : null;
    h.group.visible = !!(state.showHuman && d && state.smoothPos && d.group.visible);
    if (!h.group.visible) return;
    // ඩයිනොසර් හිස දිශාවට ලම්බකව, මීටර් ~3ක් පැත්තෙන් සිටිනවා
    var sideDist = (d.dino.radius || 2.5) + 1.4;
    var yaw = d.fixedYawRad;
    var sx = Math.sin(yaw), sz = Math.cos(yaw);       // local +Z → world දිශාව
    h.group.rotation.y = yaw;
    h.group.position.set(
      d.group.position.x + sx * sideDist, 0,
      d.group.position.z + sz * sideDist);
    h.update(t);
  }

  // ---------- කැමරාව ----------
  function updateCamera(dt) {
    if (state.xrActive || renderer.xr.isPresenting) return; // XR pose එක Three එකෙන්ම
    var yaw, pitch;
    if (state.useManualLook) {
      yaw = state.manualYaw;
      pitch = state.manualPitch;
    } else if (state.headingDeg != null) {
      var h = state.headingDeg + state.yawOffsetDeg;   // clockwise උතුරෙන්
      yaw = -h * DEG;                                  // Three Y: +CCW, ඉතින් සලකුන flipped
      pitch = state.pitchDeg * DEG;
      if (cfg.invertPitch) pitch = -pitch;
      if (cfg.mirror) yaw = -yaw;
    } else {
      yaw = 0; pitch = 0;
    }
    // ★ roll නැත — rotation.set(pitch, yaw, 0). මේකෙන් screen එක රේඛීයව තියෙනවා.
    camera.rotation.set(pitch, yaw, 0);
  }

  // deviceorientation → north-aligned yaw/pitch හරියටම (roll අයින් කරලා)
  // ★ iPhone fix එක: කලින් iOS වලට beta වලින් හදපු pitch එක වැරදි සලකුනකින්
  //   තිබුණා (phone අහසට උස්සද්දී සතා උඩට ගියා). දැන් හැම platform එකේම
  //   එකම quaternion ක්‍රමය (DeviceOrientationControls එකේ ක්‍රමයම) පාවිච්චි
  //   කරනවා, screen orientation එකත් එක්ක. iOS compass heading එක තිබුණොත්
  //   yaw එකට ඒක ගන්නවා, pitch එක quaternion එකෙන්ම ගන්නවා.
  var _euler = new THREE.Euler();
  var _q = new THREE.Quaternion();
  var _qFix = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  var _qScreen = new THREE.Quaternion();
  var _zee = new THREE.Vector3(0, 0, 1);
  var _fwd = new THREE.Vector3();
  function screenAngleRad() {
    var a = 0;
    if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
      a = window.screen.orientation.angle;
    } else if (typeof window.orientation === 'number') {
      a = window.orientation;
    }
    return a * DEG;
  }
  function onOrientation(e) {
    if (e.alpha == null && e.beta == null && e.webkitCompassHeading == null) return;
    var heading = null, pitch = state.pitchDeg;
    if (e.alpha != null) {
      _euler.set((e.beta || 0) * DEG, (e.alpha || 0) * DEG, -(e.gamma || 0) * DEG, 'YXZ');
      _q.setFromEuler(_euler);
      _q.multiply(_qFix);                                        // device → camera
      _q.multiply(_qScreen.setFromAxisAngle(_zee, -screenAngleRad()));
      _fwd.set(0, 0, -1).applyQuaternion(_q);
      var yawDeg = Math.atan2(-_fwd.x, -_fwd.z) / DEG;           // Three camera yaw
      heading = norm360(-yawDeg);                                // clockwise, උතුරෙන්
      pitch = Math.asin(clamp(_fwd.y, -1, 1)) / DEG;             // + = උඩ බැලීම
    }
    if (e.webkitCompassHeading != null) heading = e.webkitCompassHeading;  // iOS compass
    if (heading == null) return;
    if (cfg.invertPitch) pitch = -pitch;
    if (state.headingDeg == null) {
      state.headingDeg = heading; state.pitchDeg = pitch;
    } else {
      state.headingDeg = lerpAngle(state.headingDeg, heading, 0.25);
      state.pitchDeg += (pitch - state.pitchDeg) * 0.25;
    }
  }

  // mouse / touch drag — compass නැති desktop සඳහා manual look
  var dragging = false, lastX = 0, lastY = 0, downX = 0, downY = 0, downT = 0, pointerId = null;
  var raycaster = new THREE.Raycaster();
  var ndc = new THREE.Vector2();

  function onPointerDown(ev) {
    if (ev.target !== renderer.domElement) return;
    dragging = true; pointerId = ev.pointerId;
    lastX = downX = ev.clientX; lastY = downY = ev.clientY; downT = performance.now();
    if (renderer.domElement.setPointerCapture && ev.pointerId != null) {
      try { renderer.domElement.setPointerCapture(ev.pointerId); } catch (err) {}
    }
  }
  function onPointerMove(ev) {
    if (!dragging || ev.pointerId !== pointerId) return;
    var dx = ev.clientX - lastX, dy = ev.clientY - lastY;
    lastX = ev.clientX; lastY = ev.clientY;
    if (Math.abs(ev.clientX - downX) + Math.abs(ev.clientY - downY) > 6) {
      if (!state.useManualLook) {
        // දැනට compass heading තිබුණා නම්, ඒකෙන් manual yaw එක පටන් ගන්නවා
        state.manualYaw = state.headingDeg != null ? -norm180(state.headingDeg + state.yawOffsetDeg) * DEG : 0;
        state.manualPitch = state.pitchDeg * DEG;
        state.useManualLook = true;
      }
      state.manualYaw -= dx * 0.0035;
      state.manualPitch = clamp(state.manualPitch - dy * 0.003, -1.2, 1.2);
      state.headingDeg = norm360(-state.manualYaw / DEG - state.yawOffsetDeg);
      state.pitchDeg = state.manualPitch / DEG;
    }
  }
  function onPointerUp(ev) {
    if (!dragging) return;
    dragging = false;
    var moved = Math.abs(ev.clientX - downX) + Math.abs(ev.clientY - downY);
    var dtMs = performance.now() - downT;
    if (moved < 10 && dtMs < 350 && ev.target === renderer.domElement) pickDinosaur(ev);
  }
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  function pickDinosaur(ev) {
    ndc.x = (ev.clientX / window.innerWidth) * 2 - 1;
    ndc.y = -(ev.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    var hits = raycaster.intersectObjects(dinos.map(function (d) { return d.group; }), true);
    for (var i = 0; i < hits.length; i++) {
      var o = hits[i].object;
      while (o && o.userData.dinoIndex == null) o = o.parent;
      if (o && o.userData.dinoIndex != null) {
        selectDino(o.userData.dinoIndex);
        var pd = dinos[o.userData.dinoIndex];
        if (pd && pd.spec && pd.spec.pickable) claimGameStop(pd);
        return;
      }
    }
  }

  // ---------- GPS ----------
  function setBadge(id, text, cls) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'badge' + (cls ? ' ' + cls : '');
  }

  function smoothFix(fix) {
    var p = { lat: fix.lat, lon: fix.lon };
    if (!state.smoothPos) { state.smoothPos = p; return; }
    var jump = haversine(state.smoothPos, p);
    if (jump > 150) { state.smoothPos = p; return; }        // ලොකු පැන්නුමක් → snap
    // accuracy එක අනුව smoothing: නිරවද්‍ය fix නම් ඉක්මනට අනුගමනය කරනවා
    // (වටේ ඇවිදීමේදී lag අඩුයි), දුර්වල fix නම් ස්ථාවරව තියෙනවා.
    var acc = fix.accuracy || 25;
    var a = acc <= 6 ? 0.4 : acc <= 12 ? 0.3 : acc <= 25 ? SMOOTH : acc <= 50 ? 0.1 : 0.05;
    if (jump > 25 && acc <= 12) a = Math.max(a, 0.6);       // ඇත්තටම ගියා නම් ඉක්මනට
    state.smoothPos = {
      lat: state.smoothPos.lat + (p.lat - state.smoothPos.lat) * a,
      lon: state.smoothPos.lon + (p.lon - state.smoothPos.lon) * a
    };
  }

  function onGpsOk(pos) {
    var fix = { lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy };
    state.rawPos = fix;
    state.gpsAccuracy = pos.coords.accuracy;
    smoothFix(fix);
    if (!state.baseLoc) {
      // config/saved නැත්නම් පළමු fix එක lock කරනවා — ඊට පස්සේ base එක GPS එක්ක
      // හැලෙන්නේ නැහැ, anchors තැනම රැඳෙනවා.
      state.baseLoc = { lat: fix.lat, lon: fix.lon };
      state.baseSource = 'phone-lock';
      placeDinos();
    }
    setBadge('gpsBadge', '📍 GPS ±' + fmt(pos.coords.accuracy || 0, 0) + ' m', 'ok');
    updateLocBadges();
  }
  function onGpsErr(err) {
    if (err && err.code === 1) {
      setBadge('gpsBadge', '📍 GPS අවසර නැහැ — 🧭 panel එකෙන් බලන්න', 'warn');
    } else {
      setBadge('gpsBadge', '📍 GPS නැහැ (' + (err && err.message ? err.message : 'error') + ')', 'warn');
    }
  }

  var watchId = null;
  function startGps() {
    if (!navigator.geolocation) { setBadge('gpsBadge', '📍 GPS සහාය නැහැ', 'warn'); return; }
    if (watchId != null) return;
    watchId = navigator.geolocation.watchPosition(onGpsOk, onGpsErr, {
      enableHighAccuracy: true, maximumAge: 1000, timeout: 15000
    });
  }

  // ---------- ස්ථාන (location key) කළමනාකරණය ----------
  function loadSavedLocation() {
    try {
      var raw = localStorage.getItem(LS_LOC);
      if (!raw) return null;
      var p = JSON.parse(raw);
      return validLoc(p) ? { lat: p.lat, lon: p.lon } : null;
    } catch (e) { return null; }
  }
  function saveLocation(p) {
    try { localStorage.setItem(LS_LOC, JSON.stringify({ lat: p.lat, lon: p.lon })); } catch (e) {}
  }
  function clearSavedLocation() {
    try { localStorage.removeItem(LS_LOC); } catch (e) {}
  }

  function chooseBase(loc, source, opts) {
    opts = opts || {};
    if (!validLoc(loc)) { setBadge('locBadge', '🧭 ස්ථානය තෝරලා නැහැ', 'warn'); return false; }
    state.baseLoc = { lat: loc.lat, lon: loc.lon };
    state.baseSource = source;
    if (opts.save) saveLocation(state.baseLoc);
    if (!state.smoothPos || opts.snapUser) state.smoothPos = { lat: loc.lat, lon: loc.lon };
    placeDinos();
    updateLocBadges();
    return true;
  }

  function updateLocBadges() {
    var label = state.baseSource === 'saved' ? '🧭 location: saved (මගේ තැන)'
      : state.baseSource === 'config' ? '🧭 location: config'
      : state.baseSource === 'phone-lock' ? '🧭 location: phone GPS (lock)'
      : '🧭 location: තවම නැහැ';
    setBadge('locBadge', label, state.baseLoc ? 'ok' : 'warn');
    updateLocReadout();
  }

  function updateLocReadout() {
    var el = $('locReadout');
    if (!el) return;
    if (!state.baseLoc) { el.textContent = 'ස්ථානයක් තවම තෝරා නැහැ — GPS ලැබුණාම ස්වයංවම තෝරනවා.'; return; }
    var lines = [
      'මූලය (' + state.baseSource + '): ' + fmt(state.baseLoc.lat, 6) + ', ' + fmt(state.baseLoc.lon, 6)
    ];
    if (state.smoothPos) {
      lines.push('ඔබ (GPS): ' + fmt(state.smoothPos.lat, 6) + ', ' + fmt(state.smoothPos.lon, 6) +
        (state.gpsAccuracy != null ? ' ±' + fmt(state.gpsAccuracy, 0) + ' m' : ''));
    }
    dinos.forEach(function (d) {
      lines.push('• ' + d.name + ' — anchor ' + fmt(d.anchor.lat, 6) + ', ' + fmt(d.anchor.lon, 6) +
        ' · ඔබේ සිට ' + (isFinite(d.distance) ? fmt(d.distance, 1) + ' m' : '—'));
    });
    el.textContent = lines.join('\n');
    el.style.whiteSpace = 'pre-line';
  }

  // ---------- දිශාව / UI ----------
  function selectDino(i) {
    if (i < 0 || i >= dinos.length) return;
    selected = i;
    if (navMode) navTarget = i; // nav map එකේ list එකෙන් තෝරුවොත් ඒ stop එකටම යනවා
    stopMedia();
    closeMediaPopup();
    updateFocusCard();
    refreshMapMarkers();
    refreshStopListSelection();
  }

  function updateFocusCard() {
    var nameEl = $('focusName'), metaEl = $('focusMeta'), hintEl = $('focusHint');
    if (!nameEl) return;
    if (!dinos.length) {
      nameEl.innerHTML = 'ඩයිනොසර් තෝරන්න';
      metaEl.textContent = state.baseLoc ? 'ස්ථානය තෝරන්න' : 'GPS එක එනතුරු ඉන්න…';
      hintEl.textContent = '🧭 බොත්තම ඔබලා ස්ථානයක් තෝරන්න';
      hideFocusExtras();
      return;
    }
    if (selected < 0 || selected >= dinos.length) selected = 0;
    var d = dinos[selected];
    var hex = '#' + ('000000' + d.color.toString(16)).slice(-6);
    nameEl.innerHTML = '<span class="dot" style="background:' + hex + '"></span>' +
      escapeHtml(displayName(d)) + ' <small>(' + d.species + ')</small>';
    if (!isFinite(d.distance)) {
      metaEl.textContent = 'දුර — · දිශාව —';
    } else {
      var rel = state.headingDeg != null ? norm180(d.bearing - state.headingDeg) : null;
      var relTxt = rel == null ? '' :
        (Math.abs(rel) <= 25 ? ' · ඉදිරියෙහි' : rel > 0 ? ' · දකුණට ' + fmt(Math.abs(rel), 0) + '°' : ' · වමට ' + fmt(Math.abs(rel), 0) + '°');
      metaEl.textContent = '📏 ' + fmt(d.distance, 1) + ' m · 🧭 ' + fmt(d.bearing, 0) + '°' + relTxt +
        (d.heightM ? ' · උස ' + fmt(d.heightM, 1) + ' m' : '') +
        (d.distance > RADIUS_M ? ' · තව මීටර් ' + fmt(d.distance - RADIUS_M, 0) + 'ක් ළඟට එන්න' : '');
    }
    hintEl.textContent = 'ඩයිනොසර් කෙනෙක් තට්ටු කරන්න (tap) හෝ 🦖 බොත්තම ඔබන්න';
    populateFocusExtras(d);
    refreshAnimBar();
    var btnNext = $('btnNextStop');
    if (btnNext) {
      var nxNow = nextStopIndex();
      btnNext.hidden = !(dinos.length > 1 && visitedIds.has(d.id) && nxNow >= 0);
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---------- 🎉 Event සංචාරය: ප්‍රගතිය, සිතියම, මාර්ගය ----------
  function displayName(d) {
    return (d.spec && d.spec.title) || d.name;
  }
  function loadVisitedIds() {
    try {
      var raw = JSON.parse(localStorage.getItem(LS_VISITED) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (e) { return []; }
  }
  function saveVisitedIds() {
    try { localStorage.setItem(LS_VISITED, JSON.stringify(Array.from(visitedIds))); } catch (e) {}
  }
  function nextStopIndex() {
    for (var i = 0; i < dinos.length; i++) {
      if (!visitedIds.has(dinos[i].id)) return i;
    }
    return -1;
  }
  function checkVisited() {
    if (!state.smoothPos) return;
    dinos.forEach(function (d) {
      if (visitedIds.has(d.id)) return;
      var r = d.checkRadiusM || CHECK_RADIUS;
      if (isFinite(d.distance) && d.distance <= r) {
        visitedIds.add(d.id);
        saveVisitedIds();
        showToast('✅ ' + displayName(d) + ' වෙත පැමිණියා! (නැවතුම් ' + (dinos.indexOf(d) + 1) + '/' + dinos.length + ')');
        refreshMapMarkers();
        refreshStopList();
        updateFocusCard();
      }
    });
  }
  function showToast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 3500);
  }

  // ඊළඟ නැවතුම් chip එක + සිතියමේ ඔබේ තැන: tick කිහිපයකට එකවර
  var lastChipText = '';
  function updateTourUI() {
    checkVisited();
    updateNavMode();
    var chip = $('tourChip'), chipText = $('tourChipText'), arrow = $('tourArrow');
    if (chip) {
      if (!dinos.length) {
        chip.hidden = true;
      } else {
        chip.hidden = false;
        var done = dinos.filter(function (d) { return visitedIds.has(d.id); }).length;
        var nx = nextStopIndex();
        var txt;
        if (nx < 0) {
          txt = '🎉 සියලුම නැවතුම් සම්පූර්ණයි!';
          chip.classList.add('done');
        } else {
          chip.classList.remove('done');
          var nd = dinos[nx];
          txt = '🧭 නැවතුම් ' + done + '/' + dinos.length + ' · ඊළඟ: ' + (nx + 1) + '. ' +
            displayName(nd) + (isFinite(nd.distance) ? ' · ' + fmt(nd.distance, 0) + ' m' : '');
        }
        if (chipText && txt !== lastChipText) { chipText.textContent = txt; lastChipText = txt; }
        if (arrow) {
          var rel = 0;
          if (nx >= 0 && dinos[nx] && isFinite(dinos[nx].bearing) && state.headingDeg != null) {
            rel = norm180(dinos[nx].bearing - state.headingDeg);
          }
          arrow.style.transform = 'rotate(' + fmt(rel, 0) + 'deg)';
          arrow.style.visibility = nx < 0 ? 'hidden' : 'visible';
        }
      }
    }
    var userEl = $('mapUser');
    if (!userEl) return;
    if (!state.smoothPos || !dinos.length) { userEl.hidden = true; return; }
    if (leafletMap) {
      updateLeafletUser();
    } else if (mapBoundsCache) {
      userEl.hidden = false;
      var pp = projectToMap(state.smoothPos.lat, state.smoothPos.lon);
      userEl.style.left = pp.x + '%';
      userEl.style.top = pp.y + '%';
      var cone = $('mapUserCone');
      if (cone) cone.style.transform = 'rotate(' + fmt(state.headingDeg || 0, 0) + 'deg)';
      var uarrow = $('mapUserArrow');
      if (uarrow) uarrow.style.transform = 'translate(-50%,-50%) rotate(' + fmt(state.headingDeg || 0, 0) + 'deg)';
    }
    stopRowEls.forEach(function (r, i) {
      var d = dinos[i];
      if (r && r.dist && d) {
        r.dist.textContent = isFinite(d.distance) ? fmt(d.distance, 0) + ' m' : '—';
      }
    });
  }

  // සිතියම් මායිම්: config mapBounds තිබුණොත් ඒක, නැත්නම් stops වලින් auto
  function computeMapBounds() {
    var b = tourCfg.mapBounds;
    if (b && isFinite(b.minLat) && isFinite(b.maxLat) && isFinite(b.minLng) && isFinite(b.maxLng) &&
        b.maxLat > b.minLat && b.maxLng > b.minLng) {
      return { minLat: b.minLat, maxLat: b.maxLat, minLng: b.minLng, maxLng: b.maxLng };
    }
    var pts = dinos.map(function (d) { return d.anchor; });
    if (state.baseLoc) pts.push(state.baseLoc);
    if (routeCache && routeCache.pts) routeCache.pts.forEach(function (pt) { pts.push(pt); });
    if (!pts.length) return { minLat: 6.99, maxLat: 7.01, minLng: 79.89, maxLng: 79.91 };
    var minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    pts.forEach(function (pt) {
      minLat = Math.min(minLat, pt.lat); maxLat = Math.max(maxLat, pt.lat);
      minLng = Math.min(minLng, pt.lon); maxLng = Math.max(maxLng, pt.lon);
    });
    var padLat = Math.max((maxLat - minLat) * 0.25, 0.0012);
    var padLng = Math.max((maxLng - minLng) * 0.25, 0.0012);
    return { minLat: minLat - padLat, maxLat: maxLat + padLat, minLng: minLng - padLng, maxLng: maxLng + padLng };
  }
  function projectToMap(lat, lon) {
    var b = mapBoundsCache || computeMapBounds();
    var x = (lon - b.minLng) / (b.maxLng - b.minLng) * 100;
    var y = (1 - (lat - b.minLat) / (b.maxLat - b.minLat)) * 100;
    return { x: clamp(x, 1.5, 98.5), y: clamp(y, 1.5, 98.5) };
  }
  function mapPointsAttr(list) {
    return list.map(function (pt) {
      var pp = projectToMap(pt.lat, pt.lon);
      return pp.x.toFixed(1) + ',' + pp.y.toFixed(1);
    }).join(' ');
  }

  function buildMinimap() {
    var panel = $('mapPanel');
    if (!panel) return;
    mapBoundsCache = computeMapBounds();
    var img = $('mapImg');
    if (img) {
      var src = tourCfg.mapImage || '';
      if (src) {
        if (!img.getAttribute || img.getAttribute('src') !== src) img.src = src;
        img.hidden = false;
      } else {
        img.hidden = true;
      }
    }
    // මාර්ගය: stops අනුපිළිවෙලින් 1-2-3… (කහ තිත් = ඉදිරිය, කොළ = ගිය කොටස)
    var todo = $('mapPathTodo'), doneL = $('mapPathDone');
    if (todo) todo.setAttribute('points', dinos.length > 1 ? mapPointsAttr(dinos.map(function (d) { return d.anchor; })) : '');
    if (doneL) {
      var donePts = dinos.filter(function (d) { return visitedIds.has(d.id); })
        .map(function (d) { return d.anchor; });
      doneL.setAttribute('points', donePts.length > 1 ? mapPointsAttr(donePts) : '');
    }
    var routeL = $('mapPathRoute');
    if (routeL) routeL.setAttribute('points', (routeCache && routeCache.pts && routeCache.pts.length > 1) ? mapPointsAttr(routeCache.pts) : '');
    var wrap = $('mapMarkers');
    markerEls = [];
    if (wrap) {
      wrap.innerHTML = '';
      dinos.forEach(function (d, i) {
        var m = document.createElement('button');
        m.type = 'button';
        m.className = 'map-marker';
        var pp = projectToMap(d.anchor.lat, d.anchor.lon);
        m.style.left = pp.x + '%';
        m.style.top = pp.y + '%';
        m.title = displayName(d);
        (function (idx) {
          m.addEventListener('click', function () { selectDino(idx); });
        })(i);
        wrap.appendChild(m);
        markerEls.push(m);
      });
    }
    refreshMapMarkers();
    refreshStopList();
    applyMapVisibility();
  }

  function refreshMapMarkers() {
    var nx = nextStopIndex();
    markerEls.forEach(function (m, i) {
      var d = dinos[i];
      if (!d) return;
      var done = visitedIds.has(d.id);
      m.textContent = done ? '✓' : String(i + 1);
      m.className = 'map-marker' +
        (done ? ' done' : '') +
        (i === nx ? ' next' : '') +
        (i === selected ? ' selected' : '');
    });
    if (leafletMap) {
      leafletStopMarkers.forEach(function (mk, i) {
        var d = dinos[i];
        if (!d || !mk.setIcon) return;
        mk.setIcon(leafletStopIcon(i, visitedIds.has(d.id), i === nx, i === selected));
      });
    }
  }

  function refreshStopList() {
    var list = $('stopList');
    stopRowEls = [];
    if (!list) return;
    list.innerHTML = '';
    if (!dinos.length) {
      var e = document.createElement('div');
      e.className = 'stop-empty';
      e.textContent = 'ස්ථානයක් තෝරනකම් සිතියම හිස්…';
      list.appendChild(e);
      return;
    }
    dinos.forEach(function (d, i) {
      var row = document.createElement('div');
      row.className = 'stop-row';
      var no = document.createElement('span'); no.className = 'stop-no';
      var nm = document.createElement('span'); nm.className = 'stop-name'; nm.textContent = displayName(d);
      var dist = document.createElement('span'); dist.className = 'stop-dist'; dist.textContent = '—';
      var chk = document.createElement('span'); chk.className = 'stop-check';
      row.appendChild(no); row.appendChild(nm); row.appendChild(dist); row.appendChild(chk);
      (function (idx) {
        row.addEventListener('click', function () { selectDino(idx); });
      })(i);
      list.appendChild(row);
      stopRowEls.push({ row: row, no: no, dist: dist, chk: chk });
    });
    refreshStopListSelection();
  }

  function refreshStopListSelection() {
    var nx = nextStopIndex();
    stopRowEls.forEach(function (r, i) {
      var d = dinos[i];
      if (!d) return;
      var done = visitedIds.has(d.id);
      r.no.textContent = done ? '✓' : String(i + 1);
      r.chk.textContent = i === nx ? '➤' : (done ? '✅' : '');
      r.row.className = 'stop-row' +
        (done ? ' done' : '') +
        (i === nx ? ' next' : '') +
        (i === selected ? ' selected' : '');
    });
  }

  // ---------- road route එක: OSRM පාර දිගේ, AR බිමෙත් රේඛාවක් විදිහට ----------
  function enuFromLatLon(ref, pt) {
    var dist = haversine(ref, pt), br = bearingTo(ref, pt) * DEG;
    return { x: dist * Math.sin(br), z: -dist * Math.cos(br) };
  }
  function decimateRoutePts(pts, minM) {
    if (!pts || pts.length < 3) return pts || [];
    var out = [pts[0]];
    for (var i = 1; i < pts.length - 1; i++) {
      if (haversine(out[out.length - 1], pts[i]) >= minM) out.push(pts[i]);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  function fetchJsonTimeout(url, ms) {
    return Promise.race([
      fetch(url),
      new Promise(function (_, rej) { setTimeout(function () { rej(new Error('route timeout')); }, ms); })
    ]).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    });
  }
  function osrmRoutePts(url) {
    return fetchJsonTimeout(url, 9000).then(function (j) {
      var coords = j && j.routes && j.routes[0] && j.routes[0].geometry && j.routes[0].geometry.coordinates;
      if (!coords || coords.length < 2) throw new Error('no route');
      return coords.map(function (c) { return { lat: +c[1], lon: +c[0] }; });
    });
  }
  function fetchRoadRoute(from, to) {
    var seg = from.lon + ',' + from.lat + ';' + to.lon + ',' + to.lat;
    var q = '?overview=full&geometries=geojson';
    return osrmRoutePts('https://routing.openstreetmap.de/routed-foot/route/v1/driving/' + seg + q)
      .then(function (pts) { return { pts: decimateRoutePts(pts, 2), src: 'osrm-foot' }; })
      .catch(function () {
        return osrmRoutePts('https://router.project-osrm.org/route/v1/driving/' + seg + q)
          .then(function (pts) { return { pts: decimateRoutePts(pts, 2), src: 'osrm-car' }; });
      })
      .catch(function () { return { pts: [from, to], src: 'straight' }; });
  }
  function currentRouteTarget() {
    var ti = navTargetIndex();
    return ti >= 0 ? dinos[ti] : null;
  }
  function maybeUpdateRoute() {
    if (routeFetchBusy) return;
    var nowMs = Date.now();
    if (nowMs < routeNextCheckAt) return;
    routeNextCheckAt = nowMs + 3000;
    var t = currentRouteTarget();
    if (!t || !state.smoothPos) { if (routeCache) applyRoute(null); return; }
    var key = 'id:' + t.id;
    var need = !routeCache || routeCache.key !== key;
    if (!need && routeCache.origin) need = haversine(routeCache.origin, state.smoothPos) > 120;
    if (!need && (nowMs - routeCache.at) > 120000) need = true;
    if (!need) return;
    routeFetchBusy = true;
    var from = { lat: state.smoothPos.lat, lon: state.smoothPos.lon };
    fetchRoadRoute(from, t.anchor).then(function (res) {
      routeFetchBusy = false;
      var t2 = currentRouteTarget();
      if (!t2 || ('id:' + t2.id) !== key) { routeNextCheckAt = 0; return; }
      applyRoute({ key: key, pts: res.pts, src: res.src, at: Date.now(), origin: from });
    }).catch(function () {
      routeFetchBusy = false;
      routeNextCheckAt = Date.now() + 10000;
    });
  }
  function applyRoute(r) {
    routeCache = r;
    buildRouteRibbon();
    if (leafletMap) syncLeafletMap(true);
    else buildMinimap();
  }
  function buildRouteRibbon() {
    if (!routeGroup) { routeGroup = new THREE.Group(); worldGroup.add(routeGroup); }
    if (routeMesh) {
      routeGroup.remove(routeMesh);
      if (routeMesh.geometry && routeMesh.geometry.dispose) routeMesh.geometry.dispose();
      routeMesh = null;
    }
    if (!routeCache || !routeCache.pts || routeCache.pts.length < 2 || !state.baseLoc) { routeGroup.visible = false; return; }
    var pts = decimateRoutePts(routeCache.pts, 3);
    var halfW = 0.35, positions = [], indices = [];
    for (var i = 0; i < pts.length; i++) {
      var e = enuFromLatLon(state.baseLoc, pts[i]);
      var pPrev = enuFromLatLon(state.baseLoc, pts[Math.max(0, i - 1)]);
      var pNext = enuFromLatLon(state.baseLoc, pts[Math.min(pts.length - 1, i + 1)]);
      var dx = pNext.x - pPrev.x, dz = pNext.z - pPrev.z;
      var len = Math.hypot(dx, dz) || 1;
      var px = -dz / len * halfW, pz = dx / len * halfW;
      positions.push(e.x + px, 0.15, e.z + pz, e.x - px, 0.15, e.z - pz);
      if (i > 0) {
        var a = (i - 1) * 2, b = a + 1, c = i * 2, d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    var mat = new THREE.MeshBasicMaterial({ color: 0x29b6f6, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
    routeMesh = new THREE.Mesh(geo, mat);
    routeGroup.add(routeMesh);
    routeGroup.visible = true;
  }
  function updateRouteGroupPos() {
    if (!routeGroup) return;
    routeGroup.visible = !!(routeCache && routeCache.pts && routeCache.pts.length > 1);
    if (!routeGroup.visible || !state.baseLoc || !state.smoothPos) return;
    var e = enuFromLatLon(state.smoothPos, state.baseLoc);
    routeGroup.position.set(e.x, 0, e.z);
  }

  // ---------- Leaflet සිතියම (ඇත්ත පාරවල්) + route line + user arrow ----------
  function leafletEnabled() {
    return !!(window.L && L.map && !tourCfg.mapImage);
  }
  function initLeafletMap() {
    if (leafletMap) return leafletMap;
    if (!leafletEnabled()) return null;
    var el = $('leafletMap');
    if (!el) return null;
    leafletMap = L.map(el, { zoomControl: true, attributionControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '(c) OpenStreetMap contributors' }).addTo(leafletMap);
    leafletRouteLine = L.polyline([], { color: '#2196f3', weight: 6, opacity: 0.9 }).addTo(leafletMap);
    el.hidden = false;
    ['mapPathSvg', 'mapMarkers', 'mapUser', 'mapImg'].forEach(function (id) {
      var n = $(id); if (n) n.hidden = true;
    });
    return leafletMap;
  }
  function leafletStopIcon(i, done, isNext, isSel) {
    var cls = 'stop-pin' + (done ? ' done' : '') + (isNext ? ' next' : '') + (isSel ? ' selected' : '');
    return L.divIcon({ className: 'stop-pin-wrap', html: '<div class="' + cls + '">' + (done ? '✓' : (i + 1)) + '</div>', iconSize: [28, 28], iconAnchor: [14, 14] });
  }
  function fitLeafletBounds() {
    if (!leafletMap) return;
    var pts = dinos.map(function (d) { return [d.anchor.lat, d.anchor.lon]; });
    if (routeCache && routeCache.pts) routeCache.pts.forEach(function (p) { pts.push([p.lat, p.lon]); });
    if (state.smoothPos) pts.push([state.smoothPos.lat, state.smoothPos.lon]);
    if (!pts.length) return;
    try { leafletMap.fitBounds(L.latLngBounds(pts), { padding: [36, 36] }); } catch (e) {}
  }
  function updateLeafletUser() {
    if (!leafletMap || !state.smoothPos) return;
    if (!leafletUserMarker) {
      leafletUserMarker = L.marker([state.smoothPos.lat, state.smoothPos.lon], {
        icon: L.divIcon({ className: 'user-arrow-wrap', html: '<div class="user-arrow"></div>', iconSize: [30, 30], iconAnchor: [15, 15] }),
        interactive: false, keyboard: false
      }).addTo(leafletMap);
    }
    leafletUserMarker.setLatLng([state.smoothPos.lat, state.smoothPos.lon]);
    try {
      var elx = leafletUserMarker.getElement && leafletUserMarker.getElement();
      var inner = elx && elx.querySelector ? elx.querySelector('.user-arrow') : null;
      if (inner) inner.style.transform = 'rotate(' + fmt(state.headingDeg || 0, 0) + 'deg)';
    } catch (e) {}
  }
  function syncLeafletMap(fit) {
    var m = initLeafletMap();
    if (!m) return;
    try { m.invalidateSize(); } catch (e) {}
    if (leafletRouteLine) {
      var ll = (routeCache && routeCache.pts) ? routeCache.pts.map(function (p) { return [p.lat, p.lon]; }) : [];
      leafletRouteLine.setLatLngs(ll);
    }
    leafletStopMarkers.forEach(function (mk) { try { m.removeLayer(mk); } catch (e) {} });
    leafletStopMarkers = [];
    var nx = nextStopIndex();
    dinos.forEach(function (d, i) {
      var mk = L.marker([d.anchor.lat, d.anchor.lon], { icon: leafletStopIcon(i, visitedIds.has(d.id), i === nx, i === selected) }).addTo(m);
      (function (idx) { mk.on('click', function () { selectDino(idx); }); })(i);
      leafletStopMarkers.push(mk);
    });
    updateLeafletUser();
    if (fit || !leafletFitted) { fitLeafletBounds(); leafletFitted = true; }
  }

  // ---------- game mode: points, awards, character auto-speak, tap-to-collect ----------
  function loadGameState() {
    gameState = { points: 0, collected: {}, awards: [] };
    try {
      var raw = localStorage.getItem(LS_GAME);
      if (raw) {
        var g = JSON.parse(raw);
        if (g) {
          gameState.points = +g.points || 0;
          gameState.collected = g.collected || {};
          gameState.awards = Array.isArray(g.awards) ? g.awards : [];
        }
      }
    } catch (e) {}
    updateGameHud();
  }
  function saveGameState() {
    try { localStorage.setItem(LS_GAME, JSON.stringify(gameState)); } catch (e) {}
  }
  function updateGameHud() {
    var hud = $('gameHud');
    if (!hud) return;
    hud.hidden = !GAME_MODE;
    if (!GAME_MODE) return;
    var p = $('gamePoints'), a = $('gameAwards');
    if (p) p.textContent = '⭐ ' + fmt(gameState.points || 0, 0);
    if (a) a.textContent = '🏆 ' + (gameState.awards ? gameState.awards.length : 0);
  }
  function claimGameStop(d) {
    if (!GAME_MODE || !d || d.collected) return;
    var spec = d.spec || {};
    d.collected = true;
    gameState.collected[d.id] = true;
    var pts = +spec.gamePoints || 0;
    gameState.points = (gameState.points || 0) + pts;
    var aw = spec.gameAward || '';
    var gotAward = false;
    if (aw && gameState.awards.indexOf(aw) < 0) { gameState.awards.push(aw); gotAward = true; }
    saveGameState();
    updateGameHud();
    d.group.visible = false;
    var msg = pts > 0 ? ('⭐ +' + fmt(pts, 0) + ' points!') : '⭐ Collect කළා!';
    if (gotAward) msg += '  🏆 ' + aw;
    showToast(msg);
  }
  function gameSpeak(d) {
    var idx = dinos.indexOf(d);
    if (idx >= 0) selectDino(idx);
    var spec = d.spec || {};
    if (spec.voice) openMediaPopup('voice');
    else if (spec.audio) openMediaPopup('audio');
    else if (spec.gameSay || spec.desc) openMediaPopup('text');
  }
  function guideSpeak(d) {
    var idx = dinos.indexOf(d);
    if (idx >= 0) selectDino(idx);
    var spec = d.spec || {};
    var hasGuide = spec.guideTransport || spec.guideTicket || spec.guideHours || spec.gameSay || spec.desc;
    if (hasGuide) {
      openMediaPopup('guide');
      if (spec.voice) toggleMedia('voice', spec.voice);
      else if (spec.audio) toggleMedia('audio', spec.audio);
    } else if (spec.voice) openMediaPopup('voice');
    else if (spec.audio) openMediaPopup('audio');
  }
  function updateGameTriggers() {
    if (!GAME_MODE && !GUIDE_MODE) return;
    dinos.forEach(function (d) {
      if (!d || !isFinite(d.distance)) return;
      var trig = (d.spec && d.spec.triggerRadiusM) || d.checkRadiusM || CHECK_RADIUS || 10;
      if (d.distance <= trig) {
        if (!spokenIds.has(d.id)) {
          spokenIds.add(d.id);
          if (d.spec && (d.spec.autoSpeak || GUIDE_MODE)) { if (GUIDE_MODE) guideSpeak(d); else gameSpeak(d); }
          if (GAME_MODE && d.spec && !d.spec.pickable) claimGameStop(d);
        }
      } else if (d.distance > trig * 2) {
        spokenIds.delete(d.id);
      }
    });
  }

  // 🎙️ guide කතා කරනකොට jaw/head හෙලවෙනවා (procedural talking animation)
  var talkAmt = 0;
  function updateTalkingAnimation(t) {
    var speaking = GUIDE_TALKING && mediaPlayer && !mediaPlayer.paused && (mediaKind === 'voice' || mediaKind === 'audio');
    talkAmt += ((speaking ? 1 : 0) - talkAmt) * 0.25;
    var env = 0;
    if (talkAmt > 0.01) {
      env = clamp((Math.sin(t * 11.0) + 0.6 * Math.sin(t * 23.7 + 1.3)) / 1.6, 0, 1);
    }
    var d = (selected >= 0 && selected < dinos.length) ? dinos[selected] : null;
    if (!d) return;
    var active = speaking && talkAmt > 0.01;
    if (d.talkJaw) d.talkJaw.rotation.x = (d.talkJawBaseX || 0) + (active ? talkAmt * env * 0.45 : 0);
    if (d.talkHead) d.talkHead.rotation.x = (d.talkHeadBaseX || 0) + (active ? talkAmt * (0.05 * Math.sin(t * 2.1) + env * 0.04) : 0);
  }

  // ---------- guided navigation: දුර නම් full-screen map එක, ලඟ නම් AR ----------
  function arEnterRadius(d) {
    var r = (d && d.checkRadiusM) || CHECK_RADIUS || 10;
    return clamp(r * 0.4, 8, 12); // සාමාන්‍යයෙන් ~10 m: check radius එක ලොකු වුණත් උපරිම 12 m, පොඩි වුණත් අවම 8 m
  }
  function navTargetIndex() {
    if (navMode && navTarget >= 0 && navTarget < dinos.length) return navTarget;
    var nx = nextStopIndex();
    if (nx >= 0) return nx;
    return (selected >= 0 && selected < dinos.length) ? selected : -1;
  }
  function applyNavMode() {
    var panel = $('mapPanel'), btn = $('btnMap'), title = $('mapTitle');
    if (panel) {
      panel.classList.toggle('nav-full', navMode);
      panel.hidden = navMode ? false : !mapOpen;
    }
    if (btn) btn.classList.toggle('active', navMode || mapOpen);
    if (title) {
      if (navMode) {
        var ti = navTargetIndex();
        title.textContent = ti >= 0
          ? ('🧭 ඊළඟ stop එක: ' + (ti + 1) + '. ' + displayName(dinos[ti]))
          : '🧭 නැවතුම් සිතියම';
      } else {
        title.textContent = '🗺️ නැවතුම් සිතියම';
      }
    }
    if (panel && !panel.hidden) syncLeafletMap(false);
  }
  function enterNavMode() {
    if (dinos.length < 2) return;
    navHold = false;
    if (navTarget < 0 || navTarget >= dinos.length) navTarget = navTargetIndex();
    navMode = true;
    applyNavMode();
    buildMinimap();
  }
  function exitNavMode(manual) {
    if (!navMode) return;
    navMode = false;
    navTarget = -1;
    if (manual) navHold = true;
    applyNavMode();
  }
  function goNextStop() {
    if (!dinos.length) return;
    var nx = nextStopIndex();
    var target = (nx >= 0 && nx !== selected) ? nx : (selected + 1) % dinos.length;
    selectDino(target);
    navTarget = target;
    navHold = false;
    var d = dinos[target];
    if (d && isFinite(d.distance) && d.distance > arEnterRadius(d)) enterNavMode();
    else exitNavMode(false);
  }
  function updateNavMode() {
    if (dinos.length < 2) { if (navMode) exitNavMode(false); return; }
    var ti = navTargetIndex();
    if (ti < 0) { if (navMode) exitNavMode(false); return; }
    if (ti !== lastNavTarget) {
      lastNavTarget = ti;
      navHold = false;
      if (navMode) applyNavMode();
    }
    var d = dinos[ti];
    if (!d || !isFinite(d.distance)) return;
    var enter = arEnterRadius(d);
    if (!navMode) {
      if (!navHold && d.distance > enter) enterNavMode();
    } else if (d.distance <= enter) {
      exitNavMode(false);
      showToast('📷 ' + displayName(d) + ' ලඟට ආවා — AR view එකෙන් බලන්න!');
    }
    var btn = $('btnOpenAr');
    if (btn && navMode) {
      btn.textContent = d.distance <= enter
        ? '📷 AR Camera එක අරින්න'
        : ('📷 තව ' + fmt(Math.max(0, d.distance - enter), 0) + ' m ඇවිදින්න…');
    }
  }
  function applyMapVisibility() {
    applyNavMode();
  }
  function toggleMap(force) {
    if (navMode && force !== true) { exitNavMode(true); return; }
    mapOpen = (force == null) ? !mapOpen : !!force;
    applyMapVisibility();
    if (mapOpen) buildMinimap();
  }

  function applyTourTitles() {
    if (tourCfg.title) {
      var t = $('startTitle'); if (t) t.textContent = tourCfg.title;
      var hud = document.querySelector ? document.querySelector('.hud-title') : null;
      if (hud) hud.textContent = '🦖 ' + tourCfg.title;
    }
    if (tourCfg.subtitle) {
      var s2 = $('startSub'); if (s2) s2.textContent = tourCfg.subtitle;
    }
    if (tourCfg.emoji) {
      var e2 = $('startEmoji'); if (e2) e2.textContent = tourCfg.emoji;
    }
  }

  // ---------- focus card අතිරේක: ඡායාරූපය / විස්තරය / හඬ / link ----------
  function hideFocusExtras() {
    var vis = $('focusVisited');
    var bn = $('btnNextStop'); if (bn) bn.hidden = true;
    var rail = $('iconRail'); if (rail) rail.hidden = true;
    closeMediaPopup();
    if (vis) vis.textContent = '';
  }
  function populateFocusExtras(d) {
    var spec = d.spec || {};
    var vis = $('focusVisited');
    if (vis) {
      var idx = dinos.indexOf(d);
      if (visitedIds.has(d.id)) {
        vis.textContent = '✅ නැවතුම් අංක ' + (idx + 1) + ' සම්පූර්ණයි';
        vis.className = 'done';
      } else {
        vis.textContent = '📍 නැවතුම් අංක ' + (idx + 1) + ' — තවම සාදා නැහැ';
        vis.className = '';
      }
    }
    var icText = $('icText'), icImage = $('icImage'), icAudio = $('icAudio'), icVoice = $('icVoice'), icLink = $('icLink');
    if (icText) icText.hidden = !spec.desc;
    if (icImage) icImage.hidden = !spec.image;
    if (icAudio) icAudio.hidden = !spec.audio;
    if (icVoice) icVoice.hidden = !spec.voice;
    var icVideo = $('icVideo'), icGuide = $('icGuide');
    if (icVideo) icVideo.hidden = !(spec.video || spec.videoLink);
    if (icGuide) icGuide.hidden = !(spec.guideTransport || spec.guideTicket || spec.guideHours);
    if (icLink) {
      icLink.hidden = !spec.link;
      if (spec.link) { icLink.href = spec.link; icLink.title = spec.linkLabel || 'තව දැනගන්න'; }
      else icLink.removeAttribute('href');
    }
    syncIconRail();
    updateMediaButtons();
  }
  function syncIconRail() {
    var rail = $('iconRail');
    if (!rail) return;
    var any = false;
    ['icText', 'icImage', 'icAudio', 'icVoice', 'icLink', 'icAnim', 'icVideo', 'icGuide'].forEach(function (id) {
      var el = $(id);
      if (el && !el.hidden) any = true;
    });
    rail.hidden = !any;
  }

  function updateMediaButtons() {
    var playing = !!(mediaPlayer && !mediaPlayer.paused && mediaKind);
    var ia = $('icAudio'), iv = $('icVoice');
    if (ia) ia.classList.toggle('playing', playing && mediaKind === 'audio');
    if (iv) iv.classList.toggle('playing', playing && mediaKind === 'voice');
    syncPopupPlay();
  }
  function stopMedia() {
    if (mediaPlayer) { try { mediaPlayer.pause(); } catch (e) {} }
    mediaKind = null;
    updateMediaButtons();
  }
  function toggleMedia(kind, url) {
    if (!mediaPlayer || !url) return;
    if (mediaKind === kind && !mediaPlayer.paused) {
      mediaPlayer.pause();
      return;
    }
    if (mediaUrl !== url) { mediaPlayer.src = url; mediaUrl = url; }
    mediaKind = kind;
    var pr = mediaPlayer.play();
    if (pr && pr.catch) pr.catch(function () {});
    updateMediaButtons();
  }

  // ---------- media popup එක (icon tap කළාම) ----------
  function closeMediaPopup() {
    var pop = $('mediaPopup');
    if (pop) pop.hidden = true;
    var pbody = $('popupBody');
    if (pbody && pbody.querySelectorAll) {
      var vids = pbody.querySelectorAll('video');
      for (var vi = 0; vi < vids.length; vi++) { try { vids[vi].pause(); } catch (e) {} }
    }
    if (mediaPlayer && !mediaPlayer.paused) mediaPlayer.pause();
    popupKind = null;
  }
  function youtubeId(url) {
    if (!url) return null;
    var m = String(url).match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{6,})/);
    return m ? m[1] : null;
  }
  function syncPopupPlay() {
    var b = $('popupPlayBtn');
    if (!b) return;
    var playing = !!(mediaPlayer && !mediaPlayer.paused && mediaKind === popupKind);
    b.textContent = playing ? '⏸️ නවත්වන්න' : '▶️ අහන්න / Play';
    b.classList.toggle('playing', playing);
  }
  function renderAnimPopupBody(d) {
    var body = $('popupBody');
    if (!body || !d || !d.dino) return;
    body.innerHTML = '';
    var names = d.dino.clipNames || [];
    if (!names.length) {
      var pn = document.createElement('p'); pn.className = 'popup-note';
      pn.textContent = 'මේ model එකට animation නැහැ.';
      body.appendChild(pn);
      return;
    }
    var wrap2 = document.createElement('div'); wrap2.className = 'popup-clips';
    names.forEach(function (nm) {
      var b = document.createElement('button'); b.type = 'button';
      b.className = 'anim-btn' + (nm === d.dino.activeClip ? ' active' : '');
      b.textContent = '🎬 ' + friendlyAnimLabel(nm);
      b.addEventListener('click', function () { d.dino.setAnimation(nm); });
      wrap2.appendChild(b);
    });
    body.appendChild(wrap2);
    var note = document.createElement('p'); note.className = 'popup-note';
    note.textContent = 'Animation එකක් තෝරන්න — model එක ඒ විදිහට නටනවා.';
    body.appendChild(note);
  }
  function openMediaPopup(kind) {
    var d = (selected >= 0 && dinos[selected]) ? dinos[selected] : null;
    if (!d) return;
    var spec = d.spec || {};
    var pop = $('mediaPopup'), body = $('popupBody'), title = $('popupTitle');
    if (!pop || !body || !title) return;
    popupKind = kind;
    body.innerHTML = '';
    var nm = displayName(d);
    if (kind === 'text') {
      title.textContent = '📝 ' + nm;
      var p = document.createElement('p'); p.className = 'popup-text'; p.textContent = spec.gameSay || spec.desc || '';
      body.appendChild(p);
    } else if (kind === 'image') {
      title.textContent = '🖼️ ' + nm;
      var im = document.createElement('img'); im.className = 'popup-img'; im.alt = nm; im.src = spec.image || '';
      body.appendChild(im);
    } else if (kind === 'audio' || kind === 'voice') {
      title.textContent = (kind === 'audio' ? '🔊 ' : '🎙️ ') + nm;
      var url = kind === 'audio' ? spec.audio : spec.voice;
      var btn = document.createElement('button'); btn.type = 'button';
      btn.className = 'media-btn popup-play'; btn.id = 'popupPlayBtn';
      btn.addEventListener('click', function () { toggleMedia(kind, url); });
      body.appendChild(btn);
      var note2 = document.createElement('p'); note2.className = 'popup-note';
      note2.textContent = kind === 'audio' ? 'සතාගේ හඬ' : 'විස්තර හඬ';
      body.appendChild(note2);
      syncPopupPlay();
      if (url) toggleMedia(kind, url); // icon tap = user gesture — වහා play කරනවා
      syncPopupPlay();
    } else if (kind === 'anim') {
      title.textContent = '🎬 Animation — ' + nm;
      renderAnimPopupBody(d);
    } else if (kind === 'guide') {
      title.textContent = '🧭 ' + nm;
      var intro = spec.gameSay || spec.desc;
      if (intro) {
        var gp = document.createElement('p'); gp.className = 'popup-text'; gp.textContent = intro;
        body.appendChild(gp);
      }
      [['🚌', spec.guideTransport], ['🎟️', spec.guideTicket], ['🕐', spec.guideHours]].forEach(function (row) {
        if (!row[1]) return;
        var r = document.createElement('div'); r.className = 'guide-row';
        var gi = document.createElement('span'); gi.className = 'gi'; gi.textContent = row[0];
        var gt = document.createElement('span'); gt.textContent = row[1];
        r.appendChild(gi); r.appendChild(gt); body.appendChild(r);
      });
      var vurl2 = spec.voice || spec.audio;
      if (vurl2) {
        var gb2 = document.createElement('button'); gb2.type = 'button';
        gb2.className = 'media-btn popup-play'; gb2.id = 'popupPlayBtn';
        gb2.addEventListener('click', function () { toggleMedia(spec.voice ? 'voice' : 'audio', vurl2); });
        body.appendChild(gb2);
        syncPopupPlay();
      }
    } else if (kind === 'video') {
      title.textContent = '🎞️ ' + nm;
      var vlink = spec.videoLink || spec.video || '';
      var yid = youtubeId(vlink);
      if (yid) {
        var fr = document.createElement('iframe');
        fr.className = 'popup-video';
        fr.src = 'https://www.youtube-nocookie.com/embed/' + yid;
        fr.setAttribute('allow', 'accelerometer; autoplay; encrypted-media; picture-in-picture');
        fr.allowFullscreen = true;
        body.appendChild(fr);
      } else if (vlink) {
        var vd = document.createElement('video');
        vd.className = 'popup-video';
        vd.controls = true; vd.playsInline = true; vd.src = vlink;
        body.appendChild(vd);
      }
    } else { popupKind = null; return; }
    pop.hidden = false;
  }

  // compass ඩයල් එක (strip එක)
  var COMPASS_PX_DEG = 1.7;
  function buildCompass() {
    var dial = $('compassDial');
    if (!dial) return;
    dial.innerHTML = '';
    var names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    for (var rep = -1; rep <= 1; rep++) {
      for (var i = 0; i < 8; i++) {
        var deg = rep * 360 + i * 45;
        var sp = document.createElement('span');
        sp.className = 'card ' + names[i].toLowerCase();
        sp.textContent = names[i];
        sp.style.left = (deg * COMPASS_PX_DEG) + 'px';
        dial.appendChild(sp);
      }
    }
  }
  buildCompass();
  function updateCompass() {
    var dial = $('compassDial');
    if (!dial || state.headingDeg == null) return;
    dial.style.transform = 'translateX(' + (-state.headingDeg * COMPASS_PX_DEG) + 'px)';
  }

  // ---------- කැමරාව (video) ----------
  function startCamera() {
    if (state.camOn) return Promise.resolve(true);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setBadge('gpsBadge', '📷 කැමරා සහාය නැහැ — 3D පමණක්', 'warn');
      return Promise.resolve(false);
    }
    return navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } }, audio: false
    }).then(function (stream) {
      state.camStream = stream;
      state.camOn = true;
      var v = $('cam');
      v.srcObject = stream;
      v.play && v.play();
      $('btnCamera').classList.add('active');
      return true;
    }).catch(function () {
      setBadge('gpsBadge', '📷 කැමරා අවසරය ලැබුණේ නැහැ — 3D පමණක්', 'warn');
      return false;
    });
  }
  function stopCamera() {
    if (state.camStream) {
      state.camStream.getTracks().forEach(function (t) { t.stop(); });
      state.camStream = null;
    }
    state.camOn = false;
    var v = $('cam');
    v.srcObject = null;
    $('btnCamera').classList.remove('active');
  }

  // ---------- WebXR (immersive-ar) ----------
  function setupXRButton() {
    var btn = $('btnXR');
    if (!btn) return;
    if (!navigator.xr || !navigator.xr.isSessionSupported) { btn.disabled = true; btn.title = 'WebXR සහාය නැහැ'; return; }
    navigator.xr.isSessionSupported('immersive-ar').then(function (ok) {
      btn.disabled = !ok;
      btn.title = ok ? 'WebXR immersive-ar ආරම්භ කරන්න' : 'මේ උපාංගයේ immersive-ar නැහැ';
    }).catch(function () { btn.disabled = true; });
  }
  function startXR() {
    if (!navigator.xr) return;
    var sessionInit = { optionalFeatures: ['local-floor', 'bounded-floor'] };
    navigator.xr.requestSession('immersive-ar', sessionInit).then(function (session) {
      renderer.xr.enabled = true;
      renderer.xr.setReferenceSpaceType('local');
      // WebXR local අවකාශය ආරම්භක දිශාවට (heading) ගලපනවා —
      // එතකොට ENU ලෝකය (උතුර −z) නිවැරදියි.
      var h0 = state.headingDeg || 0;
      worldGroup.rotation.y = h0 * DEG;
      return renderer.xr.setSession(session).then(function () {
        state.xrActive = true;
        session.addEventListener('end', function () {
          state.xrActive = false;
          worldGroup.rotation.y = 0;
          renderer.xr.enabled = false;
        });
      });
    }).catch(function (err) {
      setBadge('gpsBadge', '🥽 XR පටන් ගන්න බැරි වුණා', 'warn');
      if (window.console) console.warn('WebXR failed', err);
    });
  }

  // ---------- calibration / බොත්තම් ----------
  function bindUI() {
    $('btnStart').addEventListener('click', function () {
      startExperience();
    });
    $('btnCamera').addEventListener('click', function () {
      if (state.camOn) stopCamera(); else startCamera();
    });
    $('btnFocus').addEventListener('click', function () {
      if (!dinos.length) return;
      selectDino((selected + 1) % dinos.length);
    });
    $('btnAdd').addEventListener('click', function () {
      if (!state.baseLoc) { setBadge('locBadge', '🧭 මුලින්ම ස්ථානයක් තෝරන්න', 'warn'); return; }
      var speciesCycle = ['rex', 'trike', 'raptor', 'stego'];
      var colors = [0xef8354, 0x9b5de5, 0x00b4d8, 0xf15bb5, 0xfee440];
      var sp = speciesCycle[modelSpecs.length % speciesCycle.length];
      var spec = {
        species: sp,
        name: sp.charAt(0).toUpperCase() + sp.slice(1) + ' ' + (modelSpecs.length + 1),
        color: colors[modelSpecs.length % colors.length],
        bearingDeg: state.headingDeg != null ? norm360(state.headingDeg + (modelSpecs.length % 3) * 35) : (modelSpecs.length * 67) % 360,
        distanceM: 16 + (modelSpecs.length % 4) * 7
      };
      modelSpecs.push(spec);
      var entry = addDino(spec);
      if (entry) { selectDino(dinos.length - 1); updateLocReadout(); }
    });
    var btnHuman = $('btnHuman');
    if (btnHuman) btnHuman.addEventListener('click', function () {
      state.showHuman = !state.showHuman;
      btnHuman.classList.toggle('active', state.showHuman);
      if (state.showHuman) ensureHumanRef();
    });
    var btnMap = $('btnMap');
    if (btnMap) btnMap.addEventListener('click', function () { toggleMap(); });
    var btnMapClose = $('btnMapClose');
    if (btnMapClose) btnMapClose.addEventListener('click', function () { toggleMap(false); });
    var tourChip = $('tourChip');
    if (tourChip) tourChip.addEventListener('click', function () {
      if (navMode) exitNavMode(true); else enterNavMode();
    });
    var btnOpenAr = $('btnOpenAr');
    if (btnOpenAr) btnOpenAr.addEventListener('click', function () { exitNavMode(true); });
    var btnNextStop = $('btnNextStop');
    if (btnNextStop) btnNextStop.addEventListener('click', function () { goNextStop(); });
    var icText = $('icText');
    if (icText) icText.addEventListener('click', function () { openMediaPopup('text'); });
    var icImage = $('icImage');
    if (icImage) icImage.addEventListener('click', function () { openMediaPopup('image'); });
    var icAudio = $('icAudio');
    if (icAudio) icAudio.addEventListener('click', function () { openMediaPopup('audio'); });
    var icVoice = $('icVoice');
    if (icVoice) icVoice.addEventListener('click', function () { openMediaPopup('voice'); });
    var icAnim = $('icAnim');
    if (icAnim) icAnim.addEventListener('click', function () { openMediaPopup('anim'); });
    var icVideo = $('icVideo');
    if (icVideo) icVideo.addEventListener('click', function () { openMediaPopup('video'); });
    var icGuide = $('icGuide');
    if (icGuide) icGuide.addEventListener('click', function () { openMediaPopup('guide'); });
    var popupCloseBtn = $('popupClose');
    if (popupCloseBtn) popupCloseBtn.addEventListener('click', function () { stopMedia(); closeMediaPopup(); });
    var mediaPopupEl = $('mediaPopup');
    if (mediaPopupEl) mediaPopupEl.addEventListener('click', function (e) {
      if (e.target === mediaPopupEl) { stopMedia(); closeMediaPopup(); }
    });
    if (mediaPlayer) {
      mediaPlayer.addEventListener('ended', updateMediaButtons);
      mediaPlayer.addEventListener('pause', updateMediaButtons);
      mediaPlayer.addEventListener('play', updateMediaButtons);
    }
    var btnResetTour = $('btnResetTour');
    if (btnResetTour) btnResetTour.addEventListener('click', function () {
      visitedIds.clear();
      saveVisitedIds();
      stopMedia();
      refreshMapMarkers();
      refreshStopList();
      updateFocusCard();
      showToast('🔄 සංචාරක ප්‍රගතිය reset කළා');
    });
    $('btnXR').addEventListener('click', startXR);
    $('btnCalibrate').addEventListener('click', function () {
      $('calPanel').hidden = !$('calPanel').hidden;
      updateLocReadout();
    });
    $('btnCloseCal').addEventListener('click', function () { $('calPanel').hidden = true; });

    $('btnUseMine').addEventListener('click', function () {
      if (!navigator.geolocation) { setBadge('locBadge', '📍 GPS සහාය නැහැ', 'warn'); return; }
      setBadge('locBadge', '📍 ඔබේ තැන ගන්නවා…', 'warn');
      navigator.geolocation.getCurrentPosition(function (pos) {
        chooseBase({ lat: pos.coords.latitude, lon: pos.coords.longitude }, 'saved', { save: true, snapUser: true });
        state.rawPos = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        state.smoothPos = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        state.gpsAccuracy = pos.coords.accuracy;
        setBadge('gpsBadge', '📍 GPS ±' + fmt(pos.coords.accuracy || 0, 0) + ' m', 'ok');
      }, function () {
        setBadge('locBadge', '📍 ඔබේ තැන ගන්න බැරි වුණා', 'warn');
      }, { enableHighAccuracy: true, timeout: 10000 });
    });
    $('btnUseConfig').addEventListener('click', function () {
      clearSavedLocation();
      var loc = validLoc(cfg.location) ? cfg.location : state.smoothPos;
      if (validLoc(loc)) chooseBase(loc, validLoc(cfg.location) ? 'config' : 'phone-lock', { snapUser: !validLoc(cfg.location) });
      else setBadge('locBadge', '🗺️ config ස්ථානයක් නැහැ', 'warn');
    });
    $('btnClearLoc').addEventListener('click', function () {
      clearSavedLocation();
      var loc = validLoc(cfg.location) ? cfg.location : state.smoothPos;
      if (validLoc(loc)) chooseBase(loc, validLoc(cfg.location) ? 'config' : 'phone-lock', {});
      else { state.baseLoc = null; state.baseSource = null; clearDinos(); updateLocBadges(); updateFocusCard(); }
    });

    var yawSlider = $('yawSlider');
    var savedYaw = null;
    try { savedYaw = parseFloat(localStorage.getItem(LS_YAW)); } catch (e) {}
    state.yawOffsetDeg = isFinite(savedYaw) ? savedYaw : (cfg.yawOffsetDeg || 0);
    yawSlider.value = String(clamp(state.yawOffsetDeg, -180, 180));
    $('yawVal').textContent = fmt(state.yawOffsetDeg, 0) + '°';
    yawSlider.addEventListener('input', function () {
      state.yawOffsetDeg = parseFloat(yawSlider.value) || 0;
      $('yawVal').textContent = fmt(state.yawOffsetDeg, 0) + '°';
      try { localStorage.setItem(LS_YAW, String(state.yawOffsetDeg)); } catch (e) {}
    });

    $('btnWalkIn').addEventListener('click', function () { walkTest(-10); });
    $('btnWalkOut').addEventListener('click', function () { walkTest(10); });
  }

  function walkTest(deltaM) {
    if (!state.smoothPos) { setBadge('gpsBadge', '📍 මුලින්ම ස්ථානයක් තෝරන්න', 'warn'); return; }
    var h = state.headingDeg != null ? state.headingDeg : 0;
    state.smoothPos = offsetPos(state.smoothPos, h, deltaM);
    setBadge('gpsBadge', '🧪 පරීක්ෂණය: ' + (deltaM < 0 ? 'ළඟට' : 'ඈතට') + ' ' + fmt(Math.abs(deltaM), 0) + ' m ගියා', 'warn');
    updateLocReadout();
  }

  function startExperience() {
    if (state.started) { $('startCard').classList.add('hidden'); return; }
    state.started = true;
    $('startCard').classList.add('hidden');
    startCamera();
    startGps();
    // compass අවසරය (iOS 13+)
    window.addEventListener('deviceorientation', onOrientation, true);
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().catch(function () {});
    }
  }

  // ---------- ප්‍රමාණය / FOV ----------
  function onResize() {
    var w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    // portrait AR සඳහා FOV clamp එක (ඇඳිල්ල වැඩියෙන් පේන්න)
    var aspect = w / h;
    camera.fov = aspect < 0.75 ? 84 : aspect < 1.05 ? 76 : 64;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', onResize);
  onResize();

  // ---------- ආරම්භක තැන තෝරාගැනීම ----------
  function initBase() {
    state.yawOffsetDeg = cfg.yawOffsetDeg || 0;
    var saved = loadSavedLocation();
    var initial = saved || (validLoc(cfg.location) ? cfg.location : null);
    if (initial) {
      chooseBase(initial, saved ? 'saved' : 'config', {});
      state.smoothPos = { lat: initial.lat, lon: initial.lon };
    } else {
      updateLocBadges();
      updateFocusCard();
    }
  }

  // ---------- ප්‍රධාන loop එක ----------
  var frame = 0;
  function tick() {
    var dt = Math.min(clock.getDelta(), 0.05);
    var t = clock.elapsedTime;
    updateCamera(dt);
    updateDinos(t, dt);
    updateRouteGroupPos();
    updateTalkingAnimation(t);
    frame++;
    if (frame % 6 === 0) { updateFocusCard(); updateCompass(); updateTourUI(); updateGameTriggers(); }
    if (frame % 30 === 0) { updateLocReadout(); maybeUpdateRoute(); }
    renderer.render(scene, camera);
  }

  function bootApp() {
    bindUI();
    initBase();
    setupXRButton();
    updateLocBadges();
    applyTourTitles();
    applyMapVisibility();
    buildMinimap();
    renderer.setAnimationLoop(tick);
  }
  // QR එකෙන් (?t=...) ආවොත් Supabase tour config එක එනතුරු boot එක නවත්වනවා
  if (window.__TOUR_CONFIG_PROMISE__) {
    window.__TOUR_CONFIG_PROMISE__.then(function (remoteCfg) {
      applyConfig(remoteCfg || window.DINO_CONFIG || {});
      bootApp();
    }).catch(function () {
      applyConfig(window.DINO_CONFIG || {});
      bootApp();
    });
  } else {
    applyConfig(window.DINO_CONFIG || {});
    bootApp();
  }

  // පරීක්ෂා කිරීම් / debug සඳහා
  window.DinoApp = {
    state: state,
    dinos: dinos,
    modelSpecs: modelSpecs,
    haversine: haversine,
    bearingTo: bearingTo,
    offsetPos: offsetPos,
    placeDinos: placeDinos,
    chooseBase: chooseBase,
    anchors: function () {
      return dinos.map(function (d) {
        return { name: d.name, lat: d.anchor.lat, lon: d.anchor.lon, distanceM: d.distance, bearingDeg: d.bearing, fixedYawRad: d.fixedYawRad, rotationY: d.group.rotation.y, groupY: d.group.position.y, heightM: d.heightM, scaleY: d.group.scale.y };
      });
    },
    selectDino: selectDino,
    walkTest: walkTest,
    onGpsOk: onGpsOk,
    onOrientation: onOrientation,
    tourState: function () {
      return {
        visited: Array.from(visitedIds),
        nextStop: nextStopIndex(),
        mapOpen: mapOpen,
        mapBounds: mapBoundsCache,
        mediaKind: mediaKind
      };
    },
    toggleMap: toggleMap,
    buildMinimap: buildMinimap,
    getRoute: function () { return routeCache; },
    getGame: function () { return gameState; },
    claimGameStop: claimGameStop,
    openMediaPopup: openMediaPopup,
    toggleMedia: toggleMedia,
    updateTalkingAnimation: updateTalkingAnimation,
    updateGameTriggers: updateGameTriggers,
    maybeUpdateRoute: maybeUpdateRoute,
    leafletMap: function () { return leafletMap; }
  };
})();
