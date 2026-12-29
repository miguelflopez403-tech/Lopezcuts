// Homepage opening: a black barber chair lit by the pole. The light comes on, the camera draws back, the chair comes
// round, a cape is thrown over it and the welcome sign comes in. Scrolling moves in and brings up the headline and booking card.
// Loaded by assets/js/chair-boot.js, which also puts the classic hero back if this cannot run.
// Build: npm i three esbuild (outside the repo), then
//   NODE_PATH=<that>/node_modules npx esbuild lab-src/chair.js --bundle --minify --format=iife --outfile=assets/js/chair.js
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const smoother = x => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); };
const rise = x => 1 - Math.pow(1 - clamp(x), 3.2); // close to the site's own ease, cubic-bezier(.2, .7, .2, 1)
const mix = (a, b, f) => a + (b - a) * f;
const V2 = (x, y) => new THREE.Vector2(x, y), P = (x, y, z) => new THREE.Vector3(x, y, z);
const metal = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness, side: THREE.DoubleSide });

// a soft round patch of warm light, for the wall, the floor and the dust
function glow(stops, n = 128) {
  const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  for (const [o, k] of stops) g.addColorStop(o, `rgba(255,223,169,${k})`); x.fillStyle = g; x.fillRect(0, 0, n, n);
  return { map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending };
}

function buildChair() {
  const g = new THREE.Group(), turn = new THREE.Group(); g.add(turn);
  const frame = metal(0x0b0b0b, .85, .26), tube = metal(0x1c1b1a, 1, .24), chrome = metal(0x2b2b2d, 1, .16), leather = metal(0x090908, 0, .6);
  const pad = (w, h, d, r, m, x, y, z) => { const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, r), m); o.position.set(x, y, z); return o; };
  const rod = (a, b, r, m) => { const v = b.clone().sub(a), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, v.length(), 20), m); o.position.copy(a).addScaledVector(v, .5); o.quaternion.setFromUnitVectors(P(0, 1, 0), v.normalize()); return o; };
  const lathe = (pts, m) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => V2(...p)), 72), m);
  // base and column stay put, everything else turns
  g.add(lathe([[0, 0], [1.55, 0], [1.62, .05], [1.6, .12], [1.1, .2], [.6, .3], [.42, .5], [.4, .62], [0, .62]], frame), rod(P(0, .55, 0), P(0, 1.55, 0), .27, chrome), lathe([[0, 1.5], [.5, 1.5], [.62, 1.56], [.9, 1.66], [.9, 1.72], [0, 1.72]], frame));
  turn.add(pad(2.44, .2, 2.24, .08, frame, 0, 1.82, 0), pad(2.3, .46, 2.1, .2, leather, 0, 2.02, 0));
  const back = new THREE.Group(); back.position.set(0, 2.2, -1.02); back.rotation.x = -.16; turn.add(back);
  back.add(pad(2.2, 2.56, .3, .12, frame, 0, 1.3, -.1), pad(2.02, 2.4, .42, .2, leather, 0, 1.3, .06), pad(1.24, .5, .4, .2, leather, 0, 3.12, -.02));
  for (const s of [-1, 1]) { const x = s * 1.36;
    back.add(rod(P(s * .32, 2.5, -.08), P(s * .32, 3, -.08), .05, chrome));
    turn.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([P(x, 1.86, .95), P(x, 2.5, 1.12), P(x, 2.86, .8), P(x, 2.86, -.5), P(x, 2.6, -.95), P(x, 1.9, -.9)]), 48, .065, 12), tube),
      pad(.36, .16, 1.42, .075, leather, x, 2.95, .1), rod(P(s * 1.2, 1.86, .95), P(x, 1.86, .95), .055, frame), rod(P(s * 1.2, 1.9, -.9), P(x, 1.9, -.9), .055, frame), rod(P(s * .62, 1.78, 1), P(s * .62, .98, 2), .055, chrome)); }
  const plate = pad(1.7, .1, .62, .045, frame, 0, .95, 2.08); plate.rotation.x = .5; turn.add(plate);
  return { g, turn };
}

// The cape: satin black with one thin gold line along the hem.
const FAST = 1.2; // the whole opening runs this much quicker than first built (his ask, 12-29)
function buildCape() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'); x.fillStyle = '#211f1e'; x.fillRect(0, 0, 1024, 1024);
  x.fillStyle = '#a88a52'; x.fillRect(30, 0, 5, 1000); x.fillRect(989, 0, 5, 1000); x.fillRect(30, 996, 964, 5);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const geo = new THREE.PlaneGeometry(1, 1, 72, 96), uv = geo.attributes.uv, n = uv.count, rest = new Float32Array(n * 3), cyl = new Float32Array(n * 2);
  // Where it lands: the way a cape sits on a client. Snug at the neck, over the shoulders, then one taut slope out to the
  // arm of the chair on each side and down the lap to the knees. Past those edges it hangs as a single curtain that
  // turns the front corners, with evenly spaced folds and a level hem. Nothing is under it; the shape says someone is.
  const line = new THREE.CatmullRomCurve3([[4.55, -.45], [4.38, -.3], [4.02, -.06], [3.58, .26], [3.26, .66], [3.1, 1.02], [3.0, 1.3], [2.62, 1.62], [1.95, 1.72], [1.3, 1.74]].map(([y, z]) => P(0, y, z)), false, 'catmullrom', .5);
  const ARM = 3.12, SW = .6, XE = 1.6, ZC = -1, bell = (x, c, w) => { const d = (x - c) / w; return Math.exp(-d * d); };
  const L = line.getLength(); let ve = .4; while (line.getPointAt(ve).z < 1.3 && ve < .9) ve += .005; const E0 = line.getPointAt(ve), OZ = (1 - ve) * L;
  const side = d => { const th = Math.min(d / .12, Math.PI / 2), dr = Math.max(0, d - .12 * Math.PI / 2); return [.12 * Math.sin(th) + dr * .05, .12 * (1 - Math.cos(th)) + dr]; };
  const front = d => { const f = line.getPointAt(Math.min(1, ve + d / L)); return [f.z - E0.z, E0.y - f.y]; };
  for (let i = 0; i < n; i++) { const u = uv.getX(i) * 2 - 1, v = 1 - uv.getY(i), A = mix(1.3, 3.3, smooth(v / .3)), a = Math.abs(u) * A, sg = Math.sign(u) || 1;
    const vt = Math.min(v, ve), q = line.getPointAt(vt), at = Math.min(a, XE), ox = Math.max(0, a - XE), oz = Math.max(0, v - ve) * L, tl = clamp((at - SW) / (XE - SW));
    // the top: level across the shoulders, then a taut line with a little sag down to the arm of the chair
    let x = at, y = at <= SW ? q.y - .05 * (at / SW) ** 2 : mix(q.y - .05, ARM, Math.pow(tl, 1.4)) - .07 * Math.sin(Math.PI * tl) * clamp((q.y - ARM) / 1.2), z = q.z - .3 * (at / XE) ** 2 * (1 - smooth((vt - .2) / .25));
    const dv = vt * L, reach = Math.hypot(at, dv);                                                    // collar, two knees, and faint creases that fan out from the neck the way pulled cloth does
    y += .07 * bell(a, 0, .3) * (1 - smooth(v / .08)) + .06 * bell(a, .5, .24) * bell(v, ve, .09) + .02 * Math.cos(Math.atan2(at, dv) * 17) * smooth((reach - .5) / .9) * (1 - smooth((vt - ve + .14) / .14)) * (1 - tl * tl);
    if (ox > 0 || oz > 0) { const ph = Math.atan2(oz, ox), c = Math.cos(ph), sn = Math.sin(ph), OX = A - XE; let d = Math.hypot(ox, oz);
      if (ox > 0 && oz > 0) d *= 1 / Math.hypot(c / OX, sn / OZ) / Math.min(OX / c, OZ / sn);          // round the cloth's corner so the hem runs level round it
      const w = smooth(ph / (Math.PI / 2)), so = side(d), fo = front(d), down = mix(so[1], fo[1], w), per = ox > 0 ? XE + (oz > 0 ? (Math.PI / 2 - ph) * .5 : Math.PI / 4 + E0.z - q.z) : a;
      const out = mix(so[0], fo[0], w) + smooth(down / 1.3) * (oz > 0 ? 1 : smooth((v - .08) / .22)) * (.07 * Math.cos(per * 10.5) + .013 * Math.cos(per * 24.2 + 1.1)) + .05 * bell(a, .5, .3) * w * (1 - smooth(down / 1.1));   // even folds that deepen toward the hem; shins under the front
      x += out * c; y -= down; z += out * sn; }
    y = Math.max(.5, y); rest[i * 3] = sg * x; rest[i * 3 + 1] = y; rest[i * 3 + 2] = z; cyl[i * 2] = Math.atan2(sg * x, z - ZC); cyl[i * 2 + 1] = Math.hypot(x, z - ZC); }
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map, metalness: 0, roughness: .56, sheen: .6, sheenRoughness: .5, sheenColor: 0x2c2823, side: THREE.DoubleSide })); mesh.frustumCulled = false; mesh.visible = false;
  const pos = geo.attributes.position; let settled = false;
  // Thrown the way a barber does it: swung in from behind one shoulder, round the front of the client in one sweep, opening
  // as it goes, then it comes down and settles. It starts above the picture, so it is never seen popping into place.
  // s runs 0 to 1 over the throw, and past 1 while the last ripple dies away.
  return { mesh, pose(s, t) {
    mesh.visible = s > 0; if (s < 1) settled = false; if (s <= 0 || settled) return;
    const last = s > 2.6;
    for (let i = 0; i < n; i++) { const u = uv.getX(i) * 2 - 1, v = 1 - uv.getY(i), k = last ? 1 : clamp(s * 1.15 - .12 * v), sw = smoother(clamp(k / .62)), fl = Math.sin(Math.PI * clamp(k / .62)), wr = smoother(clamp((k - .5) / .5));
      // in the air it is a hanging sheet that swings round the chair, hem trailing and flaring; then it closes in on the body
      const thA = mix(-3.3, 0, sw) + u * .8, rA = 2.2 + .45 * v * fl + Math.sin(u * 5 + s * 9) * .06 * fl * v + Math.cos(u * 14) * .07, yA = 4.9 - v * 3 + 6.5 * (1 - smoother(clamp(k / .34))) + Math.sin(u * 7 - s * 8 + v * 4) * .05 * fl;
      const th = mix(thA, cyl[i * 2], wr), r = mix(rA, cyl[i * 2 + 1], wr);
      const rip = s > .9 && !last ? Math.sin(v * 8 - t * 4.5 + u * 1.5) * .028 * Math.exp(-(s - .9) * 4.5) * smooth((s - .9) / .1) * Math.min(1, v * 3) : 0;
      pos.setXYZ(i, r * Math.sin(th), mix(yA, rest[i * 3 + 1], wr) + rip, ZC + r * Math.cos(th) + rip); }
    pos.needsUpdate = true; geo.computeVertexNormals(); settled = last; } };
}

// The pole as a light: a slim frosted tube lit from inside with a soft stripe turning through it.
// look 0 is the plain tube. 1 adds a gold crown and base. 2 winds a gold ribbon round the light. 3 has both.
const GOLD = 0xbd9c5e;
function buildLamp(look) {
  const g = new THREE.Group(), len = 4.5, r = .27, dark = metal(0x141312, 1, .3), gold = metal(GOLD, 1, .3), crown = look === 1 || look === 3, ribbon = look >= 2;
  const tube = new THREE.ShaderMaterial({ uniforms: { power: { value: 0 }, phase: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec2 vUv; varying vec3 vN, vV; uniform float power, phase;
      void main() { float f = max(0., dot(normalize(vN), normalize(vV))), q = fract(vUv.x * 2. + vUv.y * 5. - phase), d = abs(q - .5) * 2.;
        float s = smoothstep(.36, .52, d), ends = smoothstep(0., .05, vUv.y) * smoothstep(1., .95, vUv.y);
        vec3 lit = mix(vec3(.80, .62, .36), vec3(1., .93, .79), pow(f, .8)), dim = vec3(.20, .145, .075) * (.35 + .65 * f);
        gl_FragColor = vec4(mix(dim, lit, s) * (.72 + .28 * ends) * power, 1.); }` });
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 64, 1, true), tube));
  const lathe = (pts, m, y, flip) => { const o = new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => V2(p[0] * r, p[1])), 64), m); o.position.y = y; if (flip) o.rotation.x = Math.PI; g.add(o); return o; };
  const plain = [[0, -.03], [1.12, -.03], [1.12, .12], [.95, .22], [.55, .29], [0, .3]];
  if (crown) { // a collar, a dome and a small ball on top; a collar, a cup and a drop underneath
    const collar = [[0, -.04], [1.2, -.04], [1.26, 0], [1.26, .09], [1.16, .13], [0, .13]];
    lathe(collar, gold, len / 2); lathe(Array.from({ length: 13 }, (_, i) => [Math.cos(i / 12 * Math.PI / 2) * 1.08, .13 + Math.sin(i / 12 * Math.PI / 2) * .3]), gold, len / 2);
    lathe([[0, .42], [.2, .43], [.16, .5], [.3, .54], [0, .54]], gold, len / 2); const ball = new THREE.Mesh(new THREE.SphereGeometry(r * .5, 32, 20), gold); ball.position.y = len / 2 + .66; g.add(ball);
    lathe(collar, gold, -len / 2, true); lathe([[0, .13], [1.08, .13], [.96, .26], [.6, .4], [.24, .47], [.2, .55], [0, .55]], gold, -len / 2, true); const drop = new THREE.Mesh(new THREE.SphereGeometry(r * .3, 24, 16), gold); drop.position.y = -len / 2 - .62; g.add(drop);
  } else { lathe(plain, dark, len / 2); lathe(plain, dark, -len / 2, true); }
  let wrap = null;
  if (ribbon) { // two gold bands lying in the dark stripes, so the pole reads as light and gold; they turn with the stripes
    const R = r + .016, wide = .3, steps = 240, pos = [], idx = [];
    for (let b = 0; b < 2; b++) { const base = pos.length / 3; for (let i = 0; i <= steps; i++) { const f = i / steps, y = mix(-len / 2 + wide / 2 + .02, len / 2 - wide / 2 - .02, f), a = TAU * (.25 + b / 2 - 2.5 * (y / len + .5));
        pos.push(Math.sin(a) * R, y - wide / 2, Math.cos(a) * R, Math.sin(a) * R, y + wide / 2, Math.cos(a) * R); }
      for (let i = 0; i < steps; i++) { const o = base + i * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setIndex(idx); rg.computeVertexNormals(); wrap = new THREE.Mesh(rg, metal(GOLD, 1, .34)); g.add(wrap); }
  const wash = new THREE.MeshBasicMaterial(glow(Array.from({ length: 11 }, (_, i) => [i / 10, (smooth(1 - i / 10) * .5).toFixed(3)]))), wall = new THREE.Mesh(new THREE.PlaneGeometry(5, len * 1.9), wash); wall.position.z = -1.6; g.add(wall);
  const lights = [-.3, .3].map(k => { const l = new THREE.PointLight(0xffdca6, 0, 0, 1.6); l.position.set(-.1, len * k, .5); g.add(l); return l; });
  return { g, set(power, phase) { tube.uniforms.power.value = power; tube.uniforms.phase.value = phase; if (wrap) wrap.rotation.y = Math.PI * phase; wash.opacity = .42 * power; for (const l of lights) l.intensity = (ribbon ? 34 : 28) * power; } };
}

const LOOK = 1; // which pole the homepage shows; ?pole=1 to 4 previews the others
function start(track, pin, canvas, copy, cue) {
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches, root = document.documentElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  let ratio = Math.min(fine ? 2 : 1.75, devicePixelRatio || 1); renderer.setPixelRatio(ratio); renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, 1, 100);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .03).texture; pm.dispose(); scene.environmentIntensity = .26;
  const key = new THREE.DirectionalLight(0xfff1d0, .3), rim = new THREE.DirectionalLight(0xf3efe8, 1.5); key.position.set(-4, 7, 9); rim.position.set(-6, 6, -4); scene.add(key, rim);

  const pick = +new URLSearchParams(location.search).get('pole'), chair = buildChair(), cape = buildCape(), lamp = buildLamp(pick >= 1 && pick <= 4 ? pick - 1 : LOOK); chair.turn.add(cape.mesh); lamp.g.position.set(2.5, 4.1, -.5); scene.add(chair.g, lamp.g);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 7), new THREE.MeshBasicMaterial(glow([[0, .34], [.25, .22], [.55, .07], [.8, .015], [1, 0]]))); pool.rotation.x = -Math.PI / 2; pool.position.set(.9, -.01, .1); pool.renderOrder = -1; scene.add(pool);
  // a few specks of dust in the light
  const seed = Array.from({ length: 44 }, () => [1 + Math.random() * 3, Math.random() * 6, -1 + Math.random() * 3, Math.random() * TAU]), dustPos = new THREE.BufferAttribute(new Float32Array(seed.length * 3), 3);
  const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', dustPos), new THREE.PointsMaterial({ ...glow([[0, 1], [.4, .5], [1, 0]], 32), size: .062 })); dust.frustumCulled = false; scene.add(dust);
  // the sign: WELCOME TO between two fine rules, LOPEZ CUTS! in the site's gold foil, a rule and a diamond under it.
  // One canvas, three strips, so each line can rise on its own beat and the gold can take one pass of light.
  const wc = document.createElement('canvas'); wc.width = 2048; wc.height = 640; const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace; wt.anisotropy = 8;
  const letter = () => { const x = wc.getContext('2d'), sp = 'letterSpacing' in x; x.clearRect(0, 0, 2048, 640); x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    let px = 400; x.font = `400 ${px}px "Bebas Neue", Archivo, sans-serif`; if (sp) x.letterSpacing = '16px'; px *= 1760 / x.measureText('LOPEZ CUTS!').width; px = Math.min(px, 440); x.font = `400 ${px}px "Bebas Neue", Archivo, sans-serif`;
    const mw = x.measureText('LOPEZ CUTS!').width, cap = px * .7, base = 370 + cap / 2, g = x.createLinearGradient(0, base - cap, 0, base); g.addColorStop(0, '#f4e3a8'); g.addColorStop(.45, '#dcb563'); g.addColorStop(1, '#b0832f');
    x.fillStyle = g; x.fillText('LOPEZ CUTS!', 1024 + (sp ? 8 : 0), base);
    x.font = '400 112px "Bebas Neue", Archivo, sans-serif'; if (sp) x.letterSpacing = '44px'; const tw = x.measureText('WELCOME TO').width; x.fillStyle = '#f1e6cf'; x.fillText('WELCOME TO', 1024 + (sp ? 22 : 0), 160);
    const rule = (x0, x1, y) => { const r = x.createLinearGradient(x0, 0, x1, 0); r.addColorStop(0, 'rgba(215,178,99,.95)'); r.addColorStop(1, 'rgba(215,178,99,0)'); x.fillStyle = r; x.fillRect(Math.min(x0, x1), y - 2, Math.abs(x1 - x0), 4); };
    rule(1024 - tw / 2 - 44, 1024 - mw / 2, 121); rule(1024 + tw / 2 + 44, 1024 + mw / 2, 121); rule(1024 - 34, 1024 - mw * .36, 590); rule(1024 + 34, 1024 + mw * .36, 590);
    x.fillStyle = '#dcb563'; x.save(); x.translate(1024, 590); x.rotate(Math.PI / 4); x.fillRect(-11, -11, 22, 22); x.restore(); wt.needsUpdate = true; };
  letter(); document.fonts?.load('400px "Bebas Neue"').then(letter).catch(() => {});
  const sign = new THREE.Group(), SW = 3.85, strip = (y0, y1, light) => { const h = SW * (y1 - y0) / 2048, geo = new THREE.PlaneGeometry(SW, h), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - mix(y1, y0, uv.getY(i)) / 640);
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { map: { value: wt }, opacity: { value: 0 }, reveal: { value: 0 }, shine: { value: -1 }, light: { value: light } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform sampler2D map; uniform float opacity, reveal, shine, light; varying vec2 vUv; void main(){ vec4 c = texture2D(map, vUv); float e = abs(vUv.x - .5) * 2., m = 1. - smoothstep(reveal * 1.25 - .25, reveal * 1.25, e), d = (vUv.x + (vUv.y - .5) * .12 - shine) / .075; c.rgb += vec3(1., .94, .8) * exp(-d * d) * light; gl_FragColor = vec4(c.rgb, c.a * opacity * m); \n#include <colorspace_fragment>\n }' }));
    m.userData.y = SW * (320 - (y0 + y1) / 2) / 2048; sign.add(m); return m; };
  const sTop = strip(40, 205, 0), sMain = strip(205, 545, .5), sLow = strip(545, 635, 0); sign.position.set(0, 6.78, -.6); scene.add(sign);
  const lineIn = (m, a, fade) => { const w = rise(a); m.material.uniforms.opacity.value = w * fade; m.position.y = m.userData.y - .16 * (1 - w); return w; };

  let W = 0, H = 0, dist = 30, wide = false, off = 0, t = 0, intro = 0, p = 0, spin = Math.PI * .8, vel = 0, phase = 0, copyOn = null;
  const MID = 3.475, CX = .45;
  const size = () => { const w = pin.clientWidth, h = pin.clientHeight; if (!w || !h || (w === W && h === H)) return; W = w; H = h; renderer.setSize(W, H, false); cam.aspect = W / H; wide = W > 900;
    const half = Math.tan(13 * Math.PI / 180); dist = Math.max(8.45 / 2 / half, 3 / (half * cam.aspect)); off = Math.min(2.7, half * dist * cam.aspect * .42); cam.updateProjectionMatrix(); if (off) draw(0); };
  // how far through the pinned stretch the page is, 0 to 1
  const span = () => Math.max(1, track.offsetHeight - pin.offsetHeight), scrolled = () => clamp((pin.getBoundingClientRect().top - track.getBoundingClientRect().top) / span());

  function draw(dt) {
    const goalP = scrolled(); p += (goalP - p) * (dt ? 1 - Math.exp(-dt * 8) : 1); if (Math.abs(goalP - p) < .0004) p = goalP;
    t += dt; phase += dt * .16; if (!root.classList.contains('intro-on')) intro += dt * FAST; // the entrance waits for the logo intro to clear
    // if someone scrolls on before the entrance is over, it finishes quickly rather than holding them up
    if (p > .12 && intro < 7) intro += dt * 2.5;
    const goal = .34 + Math.sin(t * .5) * .05; { const d = dt * FAST; vel += ((goal - spin) * 5.5 - vel * 3.4) * d; spin += vel * d; } chair.turn.rotation.y = spin;
    cape.pose((intro - 2) / 3.1, t);
    const on = smoother(intro / 3), g = smooth(p / .8), dim = on, w = rise((intro - 4.4) / .9); // the light comes up once, slowly, and then stays steady
    lamp.set(dim, phase); pool.material.opacity = dim; dust.material.opacity = .55 * dim;
    { const fade = 1 - smooth(p / .2); lineIn(sTop, (intro - 4.2) / .9, fade); lineIn(sMain, (intro - 4.5) / .9, fade); lineIn(sLow, (intro - 4.8) / .9, fade);
      sTop.material.uniforms.reveal.value = rise((intro - 4.2) / 1.3); sLow.material.uniforms.reveal.value = rise((intro - 4.8) / 1.2); sMain.material.uniforms.reveal.value = 1; sMain.material.uniforms.shine.value = mix(-.25, 1.25, smoother((intro - 5.3) / 1.5)); }
    seed.forEach(([x, y, z, f], i) => dustPos.setXYZ(i, x + Math.sin(t * .13 + f) * .3, (y + t * .05) % 6 + .3, z + Math.cos(t * .1 + f) * .3)); dustPos.needsUpdate = true;
    scene.environmentRotation.y = t * .04; renderer.toneMappingExposure = .35 + .75 * on;
    // one long move back from the light; then the scroll slides the chair aside for the words (wide) or moves in on it (phone)
    const k = smoother(intro / 5), x = mix(1.5, CX, k), y = mix(1.5, MID + 1.7, k), z = mix(dist * .5, dist, k), tx = mix(2.1, CX, k), ty = mix(4.5, MID, k);
    if (wide) { cam.position.set(mix(x, CX - off - .6, g), mix(y, 4.6, g), mix(z, dist * .9, g)); cam.lookAt(mix(tx, CX - off, g), mix(ty, MID, g), 0); }
    else { cam.position.set(mix(x, -1.9, g), mix(y, 4.1, g), mix(z, dist * .46, g)); cam.lookAt(mix(tx, .35, g), mix(ty, 3.1, g), 0); }
    // the words arrive the way everything else on the site does: once the scroll gets there they rise in on the site's own
    // timing (assets/css/chair.css), instead of being dragged in by the scrollbar
    const show = p > (copyOn ? .3 : .42); if (show !== copyOn) { copyOn = show; copy.classList.toggle('chair-shown', show); pin.classList.toggle('chair-words', show); }
    const q = rise((intro - 5.4) / .8) * (1 - smooth(p / .12)); cue.style.opacity = q; cue.style.visibility = q ? 'visible' : 'hidden';
    renderer.render(scene, cam);
  }

  let raf = 0, last = 0, seen = true, slow = 0, count = 0;
  const live = () => seen && !document.hidden && !document.querySelector('dialog[open]');
  const loop = now => { raf = 0; if (!live()) { last = 0; return; } raf = requestAnimationFrame(loop);
    const gap = last ? now - last : 16; last = now; draw(Math.min(.05, gap / 1000));
    // a phone that cannot keep up gets a slightly softer picture instead of a choppy one
    if (intro < 9 && intro > .5) { count++; if (gap > 24) slow++; if (count === 45) { if (slow > 15 && ratio > 1) { ratio = Math.max(1, ratio * .75); renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); draw(0); } count = slow = 0; } } }; // redrawn at once, so the change never shows as a blank frame
  const kick = () => { if (!raf && live()) raf = requestAnimationFrame(loop); };
  new ResizeObserver(size).observe(pin); size();
  // while the news bar sits above the menu, make the opening shorter by its height so all of it fits on the first screen
  const note = document.getElementById('siteNotice'); if (note) new ResizeObserver(() => pin.style.setProperty('--note', note.offsetHeight + 'px')).observe(note);
  new IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; kick(); }).observe(pin);
  document.addEventListener('visibilitychange', kick); document.querySelectorAll('dialog').forEach(d => d.addEventListener('close', kick));
  const toCopy = smoothly => scrollTo({ top: track.getBoundingClientRect().top + scrollY + span() - (parseFloat(getComputedStyle(pin).top) || 0), behavior: smoothly ? 'smooth' : 'auto' });
  cue.addEventListener('click', () => toCopy(true));
  copy.addEventListener('focusin', () => { if (scrolled() < .8) toCopy(false); }); // tabbing into the words brings them on screen
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(raf); raf = 1; window.LC_CHAIR?.off(); });
  root.classList.add('chair-ready'); kick();
  window.LC_CHAIR.step = draw; // lets a preview film be made frame by frame
}

const track = document.getElementById('chairTrack'), $ = s => track.querySelector(s);
if (track && document.documentElement.classList.contains('chair-on')) {
  try { start(track, $('.chair-pin'), $('.chair-c'), $('.hero-copy'), $('.chair-cue')); } catch (e) { window.LC_CHAIR?.off(); }
}
