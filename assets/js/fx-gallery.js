/* Lopez Cuts motion: gallery. Plain script, no libraries.
 * 1. Carousel depth: each card turns and shrinks a little as it moves away from the centre.
 * 2. Light pass: one soft highlight crosses a photo when it reaches the centre.
 * 3. Lightbox: the photo grows out of the tapped card and returns to it on close.
 * 4. /portfolio grid: tiles below the fold open with an upward curtain, once.
 * Everything is skipped with prefers-reduced-motion, and nothing is hidden unless this script hid it. */
(() => {
  'use strict';
  const mq = matchMedia('(prefers-reduced-motion: reduce)');
  const lb = document.getElementById('lightbox');
  const EASE = 'cubic-bezier(.2,.7,.2,1)';

  // ---------- 1 + 2: homepage carousel ----------
  const gal = document.getElementById('gallery');
  if (gal) {
    const TURN = 12, SHRINK = 0.08, DEPTH = 1100, STEPS = 32;
    const RAD = Math.PI / 180;
    // How wide a card looks at distance t (0 centre, 1 edge), and the running total of that,
    // so neighbours can be pulled in and the gaps between cards stay even.
    const ease = t => t * t * (3 - 2 * t);
    const look = t => { const e = ease(t); return (1 - SHRINK * e) * Math.cos(TURN * e * RAD); };
    const sum = [0]; for (let i = 1; i <= STEPS; i++) sum[i] = sum[i - 1] + (look((i - 1) / STEPS) + look(i / STEPS)) / 2 / STEPS;
    const edgeLook = look(1);

    let row = null, track = null, cards = [], state = [], count = 1;
    let cw = 0, pitch = 0, tw = 0, lastX = 0, seen = false, litKey = -1, mo = null, io = null;

    const measure = () => {
      cards = [...row.children]; state = cards.map(() => '');
      count = cards.filter(c => !c.hasAttribute('aria-hidden')).length || 1;
      cw = cards[0] ? cards[0].offsetWidth : 0;
      pitch = cw + (parseFloat(getComputedStyle(row).columnGap) || 14);
      tw = track.clientWidth;
    };
    const clear = () => cards.forEach((c, i) => { if (state[i]) { state[i] = ''; c.style.transform = ''; c.style.willChange = ''; } });

    function update() {
      if (!row || !cw) return;
      if (mq.matches) { clear(); return; }
      // site.js moves the strip with translate3d(-x) on the row: read x from that, no layout needed.
      const m = /\((-?[\d.]+)px/.exec(row.style.transform), x = m ? -parseFloat(m[1]) : 0;
      const half = tw / 2, norm = Math.max(pitch, half), reach = half + cw, setW = pitch * count;
      let speed = Math.abs(x - lastX); if (speed > setW / 2) speed = Math.abs(setW - speed); lastX = x;
      let near = -1, nearD = pitch * 0.22;
      for (let i = 0; i < cards.length; i++) {
        const c = i * pitch + cw / 2 - x - half, a = Math.abs(c);
        let s = '';
        if (a < reach) {
          const t = Math.min(1, a / norm), e = ease(t), f = t * STEPS, k = Math.min(STEPS - 1, f | 0);
          const run = sum[k] + (sum[k + 1] - sum[k]) * (f - k);
          const pos = norm * run + (a > norm ? (a - norm) * edgeLook : 0);
          const dx = (c < 0 ? -1 : 1) * (pos - a), r = (c < 0 ? -1 : 1) * TURN * e;
          s = `translate3d(${dx.toFixed(2)}px,0,0) perspective(${DEPTH}px) rotateY(${r.toFixed(2)}deg) scale(${(1 - SHRINK * e).toFixed(4)})`;
          if (a < nearD) { nearD = a; near = i; }
        }
        if (s !== state[i]) {
          const el = cards[i];
          if (!state[i]) el.style.willChange = 'transform'; else if (!s) el.style.willChange = '';
          el.style.transform = s; state[i] = s;
        }
      }
      // Light pass: once per arrival at the centre, and only when the strip is moving calmly.
      if (seen && near >= 0 && near % count !== litKey && speed < 5 && !track.classList.contains('swap')) {
        litKey = near % count;
        const el = cards[near];
        el.classList.add('fxg-lit');
        const fin = e => { if (e.animationName !== 'fxg-sweep') return; el.classList.remove('fxg-lit'); el.removeEventListener('animationend', fin); };
        el.addEventListener('animationend', fin);
      }
    }

    const attach = () => {
      const r = gal.querySelector('.car-track.glide > .car-row');
      if (r === row) return;
      if (mo) mo.disconnect(); if (io) io.disconnect();
      row = r; cards = []; state = [];
      if (!row) return;
      track = row.parentNode; litKey = -1;
      // site.js writes the row's transform every time the strip moves; follow those writes in the same frame.
      mo = new MutationObserver(recs => { if (recs.some(q => q.type === 'childList')) { litKey = -1; measure(); } update(); });
      mo.observe(row, { attributes: true, attributeFilter: ['style'], childList: true });
      if ('IntersectionObserver' in window) {
        io = new IntersectionObserver(es => { if (es[0].isIntersecting) { seen = true; io.disconnect(); update(); } }, { threshold: 0.6 });
        io.observe(track);
      } else seen = true;
      measure(); update();
    };
    new MutationObserver(attach).observe(gal, { childList: true });
    attach();
    let rz = 0;
    addEventListener('resize', () => { if (!rz) rz = requestAnimationFrame(() => { rz = 0; if (row) { measure(); update(); } }); }, { passive: true });
    if (mq.addEventListener) mq.addEventListener('change', update);
  }

  // ---------- 3: photo grows from the tapped card into the lightbox ----------
  const media = lb && lb.querySelector('#lbMedia');
  if (lb && media && media.animate) {
    let from = null, shown = '', closing = false, grow = null;
    const fullImg = () => media.querySelector('img:not(.fxg-ghost)');
    const delta = () => {
      if (!from || !from.isConnected) return null;
      const a = from.getBoundingClientRect(), b = media.getBoundingClientRect();
      if (!a.width || !b.width) return null;
      return `translate3d(${(a.left + a.width / 2 - b.left - b.width / 2).toFixed(1)}px,${(a.top + a.height / 2 - b.top - b.height / 2).toFixed(1)}px,0) scale(${(a.width / b.width).toFixed(4)})`;
    };
    // Runs after the page's own click handler, so the dialog is already open and filled.
    document.addEventListener('click', e => {
      const card = e.target.closest ? e.target.closest('.car-card, .pf-tile') : null;
      if (!card || !lb.open || closing || mq.matches) return;
      from = card;
      lb.classList.remove('fxg-out'); lb.classList.add('fxg-flip'); // swaps the dialog's own entrance for ours
      const start = delta(), full = fullImg();
      shown = full ? full.src : '';
      if (!start) return;
      // Until the full photo is decoded, show the card's own (already loaded) picture so the box is never empty.
      const small = card.querySelector('img');
      if (full && small && small.complete && small.naturalWidth && !(full.complete && full.naturalWidth)) {
        const ghost = small.cloneNode(false);
        ghost.className = 'fxg-ghost'; ghost.alt = ''; ghost.removeAttribute('loading'); ghost.removeAttribute('style');
        media.append(ghost);
        const fade = () => { if (!ghost.isConnected) return; const f = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease', fill: 'forwards' }); f.onfinish = () => ghost.remove(); };
        const ready = () => (full.decode ? full.decode().catch(() => { }) : Promise.resolve()).then(fade);
        if (full.complete) ready(); else full.addEventListener('load', ready, { once: true });
      }
      grow = media.animate([{ transform: start }, { transform: 'none' }], { duration: 380, easing: EASE });
    });

    const reset = () => { lb.classList.remove('fxg-flip', 'fxg-out'); from = null; closing = false; };
    lb.addEventListener('close', () => { const g = media.querySelector('.fxg-ghost'); if (g) g.remove(); reset(); });

    function leave() {
      closing = true;
      if (grow) { grow.cancel(); grow = null; }
      const full = fullImg(), back = full && full.src === shown ? delta() : null;
      lb.classList.add('fxg-out');
      // Same photo as the tapped card: shrink back into it. Otherwise (they stepped to another photo) just fade away.
      const a = back
        ? media.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.6 }, { transform: back, opacity: 0 }], { duration: 320, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' })
        : media.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.96)' }], { duration: 200, easing: 'ease', fill: 'forwards' });
      let ended = false;
      const end = () => { if (ended) return; ended = true; if (lb.open) lb.close(); a.cancel(); reset(); };
      a.onfinish = end; setTimeout(end, 450);
    }
    // Close button, tap outside, Esc: play the way out first, then really close.
    document.addEventListener('click', e => {
      if (!lb.open || !lb.classList.contains('fxg-flip') || mq.matches) return;
      const hit = e.target === lb || (e.target.closest && e.target.closest('#lbClose'));
      if (!hit) return;
      e.stopImmediatePropagation(); e.preventDefault();
      if (!closing) leave();
    }, true);
    lb.addEventListener('cancel', e => {
      if (!lb.classList.contains('fxg-flip') || mq.matches) return;
      e.preventDefault(); if (!closing) leave();
    });
  }

  // ---------- 4: /portfolio grid curtain ----------
  const grid = document.getElementById('pfGrid');
  if (grid && 'IntersectionObserver' in window && !mq.matches) {
    const open = tile => {
      tile.classList.add('fxg-in');
      setTimeout(() => { tile.classList.remove('fxg-pre', 'fxg-in'); tile.style.removeProperty('--fxd'); }, 1500);
    };
    const io = new IntersectionObserver(es => es.forEach(en => {
      if (!en.isIntersecting) return;
      io.unobserve(en.target);
      const tile = en.target.firstElementChild, im = tile && tile.querySelector('img');
      if (!tile) return;
      // Wait (briefly) for the photo so the curtain opens on a picture, not an empty tile.
      if (im && im.decode) {
        let go = () => { go = () => { }; open(tile); };
        im.decode().then(() => go(), () => go());
        setTimeout(() => go(), 1200);
      } else open(tile);
    }), { rootMargin: '0px 0px -6% 0px', threshold: 0.1 });
    const add = items => {
      if (!items.length) return;
      const vh = innerHeight, cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length || 1, all = [...grid.children];
      items.forEach(li => {
        const tile = li.firstElementChild;
        if (!tile || !tile.classList.contains('pf-tile')) return;
        if (li.getBoundingClientRect().top < vh) return; // already on screen (or above): leave it visible
        tile.style.setProperty('--fxd', (all.indexOf(li) % cols) * 80 + 'ms');
        tile.classList.add('fxg-pre');
        io.observe(li);
      });
    };
    new MutationObserver(recs => { const items = []; recs.forEach(r => r.addedNodes.forEach(n => { if (n.nodeType === 1) items.push(n); })); add(items); }).observe(grid, { childList: true });
    add([...grid.children]);
  }
})();
