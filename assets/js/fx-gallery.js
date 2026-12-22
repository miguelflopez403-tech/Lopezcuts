/* Lopez Cuts motion: gallery. Plain script, no libraries.
 * 1. Carousel stage: cards shrink and dim away from the centre (a slight turn on phones only), a ghost word of the
 *    active category drifts behind them, gold brackets lock onto the centre photo, a position line shows where you
 *    are in the set, a gold pill slides between the chips, and the header shows the real photo and style counts.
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
    const DEPTH = 1100, STEPS = 32, RAD = Math.PI / 180, DIM = 0.62, DRIFT = 0.12;
    const ease = t => t * t * (3 - 2 * t);
    const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };
    const pad = n => (n < 10 ? '0' : '') + n;
    const CORNER = '<svg class="fxg-c {c}" viewBox="0 0 30 30" aria-hidden="true"><path pathLength="1" d="M.75 30V20A19.25 19.25 0 0 1 20 .75h10"/></svg>';

    let TURN = 0, SHRINK = 0.1, sum = [0], edgeLook = 1;
    // How wide a card looks at distance t (0 centre, 1 edge), and the running total of that,
    // so neighbours can be pulled in and the gaps between cards stay even.
    const look = t => { const e = ease(t); return (1 - SHRINK * e) * Math.cos(TURN * e * RAD); };
    const table = () => { sum = [0]; for (let i = 1; i <= STEPS; i++) sum[i] = sum[i - 1] + (look((i - 1) / STEPS) + look(i / STEPS)) / 2 / STEPS; edgeLook = look(1); };

    let row = null, track = null, car = null, chips = null, cards = [], shades = [], state = [], dim = [], count = 1;
    let cw = 0, pitch = 0, tw = 0, lastX = null, seen = false, litKey = -1, mo = null, io = null, mo2 = null, mo3 = null;
    let word = null, wordIn = null, unitW = 0, par = 0, label = '', wordW = 0;
    let frame = null, focus = null, fNear = -1, fPos = 0, lag = 0, lagT = 0, lagRaf = 0;
    let posBox = null, mark = null, numEl = null, totEl = null, lineW = 0, shownIdx = -1;
    let ind = null, indBox = null;

    // --- header: real totals, read from the chips on the page ---
    function tally() {
      const head = document.querySelector('#work .sec-head'); if (!head || !chips) return;
      const old = head.querySelector('.fxg-tally');
      const nums = [...chips.querySelectorAll('.car-chip small')].map(s => parseInt(s.textContent, 10));
      if (nums.length < 2 || nums.some(n => !(n > 0))) { if (old) old.remove(); return; }
      const all = parseInt((document.getElementById('work') || {}).dataset?.allPhotos, 10), total = all > 0 ? all : nums.reduce((a, n) => a + n, 0), key = total + '/' + nums.length;
      if (old && old.dataset.k === key) return;
      if (old) old.remove();
      const p = el('p', 'fxg-tally'); p.dataset.k = key;
      const part = (n, w) => { const s = el('span'), b = el('b', '', String(n)); s.append(b, ' ', el('small', '', w)); return [s, b]; };
      const [s1, b1] = part(total, 'photos'), [s2, b2] = part(nums.length, 'styles');
      p.append(s1, el('i'), s2); head.append(p);
      // Count up once, the first time the header is on screen.
      if (mq.matches || !('IntersectionObserver' in window)) return;
      const o = new IntersectionObserver(es => {
        if (!es[0].isIntersecting) return; o.disconnect();
        const t0 = performance.now(), run = now => { const k = Math.min(1, (now - t0) / 900), e = 1 - Math.pow(1 - k, 3);
          b1.textContent = Math.round(total * e); b2.textContent = Math.max(1, Math.round(nums.length * e)); if (k < 1 && p.isConnected) requestAnimationFrame(run); };
        b1.textContent = '0'; b2.textContent = '1'; requestAnimationFrame(run);
      }, { threshold: 0.9 });
      o.observe(p);
    }

    // --- chips: one gold pill that slides to the active chip ---
    function placeInd(animate) {
      if (!ind || !chips) return;
      const on = chips.querySelector('.car-chip.on'); if (!on) return;
      const b = { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight }, a = indBox;
      if (a && a.x === b.x && a.w === b.w && a.y === b.y) return;
      indBox = b;
      ind.style.width = b.w + 'px'; ind.style.height = b.h + 'px';
      ind.style.transform = `translate3d(${b.x}px,${b.y}px,0)`;
      if (animate && a && ind.animate && !mq.matches)
        ind.animate([{ transform: `translate3d(${a.x}px,${a.y}px,0) scaleX(${(a.w / b.w).toFixed(4)})` }, { transform: `translate3d(${b.x}px,${b.y}px,0) scaleX(1)` }], { duration: 460, easing: EASE });
    }

    // --- ghost word: the active category, repeated across the stage ---
    function setWord() {
      // Miguel (2026-12-22): no haircut name behind the photos, a graphic instead. He picked mini logo emblems, drifting.
      if (!word) return;
      const ww = word.offsetWidth, first = !wordIn.firstChild;
      // The emblem field covers the whole black stage, not only the strip.
      if (car && gal) { word.style.top = -car.offsetTop + 'px'; word.style.height = gal.offsetHeight + 'px'; }
      if (first || ww !== wordW) {
        wordW = ww; par = 0; unitW = 132; // one tile of the emblem pattern (matches the CSS background-size)
        const unit = el('span', 'fxg-stripes'); unit.style.width = (ww + unitW * 2) + 'px';
        wordIn.replaceChildren(unit);
        if (first && seen && !mq.matches && wordIn.animate) wordIn.parentNode.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: EASE });
      }
    }

    // --- everything this script adds around the strip; put back whenever the page rebuilds the gallery ---
    function dress() {
      chips = gal.querySelector('.car-chips'); car = gal.querySelector('.carousel');
      if (!chips || !car || !track) return;
      gal.classList.add('fxg-on'); if (!seen && !mq.matches) gal.classList.add('fxg-pre');
      if (!chips.querySelector('.fxg-ind')) { ind = el('i', 'fxg-ind'); ind.setAttribute('aria-hidden', 'true'); chips.prepend(ind); indBox = null; }
      if (!car.querySelector('.fxg-word')) {
        word = el('div', 'fxg-word'); word.setAttribute('aria-hidden', 'true');
        const lift = el('div', 'fxg-word-up'); wordIn = el('div', 'fxg-word-in'); lift.append(wordIn); word.append(lift);
        frame = el('div', 'fxg-frame'); frame.setAttribute('aria-hidden', 'true');
        frame.innerHTML = ['tl', 'tr', 'br', 'bl'].map(c => CORNER.replace('{c}', c)).join('');
        posBox = el('div', 'fxg-pos'); posBox.setAttribute('aria-hidden', 'true');
        numEl = el('b'); totEl = el('small'); mark = el('i', 'fxg-mark');
        const read = el('span', 'fxg-read'), line = el('span', 'fxg-line'); read.append(numEl, totEl); line.append(el('span', 'fxg-ticks'), mark);
        posBox.append(read, line);
        car.prepend(word); car.append(frame, posBox);
        label = ''; shownIdx = -1; fNear = -1;
      }
      if (mo2) mo2.disconnect();
      mo2 = new MutationObserver(() => { placeInd(true); });
      mo2.observe(chips, { attributes: true, attributeFilter: ['class'], subtree: true });
      if (mo3) mo3.disconnect();
      // The strip fades out before a category swap: the word and brackets go with it.
      mo3 = new MutationObserver(() => car.classList.toggle('fxg-swap', track.classList.contains('swap')));
      mo3.observe(track, { attributes: true, attributeFilter: ['class'] });
      tally(); placeInd(false);
    }

    const measure = () => {
      cards = [...row.children]; state = cards.map(() => ''); dim = cards.map(() => 1);
      // A thin ink veil inside each card does the dimming, so the photo itself is never made see-through.
      shades = cards.map(c => { let v = c.querySelector('.fxg-shade'); if (!v) { v = el('i', 'fxg-shade'); v.setAttribute('aria-hidden', 'true'); c.append(v); } v.style.opacity = ''; return v; });
      count = cards.filter(c => !c.hasAttribute('aria-hidden')).length || 1;
      cw = cards[0] ? cards[0].offsetWidth : 0;
      pitch = cw + (parseFloat(getComputedStyle(row).columnGap) || 14);
      tw = track.clientWidth;
      // Phones keep a slight turn; wide screens show several cards at once, where a turn reads as crooked, so they get none.
      TURN = tw < 700 ? 7 : 0; SHRINK = tw < 700 ? 0.08 : 0.1; table();
      if (frame && cw) { frame.style.width = cw + 'px'; frame.style.height = cards[0].offsetHeight + 'px'; frame.style.marginLeft = -cw / 2 + 'px'; }
      if (posBox) {
        const ticks = posBox.querySelector('.fxg-ticks');
        if (ticks.childElementCount !== (count <= 40 ? count : 0)) {
          ticks.replaceChildren();
          if (count <= 40) for (let i = 0; i < count; i++) { const t = el('i'); t.style.left = (count > 1 ? i / (count - 1) * 100 : 0) + '%'; ticks.append(t); }
        }
        totEl.textContent = ' / ' + pad(count); lineW = ticks.parentNode.offsetWidth; shownIdx = -1;
      }
      setWord();
      focus = null; fNear = -1; lag = 0; lastX = null;
    };
    const clear = () => cards.forEach((c, i) => { if (state[i]) { state[i] = ''; c.style.transform = ''; c.style.willChange = ''; } if (dim[i] !== 1) { dim[i] = 1; shades[i].style.opacity = ''; } });

    function update() {
      if (!row || !cw) return;
      const still = mq.matches;
      // site.js moves the strip with translate3d(-x) on the row: read x from that, no layout needed.
      const m = /\((-?[\d.]+)px/.exec(row.style.transform), x = m ? -parseFloat(m[1]) : 0;
      const half = tw / 2, norm = Math.max(pitch, half), reach = half + cw, setW = pitch * count;
      let dxs = lastX == null ? 0 : x - lastX; if (dxs > setW / 2) dxs -= setW; else if (dxs < -setW / 2) dxs += setW; lastX = x;
      const speed = Math.abs(dxs);
      let near = -1, nearD = 1e9, nearPos = 0, nearSc = 1;
      if (still) clear();
      for (let i = 0; i < cards.length; i++) {
        const c = i * pitch + cw / 2 - x - half, a = Math.abs(c);
        let s = '', o = 1, pos = c, sc = 1;
        if (a < reach && !still) {
          const t = Math.min(1, a / norm), e = ease(t), f = t * STEPS, k = Math.min(STEPS - 1, f | 0);
          const run = sum[k] + (sum[k + 1] - sum[k]) * (f - k);
          const p = norm * run + (a > norm ? (a - norm) * edgeLook : 0), sg = c < 0 ? -1 : 1;
          sc = 1 - SHRINK * e; pos = sg * p;
          s = `translate3d(${(pos - c).toFixed(2)}px,0,0)` + (TURN ? ` perspective(${DEPTH}px) rotateY(${(sg * TURN * e).toFixed(2)}deg)` : '') + ` scale(${sc.toFixed(4)})`;
          // Dimming starts past the middle photos and deepens towards the edges of the stage.
          const q = Math.max(0, (a - pitch * 0.62) / Math.max(1, norm + cw * 0.4 - pitch * 0.62));
          o = Math.round((1 - DIM * ease(Math.min(1, q))) * 200) / 200;
        }
        if (a < nearD) { nearD = a; near = i; nearPos = pos; nearSc = sc; }
        if (still) continue;
        const elc = cards[i];
        if (s !== state[i]) {
          if (!state[i]) elc.style.willChange = 'transform'; else if (!s) elc.style.willChange = '';
          elc.style.transform = s; state[i] = s;
        }
        if (o !== dim[i]) { dim[i] = o; shades[i].style.opacity = o === 1 ? '' : (1 - o).toFixed(3); }
      }
      // Ghost word drifts the other way, slowly.
      if (wordIn && unitW && !still) { par = (((par + dxs * DRIFT) % unitW) + unitW) % unitW; wordIn.style.transform = `translate3d(${(par - unitW).toFixed(2)}px,0,0)`; }
      // Brackets lock onto the photo nearest the centre; when that changes they slide across instead of jumping.
      if (frame && near >= 0) {
        const now = performance.now();
        if (fNear >= 0 && near !== fNear && !still) lag += fPos - nearPos;
        if (lag) { lag *= Math.exp(-Math.min(0.1, (now - lagT) / 1000) * 11); if (Math.abs(lag) < 0.4) lag = 0; if (Math.abs(lag) > tw) lag = 0; }
        lagT = now; fNear = near; fPos = nearPos + lag;
        frame.style.transform = `translate3d(${fPos.toFixed(2)}px,0,0) scale(${nearSc.toFixed(4)})`;
        if (lag && !lagRaf) lagRaf = requestAnimationFrame(() => { lagRaf = 0; update(); });
        const fc = Math.abs(lag) < pitch * 0.35 ? cards[near] : null;
        if (fc !== focus) { if (focus) focus.classList.remove('fxg-focus'); focus = fc; if (fc) fc.classList.add('fxg-focus'); }
      }
      // Position line: which photo of the set is in the middle.
      if (mark && lineW) {
        let u = (((x + half - cw / 2) / pitch) % count + count) % count; const last = count - 1;
        const idx = Math.round(u) % count;
        if (idx !== shownIdx) { shownIdx = idx; numEl.textContent = pad(idx + 1); }
        let op = 1;
        if (u > last) { const f = u - last; op = Math.abs(1 - 2 * f); u = f < 0.5 ? last : 0; } // loop: fade out at the end, in at the start
        mark.style.transform = `translate3d(${(last ? u / last * lineW : 0).toFixed(2)}px,0,0)`;
        mark.style.opacity = op > 0.995 ? '' : op.toFixed(3);
      }
      // Light pass: once per arrival at the centre, and only when the strip is moving calmly.
      if (!still && seen && nearD < pitch * 0.22 && near % count !== litKey && speed < 5 && !track.classList.contains('swap')) {
        litKey = near % count;
        const lit = cards[near];
        lit.classList.add('fxg-lit');
        const fin = e => { if (e.animationName !== 'fxg-sweep') return; lit.classList.remove('fxg-lit'); lit.removeEventListener('animationend', fin); };
        lit.addEventListener('animationend', fin);
      }
    }

    const attach = () => {
      const r = gal.querySelector('.car-track.glide > .car-row');
      if (r && r === row) { if (!gal.querySelector('.fxg-word')) { dress(); measure(); update(); } return; }
      if (mo) mo.disconnect(); if (io) io.disconnect();
      row = r; cards = []; shades = []; state = []; dim = [];
      if (!row) { gal.classList.remove('fxg-on', 'fxg-pre'); return; }
      track = row.parentNode; litKey = -1;
      dress();
      // site.js writes the row's transform every time the strip moves; follow those writes in the same frame.
      mo = new MutationObserver(recs => { if (recs.some(q => q.type === 'childList')) { litKey = -1; measure(); } update(); });
      mo.observe(row, { attributes: true, attributeFilter: ['style'], childList: true });
      const show = () => { seen = true; gal.classList.remove('fxg-pre'); gal.classList.add('fxg-seen'); update(); };
      if ('IntersectionObserver' in window && !seen) {
        io = new IntersectionObserver(es => { if (es[0].isIntersecting) { io.disconnect(); show(); } }, { threshold: 0.45 });
        io.observe(track);
      } else show();
      measure(); update();
    };
    new MutationObserver(attach).observe(gal, { childList: true });
    attach();
    let rz = 0;
    let vw = innerWidth;
    const again = () => { if (!rz) rz = requestAnimationFrame(() => { rz = 0; if (row) { measure(); update(); placeInd(false); } }); };
    // Phones fire resize when the browser bar slides away; only a change in width matters here.
    addEventListener('resize', () => { if (innerWidth !== vw) { vw = innerWidth; again(); } }, { passive: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { wordW = 0; again(); });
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
