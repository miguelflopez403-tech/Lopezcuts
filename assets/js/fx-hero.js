/* Lopez Cuts motion: hero. Plain script, no libraries.
   1. "Next opening" card start-up (brackets draw, one scan line, the time rolls in), once.
   2. Hero facts: stars tick in, quick-facts rule and dividers draw in.
   3. A CSS 3D coin of the logo mark in the gold call-to-action band that turns with scroll.
   Styles live in assets/css/fx-hero.css. Nothing here hides content without also revealing it. */
(() => {
  'use strict';
  const doc = document, root = doc.documentElement;
  const $ = (s, r) => (r || doc).querySelector(s);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (tag, cls) => { const e = doc.createElement(tag); if (cls) e.className = cls; return e; };
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const introOn = () => root.classList.contains('intro-on');
  // run fn now, or as soon as the logo intro (intro.js sets html.intro-on) has gone
  const afterIntro = fn => {
    if (!introOn()) return fn(false);
    let done = false; const go = () => { if (done) return; done = true; mo.disconnect(); fn(true); };
    const mo = new MutationObserver(() => { if (!introOn()) go(); });
    mo.observe(root, { attributes: true, attributeFilter: ['class'] }); setTimeout(go, 9000);
  };
  const safe = fn => { try { fn(); } catch (e) { /* an effect failing must never break the page */ } };

  // ---------------- 1. Next opening card ----------------
  let t0 = 0, base = 0; // when the start-up began, and its lead-in (ms)
  safe(() => {
    const nx = $('.nx'), when = $('#nextWhen'), sub = $('#nextSub');
    if (!nx || !when) return;
    const NS = 'http://www.w3.org/2000/svg';
    const frame = el('span', 'fxh-frame'); frame.setAttribute('aria-hidden', 'true');
    ['tl', 'tr', 'br', 'bl'].forEach(c => {
      const s = doc.createElementNS(NS, 'svg'); s.setAttribute('class', 'fxh-c ' + c); s.setAttribute('viewBox', '0 0 28 28');
      const p = doc.createElementNS(NS, 'path'); p.setAttribute('d', 'M.75 28V16A15.25 15.25 0 0 1 16 .75H28'); p.setAttribute('pathLength', '1');
      s.append(p); frame.append(s);
    });
    let box = null;
    if (!reduce) { box = el('span', 'fxh-scanbox'); box.append(el('span', 'fxh-scan')); frame.append(box); }
    nx.append(frame); nx.classList.add('fxh');
    if (reduce) return;

    let rolled = false;
    const ready = () => !$('.shimmer', when) && when.textContent.trim() !== '';
    const mo = new MutationObserver(() => roll());
    function roll() {
      if (rolled || !t0 || !ready()) return;
      rolled = true; mo.disconnect();
      const d = Math.max(0, Math.round(t0 + base + 470 - performance.now())), cls = when.children.length ? 'fxh-roll' : 'fxh-roll-self';
      when.style.setProperty('--fxh-d', d + 'ms'); when.classList.add(cls);
      if (sub) { sub.style.setProperty('--fxh-d', d + 'ms'); sub.classList.add('fxh-fade'); }
      setTimeout(() => { when.classList.remove(cls); when.style.removeProperty('--fxh-d'); if (sub) { sub.classList.remove('fxh-fade'); sub.style.removeProperty('--fxh-d'); } }, d + 1100);
    }
    mo.observe(when, { childList: true });
    afterIntro(hadIntro => {
      t0 = performance.now(); base = hadIntro ? 260 : 420; // let the card finish most of its own rise first
      nx.style.setProperty('--fxh-b', base + 'ms'); nx.classList.add('fxh-run');
      roll();
      setTimeout(() => { if (box) box.remove(); nx.classList.remove('fxh-run'); nx.style.removeProperty('--fxh-b'); }, base + 1600);
    });
  });

  // ---------------- 2. Hero facts ----------------
  safe(() => {
    if (reduce || !('IntersectionObserver' in window)) return;
    const seen = (node, fn) => { const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); afterIntro(() => fn()); } }, { threshold: .6 }); io.observe(node); };
    // wait for the card's start-up if this is on screen at load
    const lag = () => t0 ? Math.max(0, Math.round(t0 + base + 900 - performance.now())) : 0;
    const stars = $('.hero .trust .stars');
    if (stars && stars.textContent === '★★★★★') {
      stars.textContent = ''; stars.classList.add('fxh-stars');
      for (let i = 0; i < 5; i++) { const s = el('i'); s.textContent = '★'; s.style.setProperty('--i', i); stars.append(s); }
      seen(stars, () => { const d = lag(); setTimeout(() => stars.classList.add('fxh-go'), d); setTimeout(() => stars.classList.remove('fxh-go'), d + 1400); });
    }
    const stats = $('.hero-stats');
    if (stats && stats.offsetParent) {
      [...stats.children].forEach((li, i) => li.style.setProperty('--i', i)); stats.classList.add('fxh-stats');
      seen(stats, () => { const d = lag(); setTimeout(() => stats.classList.add('fxh-go'), d); setTimeout(() => stats.classList.remove('fxh-go'), d + 2600); });
    }
  });

  // ---------------- 3. Logo coin ----------------
  safe(() => {
    const row = $('.gold-band .cta-row'), h2 = row && $('h2', row), act = row && $('.cta-act', row);
    if (!row || !h2 || !CSS.supports('transform-style', 'preserve-3d')) return;
    const N = 40, coin = el('div', 'fxh-coin'), spin = el('div', 'fxh-spin'), shadow = el('div', 'fxh-shadow');
    coin.setAttribute('aria-hidden', 'true');
    const face = back => {
      const f = el('div', 'fxh-face' + (back ? ' back' : '')), im = new Image();
      im.className = 'fxh-mark'; im.alt = ''; im.decoding = 'async'; im.src = 'assets/img/logo-mark.png?v=crest2';
      const lite = el('span', 'fxh-lite'), shade = el('span', 'fxh-shade'); f.append(im, lite, shade); f.lite = lite; f.shade = shade; return f;
    };
    const front = face(false), rear = face(true);
    spin.append(el('div', 'fxh-core'));
    // edge slices, lit from above (stays true while the coin turns on its upright axis), with fine reeding
    const mix = (a, b, t) => Math.round(a + (b - a) * t);
    for (let i = 0; i < N; i++) {
      const th = i * 360 / N, up = (Math.cos(th * Math.PI / 180) + 1) / 2, k = up * up * (3 - 2 * up);
      const hi = `rgb(${mix(122, 250, k)},${mix(84, 236, k)},${mix(26, 184, k)})`, lo = `rgb(${mix(78, 206, k)},${mix(52, 166, k)},${mix(12, 84, k)})`;
      const s = el('i', 'fxh-rim');
      s.style.background = `repeating-linear-gradient(90deg, rgb(30 18 2 / 34%) 0 1px, transparent 1px 2.5px), linear-gradient(180deg, ${lo}, ${hi} 34%, ${hi} 66%, ${lo})`;
      s.style.transform = `rotateZ(${th.toFixed(2)}deg) translateY(calc(var(--s) * -.5)) rotateX(90deg)`;
      spin.append(s);
    }
    spin.append(front, rear); coin.append(shadow, spin);

    // place it in the free space beside the headline; if there is not enough, leave it out
    let shown = false, lastW = -1;
    const place = () => {
      const w = root.clientWidth; if (w === lastW) return; lastW = w;
      const rr = row.getBoundingClientRect(), cs = getComputedStyle(row), rg = doc.createRange(); rg.selectNodeContents(h2);
      let textR = 0; for (const q of rg.getClientRects()) if (q.width > 1) textR = Math.max(textR, q.right - rr.left);
      const inner = row.clientWidth - parseFloat(cs.paddingRight), beside = act && act.offsetTop < h2.offsetTop + h2.offsetHeight - 4;
      let size, left, top = null;
      if (beside) { // one row (wide screens): between headline and button if it fits, else as a seal on the band's top edge
        const free = act.offsetLeft - textR; size = Math.min(124, free - 72); left = textR + (free - size) / 2;
        if (size < 84) { size = 112; left = inner - size - 6; top = -parseFloat(getComputedStyle(row.parentNode).paddingTop) - size / 2; }
      } else { const free = inner - textR; size = Math.min(96, free - 12); left = inner - size; if (size < 60) size = 0; }
      shown = size > 0; coin.style.display = shown ? '' : 'none'; if (!shown) return;
      size = Math.round(size); coin.style.setProperty('--s', size + 'px');
      coin.style.left = Math.round(left) + 'px'; coin.style.top = Math.round(top === null ? h2.offsetTop + h2.offsetHeight / 2 - size / 2 : top) + 'px';
    };
    row.classList.add('fxh-host'); row.append(coin); place();
    const ready = doc.fonts && doc.fonts.ready; if (ready) ready.then(() => { lastW = -1; place(); turn(); });

    // turn with scroll: facing forward when the coin is at mid-screen, edge-on on the way in and out
    let queued = false, near = false;
    function turn() {
      queued = false; if (!shown || reduce) return;
      const r = coin.getBoundingClientRect(), vh = innerHeight, span = vh / 2 + r.height / 2, mid = r.top + r.height / 2 - vh / 2, p = clamp(mid / span, -1, 1);
      // where the page ends before the coin can leave the top (short footers), finish the half-turn at the last scroll position instead
      const end = clamp((mid + scrollY - (root.scrollHeight - vh)) / span, -1, -.1), lim = p < 0 && end > -.95 ? (end < -.3 ? -end : 9) : 1;
      const m = clamp((Math.abs(p) / lim - .1) / .9, 0, 1), a = Math.sign(p) * 180 * m * m * (3 - 2 * m), rad = a * Math.PI / 180, c = Math.cos(rad), s = Math.sin(rad);
      spin.style.transform = `rotateX(${(-7 * m).toFixed(2)}deg) rotateY(${a.toFixed(2)}deg)`;
      const f = c >= 0 ? front : rear, sx = (c >= 0 ? s : -s) * 34;
      f.lite.style.transform = `translateX(${sx.toFixed(2)}%)`; f.shade.style.opacity = (.42 * (1 - Math.abs(c))).toFixed(3);
      shadow.style.transform = `translate(5%, 9%) scale(${(.1 + .96 * Math.abs(c)).toFixed(3)}, 1.06)`;
    }
    const ask = () => { if (near && !queued) { queued = true; requestAnimationFrame(turn); } };
    if (reduce) return;
    if ('IntersectionObserver' in window) new IntersectionObserver(es => { near = es[es.length - 1].isIntersecting; ask(); }, { rootMargin: '25% 0px' }).observe(coin);
    else near = true;
    addEventListener('scroll', ask, { passive: true });
    addEventListener('resize', () => { place(); ask(); }, { passive: true });
    turn();
  });
})();
