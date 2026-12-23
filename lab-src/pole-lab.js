// Pole lab: three real 3D barber poles to compare side by side. Test page only (pole-lab.html), not used by the homepage.
// Each pole turns on its own, spins up while the page scrolls, can be spun by dragging sideways (it keeps its momentum),
// and builds from the top down when it first comes on screen. The pole itself never tilts.
// Build: npx esbuild lab-src/pole-lab.js --bundle --minify --format=iife --outfile=assets/js/lab/pole-lab.js
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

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


const QUIET = 0xbd9c5e; // low-key gold: a little less yellow and a softer shine

// Pole 1 (Showroom) as a kit, so the welcome scene can stand a small one beside the chair.
function showroomKit(ctx) {
  const gold = ctx.mat(new THREE.MeshStandardMaterial({ color: QUIET, metalness: 1, roughness: .32, side: THREE.DoubleSide }));
  const band = ctx.mat(new THREE.MeshStandardMaterial({ color: 0xd6bd88, metalness: 1, roughness: .22 }));
  const tex = stripeTexture(3, '#cdb27a', '#080706'); tex.repeat.set(1, 7.2);
  const inner = ctx.mat(new THREE.MeshStandardMaterial({ map: tex, metalness: .5, roughness: .46 }));
  const glass = ctx.mat(new THREE.MeshStandardMaterial({ color: 0x4a4842, metalness: 1, roughness: .04, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  return { mats: [gold, band, inner, glass], build() { const g = new THREE.Group(), spin = [];
    g.add(hardware(gold, 96));
    const core = new THREE.Mesh(new THREE.CylinderGeometry(.9, .9, TOP - BOT, 96, 1, true), inner); g.add(core); spin.push(core);
    const gl = globe(gold, band); g.add(gl); spin.push(gl);
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, TOP - BOT, 96, 1, true), glass));
    return { g, spin }; } };
}

// The barber chair as a kit: mostly black, with quiet gold only on the arms, the stitching and a few edges.
function chairKit(ctx, plain = false) {
  const quiet = ctx.mat(new THREE.MeshStandardMaterial({ color: plain ? 0x1c1b1a : QUIET, metalness: 1, roughness: plain ? .24 : .34, side: THREE.DoubleSide }));
  const ebony = ctx.mat(new THREE.MeshStandardMaterial({ color: 0x0b0b0b, metalness: .85, roughness: .26, side: THREE.DoubleSide }));
  const chrome = ctx.mat(new THREE.MeshStandardMaterial({ color: 0x2b2b2d, metalness: 1, roughness: .16 }));
  const leather = ctx.mat(new THREE.MeshStandardMaterial({ color: 0x090908, metalness: 0, roughness: .6 }));
  // cape cloth: black with faint pinstripes running down its length
  const sc = document.createElement('canvas'); sc.width = 256; sc.height = 8; const sx = sc.getContext('2d'); sx.fillStyle = '#0a0909'; sx.fillRect(0, 0, 256, 8); sx.fillStyle = '#75653f'; for (let i = 0; i < 16; i++) sx.fillRect(i * 16 + 7, 0, 1.5, 8);
  const st = new THREE.CanvasTexture(sc); st.wrapS = st.wrapT = THREE.RepeatWrapping; st.colorSpace = THREE.SRGBColorSpace; st.anisotropy = 8;
  const cloth = ctx.mat(plain ? new THREE.MeshStandardMaterial({ color: 0x1f1d1b, metalness: .15, roughness: .45, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ map: st, metalness: .1, roughness: .56, side: THREE.DoubleSide }));
  const rb = (w, h, d, r, m) => new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, r), m);
  const rod = (a, b, r, m) => { const v = new THREE.Vector3().subVectors(b, a), c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, v.length(), 20), m); c.position.copy(a).addScaledVector(v, .5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); return c; };
  const P = (x, y, z) => new THREE.Vector3(x, y, z);
  // where the cape ends up: over the top of the back, down its front, across the seat and off the front edge
  const lay = new THREE.CatmullRomCurve3([P(0, 3.5, -1.72), P(0, 4.6, -1.6), P(0, 4.98, -1.32), P(0, 4.8, -1.0), P(0, 3.6, -.78), P(0, 2.42, -.6), P(0, 2.26, -.2), P(0, 2.26, .95), ...(plain ? [P(0, 2.17, 1.24), P(0, 1.84, 1.5), P(0, 1.5, 1.78), P(0, 1.27, 1.92)] : [P(0, 2.14, 1.19), P(0, 1.7, 1.27), P(0, 1.38, 1.29)])], false, 'catmullrom', .35);
  const SU = plain ? 56 : 26, SV = plain ? 72 : 48, cg = new THREE.PlaneGeometry(1, 1, SU, SV), cp = cg.attributes.position, rest = new Float32Array(cp.count * 3), uv = cg.attributes.uv;
  for (let i = 0; i < cp.count; i++) { const u = uv.getX(i) * 2 - 1, v = 1 - uv.getY(i), q = lay.getPoint(v), a = Math.abs(u) * CAPE_HALF, edge = v < .5 ? 1.06 : 1.2, over = Math.max(0, a - edge), hang = Math.max(over, v > .8 ? (v - .8) * 2 : 0);
    rest[i * 3] = Math.sign(u) * (Math.min(a, edge) + over * .22) + Math.sin(v * 21 + u * 5) * .03 * hang; rest[i * 3 + 1] = Math.max(.42, q.y - over * (plain ? 1.05 - .75 * smooth((v - .66) / .3) : 1.05)); rest[i * 3 + 2] = q.z + Math.sin(a * 9 + v * 6) * .05 * hang;
    if (plain) { const f = smooth((v - .74) / .26); rest[i * 3 + 2] += (Math.sin(u * 10.5 + .6) * .06 + Math.sin(u * 17) * .025) * f + .03 * f; const b = Math.sin(Math.min(1, Math.max(0, (v - .3) / .36)) * Math.PI); rest[i * 3 + 2] += (.05 + Math.sin(u * 7 + v * 5) * .045 + Math.sin(u * 13 - v * 4) * .018) * b; } } // soft folds where it hangs
  return { build() { const g = new THREE.Group(), turn = new THREE.Group(); g.add(turn);
    // round base and the hydraulic column (these stay put)
    g.add(new THREE.Mesh(new THREE.LatheGeometry([V2(0, 0), V2(1.55, 0), V2(1.62, .05), V2(1.6, .12), V2(1.1, .2), V2(.6, .3), V2(.42, .5), V2(.4, .62), V2(0, .62)], 72), ebony));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.61, .03, 10, 96), quiet); rim.rotation.x = Math.PI / 2; rim.position.y = .085; if (!plain) g.add(rim);
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(.27, .27, 1.0, 40), chrome).translateY(1.05), new THREE.Mesh(new THREE.LatheGeometry([V2(0, 1.5), V2(.5, 1.5), V2(.62, 1.56), V2(.9, 1.66), V2(.9, 1.72), V2(0, 1.72)], 48), ebony));
    // seat and back: leather pads on black frames, with thin stitched lines
    turn.add(rb(2.44, .2, 2.24, .08, ebony).translateY(1.82), rb(2.3, .46, 2.1, .2, leather).translateY(2.02));
    const back = new THREE.Group(); back.position.set(0, 2.2, -1.02); back.rotation.x = -.16; turn.add(back);
    back.add(rb(2.2, 2.56, .3, .12, ebony).translateY(1.3).translateZ(-.1), rb(2.02, 2.4, .42, .2, leather).translateY(1.3).translateZ(.06));
    if (!plain) for (const y of [.78, 1.3, 1.82]) back.add(rb(1.9, .022, .05, .01, quiet).translateY(y).translateZ(.262));
    back.add(rod(P(-.32, 2.5, -.08), P(-.32, 3.0, -.08), .05, chrome), rod(P(.32, 2.5, -.08), P(.32, 3.0, -.08), .05, chrome), rb(1.24, .5, .4, .2, leather).translateY(3.12).translateZ(-.02));
    // arms: a quiet gold loop each side with a leather pad on top
    for (const sgn of [-1, 1]) { const x = sgn * 1.36, c = new THREE.CatmullRomCurve3([P(x, 1.86, .95), P(x, 2.5, 1.12), P(x, 2.86, .8), P(x, 2.86, -.5), P(x, 2.6, -.95), P(x, 1.9, -.9)]);
      turn.add(new THREE.Mesh(new THREE.TubeGeometry(c, 48, .065, 12), quiet), rb(.36, .16, 1.42, .075, leather).translateX(x).translateY(2.95).translateZ(.1), rod(P(sgn * 1.2, 1.86, .95), P(x, 1.86, .95), .055, ebony), rod(P(sgn * 1.2, 1.9, -.9), P(x, 1.9, -.9), .055, ebony)); }
    // footrest: two arms down to a ridged plate
    for (const sgn of [-1, 1]) turn.add(rod(P(sgn * .62, 1.78, 1.0), P(sgn * .62, .98, 2.0), .055, chrome));
    const plate = rb(1.7, .1, .62, .045, ebony); plate.position.set(0, .95, 2.08); plate.rotation.x = .5; turn.add(plate);
    if (!plain) for (let i = -2; i <= 2; i++) { const r = rb(1.5, .03, .035, .012, quiet); r.position.set(0, .95 + .05 + i * .055, 2.08 + .03 - i * .1); r.rotation.x = .5; turn.add(r); }
    const cape = new THREE.Mesh(cg.clone(), cloth); cape.frustumCulled = false; cape.visible = false; turn.add(cape);
    return { g, turn, cape, rest }; } };
}
const CAPE_HALF = 1.62;

// The pole as a light: a slim frosted tube lit from inside, one soft stripe turning through it, plain black caps.
function lampKit(ctx) {
  const cap = ctx.mat(new THREE.MeshStandardMaterial({ color: 0x141312, metalness: 1, roughness: .3 }));
  const tube = new THREE.ShaderMaterial({ uniforms: { power: { value: 0 }, phase: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec2 vUv; varying vec3 vN, vV; uniform float power, phase;
      void main() { float f = max(0., dot(normalize(vN), normalize(vV))), q = fract(vUv.x * 2. + vUv.y * 5. - phase), d = abs(q - .5) * 2.;
        float s = smoothstep(.36, .52, d), ends = smoothstep(0., .05, vUv.y) * smoothstep(1., .95, vUv.y);
        vec3 lit = mix(vec3(.80, .62, .36), vec3(1., .93, .79), pow(f, .8)), dim = vec3(.20, .145, .075) * (.35 + .65 * f);
        gl_FragColor = vec4(mix(dim, lit, s) * (.72 + .28 * ends) * power, 1.); }` });
  // a faint wash of light on the wall behind it
  const hc = document.createElement('canvas'); hc.width = hc.height = 128; const hx = hc.getContext('2d'), hg = hx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) { const k = 1 - i / 10; hg.addColorStop(i / 10, `rgba(255,222,165,${(k * k * (3 - 2 * k) * .5).toFixed(3)})`); } hx.fillStyle = hg; hx.fillRect(0, 0, 128, 128);
  const wash = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(hc), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  return { build(len, r) { const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 64, 1, true), tube));
    for (const e of [-1, 1]) { const c = new THREE.Mesh(new THREE.LatheGeometry([V2(0, .3), V2(r * .55, .29), V2(r * .95, .22), V2(r * 1.12, .12), V2(r * 1.12, -.03), V2(0, -.03)].reverse(), 64), cap); c.position.y = e * len / 2; if (e < 0) c.rotation.x = Math.PI; g.add(c); }
    const w = new THREE.Mesh(new THREE.PlaneGeometry(5, len * 1.9), wash); w.position.z = -1.6; g.add(w);
    const lights = [-.3, .3].map(k => { const l = new THREE.PointLight(0xffdca6, 0, 0, 1.6); l.position.set(-.1, len * k, .5); g.add(l); return l; });
    return { g, set(power, phase) { tube.uniforms.power.value = power; tube.uniforms.phase.value = phase; wash.opacity = .42 * power; for (const l of lights) l.intensity = 26 * power; } }; } };
}

// The throw, the way a barber does it: held by the top edge at the head of the chair, flicked out so it opens forward
// in one wave, then left to float down on its own air and settle. `s` runs 0 to 1 over the throw, and past 1 while it settles.
function throwCape(parts, t, s) {
  const out = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  for (const m of parts) { const c = m.cape; c.visible = s > 0; if (s <= 0) continue; const pos = c.geometry.attributes.position, uv = c.geometry.attributes.uv, R = m.rest, ss = Math.min(s, 1.6);
    for (let i = 0; i < pos.count; i++) { const u = uv.getX(i) * 2 - 1, v = 1 - uv.getY(i);
      const pv = smooth((ss * 2.3 - v * .75) / .95);            // opening out: the held edge leads, the far edge follows
      const qv = out((ss - .36 - v * .16) / .56) * smooth((ss - .3) / .25); // floating down, slowing as it lands
      const air = Math.sin(Math.min(1, qv) * Math.PI);          // fullest half way down
      // bunched in the hands, just above and behind the head of the chair
      const bx = u * .22, by = 5.5 - v * .5, bz = -1.55 - v * .12;
      // flicked out: an arched sheet reaching forward over the chair
      const ex = u * CAPE_HALF * (.9 + .1 * v), ey = 5.35 + Math.sin(v * Math.PI * .9) * 1.05 - v * .55 + Math.sin(v * 6.5 - ss * 13) * .1 * (1 - pv * .5), ez = -1.5 + v * 3.9;
      let x = bx + (ex - bx) * pv, y = by + (ey - by) * pv, z = bz + (ez - bz) * pv;
      x += (R[i * 3] - x) * qv; y += (R[i * 3 + 1] - y) * qv; z += (R[i * 3 + 2] - z) * qv;
      y += (1 - u * u) * Math.sin(v * Math.PI) * .42 * air;   // the air under it lifts the middle
      const rip = s > .9 ? Math.sin(v * 8 - t * 4.5 + u * 1.5) * .028 * Math.exp(-(s - .9) * 4.5) * Math.min(1, v * 3) : 0;
      pos.setXYZ(i, x, y + rip, z + rip); }
    pos.needsUpdate = true; if (s < 2.4) c.geometry.computeVertexNormals(); }
}

const MODELS = {
  // 1. Showroom: polished low-key gold, real glass, gold and black enamel stripes, mirror floor.
  showroom(ctx) { const k = showroomKit(ctx); return ctx.assemble(() => k.build(), { mirror: .5 }); },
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
  // 4. The chair on its own: it turns to face you, then the cape is thrown over it.
  chair(ctx) { const k = chairKit(ctx); return ctx.assemble(() => { const c = k.build(); return { g: c.g, spin: [c.turn], cape: c.cape, rest: c.rest }; }, { mirror: .3, floor: 0 }); },
  // 7. Welcome: a plain black chair and cape, lit by the pole. The word is the only other thing there.
  welcome(ctx) {
    const ck = chairKit(ctx, true), lk = lampKit(ctx);
    const wc = document.createElement('canvas'); wc.width = 1024; wc.height = 256; const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace; wt.anisotropy = 8;
    const letter = () => { const x = wc.getContext('2d'); x.clearRect(0, 0, 1024, 256); x.font = '400 190px "Bebas Neue", Archivo, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; if ('letterSpacing' in x) x.letterSpacing = '34px'; x.fillStyle = '#f1e6cf'; x.fillText('WELCOME', 529, 136); wt.needsUpdate = true; };
    letter(); document.fonts?.load('190px "Bebas Neue"').then(letter).catch(() => {});
    const words = new THREE.MeshBasicMaterial({ map: wt, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
    return ctx.assemble(() => { const g = new THREE.Group(), c = ck.build(); g.add(c.g);
      const lamp = lk.build(4.5, .27); lamp.g.position.set(2.5, 4.1, -.5); g.add(lamp.g);
      const word = new THREE.Mesh(new THREE.PlaneGeometry(3.5, .875), words); word.position.set(0, 6.5, -.6); g.add(word);
      const rim = new THREE.DirectionalLight(0xf3efe8, 1.5); rim.position.set(-6, 6, -4); g.add(rim); // a thin edge of light on the dark side
      return { g, spin: [c.turn], cape: c.cape, rest: c.rest, lamp, word }; }, { floor: 0 });
  },
  // 8. Arrive: the welcome scene with a camera. It opens close on the light, draws back slowly, and moves in as you scroll.
  arrive(ctx) {
    const m = MODELS.welcome(ctx), a = m.parts[0], soft = (stops, n = 128) => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), gr = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); for (const [o, k] of stops) gr.addColorStop(o, `rgba(255,224,172,${k})`); x.fillStyle = gr; x.fillRect(0, 0, n, n); return new THREE.CanvasTexture(c); };
    // the light falling on the floor, so the chair stands on something
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 7), new THREE.MeshBasicMaterial({ map: soft([[0, .34], [.25, .22], [.55, .07], [.8, .015], [1, 0]]), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(.9, -.01, .1); pool.renderOrder = -1; a.g.add(pool);
    // a little dust in the light: small, few and slow, which is what makes the room feel full size
    const N = 44, pos = new Float32Array(N * 3), seed = Array.from({ length: N }, (_, i) => { const r = k => { const q = Math.sin((i + 1) * k) * 43758.5453; return q - Math.floor(q); }; return [1 + r(12.98) * 3, r(78.23) * 6, -1 + r(37.71) * 3, r(93.98) * TAU]; });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(geo, new THREE.PointsMaterial({ map: soft([[0, 1], [.4, .5], [1, 0]], 32), size: .062, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })); dust.frustumCulled = false; a.g.add(dust);
    Object.assign(a, { pool, dust, seed }); return m;
  },
  // 5. Shears: tall gold shears with the purple stone at the pivot. They open slowly, snip, and drop a few clippings.
  shears(ctx) {
    const gold = ctx.mat(new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: .2, side: THREE.DoubleSide }));
    const edge = ctx.mat(new THREE.MeshStandardMaterial({ color: GOLD_PALE, metalness: 1, roughness: .1, side: THREE.DoubleSide }));
    const gem = ctx.mat(new THREE.MeshPhysicalMaterial({ color: 0x6a2fd0, metalness: .1, roughness: .06, clearcoat: 1, clearcoatRoughness: .03, flatShading: true, emissive: 0x1e0a48, emissiveIntensity: .6 }));
    const hair = ctx.mat(new THREE.PointsMaterial({ color: GOLD_PALE, size: .07, transparent: true, opacity: .9, depthWrite: false }));
    const P = (x, y, z = 0) => new THREE.Vector3(x, y, z);
    const half = () => { const h = new THREE.Group();
      const sh = new THREE.Shape(); sh.moveTo(-.04, -.34); sh.lineTo(.4, -.3); sh.quadraticCurveTo(.56, .3, .44, 1.2); sh.quadraticCurveTo(.3, 2.9, .03, 4.05); sh.lineTo(-.04, 3.9); sh.lineTo(-.04, -.34);
      const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .07, bevelEnabled: true, bevelThickness: .035, bevelSize: .035, bevelSegments: 3, curveSegments: 24 }), gold); blade.position.z = -.035; h.add(blade);
      const bev = new THREE.Shape(); bev.moveTo(-.04, .1); bev.lineTo(.1, .1); bev.quadraticCurveTo(.08, 2.6, .0, 3.9); bev.lineTo(-.04, 3.9); bev.lineTo(-.04, .1);
      const hone = new THREE.Mesh(new THREE.ShapeGeometry(bev, 16), edge); hone.position.z = .074; h.add(hone);
      const arm = new THREE.CatmullRomCurve3([P(.2, -.2), P(.02, -.9), P(-.42, -1.7), P(-.7, -2.3)]); h.add(new THREE.Mesh(new THREE.TubeGeometry(arm, 40, .125, 14), gold));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.56, .125, 16, 64), gold); ring.position.set(-.86, -2.94, 0); ring.scale.set(.88, 1.06, 1); h.add(ring);
      return h; };
    return ctx.assemble(() => { const g = new THREE.Group(), turn = new THREE.Group(); g.add(turn);
      const a = half(), b = half(); b.scale.x = -1; a.position.z = .06; b.position.z = -.06; turn.add(a, b);
      const rest = new THREE.CatmullRomCurve3([P(-.86, -3.56, .06), P(-.95, -3.8, .06), P(-1.3, -3.98, .06)]); a.add(new THREE.Mesh(new THREE.TubeGeometry(rest, 16, .075, 10), gold)); // finger rest
      for (const z of [.17, -.17]) { const bez = new THREE.Mesh(new THREE.TorusGeometry(.25, .06, 12, 40), edge); bez.position.z = z; turn.add(bez);
        const st = new THREE.Mesh(new THREE.IcosahedronGeometry(.215, 1), gem); st.scale.z = .62; st.position.z = z + Math.sign(z) * .03; turn.add(st); }
      const N = 26, pp = new Float32Array(N * 3).fill(99), vel = Array.from({ length: N }, () => [0, 0, 0, 9]), pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
      const pts = new THREE.Points(pg, hair); pts.frustumCulled = false; g.add(pts);
      return { g, spin: [turn], a, b, turn, pp, vel, pg }; }, {});
  },
  // 6. Clippers: black body, gold head and bands. The cutting blade runs, and the whole thing turns slowly.
  clippers(ctx) {
    const gold = ctx.mat(new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: .2, side: THREE.DoubleSide }));
    const bright = ctx.mat(new THREE.MeshStandardMaterial({ color: GOLD_PALE, metalness: 1, roughness: .1, side: THREE.DoubleSide }));
    const body = ctx.mat(new THREE.MeshStandardMaterial({ color: 0x0b0a09, metalness: .35, roughness: .3, side: THREE.DoubleSide }));
    return ctx.assemble(() => { const g = new THREE.Group(), turn = new THREE.Group(); g.add(turn);
      const shell = new THREE.Group(); shell.scale.z = .7; turn.add(shell);
      shell.add(new THREE.Mesh(new THREE.LatheGeometry([V2(0, -3.3), V2(.3, -3.28), V2(.5, -3.14), V2(.56, -2.9), V2(.6, -1.6), V2(.68, -.2), V2(.76, .9), V2(.78, 1.35), V2(.74, 1.62), V2(0, 1.62)], 64), body));
      const hoop = (y, r, w, m) => new THREE.Mesh(new THREE.LatheGeometry([V2(r, y - w), V2(r + .035, y - w * .6), V2(r + .035, y + w * .6), V2(r, y + w)], 64), m);
      shell.add(hoop(-2.72, .565, .1, gold), hoop(1.42, .775, .1, gold)); for (let i = 0; i < 4; i++) shell.add(hoop(-2.2 + i * .2, .578 + i * .004, .022, bright));
      // gold head: a wedge that widens to the blade
      const hs = new THREE.Shape(); hs.moveTo(-.7, 0); hs.lineTo(.7, 0); hs.lineTo(.86, .78); hs.lineTo(-.86, .78); hs.lineTo(-.7, 0);
      const head = new THREE.Mesh(new THREE.ExtrudeGeometry(hs, { depth: .62, bevelEnabled: true, bevelThickness: .06, bevelSize: .06, bevelSegments: 4 }), gold); head.position.set(0, 1.62, -.31); turn.add(head);
      const comb = new THREE.Mesh(new RoundedBoxGeometry(1.86, .34, .1, 3, .04), bright); comb.position.set(0, 2.56, .2); comb.rotation.x = -.22; turn.add(comb);
      const tooth = new THREE.ConeGeometry(.034, .3, 4), T = 25, fixed = new THREE.InstancedMesh(tooth, bright, T), run = new THREE.InstancedMesh(tooth, gold, T - 1), m4 = new THREE.Matrix4();
      for (let i = 0; i < T; i++) { m4.makeTranslation(-.86 + i * (1.72 / (T - 1)), 2.86, .245); fixed.setMatrixAt(i, m4); if (i < T - 1) { m4.makeTranslation(-.86 + (i + .5) * (1.72 / (T - 1)), 2.8, .16); run.setMatrixAt(i, m4); } }
      turn.add(fixed, run);
      // side lever, power switch and a name plate
      const lever = new THREE.Mesh(new RoundedBoxGeometry(.1, .9, .2, 3, .045), gold); lever.position.set(-.84, 1.05, 0); lever.rotation.z = .16; turn.add(lever);
      const sw = new THREE.Mesh(new RoundedBoxGeometry(.26, .5, .08, 3, .035), gold); sw.position.set(0, .35, .5); turn.add(sw);
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(.24, .24, .03, 40), bright); plate.rotation.x = Math.PI / 2; plate.scale.y = 1; plate.position.set(0, -1.0, .425); turn.add(plate);
      return { g, spin: [turn], run, turn }; }, {});
  },
};


// What each of the non-pole ideas does over time. `m` is what its builder returned (one entry per copy: the model and its reflection).
const BEHAVE = {
  chair: { bounds: { top: 5.6, floor: 0, wide: 6.0, pad: 2.6, drop: .2, lift: 2.6, motion: 'face', build: false, start: Math.PI * 1.08, sway: .12 },
    tick(parts, t, boost, intro) { throwCape(parts, t, (intro - 1.3) / 2.6); } },
  welcome: { bounds: { top: 6.95, floor: 0, wide: 6.0, pad: 1.5, drop: 0, lift: 1.7, cx: .45, motion: 'face', build: false, start: Math.PI * .8, sway: .05, face: .34, env: .26, key: .22, drift: .04 },
    tick(parts, t, boost, intro, dt, shared) { throwCape(parts, t, (intro - 2) / 3);   // light on, chair comes round, cape, then the word
      shared.pa = (shared.pa || 0) + dt * .16 * (1 + boost); const on = smooth(intro / 1.8), w = smooth((intro - 4.3) / 1.4);
      for (const m of parts) { m.lamp.set(on, shared.pa); m.word.material.opacity = w; m.word.position.y = 6.5 - (1 - w) * .14; } } },
  arrive: { bounds: { top: 6.95, floor: 0, wide: 6.0, pad: 1.5, drop: 0, lift: 1.7, cx: .45, motion: 'face', build: false, start: Math.PI * .8, sway: .05, face: .34, env: .26, key: .22, drift: .04 },
    tick(parts, t, boost, intro, dt, shared) { throwCape(parts, t, (intro - 2.6) / 3);
      shared.pa = (shared.pa || 0) + dt * .16 * (1 + boost); const p = shared.p || 0, on = smooth(intro / 2), dim = 1 - .8 * smooth((p - .3) / .4), w = smooth((intro - 5) / 1.4) * (1 - smooth(p / .22));
      for (const m of parts) { m.lamp.set(on * dim, shared.pa); m.word.material.opacity = w; m.word.position.y = 6.5 - (1 - smooth((intro - 5) / 1.4)) * .14; m.pool.material.opacity = on * dim; m.dust.material.opacity = .55 * on * dim;
        const a = m.dust.geometry.attributes.position; m.seed.forEach(([x, y, z, f], i) => a.setXYZ(i, x + Math.sin(t * .13 + f) * .3, (y + t * .05) % 6 + .3, z + Math.cos(t * .1 + f) * .3)); a.needsUpdate = true; } },
    view(cam, b, intro, p) { // one long move back from the light, then in toward the seat with the scroll
      const q = Math.min(1, Math.max(0, intro / 5.6)), k = q * q * q * (q * (q * 6 - 15) + 10), g = smooth(p), mix = (a, c, f) => a + (c - a) * f;
      const x = mix(1.5, b.cx, k), y = mix(1.5, b.mid + b.lift, k), z = mix(b.dist * .5, b.dist, k), tx = mix(2.1, b.cx, k), ty = mix(4.5, b.mid, k);
      cam.position.set(mix(x, -1.9, g), mix(y, 4.1, g), mix(z, b.dist * .46, g)); cam.lookAt(mix(tx, .35, g), mix(ty, 3.1, g), 0); } },
  shears: { bounds: { top: 4.5, floor: -4.4, wide: 4.6, pad: 1.4, drop: 0, lift: 0, motion: 'face', sway: .5 },
    tick(parts, t, boost, intro, dt, shared) { // a slow open, a quick snip; faster while the page scrolls
      shared.ph = (shared.ph || 0) + dt * (1 + boost * 1.5) / 3.4; const f = shared.ph % 1, open = f < .72 ? smooth(f / .72) : f < .8 ? 1 - smooth((f - .72) / .08) : 0, ang = .03 + open * .3;
      const snip = f >= .8 && !shared.cut; shared.cut = f >= .8;
      for (const m of parts) { m.a.rotation.z = -ang; m.b.rotation.z = ang; m.turn.position.y = Math.sin(t * .8) * .08;
        for (let i = 0; i < m.vel.length; i++) { const p = m.vel[i]; if (snip) { p[0] = (Math.random() - .5) * 1.3; p[1] = Math.random() * 1.2; p[2] = (Math.random() - .5) * 1.3; p[3] = 0; m.pp[i * 3] = (Math.random() - .5) * .3; m.pp[i * 3 + 1] = 1.2 + Math.random() * 2.6; m.pp[i * 3 + 2] = 0; }
          if (p[3] < 3) { p[3] += dt; p[1] -= 3.4 * dt; m.pp[i * 3] += p[0] * dt; m.pp[i * 3 + 1] += p[1] * dt; m.pp[i * 3 + 2] += p[2] * dt; } else m.pp[i * 3 + 1] = 99; }
        m.pg.attributes.position.needsUpdate = true; } } },
  clippers: { bounds: { top: 3.5, floor: -3.9, wide: 4.2, pad: 1.4, drop: 0, lift: 0, motion: 'turn' },
    tick(parts, t) { for (const m of parts) { m.run.position.x = Math.sin(t * 46) * .03; m.turn.position.y = Math.sin(t * .9) * .07; m.turn.position.x = Math.sin(t * 61) * .004; } } },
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
    assemble(build, { mirror, floor = FLOOR }) { const a = build(); scene.add(a.g); const out = { spin: [...a.spin], tick: a.tick, parts: [a] };
      if (mirror) { // a second copy turned upside down under the floor, seen through a dark sheet that thickens with depth
        const swap = new Map(mats.map(m => { const c = m.clone(); c.clippingPlanes = [clipM]; return [m, c]; })); const prev = ctx.mat; ctx.mat = m => m; const b = build(); ctx.mat = prev;
        b.g.traverse(o => { if (o.material && swap.has(o.material)) o.material = swap.get(o.material); }); b.g.scale.y = -1; b.g.position.y = floor * 2; scene.add(b.g); out.spin.push(...b.spin); out.parts.push(b);
        const c = document.createElement('canvas'); c.width = 4; c.height = 128; const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, `rgba(0,0,0,${1 - mirror})`); gr.addColorStop(.3, 'rgba(0,0,0,.9)'); gr.addColorStop(.5, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,1)'); x.fillStyle = gr; x.fillRect(0, 0, 4, 128);
        const sheet = new THREE.Mesh(new THREE.PlaneGeometry(40, 7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, toneMapped: false })); sheet.position.set(0, floor - 3.5, 4); sheet.renderOrder = 5; scene.add(sheet); }
      return out; } };
  const model = MODELS[kind](ctx), beh = BEHAVE[kind], shared = { rest: null };
  const B = Object.assign({ top: CROWN, floor: FLOOR, wide: 4.6, pad: 3.4, drop: .75, lift: 1.6, motion: 'turn', build: true, start: 0, sway: 0, cx: 0, face: 0, env: 1, key: 1.6, drift: .18 }, beh && beh.bounds); scene.environmentIntensity = B.env; key.intensity = B.key;

  let W = 0, H = 0, base = null;
  const track = el.closest('[data-scroll]'), late = track?.querySelector('[data-late]');
  const size = () => { const r = el.getBoundingClientRect(); if (!r.width || !r.height) return; W = r.width; H = r.height; renderer.setSize(W, H, false); cam.aspect = W / H;
    // frame the whole pole with a little air, whatever the shape of the box
    const tall = B.top - B.floor + B.pad, wide = B.wide, half = Math.tan(cam.fov / 2 * Math.PI / 180), dist = Math.max(tall / 2 / half, wide / 2 / (half * cam.aspect));
    const mid = (B.top + B.floor) / 2 - B.drop; cam.position.set(B.cx, mid + B.lift, dist); cam.lookAt(B.cx, mid, 0); cam.updateProjectionMatrix(); base = { cx: B.cx, mid, lift: B.lift, dist }; draw(0); };

  let t = 0, spin = B.start, vel = 0, boost = 0, intro = reduce ? 99 : -1, visible = false, raf = 0, last = 0, drag = null;
  const BASE = .42; // radians a second when left alone
  function draw(dt) {
    ctx.dt = dt;
    if (!reduce) { if (intro < 0) { if (dt && visible) intro = 0; } else intro += dt; t += dt;
      gBoost *= Math.exp(-dt * 1.1); boost += (gBoost - boost) * (1 - Math.exp(-dt * 2.5));
      if (B.motion === 'face') { // comes round to face you, sways a little, and swings back after a spin
        if (!drag && intro >= 0) { const goal = Math.round((spin - B.face) / TAU) * TAU + B.face + Math.sin(t * .5) * B.sway * smooth((intro - 2) / 2); vel += ((goal - spin) * 5.5 - vel * 3.4 + boost * 2.2) * dt; }
        if (intro >= 0) spin += vel * dt; if (drag) vel *= Math.exp(-dt * 2); }
      else { if (!drag) vel += (BASE - vel) * (1 - Math.exp(-dt * .9)); spin += (vel + BASE * boost * 1.6) * dt; } }
    const p = B.build ? smooth(intro / 2) : 1, line = B.top + .3 - (B.top + .3 - B.floor + .1) * p; clip.constant = -line; clipM.constant = B.floor * 2 - line;
    renderer.toneMappingExposure = .5 + .55 * smooth((intro - .2) / 2);
    if (track) { const r = track.getBoundingClientRect(), goal = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight))); shared.p = dt ? (shared.p || 0) + (goal - (shared.p || 0)) * (1 - Math.exp(-dt * 7)) : shared.p || goal;
      renderer.toneMappingExposure *= 1 - .45 * smooth((shared.p - .3) / .4);
      if (late) { const k = smooth((shared.p - .5) / .32); late.style.opacity = k; late.style.transform = `translateY(${(1 - k) * 22}px)`; late.style.visibility = k ? 'visible' : 'hidden'; } }
    if (beh?.view && base) beh.view(cam, base, intro, shared.p || 0);
    for (const o of model.spin) o.rotation.y = spin;
    scene.environmentRotation.y = t * B.drift; // the room lights drift round, so reflections travel across the metal
    model.tick?.(t, boost); beh?.tick(model.parts, t, boost, intro, dt, shared); renderer.render(scene, cam);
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
  return { kind, step: dt => draw(dt), replay: () => { intro = reduce ? 99 : 0; spin = B.start; vel = 0; kick(); } };
}

const poles = [...document.querySelectorAll('[data-pole]')].map(el => create(el, el.dataset.pole));
document.querySelectorAll('[data-replay]').forEach(b => b.addEventListener('click', () => poles.forEach(p => p.replay())));
window.__poles = poles;
