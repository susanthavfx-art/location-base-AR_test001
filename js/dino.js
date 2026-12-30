// ============================================================
// DinoFactory — procedural ඩයිනොසර් මොඩල් හදනයි (+ 6ft මනුස්ස reference එක)
// ------------------------------------------------------------
// window.DinoFactory.create(species, {name, color})
//   species: 'rex' | 'trike' | 'raptor' | 'stego'
//   returns: { group, update(t, focused), height, radius, color }
//
// මොඩලයේ දිශාව: හිස +X පැත්තට, වලිගය −X පැත්තට, පාද පහළට (y=0 තට්ටුව).
// group.position එක තමයි GPS anchor තැන — මේක ඇතුළත කිසිම
// කොටසක් මොඩලය තැන් මාරු කරන්නේ නැහැ, ඇඟ හෙලවීම විතරයි.
// ============================================================
(function () {
  'use strict';

  function mat(color, rough) {
    return new THREE.MeshStandardMaterial({
      color: color,
      roughness: rough == null ? 0.85 : rough,
      metalness: 0.05,
      flatShading: true
    });
  }

  function part(parent, geo, material, x, y, z, rx, ry, rz, sx, sy, sz) {
    var m = new THREE.Mesh(geo, material);
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    if (sx != null) m.scale.set(sx, sy == null ? sx : sy, sz == null ? sx : sz);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  function leg(parent, material, x, z, len, rad, phase) {
    // ★ පාද පොළොවෙහි (y=0) හරියටම තියෙන්න: පා පેટියේ උසින් අඩක් තමයි
    //   පාද කේ පහළ මට්ටම. කලින් +0.42 නිසා පාද 0.4 m ක් උඩ පාවුණා.
    var footH = rad * 1.1;
    var hip = new THREE.Group();
    hip.position.set(x, len + footH / 2, z);
    parent.add(hip);
    var upper = part(hip, new THREE.CylinderGeometry(rad, rad * 0.8, len, 8), material, 0, -len / 2, 0);
    upper.castShadow = true;
    part(hip, new THREE.BoxGeometry(rad * 3.4, footH, rad * 2.2), material,
      rad * 0.9, -len, 0);
    hip.userData.phase = phase;
    return hip;
  }

  function makeTail(parent, material, belly, x, y, len, rad) {
    var tail = new THREE.Group();
    tail.position.set(x, y, 0);
    parent.add(tail);
    var n = 5;
    for (var i = 0; i < n; i++) {
      var f = i / (n - 1);
      var r = rad * (1 - f * 0.75);
      var segLen = len / n;
      var seg = part(tail, new THREE.ConeGeometry(r, segLen * 1.25, 8), i % 2 ? belly : material,
        -segLen * (i + 0.5), -f * 0.35, 0, 0, 0, Math.PI / 2 + 0.12);
      seg.castShadow = true;
    }
    return tail;
  }

  function eye(parent, x, y, z) {
    var white = part(parent, new THREE.SphereGeometry(0.09, 10, 8),
      mat(0xffffff, 0.4), x, y, z);
    part(parent, new THREE.SphereGeometry(0.045, 8, 6), mat(0x141414, 0.3),
      x + 0.05, y + 0.01, z + (z > 0 ? 0.055 : -0.055));
    return white;
  }

  function teeth(parent, count, y, z0, spread, size) {
    for (var i = 0; i < count; i++) {
      var f = count === 1 ? 0 : (i / (count - 1) - 0.5);
      part(parent, new THREE.ConeGeometry(size, size * 2.4, 6), mat(0xf5f1e3, 0.5),
        f * spread, y, z0, Math.PI, 0, 0);
    }
  }

  function create(species, opts) {
    opts = opts || {};
    var color = opts.color == null ? 0x7fb069 : opts.color;
    var bodyMat = mat(color, 0.9);
    var bellyMat = mat(new THREE.Color(color).multiplyScalar(1.35).getHex(), 0.95);
    var darkMat = mat(new THREE.Color(color).multiplyScalar(0.62).getHex(), 0.9);
    var hornMat = mat(0xf2e8cf, 0.55);

    var group = new THREE.Group();
    var body = new THREE.Group();
    group.add(body);

    var legs = [];
    var head = new THREE.Group();
    var tail = null;
    var jaw = null;
    var extra = {};
    var height = 2.6;
    var radius = 2.2;
    // ඇත්ත මීටර් ප්‍රමාණයට scale කරන සාධකය (group origin = පොළොව, y=0).
    // මනුස්සයා 6ft = 1.83 m; T-Rex උස ≈ 3.8 m — මේකෙන් සසඳන්න පුළුවන්.
    var baseScale = new THREE.Vector3(1, 1, 1);
    var phase = ((opts.name || species).length * 1.7) % 6.28;

    if (species === 'rex') {
      height = 3.8; radius = 2.8;
      baseScale.set(1.5, 1.15, 1.22);   // දිග ≈ 10 m, උස ≈ 3.8 m
      // පහළ ශරීරය
      part(body, new THREE.SphereGeometry(1, 18, 14), bodyMat, 0, 1.75, 0, 0, 0, 0, 1.55, 1.05, 0.95);
      part(body, new THREE.SphereGeometry(1, 16, 12), bellyMat, 0.25, 1.45, 0, 0, 0, 0, 1.3, 0.8, 0.78);
      // බෙල්ල + හිස
      head.position.set(1.35, 2.35, 0);
      body.add(head);
      part(head, new THREE.CylinderGeometry(0.42, 0.62, 1.0, 10), bodyMat, -0.15, -0.35, 0, 0, 0, -0.5);
      part(head, new THREE.SphereGeometry(0.62, 14, 12), bodyMat, 0.35, 0.25, 0, 0, 0, 0, 1.15, 0.85, 0.8);
      part(head, new THREE.BoxGeometry(0.85, 0.42, 0.62), bodyMat, 0.85, 0.12, 0);
      jaw = new THREE.Group();
      jaw.position.set(0.25, -0.12, 0);
      head.add(jaw);
      part(jaw, new THREE.BoxGeometry(0.95, 0.22, 0.5), bellyMat, 0.4, -0.12, 0);
      teeth(head, 5, -0.18, 0, 0.55, 0.055);
      eye(head, 0.62, 0.48, 0.42); eye(head, 0.62, 0.48, -0.42);
      // කුඩා අත්
      [-1, 1].forEach(function (s) {
        part(body, new THREE.CylinderGeometry(0.11, 0.08, 0.55, 8), darkMat, 1.25, 1.75, s * 0.62, s * 0.25, 0, -0.7);
      });
      tail = makeTail(body, bodyMat, bellyMat, -1.35, 1.9, 2.6, 0.5);
      legs.push(leg(body, darkMat, 0.65, 0.55, 1.35, 0.3, 0));
      legs.push(leg(body, darkMat, 0.65, -0.55, 1.35, 0.3, Math.PI));
      legs.push(leg(body, darkMat, -0.75, 0.55, 1.45, 0.36, Math.PI));
      legs.push(leg(body, darkMat, -0.75, -0.55, 1.45, 0.36, 0));
    } else if (species === 'trike') {
      height = 3.0; radius = 2.6;
      baseScale.set(1.35, 1.12, 1.15);  // දිග ≈ 8 m, උස ≈ 3.0 m
      part(body, new THREE.SphereGeometry(1, 18, 14), bodyMat, 0, 1.45, 0, 0, 0, 0, 1.7, 1.0, 1.05);
      part(body, new THREE.SphereGeometry(1, 16, 12), bellyMat, 0.1, 1.2, 0, 0, 0, 0, 1.45, 0.78, 0.88);
      head.position.set(1.65, 1.55, 0);
      body.add(head);
      part(head, new THREE.CylinderGeometry(0.5, 0.72, 0.85, 10), bodyMat, -0.3, -0.1, 0, 0, 0, -Math.PI / 2);
      part(head, new THREE.SphereGeometry(0.62, 14, 12), bodyMat, 0.3, 0.05, 0, 0, 0, 0, 1.05, 0.9, 0.85);
      part(head, new THREE.BoxGeometry(0.55, 0.4, 0.55), darkMat, 0.72, -0.12, 0);
      // frill (දළ රැළිය)
      var frill = part(head, new THREE.CylinderGeometry(0.95, 0.95, 0.16, 18), darkMat, -0.15, 0.25, 0, 0, 0, Math.PI / 2);
      frill.scale.set(1, 1, 1);
      extra.frill = frill;
      // අං තුන
      part(head, new THREE.ConeGeometry(0.11, 0.85, 8), hornMat, 0.85, 0.28, 0.3, 0, 0, -Math.PI / 2 + 0.25);
      part(head, new THREE.ConeGeometry(0.11, 0.85, 8), hornMat, 0.85, 0.28, -0.3, 0, 0, -Math.PI / 2 + 0.25);
      part(head, new THREE.ConeGeometry(0.1, 0.5, 8), hornMat, 0.8, 0.62, 0, 0, 0, -Math.PI / 2 + 0.5);
      eye(head, 0.55, 0.3, 0.45); eye(head, 0.55, 0.3, -0.45);
      tail = makeTail(body, bodyMat, bellyMat, -1.55, 1.55, 1.7, 0.42);
      legs.push(leg(body, darkMat, 1.0, 0.62, 1.0, 0.3, 0));
      legs.push(leg(body, darkMat, 1.0, -0.62, 1.0, 0.3, Math.PI));
      legs.push(leg(body, darkMat, -1.0, 0.62, 1.0, 0.34, Math.PI));
      legs.push(leg(body, darkMat, -1.0, -0.62, 1.0, 0.34, 0));
    } else if (species === 'raptor') {
      height = 1.7; radius = 1.6;
      baseScale.set(0.66, 0.66, 0.66);  // උස ≈ 1.7 m (මනුස්සයෙක් තරම්), දිග ≈ 4 m
      part(body, new THREE.SphereGeometry(1, 18, 14), bodyMat, 0, 1.5, 0, 0, 0, 0.08, 1.45, 0.92, 0.82);
      part(body, new THREE.SphereGeometry(1, 16, 12), bellyMat, 0.2, 1.28, 0, 0, 0, 0, 1.2, 0.7, 0.66);
      head.position.set(1.2, 2.05, 0);
      body.add(head);
      part(head, new THREE.CylinderGeometry(0.3, 0.48, 0.8, 10), bodyMat, -0.12, -0.3, 0, 0, 0, -0.45);
      part(head, new THREE.SphereGeometry(0.48, 14, 12), bodyMat, 0.28, 0.18, 0, 0, 0, 0, 1.2, 0.8, 0.72);
      part(head, new THREE.BoxGeometry(0.7, 0.3, 0.42), bodyMat, 0.7, 0.05, 0);
      jaw = new THREE.Group(); jaw.position.set(0.18, -0.1, 0); head.add(jaw);
      part(jaw, new THREE.BoxGeometry(0.75, 0.16, 0.36), bellyMat, 0.32, -0.09, 0);
      teeth(head, 4, -0.14, 0, 0.4, 0.04);
      eye(head, 0.5, 0.38, 0.32); eye(head, 0.5, 0.38, -0.32);
      // පිහාටු වැනි කොඳු කටු
      for (var i = 0; i < 5; i++) {
        part(body, new THREE.ConeGeometry(0.09, 0.4, 6), darkMat, 0.6 - i * 0.34, 2.28 - Math.abs(i - 2) * 0.03, 0, 0, 0, -0.35);
      }
      [-1, 1].forEach(function (s) {
        part(body, new THREE.CylinderGeometry(0.09, 0.06, 0.65, 8), darkMat, 1.05, 1.55, s * 0.5, s * 0.2, 0, -0.9);
      });
      tail = makeTail(body, bodyMat, bellyMat, -1.25, 1.7, 2.8, 0.36);
      legs.push(leg(body, darkMat, 0.35, 0.42, 1.35, 0.2, 0));
      legs.push(leg(body, darkMat, 0.35, -0.42, 1.35, 0.2, Math.PI));
      legs.push(leg(body, darkMat, -0.55, 0.42, 1.45, 0.24, Math.PI));
      legs.push(leg(body, darkMat, -0.55, -0.42, 1.45, 0.24, 0));
    } else { // stego (default)
      species = 'stego';
      height = 3.7; radius = 2.8;
      baseScale.set(1.5, 1.35, 1.25);   // දිග ≈ 9 m, පිට කටු තෙක් උස ≈ 3.7 m
      part(body, new THREE.SphereGeometry(1, 18, 14), bodyMat, 0, 1.4, 0, 0, 0, 0, 1.75, 1.05, 1.05);
      part(body, new THREE.SphereGeometry(1, 16, 12), bellyMat, 0.05, 1.15, 0, 0, 0, 0, 1.5, 0.8, 0.9);
      head.position.set(1.8, 1.0, 0);
      body.add(head);
      part(head, new THREE.CylinderGeometry(0.3, 0.5, 0.8, 10), bodyMat, -0.3, 0.25, 0, 0, 0, -Math.PI / 2 - 0.3);
      part(head, new THREE.SphereGeometry(0.42, 14, 12), darkMat, 0.25, 0, 0, 0, 0, 0, 1.15, 0.85, 0.8);
      part(head, new THREE.BoxGeometry(0.45, 0.28, 0.42), darkMat, 0.55, -0.08, 0);
      eye(head, 0.4, 0.16, 0.3); eye(head, 0.4, 0.16, -0.3);
      // පිට දත්තුවෝ (plates)
      extra.plates = [];
      for (var p = 0; p < 7; p++) {
        var f2 = p / 6;
        var plate = part(body, new THREE.BoxGeometry(0.14, 0.85 - Math.abs(f2 - 0.5) * 0.5, 0.55),
          p % 2 ? darkMat : hornMat, 1.05 - f2 * 2.1, 2.35 - Math.abs(f2 - 0.5) * 0.35, 0, 0, 0, (f2 - 0.5) * 0.5);
        extra.plates.push(plate);
      }
      tail = makeTail(body, bodyMat, bellyMat, -1.6, 1.5, 2.0, 0.4);
      // වලිග කටු (thagomizer)
      part(tail, new THREE.ConeGeometry(0.1, 0.7, 8), hornMat, -2.05, 0.15, 0.28, 0, 0, Math.PI / 2 - 0.2);
      part(tail, new THREE.ConeGeometry(0.1, 0.7, 8), hornMat, -2.05, 0.15, -0.28, 0, 0, Math.PI / 2 - 0.2);
      legs.push(leg(body, darkMat, 1.05, 0.62, 0.95, 0.3, 0));
      legs.push(leg(body, darkMat, 1.05, -0.62, 0.95, 0.3, Math.PI));
      legs.push(leg(body, darkMat, -1.05, 0.62, 0.95, 0.34, Math.PI));
      legs.push(leg(body, darkMat, -1.05, -0.62, 0.95, 0.34, 0));
    }

    // පොළොවේ සෙවණැලි කවය (අලවන තැන පෙන්වන්න)
    var shadow = new THREE.Mesh(
      new THREE.CircleGeometry(radius * 0.95, 28),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28 })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    group.add(shadow);

    // තේරූ විට දිලිසෙන වළල්ල
    var ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 1.05, radius * 1.22, 40),
      new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    group.add(ring);

    group.userData.clickable = true;
    group.scale.set(baseScale.x, baseScale.y, baseScale.z);

    function update(t, focused) {
      var sp = focused ? 1.5 : 1.0;
      var amp = focused ? 1.7 : 1.0;
      // ★ පාද පොළොවෙහි තියෙන්න ඕනේ නිසා ඇඟ උඩට පහළට යන්නේ නැහැ.
      body.position.y = 0;
      body.rotation.z = Math.sin(t * 1.3 * sp + phase) * 0.006 * amp;
      if (tail) tail.rotation.y = Math.sin(t * 1.6 * sp + phase) * 0.16 * amp;
      if (head) {
        head.rotation.z = Math.sin(t * 1.8 * sp + phase + 1) * 0.07 * amp;
        head.rotation.y = Math.sin(t * 0.7 + phase) * (focused ? 0.22 : 0.08);
      }
      if (jaw) jaw.rotation.z = -0.06 - (Math.sin(t * 2.4 * sp + phase) * 0.5 + 0.5) * 0.16 * (focused ? 1 : 0.55);
      for (var i = 0; i < legs.length; i++) {
        // පාද පාමුල තියෙන්න: ඉතා සුළු පැද්දීමක් විතරයි (ඇවිදින එකක් වගේ පෙනෙන්නේ නැහැ)
        legs[i].rotation.z = Math.sin(t * 2.3 * sp + phase + legs[i].userData.phase) * 0.035 * amp;
      }
      if (extra.plates) {
        for (var p = 0; p < extra.plates.length; p++) {
          extra.plates[p].rotation.x = Math.sin(t * 1.4 + phase + p * 0.5) * 0.05;
        }
      }
      ring.material.opacity += ((focused ? 0.9 : 0) - ring.material.opacity) * 0.12;
      var rs = 1 + Math.sin(t * 3) * (focused ? 0.045 : 0);
      ring.scale.set(rs, rs, 1);
      // ★ තේරුවාම වුවත් ඇත්ත ප්‍රමාණය වෙනස් වෙන්නේ නැහැ (උස තහවුරුයි).
      group.scale.set(baseScale.x, baseScale.y, baseScale.z);
    }

    return { group: group, update: update, height: height, radius: radius, color: color, species: species };
  }

  // 6ft (=1.83 m) මනුස්සයා — ඩයිනොසර් උස සසඳන්න reference එක.
  // පාද y=0 තට්ටුවෙහි, මුදුන 1.83 m.
  function createHuman(opts) {
    opts = opts || {};
    var shirt = mat(opts.color == null ? 0x3a86ff : opts.color, 0.9);
    var pants = mat(0x2b2d42, 0.95);
    var skin = mat(0xe8b48c, 0.8);
    var shoe = mat(0xf5f1e3, 0.7);

    var group = new THREE.Group();
    [-1, 1].forEach(function (s) {
      // කකුල් + සපත්තු (පොළොවෙහි හරියටම)
      part(group, new THREE.CylinderGeometry(0.065, 0.075, 0.82, 8), pants, 0, 0.48, s * 0.11);
      part(group, new THREE.BoxGeometry(0.24, 0.07, 0.11), shoe, 0.05, 0.035, s * 0.11);
      // අත් පහළට
      part(group, new THREE.CylinderGeometry(0.045, 0.055, 0.62, 8), skin, 0, 1.16, s * 0.25);
      part(group, new THREE.SphereGeometry(0.055, 8, 6), skin, 0, 0.83, s * 0.25);
    });
    part(group, new THREE.BoxGeometry(0.24, 0.18, 0.34), pants, 0, 0.95, 0);
    part(group, new THREE.CylinderGeometry(0.13, 0.17, 0.58, 10), shirt, 0, 1.24, 0);
    part(group, new THREE.SphereGeometry(0.17, 10, 8), shirt, 0, 1.5, 0, 0, 0, 0, 1, 0.75, 1.25);
    part(group, new THREE.CylinderGeometry(0.055, 0.055, 0.09, 8), skin, 0, 1.57, 0);
    part(group, new THREE.SphereGeometry(0.145, 14, 12), skin, 0, 1.685, 0);
    part(group, new THREE.SphereGeometry(0.025, 6, 5), mat(0x1a1a1a, 0.4), 0.12, 1.71, 0.06);
    part(group, new THREE.SphereGeometry(0.025, 6, 5), mat(0x1a1a1a, 0.4), 0.12, 1.71, -0.06);
    // කැප් එක
    part(group, new THREE.SphereGeometry(0.15, 12, 8), mat(0xd90429, 0.8), -0.01, 1.76, 0, 0, 0, 0, 1, 0.55, 1);
    part(group, new THREE.BoxGeometry(0.16, 0.03, 0.14), mat(0xd90429, 0.8), 0.16, 1.75, 0);

    var shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3 })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    group.add(shadow);
    var ring = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.74, 36),
      new THREE.MeshBasicMaterial({ color: 0x4cc9f0, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    group.add(ring);

    function update(t) {
      var rs = 1 + Math.sin(t * 2) * 0.03;
      ring.scale.set(rs, rs, 1);
    }
    return { group: group, update: update, height: 1.83, radius: 0.6, color: 0x3a86ff, species: 'human' };
  }

  window.DinoFactory = { create: create, createHuman: createHuman };
})();
