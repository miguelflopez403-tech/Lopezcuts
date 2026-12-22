// Pole lab: three real 3D barber poles to compare side by side. Test page only (pole-lab.html), not used by the homepage.
// Each pole turns on its own, spins up while the page scrolls, can be spun by dragging sideways (it keeps its momentum),
// and builds from the top down when it first comes on screen. The pole itself never tilts.
// Build: npx esbuild lab-src/pole-lab.js --bundle --minify --format=iife --outfile=assets/js/lab/pole-lab.js
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const TAU = Math.PI * 2;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const GOLD = 0xd8b062, GOLD_PALE = 0xf0dca0, INK = 0x090806;
const TOP = 3, BOT = -3, FLOOR = -4.8, CROWN = 6.5; // tube runs from BOT to TOP; the tube radius is 1

const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const V2 = (x, y) => new THREE.Vector2(x, y);

// Spiral stripes as a texture: u runs round the tube, v runs up it.
function stripeTexture(bands, gold, dark, duty = .46) {
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), img = x.createImageData(n, n), d = img.data;
  const g = new THREE.Color(gold), k = new THREE.Color(dark), edge = 3 / n * bands;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const f = ((i / n) * bands + j / n) % 1, a = smooth(f / edge) * smooth((duty - f) / edge), o = (j * n + i) * 4;
    d[o] = 255 * (k.r + (g.r - k.r) * a); d[o + 1] = 255 * (k.g + (g.g - k.g) * a); d[o + 2] = 255 * (k.b + (g.b - k.b) * a); d[o + 3] = 255;
  }
  x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// A solid ribbon wound round the pole: real geometry with thickness, so it catches the light as it turns.
function ribbonGeometry({ radius, width, thick, turns, y0, y1, phase, steps = 220 }) {
  const pos = [], idx = []; const corner = (a, y, dr, dy) => { const r = radius + dr; pos.push(Math.sin(a) * r, y + dy, Math.cos(a) * r); };
  const faces = [[[-1, -1], [-1, 1]], [[-1, 1], [1, 1]], [[1, 1], [1, -1]], [[1, -1], [-1, -1]]]; // inner, top, outer, bottom
  for (const [p, q] of faces) { const base = pos.length / 3;
    for (let i = 0; i <= steps; i++) { const t = i / steps, a = phase + t * turns * TAU, y = y0 + (y1 - y0) * t;
      corner(a, y, p[0] * thick / 2, p[1] * width / 2); corner(a, y, q[0] * thick / 2, q[1] * width / 2); }
    for (let i = 0; i < steps; i++) { const o = base + i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// Shapes turned on a lathe: the cap and dome with its stem and cup, the base with its taper, and the spire.
const capProfile = () => { const p = [V2(0, TOP), V2(1.2, TOP), V2(1.26, TOP + .05), V2(1.26, TOP + .3), V2(1.2, TOP + .35), V2(1.15, TOP + .36)];
  for (let i = 1; i <= 14; i++) { const a = i / 14 * 1.3; p.push(V2(1.15 * Math.cos(a), TOP + .36 + .98 * Math.sin(a))); }
  const y = p[p.length - 1].y; p.push(V2(.42, y + .02), V2(.44, y + .08), V2(.3, y + .13), V2(.15, y + .22), V2(.12, y + .32), V2(.22, y + .37), V2(.25, y + .43), V2(.21, y + .49), V2(.12, y + .53), V2(.16, y + .6), V2(.3, y + .7), V2(.36, y + .8), V2(.33, y + .82), V2(0, y + .7)); return p; };
const baseProfile = () => [V2(0, BOT), V2(1.2, BOT), V2(1.26, BOT - .05), V2(1.26, BOT - .3), V2(1.2, BOT - .35), V2(1.14, BOT - .42), V2(.98, BOT - .68), V2(.62, BOT - .98), V2(.32, BOT - 1.13), V2(.17, BOT - 1.2), V2(.15, BOT - 1.3), V2(0, BOT - 1.3)];
const spireProfile = y => [V2(0, y - .02), V2(.1, y), V2(.13, y + .06), V2(.1, y + .12), V2(.045, y + .16), V2(.02, y + .4), V2(0, y + .52)];
const GLOBE_Y = capProfile().slice(-1)[0].y + .55, GLOBE_R = .5;

function hardware(mat, seg) { // everything that does not turn
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.LatheGeometry(capProfile(), seg), mat), new THREE.Mesh(new THREE.LatheGeometry(baseProfile(), seg), mat),
    new THREE.Mesh(new THREE.LatheGeometry(spireProfile(GLOBE_Y + GLOBE_R), Math.max(12, seg / 3)), mat));
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.25, 32, 20), mat); ball.position.y = BOT - 1.5; g.add(ball); return g;
}
function globe(mat, bandMat, seg = 40) { // the engraved ball on top: it turns with the stripes
  const g = new THREE.Group(); g.position.y = GLOBE_Y;
  g.add(new THREE.Mesh(new THREE.SphereGeometry(GLOBE_R, seg, Math.round(seg * .7)), mat));
  const band = new THREE.Mesh(new THREE.TorusGeometry(GLOBE_R, .05, 10, seg * 2), bandMat); band.rotation.x = Math.PI / 2; g.add(band);
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.TorusGeometry(GLOBE_R + .004, .017, 6, seg * 2), bandMat); m.rotation.y = i * Math.PI / 4; g.add(m); }
  return g;
}

const MODELS = {
  // 1. Showroom: polished gold, real glass, gold and black enamel stripes, mirror floor.
  showroom(ctx) {
    const gold = ctx.mat(new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: .2, side: THREE.DoubleSide }));
    const band = ctx.mat(new THREE.MeshStandardMaterial({ color: GOLD_PALE, metalness: 1, roughness: .12 }));
    const tex = stripeTexture(3, '#ecd08a', '#080706'); tex.repeat.set(1, 7.2);
    const inner = ctx.mat(new THREE.MeshStandardMaterial({ map: tex, metalness: .55, roughness: .38 }));
    const glass = ctx.mat(new THREE.MeshStandardMaterial({ color: 0x55524a, metalness: 1, roughness: .04, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    return ctx.assemble(() => { const g = new THREE.Group(), spin = [];
      g.add(hardware(gold, 96));
      const core = new THREE.Mesh(new THREE.CylinderGeometry(.9, .9, TOP - BOT, 96, 1, true), inner); g.add(core); spin.push(core);
      const gl = globe(gold, band); g.add(gl); spin.push(gl);
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, TOP - BOT, 96, 1, true), glass));
      return { g, spin }; }, { mirror: .5 });
  },
  // 2. Hologram: the pole drawn in light. See-through gold shells, bright ribbons, rising sparks, a scan ring.
  hologram(ctx) {
    const shell = ctx.mat(new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: .07, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    const wire = ctx.mat(new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: .13, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false, wireframe: true }));
    const rib = ctx.mat(new THREE.MeshBasicMaterial({ color: 0xc79c4c, transparent: true, opacity: .24, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    const line = ctx.mat(new THREE.LineBasicMaterial({ color: GOLD, transparent: true, opacity: .5, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false }));
    const dots = ctx.mat(new THREE.PointsMaterial({ color: 0xfff3d2, size: .08, transparent: true, opacity: .85, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false }));
    const circle = (r, y) => { const pts = []; for (let i = 0; i <= 96; i++) pts.push(new THREE.Vector3(Math.sin(i / 96 * TAU) * r, y, Math.cos(i / 96 * TAU) * r)); return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), line); };
    return ctx.assemble(() => { const g = new THREE.Group(), spin = [];
      g.add(hardware(shell, 64), hardware(wire, 16));
      const turn = new THREE.Group(); g.add(turn); spin.push(turn);
      for (let i = 0; i < 3; i++) turn.add(new THREE.Mesh(ribbonGeometry({ radius: .9, width: .52, thick: .02, turns: 2.4, y0: BOT + .3, y1: TOP - .3, phase: i * TAU / 3 }), rib));
      const gl = globe(shell, rib, 24); gl.add(new THREE.Mesh(new THREE.SphereGeometry(GLOBE_R, 14, 10), wire)); g.add(gl); spin.push(gl);
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, TOP - BOT, 64, 1, true), shell));
      for (let i = 0; i <= 6; i++) g.add(circle(1.02, BOT + (TOP - BOT) * i / 6));
      [1.6, 2.2, 2.9].forEach(r => g.add(circle(r, FLOOR)));
      const scan = circle(1.34, 0); g.add(scan);
      const N = 70, pp = new Float32Array(N * 3), seed = Array.from({ length: N }, () => [Math.random() * TAU, Math.random() * .8, Math.random(), .12 + Math.random() * .2]);
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); const pts = new THREE.Points(pg, dots); g.add(pts);
      const tick = (t, boost) => { scan.position.y = Math.sin(t * .55) * (TOP - .2);
        for (let i = 0; i < N; i++) { const s = seed[i]; s[2] = (s[2] + s[3] * (1 + boost) * ctx.dt / 6) % 1; const a = s[0] + t * .25; pp[i * 3] = Math.sin(a) * s[1]; pp[i * 3 + 1] = BOT + s[2] * (TOP - BOT); pp[i * 3 + 2] = Math.cos(a) * s[1]; } pg.attributes.position.needsUpdate = true; };
      return { g, spin, tick }; }, {});
  },
  // 3. Sculpture: no glass. Three solid gold ribbons wind round a black rod between the caps, so the depth is real.
  sculpture(ctx) {
    const gold = ctx.mat(new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: .26, side: THREE.DoubleSide }));
    const bright = ctx.mat(new THREE.MeshStandardMaterial({ color: GOLD_PALE, metalness: 1, roughness: .14, side: THREE.DoubleSide }));
    const ink = ctx.mat(new THREE.MeshStandardMaterial({ color: INK, metalness: .9, roughness: .18 }));
    return ctx.assemble(() => { const g = new THREE.Group(), spin = [];
      g.add(hardware(ink, 96));
      const rims = [TOP + .175, BOT - .175].map(y => { const m = new THREE.Mesh(new THREE.TorusGeometry(1.27, .05, 12, 96), bright); m.rotation.x = Math.PI / 2; m.position.y = y; return m; }); g.add(...rims);
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, TOP - BOT, 48), ink));
      const turn = new THREE.Group(); g.add(turn); spin.push(turn);
      for (let i = 0; i < 3; i++) turn.add(new THREE.Mesh(ribbonGeometry({ radius: .86, width: .58, thick: .13, turns: 2.2, y0: BOT + .32, y1: TOP - .32, phase: i * TAU / 3 }), gold));
      const gl = globe(gold, bright); g.add(gl); spin.push(gl);
      return { g, spin }; }, { mirror: .42 });
  },
};

let gBoost = 0, lastSY = scrollY, lastST = 0;
addEventListener('scroll', () => { const now = performance.now(), v = Math.abs(scrollY - lastSY) / Math.max(16, now - lastST); lastSY = scrollY; lastST = now; gBoost = Math.min(2.5, Math.max(gBoost, v * 1.4)); }, { passive: true });

function create(el, kind) {
  const canvas = el.querySelector('canvas'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(fine ? 2 : 1.75, devicePixelRatio || 1)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.localClippingEnabled = true;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, 1, 100);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .03).texture; pm.dispose();
  const key = new THREE.DirectionalLight(0xfff1d0, 1.6); key.position.set(-4, 7, 9); scene.add(key);
  // the build line: only what is above it shows (and, for the reflection, only what is below its mirror image)
  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), clipM = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0), mats = [];
  const ctx = { dt: 0, mat: m => { m.clippingPlanes = [clip]; mats.push(m); return m; },
    assemble(build, { mirror }) { const a = build(); scene.add(a.g); const out = { spin: [...a.spin], tick: a.tick };
      if (mirror) { // a second copy turned upside down under the floor, seen through a dark sheet that thickens with depth
        const swap = new Map(mats.map(m => { const c = m.clone(); c.clippingPlanes = [clipM]; return [m, c]; })); const prev = ctx.mat; ctx.mat = m => m; const b = build(); ctx.mat = prev;
        b.g.traverse(o => { if (o.material && swap.has(o.material)) o.material = swap.get(o.material); }); b.g.scale.y = -1; b.g.position.y = FLOOR * 2; scene.add(b.g); out.spin.push(...b.spin);
        const c = document.createElement('canvas'); c.width = 4; c.height = 128; const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, `rgba(0,0,0,${1 - mirror})`); gr.addColorStop(.3, 'rgba(0,0,0,.9)'); gr.addColorStop(.5, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,1)'); x.fillStyle = gr; x.fillRect(0, 0, 4, 128);
        const sheet = new THREE.Mesh(new THREE.PlaneGeometry(40, 7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, toneMapped: false })); sheet.position.set(0, FLOOR - 3.5, 3); sheet.renderOrder = 5; scene.add(sheet); }
      return out; } };
  const model = MODELS[kind](ctx);

  let W = 0, H = 0;
  const size = () => { const r = el.getBoundingClientRect(); if (!r.width || !r.height) return; W = r.width; H = r.height; renderer.setSize(W, H, false); cam.aspect = W / H;
    // frame the whole pole with a little air, whatever the shape of the box
    const tall = CROWN - FLOOR + 3.4, wide = 4.6, half = Math.tan(cam.fov / 2 * Math.PI / 180), dist = Math.max(tall / 2 / half, wide / 2 / (half * cam.aspect));
    const mid = (CROWN + FLOOR) / 2 - .75; cam.position.set(0, mid + 1.6, dist); cam.lookAt(0, mid, 0); cam.updateProjectionMatrix(); draw(0); };

  let t = 0, spin = 0, vel = 0, boost = 0, intro = reduce ? 99 : -1, visible = false, raf = 0, last = 0, drag = null;
  const BASE = .42; // radians a second when left alone
  function draw(dt) {
    ctx.dt = dt;
    if (!reduce) { if (intro < 0) { if (dt && visible) intro = 0; } else intro += dt; t += dt;
      gBoost *= Math.exp(-dt * 1.1); boost += (gBoost - boost) * (1 - Math.exp(-dt * 2.5));
      if (!drag) vel += (BASE - vel) * (1 - Math.exp(-dt * .9)); spin += (vel + BASE * boost * 1.6) * dt; }
    const p = smooth(intro / 2), line = CROWN + .3 - (CROWN + .3 - FLOOR + .1) * p; clip.constant = -line; clipM.constant = FLOOR * 2 - line;
    renderer.toneMappingExposure = .5 + .55 * smooth((intro - .2) / 2);
    for (const o of model.spin) o.rotation.y = spin;
    scene.environmentRotation.y = t * .18; // the room lights drift round, so reflections travel across the metal
    model.tick?.(t, boost); renderer.render(scene, cam);
  }
  const loop = now => { raf = 0; const dt = Math.min(.05, (now - (last || now)) / 1000); last = now; draw(dt); if (visible && !document.hidden && !reduce) raf = requestAnimationFrame(loop); else last = 0; };
  const kick = () => { if (!raf && visible && !document.hidden && !reduce) raf = requestAnimationFrame(loop); };
  // drag sideways to spin it; let go and it keeps turning, then settles. Up and down still scrolls the page.
  canvas.style.touchAction = 'pan-y'; canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, t: performance.now(), id: e.pointerId }; canvas.setPointerCapture?.(e.pointerId); canvas.style.cursor = 'grabbing'; });
  canvas.addEventListener('pointermove', e => { if (!drag) return; const now = performance.now(), dx = e.clientX - drag.x, ds = Math.max(.008, (now - drag.t) / 1000), a = dx / Math.max(120, W) * 4.2;
    spin += a; vel = vel * .5 + (a / ds) * .5; vel = Math.max(-14, Math.min(14, vel)); drag.x = e.clientX; drag.t = now; if (reduce) draw(0); });
  const drop = () => { drag = null; canvas.style.cursor = 'grab'; }; canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
  new ResizeObserver(size).observe(el); size();
  new IntersectionObserver(es => { visible = es[0].isIntersecting; kick(); }, { threshold: .15 }).observe(el);
  document.addEventListener('visibilitychange', kick);
  return { kind, step: dt => draw(dt), replay: () => { intro = reduce ? 99 : 0; kick(); } };
}

const poles = [...document.querySelectorAll('[data-pole]')].map(el => create(el, el.dataset.pole));
document.querySelectorAll('[data-replay]').forEach(b => b.addEventListener('click', () => poles.forEach(p => p.replay())));
window.__poles = poles;
