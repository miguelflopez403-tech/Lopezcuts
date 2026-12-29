// Hologram barber pole in the hero. One canvas draws a full pole (finial, dome, collars,
// glass tube with spiral stripes, tapered base) in the logo gold, with calm motion.
// Signature feature: like a real shop pole, it turns when the chair is open. It reads Miguel's
// real next opening from the booking calendar (site.js sends 'lc:next'): an open slot today or
// tomorrow spins it at full speed; booked up slows it to a crawl.
// Tapping the pole grabs that opening.
// It also reacts: it spins up gently while the page scrolls.
// A band of light crosses the glass and metal every few seconds, and on load the pole lights up
// from the top down before the words fade in one at a time.
(() => {
  const root = document.getElementById('hudGlobe'); if (!root) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const hero = root.closest('.hero'), cv = root.querySelector('canvas'), ctx = cv.getContext('2d');
  root.querySelector('.hglobe')?.remove();
  const RAD = Math.PI / 180, TAU = Math.PI * 2;
  const col = (getComputedStyle(hero).getPropertyValue('--holo').trim() || '232 205 130').split(/\s+/).join(',');
  const C = a => `rgba(${col},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
  const ease = (dt, k) => 1 - Math.exp(-dt * k);
  const WORDS_ALL = ['Taper fades', 'Burst fades', 'Modern mullets', 'Free Touch-Ups'];
  // On phones the pole sits faintly behind the headline, so the drifting words are left out to keep it calm.
  const narrow = matchMedia('(max-width: 900px)');
  let WORDS = narrow.matches ? [] : WORDS_ALL;
  narrow.addEventListener?.('change', e => { WORDS = e.matches ? [] : WORDS_ALL; });
  // live chair status from the booking calendar
  let live = { state: 'wait', top: 'CHECKING THE CHAIR', bot: '' }, gPower = .7, power = .7;
  const onNext = d => {
    if (d.full) { live = { state: 'full', top: 'BOOKED UP', bot: d.note || 'JOIN THE LIST' }; gPower = .25; }
    else if (d.at) {
      const ms = new Date(d.at) - Date.now(), soon = ms < 36 * 36e5;
      live = { state: 'open', top: soon ? 'CHAIR OPEN' : 'NEXT CHAIR', bot: `${d.when} · ${d.time}`.toUpperCase(), soon }; gPower = soon ? 1 : .65;
    }
    root.style.cursor = live.state === 'open' ? 'pointer' : '';
    if (!raf) draw(0);
  };
  addEventListener('lc:next', e => onNext(e.detail || {}));

  // Motion, calm but alive.
  const STRIPE_SPEED = 22;  // degrees per second the stripes turn
  const ORBIT_SPEED = 7;    // degrees per second the words drift
  const SCAN_PERIOD = 8;    // seconds per scan line pass
  const SWEEP_PERIOD = 6.5; // seconds between light sweeps across the glass
  const SWEEP_TIME = 1.8;   // seconds one sweep takes to cross

  let W = 0, H = 0, dpr = Math.min(fine ? 2 : 1.5, devicePixelRatio || 1);
  const size = () => { const c = cv.getBoundingClientRect(); W = c.width; H = c.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); sprites.clear(); draw(0); };

  const GLINTS = Array.from({ length: 16 }, () => ({ y: Math.random(), a: Math.random() * TAU, s: .05 + Math.random() * .07 }));
  let t = 0, spd = 0, stripe = 0, orbit = 0, tilt = .2, gTilt = .2, lean = 0, gLean = 0;
  if (fine) {
    hero.addEventListener('pointermove', e => { const r = hero.getBoundingClientRect(); gTilt = .2 + ((e.clientY - r.top) / r.height - .5) * .08; gLean = ((e.clientX - r.left) / r.width - .5) * 6; });
    hero.addEventListener('pointerleave', () => { gTilt = .2; gLean = 0; });
  }
  // Scrolling spins the pole up; it settles back when the page stops.
  let boost = 0, gBoost = 0, lastSY = scrollY, lastST = 0;
  addEventListener('scroll', () => { const now = performance.now(), v = Math.abs(scrollY - lastSY) / Math.max(16, now - lastST); lastSY = scrollY; lastST = now; gBoost = Math.min(2.5, Math.max(gBoost, v * 1.4)); }, { passive: true });
  // Entrance: -1 until the pole is first on screen (and the opening animation is gone), then seconds since.
  const LIGHT_UP = 1.8, WORD_GAP = .4, WORD_FADE = .7;
  let intro = reduce ? 99 : -1;
  const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x, smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };

  // Geometry helpers. A point on a vertical circle of radius r at height y and angle a:
  // x = cx + r sin(a); y shifts by e*r*cos(a) because we look at the pole slightly from above.
  const ring = (cx, y, r, e, front, a0 = 0, a1 = TAU) => { ctx.beginPath(); ctx.ellipse(cx, y, r, Math.max(.5, r * e), 0, front ? 0 : Math.PI, front ? Math.PI : TAU); };
  // Words and sparkles are drawn once into small off-screen pictures and then stamped each frame,
  // so no blur is computed while the pole is moving.
  const sprites = new Map();
  const wordSprite = (txt, size, hot) => {
    const key = txt + '|' + size.toFixed(1) + '|' + hot; let sp = sprites.get(key); if (sp) return sp;
    const c = document.createElement('canvas'), x = c.getContext('2d'), font = `600 ${size}px Archivo, sans-serif`, ls = size * .22, pad = 22;
    x.font = font; if ('letterSpacing' in x) x.letterSpacing = ls.toFixed(1) + 'px';
    const w = Math.ceil(x.measureText(txt.toUpperCase()).width) + pad * 2, hh = Math.ceil(size * 1.4) + pad * 2;
    c.width = Math.ceil(w * dpr); c.height = Math.ceil(hh * dpr); x.scale(dpr, dpr);
    x.font = font; if ('letterSpacing' in x) x.letterSpacing = ls.toFixed(1) + 'px'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.shadowColor = C(hot ? .8 : .5); x.shadowBlur = (hot ? 14 : 6) * dpr; x.fillStyle = hot ? 'rgb(255,250,240)' : C(1);
    x.fillText(txt.toUpperCase(), w / 2, hh / 2);
    sp = { c, w, h: hh }; sprites.set(key, sp); return sp;
  };
  // heat runs 0 (plain gold) to 1 (bright white); the two versions cross-fade so nothing snaps
  const glowText = (txt, x, y, a, size, heat) => {
    const stamp = (hot, al) => { if (al <= .004) return; const sp = wordSprite(txt, size, hot); ctx.globalAlpha = Math.min(1, al); ctx.drawImage(sp.c, x - sp.w / 2, y - sp.h / 2, sp.w, sp.h); };
    stamp(false, a * (1 - heat)); stamp(true, a * heat); ctx.globalAlpha = 1;
  };
  const spark = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,250,240,1)'); g.addColorStop(.25, 'rgba(255,250,240,.9)'); g.addColorStop(.5, C(.35)); g.addColorStop(1, C(0)); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return c; })();

  function draw(dt) {
    if (!cv.width || !cv.height) return; // hidden while the 3D chair opening is showing
    if (!reduce) {
      if (intro < 0) { if (dt && visible && !document.documentElement.classList.contains('intro-on')) intro = 0; } else intro += dt;
      gBoost *= Math.exp(-dt * 1.1); boost += (gBoost - boost) * ease(dt, 2.5);
      spd += (1 - spd) * ease(dt, .9); t += dt; power += (gPower - power) * ease(dt, .6); stripe += dt * STRIPE_SPEED * spd * (power + boost); orbit += dt * ORBIT_SPEED * spd;
    }
    const k = ease(dt, 1.6); tilt += (gTilt - tilt) * k; lean += (gLean - lean) * k;
    ctx.clearRect(0, 0, W, H);
    const S = Math.min(W, H), cx = W / 2 + lean, e = tilt;
    const lightP = clamp01(intro / LIGHT_UP), lit = lightP * lightP * (3 - 2 * lightP); // 0 dark, 1 fully lit
    const wordA = i => smooth((intro - LIGHT_UP - .1 - i * WORD_GAP) / WORD_FADE);
    const r = S * .085;                       // tube radius
    const tubeTop = H * .5 - S * .25, tubeBot = H * .5 + S * .25, tubeH = tubeBot - tubeTop;
    const breathe = .9 + .1 * Math.sin(t * .5);

    // soft halo behind the pole
    const halo = ctx.createRadialGradient(cx, H / 2, r * .5, cx, H / 2, S * .42);
    halo.addColorStop(0, C(.10 * breathe)); halo.addColorStop(1, C(0));
    ctx.globalAlpha = lit; ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;

    const fy = tubeBot + S * .17; // where the light under the pole fades out
    const ch = S * .028, cr = r * 1.22, domeH = S * .075, neckY = tubeTop - ch - domeH, ballR = r * .46, stemH = S * .026, ballY = neckY - stemH - ballR * .9, spireTop = ballY - ballR * 1.62;
    const skY = tubeBot + ch, skH = S * .06, footY = skY + skH + r * .44;

    // slow light rays from the finial, brighter when the chair is open
    ctx.save(); ctx.translate(cx, ballY); ctx.rotate(t * .12);
    const rays = ctx.createRadialGradient(0, 0, ballR, 0, 0, S * .25); rays.addColorStop(0, C(.11 * power * lit)); rays.addColorStop(1, C(0));
    ctx.fillStyle = rays; ctx.beginPath();
    for (let i = 0; i < 7; i++) { const a = i * TAU / 7, w = .07 + .03 * Math.sin(t * .7 + i * 1.7); ctx.moveTo(0, 0); ctx.arc(0, 0, S * .25, a - w, a + w); ctx.closePath(); }
    ctx.fill(); ctx.restore();

    // soft pool of light on the floor (no ring)
    const pool = ctx.createRadialGradient(cx, footY + S * .012, 0, cx, footY + S * .012, r * 3.4);
    pool.addColorStop(0, C(.2 * breathe * lit)); pool.addColorStop(1, C(0));
    ctx.save(); ctx.translate(0, footY + S * .012); ctx.scale(1, .22); ctx.translate(0, -(footY + S * .012)); ctx.fillStyle = pool; ctx.fillRect(cx - r * 3.4, footY + S * .012 - r * 3.4, r * 6.8, r * 6.8); ctx.restore();


    // words behind the pole
    const orbitY = H * .5, orbitR = r * 3.4, items = WORDS.map((w, i) => { const a = (orbit + i * 360 / WORDS.length) * RAD; return { w, x: cx + Math.sin(a) * orbitR, y: orbitY + Math.cos(a) * orbitR * e * 1.6 + (i % 2 ? -1 : 1) * S * .12, z: Math.cos(a) }; });
    const best = items.reduce((b, it) => (it.z > b.z ? it : b), items[0] || { z: -9 });
    const fs = Math.max(11, S * .03);
    items.forEach((it, i) => { it.f = wordA(i); });
    items.filter(it => it.z < 0 && it.f > 0).forEach(it => glowText(it.w, it.x, it.y, (.08 + .2 * (1 + it.z)) * it.f, fs, 0));

    // ---------- tube: back wall, stripes, glass ----------
    const N = fine ? 96 : 64, bands = 3, bandW = 46, turns = 2.4;
    // inner back wall
    ctx.fillStyle = C(.04); ctx.fillRect(cx - r, tubeTop, r * 2, tubeH);
    // stripes as shaded quads, back faces first then front faces
    const NB = 8, buckets = [Array.from({ length: NB }, () => []), Array.from({ length: NB }, () => [])];
    for (let i = 0; i < N; i++) {
      const y0 = tubeTop + tubeH * i / N, y1 = tubeTop + tubeH * (i + 1) / N;
      for (let b = 0; b < bands; b++) {
        const base = b * 360 / bands - stripe + (i / N) * turns * 360;
        for (let s = 0; s < 3; s++) {
          const a0 = (base + s * bandW / 3) * RAD, a1 = (base + (s + 1) * bandW / 3) * RAD, da = (turns * 360 / N) * RAD;
          const z = Math.cos((a0 + a1) / 2 + da / 2), front = z > 0 ? 1 : 0;
          const lit = front ? Math.pow(z, .7) : -z;
          buckets[front][Math.min(NB - 1, Math.floor(lit * NB))].push([
            cx + Math.sin(a0) * r, y0 + Math.cos(a0) * r * e, cx + Math.sin(a1) * r, y0 + Math.cos(a1) * r * e,
            cx + Math.sin(a1 + da) * r, y1 + Math.cos(a1 + da) * r * e, cx + Math.sin(a0 + da) * r, y1 + Math.cos(a0 + da) * r * e]);
        }
      }
    }
    const rgb = col.split(',').map(Number), solid = l => `rgb(${rgb.map(v => Math.round(5 + (v - 5) * l)).join(',')})`; // opaque, so slices never double up
    const fillBuckets = (list, lo, hi) => list.forEach((qs, bi) => { if (!qs.length) return; ctx.fillStyle = solid(lo + (hi - lo) * (bi / (NB - 1))); ctx.beginPath();
      for (const q of qs) { ctx.moveTo(q[0], q[1]); ctx.lineTo(q[2], q[3]); ctx.lineTo(q[4], q[5]); ctx.lineTo(q[6], q[7]); ctx.closePath(); } ctx.fill(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = .7; ctx.stroke(); }); // the stroke hides hairline seams between slices
    ctx.save(); ctx.beginPath(); ctx.rect(cx - r - 1, tubeTop, r * 2 + 2, tubeH); ctx.clip();
    fillBuckets(buckets[0], .05, .16);
    fillBuckets(buckets[1], .3, .95 * breathe);
    ctx.restore();
    // glass: side edges, cross-section rings, a highlight streak
    ctx.lineWidth = 1.2; ctx.strokeStyle = C(.55);
    ctx.beginPath(); ctx.moveTo(cx - r, tubeTop); ctx.lineTo(cx - r, tubeBot); ctx.moveTo(cx + r, tubeTop); ctx.lineTo(cx + r, tubeBot); ctx.stroke();
    ctx.lineWidth = .8; ctx.strokeStyle = C(.12); for (let i = 1; i < 6; i++) { ring(cx, tubeTop + tubeH * i / 6, r, e, true); ctx.stroke(); }
    // the glass curves away at the sides, so the stripes darken toward the edges
    const shade = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
    shade.addColorStop(0, 'rgba(0,0,0,.55)'); shade.addColorStop(.2, 'rgba(0,0,0,0)'); shade.addColorStop(.74, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,.6)');
    ctx.fillStyle = shade; ctx.fillRect(cx - r, tubeTop, r * 2, tubeH);
    // fixed reflections: one crisp streak, one faint, and a soft wide sheen
    const gl = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
    gl.addColorStop(0, 'rgba(255,250,240,0)'); gl.addColorStop(.1, 'rgba(255,250,240,.05)'); gl.addColorStop(.19, 'rgba(255,250,240,.1)'); gl.addColorStop(.215, 'rgba(255,250,240,.34)'); gl.addColorStop(.25, 'rgba(255,250,240,.1)'); gl.addColorStop(.36, 'rgba(255,250,240,0)');
    gl.addColorStop(.8, 'rgba(255,250,240,0)'); gl.addColorStop(.87, 'rgba(255,250,240,.12)'); gl.addColorStop(.9, 'rgba(255,250,240,0)'); gl.addColorStop(1, 'rgba(255,250,240,0)');
    ctx.fillStyle = gl; ctx.fillRect(cx - r, tubeTop, r * 2, tubeH);
    // glints rising inside the glass
    ctx.save(); ctx.beginPath(); ctx.rect(cx - r, tubeTop, r * 2, tubeH); ctx.clip();
    for (const g of GLINTS) { g.y -= dt * g.s * (.4 + .6 * power + boost * .5); if (g.y < 0) { g.y = 1; g.a = Math.random() * TAU; } const z = Math.cos(g.a + t * .3); if (z < .1) continue;
      const gx = cx + Math.sin(g.a + t * .3) * r * .78, gy = tubeTop + g.y * tubeH, gr = S * .011 * z * (.6 + .4 * Math.sin(g.y * Math.PI));
      ctx.globalAlpha = Math.min(1, (z - .1) * 3) * Math.min(1, g.y * 12, (1 - g.y) * 12); ctx.drawImage(spark, gx - gr, gy - gr, gr * 2, gr * 2); }
    ctx.restore();

    // ---------- collars, dome, finials, base ----------
    const collar = (y, h, rr) => { // a metal band: back rim, body, front rim
      const g = ctx.createLinearGradient(cx - rr, 0, cx + rr, 0); g.addColorStop(0, C(.18)); g.addColorStop(.35, C(.65)); g.addColorStop(.55, C(.35)); g.addColorStop(1, C(.15));
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, y + h, rr, rr * e, 0, 0, Math.PI); ctx.lineTo(cx - rr, y); ctx.ellipse(cx, y, rr, rr * e, 0, Math.PI, 0, true); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = C(.75); ctx.lineWidth = 1; ring(cx, y, rr, e, true); ctx.stroke(); ring(cx, y, rr, e, false); ctx.stroke(); ring(cx, y + h, rr, e, true); ctx.stroke();
    };
    // top: collar, dome, neck, finial ball
    collar(tubeTop - ch, ch, cr);
    const dg = ctx.createLinearGradient(cx - cr, 0, cx + cr, 0);
    dg.addColorStop(0, C(.08)); dg.addColorStop(.35, C(.45)); dg.addColorStop(.6, C(.2)); dg.addColorStop(1, C(.06));
    ctx.fillStyle = dg; ctx.beginPath(); ctx.moveTo(cx - cr, tubeTop - ch); ctx.bezierCurveTo(cx - cr, tubeTop - ch - domeH * .9, cx - cr * .35, tubeTop - ch - domeH, cx, tubeTop - ch - domeH); ctx.bezierCurveTo(cx + cr * .35, tubeTop - ch - domeH, cx + cr, tubeTop - ch - domeH * .9, cx + cr, tubeTop - ch); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = C(.6); ctx.lineWidth = 1; ctx.stroke();
    // finial: a flared foot and turned stem, an engraved globe that turns with the stripes, held in a cup, with a spire on top
    const R = ballR, by = ballY, sw = r * .1, cupY = by + R * .9;
    const metal = hw => { const g = ctx.createLinearGradient(cx - hw, 0, cx + hw, 0); g.addColorStop(0, solid(.22)); g.addColorStop(.32, solid(.95)); g.addColorStop(.5, solid(.55)); g.addColorStop(.8, solid(.3)); g.addColorStop(1, solid(.16)); return g; };
    const glowB = ctx.createRadialGradient(cx, by, R * .6, cx, by, R * 2.8); glowB.addColorStop(0, C(.2 * breathe)); glowB.addColorStop(1, C(0));
    ctx.fillStyle = glowB; ctx.fillRect(cx - R * 2.8, by - R * 2.8, R * 5.6, R * 5.6);
    ctx.fillStyle = metal(r * .36); ctx.beginPath(); ctx.ellipse(cx, neckY + 1, r * .36, Math.max(1.5, r * .36 * e), 0, 0, TAU); ctx.fill(); ctx.strokeStyle = C(.7); ctx.lineWidth = .8; ctx.stroke();
    ctx.fillStyle = metal(sw * 1.7); ctx.beginPath(); ctx.moveTo(cx - sw * 1.7, neckY); ctx.quadraticCurveTo(cx - sw * .5, neckY - stemH * .5, cx - sw * 1.2, cupY); ctx.lineTo(cx + sw * 1.2, cupY); ctx.quadraticCurveTo(cx + sw * .5, neckY - stemH * .5, cx + sw * 1.7, neckY); ctx.closePath(); ctx.fill();
    ctx.fillStyle = metal(sw * 1.6); ctx.beginPath(); ctx.ellipse(cx, neckY - stemH * .46, sw * 1.6, sw * .75, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = C(.55); ctx.lineWidth = .6; ctx.stroke();
    // globe body: lit from the upper left, with a little light bouncing back along the lower rim
    const bg = ctx.createRadialGradient(cx - R * .38, by - R * .44, R * .04, cx, by, R * 1.04);
    bg.addColorStop(0, 'rgb(255,250,240)'); bg.addColorStop(.16, solid(1)); bg.addColorStop(.58, solid(.6)); bg.addColorStop(.86, solid(.24)); bg.addColorStop(1, solid(.44));
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, by, R, 0, TAU); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, by, R, 0, TAU); ctx.clip();
    // engraved lines running pole to pole; they travel round as the pole turns
    ctx.lineWidth = Math.max(.7, R * .035);
    for (let i = 0; i < 8; i++) { const lo = i * TAU / 8 + stripe * RAD * .5, z = Math.cos(lo), sx = Math.sin(lo); if (z <= .02) continue;
      ctx.strokeStyle = `rgba(48,34,10,${(.5 * z).toFixed(3)})`; ctx.beginPath(); ctx.ellipse(cx, by, Math.max(.3, R * Math.abs(sx)), R, 0, -Math.PI / 2, Math.PI / 2, sx < 0); ctx.stroke();
      ctx.strokeStyle = `rgba(255,246,214,${(.22 * z).toFixed(3)})`; ctx.beginPath(); ctx.ellipse(cx + R * .03, by, Math.max(.3, R * Math.abs(sx)), R, 0, -Math.PI / 2, Math.PI / 2, sx < 0); ctx.stroke(); }
    // a raised band round the middle
    const be = Math.max(.12, e * .9);
    ctx.strokeStyle = metal(R); ctx.lineWidth = R * .16; ctx.beginPath(); ctx.ellipse(cx, by, R, R * be, 0, 0, Math.PI); ctx.stroke();
    ctx.strokeStyle = 'rgba(48,34,10,.55)'; ctx.lineWidth = .8; ctx.beginPath(); ctx.ellipse(cx, by - R * .08, R, R * be, 0, 0, Math.PI); ctx.stroke(); ctx.beginPath(); ctx.ellipse(cx, by + R * .08, R, R * be, 0, 0, Math.PI); ctx.stroke();
    // highlights: one soft, one crisp, one faint bounce
    const h1 = ctx.createRadialGradient(cx - R * .36, by - R * .46, 0, cx - R * .36, by - R * .46, R * .42); h1.addColorStop(0, 'rgba(255,252,244,.95)'); h1.addColorStop(.3, 'rgba(255,250,240,.4)'); h1.addColorStop(1, 'rgba(255,250,240,0)');
    ctx.fillStyle = h1; ctx.fillRect(cx - R, by - R, R * 2, R * 2);
    ctx.fillStyle = 'rgba(255,250,240,.22)'; ctx.beginPath(); ctx.ellipse(cx + R * .42, by + R * .5, R * .2, R * .09, -.6, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = C(.8); ctx.lineWidth = .8; ctx.beginPath(); ctx.arc(cx, by, R, 0, TAU); ctx.stroke();
    // cup holding the globe
    ctx.fillStyle = metal(R * .66); ctx.beginPath(); ctx.moveTo(cx - sw * 1.2, cupY + 1); ctx.quadraticCurveTo(cx - R * .62, cupY - R * .02, cx - R * .66, by + R * .56); ctx.ellipse(cx, by + R * .56, R * .66, R * .66 * be * .8, 0, Math.PI, 0, true); ctx.quadraticCurveTo(cx + R * .62, cupY - R * .02, cx + sw * 1.2, cupY + 1); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = C(.75); ctx.lineWidth = .8; ctx.beginPath(); ctx.ellipse(cx, by + R * .56, R * .66, R * .66 * be * .8, 0, 0, Math.PI); ctx.stroke();
    // spire: a bead and a point
    ctx.fillStyle = metal(R * .2); ctx.beginPath(); ctx.moveTo(cx - R * .1, by - R * 1.12); ctx.quadraticCurveTo(cx - R * .03, by - R * 1.3, cx, spireTop); ctx.quadraticCurveTo(cx + R * .03, by - R * 1.3, cx + R * .1, by - R * 1.12); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx, by - R * 1.08, R * .2, R * .13, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = C(.6); ctx.lineWidth = .6; ctx.stroke();
    // bottom: collar, tapered skirt, small ball
    collar(tubeBot, ch, cr);
    const sg = ctx.createLinearGradient(cx - cr, 0, cx + cr, 0);
    sg.addColorStop(0, C(.06)); sg.addColorStop(.35, C(.4)); sg.addColorStop(.6, C(.18)); sg.addColorStop(1, C(.05));
    ctx.fillStyle = sg; ctx.beginPath(); ctx.moveTo(cx - cr, skY); ctx.bezierCurveTo(cx - cr, skY + skH * .6, cx - r * .3, skY + skH * .8, cx - r * .14, skY + skH); ctx.lineTo(cx + r * .14, skY + skH); ctx.bezierCurveTo(cx + r * .3, skY + skH * .8, cx + cr, skY + skH * .6, cx + cr, skY); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = C(.55); ctx.stroke();
    { const yb = skY + skH + r * .22, rb = r * .22, g = ctx.createRadialGradient(cx - rb * .38, yb - rb * .44, rb * .05, cx, yb, rb * 1.04);
      g.addColorStop(0, 'rgb(255,250,240)'); g.addColorStop(.2, solid(1)); g.addColorStop(.6, solid(.58)); g.addColorStop(.88, solid(.24)); g.addColorStop(1, solid(.42));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, yb, rb, 0, TAU); ctx.fill(); ctx.strokeStyle = C(.7); ctx.lineWidth = .7; ctx.stroke(); }
    // soft light fading below the pole
    const beam = ctx.createLinearGradient(0, skY + skH, 0, fy); beam.addColorStop(0, C(.18)); beam.addColorStop(1, C(0));
    ctx.fillStyle = beam; ctx.beginPath(); ctx.moveTo(cx - r * .3, skY + skH + r * .4); ctx.lineTo(cx + r * .3, skY + skH + r * .4); ctx.lineTo(cx + r * 2.6, fy); ctx.lineTo(cx - r * 2.6, fy); ctx.closePath(); ctx.fill();

    // a slanted band of light crosses the pole every few seconds: soft on the glass, brighter on the metal
    const swp = (t % SWEEP_PERIOD) / SWEEP_TIME;
    if (swp < 1 && lit > .99) {
      const top = spireTop, bw = r * .42, sx = cx - cr - bw * 2 + swp * (cr * 2 + bw * 4), sa = Math.sin(swp * Math.PI), mid = (top + footY) / 2;
      const band = a => { const g = ctx.createLinearGradient(sx - bw, 0, sx + bw, 0); g.addColorStop(0, 'rgba(255,250,240,0)'); g.addColorStop(.5, `rgba(255,250,240,${(a * sa).toFixed(3)})`); g.addColorStop(1, 'rgba(255,250,240,0)'); return g; };
      ctx.save(); ctx.beginPath(); ctx.rect(cx - r, tubeTop, r * 2, tubeH); ctx.clip(); ctx.transform(1, 0, -.3, 1, .3 * mid, 0);
      ctx.fillStyle = band(.26); ctx.fillRect(sx - bw, top, bw * 2, footY - top); ctx.restore();
      ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.beginPath(); ctx.rect(cx - cr - 1, top, cr * 2 + 2, footY - top); ctx.rect(cx - r, tubeTop, r * 2, tubeH); ctx.clip('evenodd'); ctx.transform(1, 0, -.3, 1, .3 * mid, 0);
      ctx.fillStyle = band(.5); ctx.fillRect(sx - bw, top, bw * 2, footY - top); ctx.restore();
    }

    // entrance: everything below the light line stays dim until the line passes
    if (lit < 1) {
      const top = spireTop - S * .01, bot = fy, ly = top + (bot - top) * lit, edge = S * .07;
      ctx.save(); ctx.globalCompositeOperation = 'destination-out';
      const m = ctx.createLinearGradient(0, ly - edge, 0, ly); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(1, 'rgba(0,0,0,.9)');
      ctx.fillStyle = m; ctx.fillRect(cx - S * .32, ly - edge, S * .64, bot - ly + edge + S * .05); ctx.restore();
      if (lit > 0) { const la = Math.sin(lit * Math.PI), ll = ctx.createLinearGradient(cx - cr * 1.5, 0, cx + cr * 1.5, 0); ll.addColorStop(0, C(0)); ll.addColorStop(.5, `rgba(255,250,240,${la.toFixed(3)})`); ll.addColorStop(1, C(0));
        ctx.strokeStyle = ll; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(cx - cr * 1.5, ly); ctx.lineTo(cx + cr * 1.5, ly); ctx.stroke(); }
    }

    // slow scan line over the tube
    const sp = (t / SCAN_PERIOD) % 1, sy = tubeTop + sp * tubeH, sa = .5 * Math.pow(Math.sin(sp * Math.PI), 2);
    const sl = ctx.createLinearGradient(cx - r * 1.6, 0, cx + r * 1.6, 0); sl.addColorStop(0, C(0)); sl.addColorStop(.5, C(sa)); sl.addColorStop(1, C(0));
    ctx.strokeStyle = sl; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(cx - r * 1.6, sy); ctx.lineTo(cx + r * 1.6, sy); ctx.stroke();

    // mirror reflection on a polished floor: clear right under the foot, fading out below
    const srcTop = spireTop, srcH = footY - srcTop, refH = srcH * .46, ry = footY + 1;
    const hw = cr * 1.3, rx = Math.max(0, cx - hw);
    ctx.save(); ctx.globalAlpha = .36; ctx.translate(0, ry); ctx.scale(1, -1);
    ctx.drawImage(cv, rx * dpr, srcTop * dpr, hw * 2 * dpr, srcH * dpr, rx, -refH, hw * 2, refH); ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'destination-out'; const fadeR = ctx.createLinearGradient(0, ry, 0, ry + refH);
    fadeR.addColorStop(0, 'rgba(0,0,0,0)'); fadeR.addColorStop(.25, 'rgba(0,0,0,.45)'); fadeR.addColorStop(1, 'rgba(0,0,0,1)'); ctx.fillStyle = fadeR; ctx.fillRect(rx - 2, ry, hw * 2 + 4, refH + 2); ctx.restore();

    // words in front of the pole
    items.filter(it => it.z >= 0 && it.f > 0).sort((a, b) => a.z - b.z).forEach(it => glowText(it.w, it.x, it.y, (.3 + .7 * it.z) * it.f, fs, it === best ? smooth((it.z - .7) / .25) * it.f : 0));

  }

  // Phones draw the pole at 30 frames a second (it turns slowly, so it looks the same) to keep scrolling and taps smooth.
  const MIN_FRAME = fine ? 0 : 30;
  let visible = true, last = 0, raf = 0;
  const loop = now => { raf = 0; if (last && now - last < MIN_FRAME) { raf = requestAnimationFrame(loop); return; } const dt = Math.min(.05, (now - (last || now)) / 1000); last = now; draw(dt); if (live_()) raf = requestAnimationFrame(loop); else last = 0; };
  const live_ = () => visible && !document.hidden && !reduce && !document.querySelector('dialog[open]'); // rests while a booking sheet or photo is open on top of it
  const kick = () => { if (!raf && live_()) raf = requestAnimationFrame(loop); };
  root.addEventListener('click', () => { if (live.state === 'open') document.getElementById('nextBtn')?.click(); });
  size(); if (window.LC_NEXT) onNext(window.LC_NEXT); addEventListener('resize', size); document.fonts?.ready.then(size);
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { visible = es[0].isIntersecting; kick(); }).observe(root);
  document.addEventListener('visibilitychange', kick); document.addEventListener('close', kick, true);
  kick();
})();
