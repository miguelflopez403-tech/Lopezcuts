// Homepage opening: a black barber chair lit by the pole. The light comes on, the camera draws back, the chair comes
// round, a cape is thrown over it and WELCOME fades in. Scrolling moves in and brings up the headline and booking card.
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
const HALF = 1.62;
function buildCape() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'); x.fillStyle = '#211f1e'; x.fillRect(0, 0, 1024, 1024);
  x.fillStyle = '#a88a52'; x.fillRect(30, 0, 5, 1000); x.fillRect(989, 0, 5, 1000); x.fillRect(30, 996, 964, 5);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const geo = new THREE.PlaneGeometry(1, 1, 56, 72), uv = geo.attributes.uv, n = uv.count, rest = new Float32Array(n * 3);
  // Where it lands: fastened at the neck and draped the way it sits on someone in the chair. Round over the shoulders,
  // down the chest, across the lap and over the knees, out over the armrests, and hanging free below. Nothing is under
  // it; the shape alone says someone is.
  const line = new THREE.CatmullRomCurve3([[4.5, -.5], [4.38, -.36], [4.02, -.14], [3.45, .04], [3.04, .34], [2.94, .8], [2.94, 1.22], [2.62, 1.6], [2.0, 1.74], [1.3, 1.78]].map(([y, z]) => P(0, y, z)), false, 'catmullrom', .5);
  const bell = (x, c, w) => { const d = (x - c) / w; return Math.exp(-d * d); };
  for (let i = 0; i < n; i++) { const u = uv.getX(i) * 2 - 1, v = 1 - uv.getY(i), q = line.getPointAt(v), a = Math.abs(u) * mix(1.3, 1.95, smooth(v / .3)), sg = Math.sign(u) || 1;
    const torso = 1 - smooth((v - .3) / .14), body = mix(.98, .8, smooth((v - .5) / .2));   // half width of what is under it
    const k = Math.min(1, a / body), over = Math.max(0, a - body);
    // on the body: shoulders slope away and round back, the lap sags a little between two knees
    let y = q.y - mix(.05, mix(.14, .3, smooth(v / .2)), torso) * k * k + .1 * bell(a, 0, .26) * (1 - smooth(v / .1)) + .13 * bell(a, .4, .2) * bell(v, .6, .1) - .05 * bell(a, 0, .2) * bell(v, .52, .1), z = q.z - mix(0, .34, torso) * k * k, x = Math.min(a, body);
    if (over > 0) { // off the side of the body: straight down, or out across the armrest first where there is one
      const arm = smooth((q.z + .95) / .25) * (1 - smooth((q.z - .7) / .35)), d1 = Math.hypot(1.16 - x, y - 3.09), t1 = Math.min(1, over / d1), o2 = Math.max(0, over - d1), t2 = Math.min(1, o2 / .44), o3 = Math.max(0, o2 - .44);
      const ax = mix(x, 1.16, t1) + .44 * t2 + o3 * .08, ay = mix(y, 3.09, t1) - o3 * .97, fx = x + over * .3, fy = y - over * .93;
      x = mix(fx, ax, arm); y = mix(fy, ay, arm); z += Math.sin(over * 7 + v * 9) * .05 * Math.min(1, over * 2); }
    // soft folds: a few long ones where it hangs below the knees, and a faint unevenness everywhere so it never reads as a board
    const hang = smooth((v - .7) / .2); z += (Math.sin(u * 9.5 + .6) * .075 + Math.sin(u * 16) * .03) * hang + Math.sin(u * 5 + v * 7) * .018; y += Math.sin(u * 7 - v * 11) * .014 - Math.abs(Math.sin(u * 9.5 + .6)) * .05 * smooth((v - .92) / .08);
    rest[i * 3] = sg * x; rest[i * 3 + 1] = Math.max(.5, y); rest[i * 3 + 2] = z; }
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, metalness: .15, roughness: .42, side: THREE.DoubleSide })); mesh.frustumCulled = false; mesh.visible = false;
  const out = k => 1 - Math.pow(1 - clamp(k), 3), pos = geo.attributes.position; let settled = false;
  // Thrown the way a barber does it: held by the top edge at the head of the chair, flicked forward in one wave, then it
  // floats down on its own air and settles. s runs 0 to 1 over the throw, and past 1 while the last ripple dies away.
  return { mesh, pose(s, t) {
    mesh.visible = s > 0; if (s < 1) settled = false; if (s <= 0 || settled) return;
    const last = s > 2.6;
    for (let i = 0; i < n; i++) { const u = uv.getX(i) * 2 - 1, v = 1 - uv.getY(i);
      const open = smooth((s * 2.3 - v * .75) / .95), fall = last ? 1 : out((s - .36 - v * .16) / .56) * smooth((s - .3) / .25), air = Math.sin(Math.min(1, fall) * Math.PI);
      let px = mix(u * .22, u * HALF * (.9 + .1 * v), open), py = mix(5.5 - v * .5, 5.35 + Math.sin(v * Math.PI * .9) * 1.05 - v * .55 + Math.sin(v * 6.5 - s * 13) * .1 * (1 - open * .5), open), pz = mix(-1.55 - v * .12, -1.5 + v * 3.9, open);
      // the middle leads and the corners trail, with folds running through it, so it reads as cloth and not a board
      const loose = open * (1 - fall) * smooth(v * 2.5), side = u * u; py += (-side * .75 + Math.sin(u * 6 + s * 7) * .09 + Math.sin(u * 11 - v * 5 + s * 9) * .05) * loose; pz += (-side * .7 + Math.sin(u * 5 - s * 6) * .08) * loose; px *= 1 - .1 * loose * v;
      const rip = s > .9 && !last ? Math.sin(v * 8 - t * 4.5 + u * 1.5) * .028 * Math.exp(-(s - .9) * 4.5) * smooth((s - .9) / .1) * Math.min(1, v * 3) : 0;
      px = mix(px, rest[i * 3], fall); py = mix(py, rest[i * 3 + 1], fall) + (1 - u * u) * Math.sin(v * Math.PI) * .42 * air + rip; pz = mix(pz, rest[i * 3 + 2], fall) + rip;
      pos.setXYZ(i, px, py, pz); }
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
  // the word
  const wc = document.createElement('canvas'); wc.width = 1024; wc.height = 256; const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace; wt.anisotropy = 8;
  const letter = () => { const x = wc.getContext('2d'); x.clearRect(0, 0, 1024, 256); x.font = '400 190px "Bebas Neue", Archivo, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; if ('letterSpacing' in x) x.letterSpacing = '34px'; x.fillStyle = '#f1e6cf'; x.fillText('WELCOME', 529, 136); wt.needsUpdate = true; };
  letter(); document.fonts?.load('190px "Bebas Neue"').then(letter).catch(() => {});
  const word = new THREE.Mesh(new THREE.PlaneGeometry(3.5, .875), new THREE.MeshBasicMaterial({ map: wt, transparent: true, opacity: 0, toneMapped: false, depthWrite: false })); scene.add(word);

  let W = 0, H = 0, dist = 30, wide = false, off = 0, t = 0, intro = 0, p = 0, spin = Math.PI * .8, vel = 0, phase = 0, copyOn = null;
  const MID = 3.475, CX = .45;
  const size = () => { const w = pin.clientWidth, h = pin.clientHeight; if (!w || !h || (w === W && h === H)) return; W = w; H = h; renderer.setSize(W, H, false); cam.aspect = W / H; wide = W > 900;
    const half = Math.tan(13 * Math.PI / 180); dist = Math.max(8.45 / 2 / half, 3 / (half * cam.aspect)); off = Math.min(2.7, half * dist * cam.aspect * .42); cam.updateProjectionMatrix(); if (off) draw(0); };
  // how far through the pinned stretch the page is, 0 to 1
  const span = () => Math.max(1, track.offsetHeight - pin.offsetHeight), scrolled = () => clamp((pin.getBoundingClientRect().top - track.getBoundingClientRect().top) / span());

  function draw(dt) {
    const goalP = scrolled(); p += (goalP - p) * (dt ? 1 - Math.exp(-dt * 8) : 1); if (Math.abs(goalP - p) < .0004) p = goalP;
    t += dt; phase += dt * .16; if (!root.classList.contains('intro-on')) intro += dt; // the entrance waits for the logo intro to clear
    // if someone scrolls on before the entrance is over, it finishes quickly rather than holding them up
    if (p > .12 && intro < 7) intro += dt * 2.5;
    const goal = .34 + Math.sin(t * .5) * .05; vel += ((goal - spin) * 5.5 - vel * 3.4) * dt; spin += vel * dt; chair.turn.rotation.y = spin;
    cape.pose((intro - 2) / 3.1, t);
    const on = smoother(intro / 3), g = smooth(p / .8), dim = on, w = rise((intro - 4.4) / .9); // the light comes up once, slowly, and then stays steady
    lamp.set(dim, phase); pool.material.opacity = dim; dust.material.opacity = .55 * dim;
    word.material.opacity = w * (1 - smooth(p / .2)); word.position.set(0, 6.36 + .14 * w, -.6);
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
