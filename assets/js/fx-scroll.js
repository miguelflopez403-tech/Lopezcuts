/* Lopez Cuts motion: scroll. Plain script, no libraries.
 * 1 steps rail  2 cut-line dividers  3 review stars  4 tap feedback  5 answers ease in.
 * Everything here is decoration: each part is wrapped so one failing cannot hide content. */
(() => {
  'use strict';
  const d = document, root = d.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasIO = 'IntersectionObserver' in window;
  const NS = 'http://www.w3.org/2000/svg';
  const $ = (s, el = d) => el.querySelector(s), $$ = (s, el = d) => [...el.querySelectorAll(s)];
  const el = (tag, cls) => { const n = d.createElement(tag); if (cls) n.className = cls; n.setAttribute('aria-hidden', 'true'); return n; };
  const svg = (cls, kids) => { const s = d.createElementNS(NS, 'svg'); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false'); s.innerHTML = kids; return s; };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const safe = fn => { try { fn(); } catch (e) { /* decoration only */ } };
  // Play something once when it scrolls into view (bottom margin so it starts properly on screen).
  // If the visitor jumps straight past it (anchor link, fast fling) it is settled quietly instead.
  const waiting = new Set(); let sweepT = 0;
  const whenSeen = (node, play, settle, margin = '0px 0px -14% 0px') => {
    const w = { node, settle, io: new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { w.io.disconnect(); waiting.delete(w); play(); } }), { rootMargin: margin }) };
    w.io.observe(node); waiting.add(w);
  };
  const sweep = () => { sweepT = 0; waiting.forEach(w => { if (!w.node.isConnected || w.node.getBoundingClientRect().bottom < 0) { w.io.disconnect(); waiting.delete(w); safe(w.settle); } }); };
  addEventListener('scroll', () => { if (waiting.size && !sweepT) sweepT = setTimeout(sweep, 220); }, { passive: true });
  const below = node => node.getBoundingClientRect().top > innerHeight * .86;

  // ---------- 1. How it works: rail fills with scroll, badges switch on ----------
  function steps() {
    const ol = $('#process .steps'); if (!ol) return;
    const lis = $$(':scope > li', ol), badges = lis.map(li => $('.step-n', li));
    if (lis.length < 2 || badges.some(b => !b)) return;
    ol.classList.add('fx-steps');
    badges.forEach(b => b.append(svg('fx-ring', '<circle pathLength="1"/>')));
    const segs = lis.map((li, i) => { if (!i) return null; const s = el('span', 'fx-seg'), f = el('i'); s.append(f); li.append(s); return { s, f }; });
    if (still) { ol.classList.add('fx-still'); lis.forEach(li => li.classList.add('fx-on')); }

    let geo = null, cur = null, raf = 0, on = [];
    // Layout-based position of a badge centre inside the list (ignores reveal transforms).
    const centre = (b, li) => { let x = b.offsetWidth / 2, y = b.offsetHeight / 2, n = b; while (n && n !== li) { x += n.offsetLeft + (n === b ? 0 : n.clientLeft); y += n.offsetTop + (n === b ? 0 : n.clientTop); n = n.offsetParent; } return { x: x + li.offsetLeft, y: y + li.offsetTop, r: b.offsetWidth / 2 }; };
    function measure() {
      const c = badges.map((b, i) => centre(b, lis[i]));
      const pad = c[0].r + 9, stops = [0], kind = [];
      for (let i = 1; i < c.length; i++) {
        const dx = c[i].x - c[i - 1].x, dy = c[i].y - c[i - 1].y;
        const k = Math.abs(dx) < 2 && dy > pad * 2 ? 'v' : Math.abs(dy) < 2 && dx > pad * 2 ? 'h' : '';
        const len = k === 'v' ? dy : k === 'h' ? dx : 90;
        kind[i] = k; stops[i] = stops[i - 1] + len;
        const { s } = segs[i], li = lis[i], st = s.style;
        s.className = 'fx-seg' + (k ? ' fx-' + k : ''); st.display = k ? '' : 'none';
        if (k === 'v') { st.left = (c[i].x - li.offsetLeft - li.clientLeft - .5) + 'px'; st.top = (c[i - 1].y + pad - li.offsetTop - li.clientTop) + 'px'; st.height = (dy - pad * 2) + 'px'; st.width = ''; }
        if (k === 'h') { st.top = (c[i].y - li.offsetTop - li.clientTop - .5) + 'px'; st.left = (c[i - 1].x + pad - li.offsetLeft - li.clientLeft) + 'px'; st.width = (dx - pad * 2) + 'px'; st.height = ''; }
      }
      badges.forEach((b, i) => { const w = c[i].r * 2 + 10, r = $('.fx-ring', b), ci = r.firstChild; r.setAttribute('viewBox', `0 0 ${w} ${w}`); ci.setAttribute('cx', w / 2); ci.setAttribute('cy', w / 2); ci.setAttribute('r', w / 2 - .5); });
      const column = kind.slice(1).every(k => k === 'v');
      ol.classList.toggle('fx-row', kind.slice(1).some(k => k === 'h'));
      geo = { c, pad, stops, kind, column, total: stops[stops.length - 1] };
    }
    // Where the head of the line should be for the current scroll position (px along the path).
    function target() {
      const top = ol.getBoundingClientRect().top, vh = innerHeight, g = geo;
      if (g.column) return clamp(vh * .62 - (top + g.c[0].y), -g.pad - 1, g.total);
      return -g.pad - 1 + (g.total + g.pad + 1) * clamp((vh * .82 - top) / (vh * .36 + g.c[g.c.length - 1].y - g.c[0].y), 0, 1);
    }
    function paint(h) {
      const g = geo;
      for (let i = 0; i < lis.length; i++) {
        const lit = h >= g.stops[i] - g.pad;
        if (lit !== on[i]) { on[i] = lit; lis[i].classList.toggle('fx-on', lit); }
        if (i && g.kind[i]) { const a = g.stops[i - 1] + g.pad, len = g.stops[i] - g.pad - a, p = clamp((h - a) / len, 0, 1); segs[i].f.style.transform = g.kind[i] === 'v' ? `scaleY(${p.toFixed(4)})` : `scaleX(${p.toFixed(4)})`; }
      }
    }
    function frame() {
      raf = 0; if (!geo) return;
      const t = target();
      cur = cur === null ? t : cur + (t - cur) * .2;
      if (Math.abs(t - cur) < .4) cur = t; else raf = requestAnimationFrame(frame);
      paint(cur);
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const relayout = () => safe(() => { measure(); if (!still) kick(); });
    measure();
    if ('ResizeObserver' in window) { const ro = new ResizeObserver(relayout); ro.observe(ol); lis.forEach(li => ro.observe(li)); }
    addEventListener('resize', relayout, { passive: true });
    if (still) return;
    addEventListener('scroll', kick, { passive: true });
    kick();
  }

  // ---------- 2. Cut line where two bands meet ----------
  function cuts() {
    if (!hasIO || !$('#i-scissors')) return;
    ['#process', '#story', '#reviews', '#updates'].forEach(id => {
      const sec = $('section.band' + id); if (!sec || getComputedStyle(sec).position !== 'static') return;
      const cut = el('div', 'fx-cut'), run = el('span', 'fx-cut-run');
      run.append(svg('fx-cut-ic', '<use href="#i-scissors"/>'));
      cut.append(el('i', 'fx-cut-line'), run);
      const wait = !still && below(sec);
      if (wait) cut.classList.add('fx-wait');
      sec.classList.add('fx-cut-host'); sec.append(cut);
      if (wait) whenSeen(cut, () => { cut.style.setProperty('--fx-cut-d', clamp(.85 + sec.offsetWidth / 2600, .95, 1.4).toFixed(2) + 's'); cut.classList.replace('fx-wait', 'fx-go'); }, () => cut.classList.remove('fx-wait'), '0px 0px -22% 0px');
    });
  }

  // ---------- 3. Review stars + rating badge ----------
  function stars() {
    if (!hasIO) return;
    // Start only once the card's own fade-in has (nearly) finished, so the sweep is never composited mid-fade.
    const settled = (node, fn, tries = 25) => { const host = node.closest('[data-reveal]'); if (!host || tries <= 0 || +getComputedStyle(host).opacity > .97) fn(); else setTimeout(() => settled(node, fn, tries - 1), 60); };
    const arm = (node, delay) => {
      if (node.classList.contains('fx-stars')) return;
      node.classList.add('fx-stars');
      if (still || !below(node)) return;
      node.classList.add('fx-wait');
      whenSeen(node, () => setTimeout(() => settled(node, () => node.classList.replace('fx-wait', 'fx-go')), delay), () => node.classList.remove('fx-wait'));
    };
    const badge = $('#ratingBadge');
    if (badge) {
      const s = $('.stars', badge), tr = svg('fx-trace', '<rect pathLength="1"/>'), rect = tr.firstChild;
      const fit = () => { const w = badge.offsetWidth, h = badge.offsetHeight; if (!w) return; const r = parseFloat(getComputedStyle(badge).borderTopLeftRadius) || 0; tr.setAttribute('viewBox', `0 0 ${w} ${h}`); rect.setAttribute('x', .5); rect.setAttribute('y', .5); rect.setAttribute('width', w - 1); rect.setAttribute('height', h - 1); rect.setAttribute('rx', Math.max(0, r - .5)); };
      badge.classList.add('fx-badge'); badge.append(tr); fit();
      if ('ResizeObserver' in window) new ResizeObserver(fit).observe(badge);
      if (!still && below(badge)) {
        badge.classList.add('fx-wait'); if (s) { s.classList.add('fx-stars', 'fx-wait'); }
        whenSeen(badge, () => setTimeout(() => settled(badge, () => { badge.classList.replace('fx-wait', 'fx-go'); if (s) setTimeout(() => s.classList.replace('fx-wait', 'fx-go'), 380); }), 200), () => { badge.classList.remove('fx-wait'); if (s) s.classList.remove('fx-wait'); });
      } else if (s) s.classList.add('fx-stars');
    }
    const list = $('#reviewList'); if (!list) return;
    const scan = () => $$('.review .stars', list).forEach((n, i) => arm(n, 200 + (i % 3) * 60));
    scan();
    new MutationObserver(scan).observe(list, { childList: true });
  }

  // ---------- 4. Tap feedback for touch ----------
  function taps() {
    if (still || !('PointerEvent' in window)) return;
    const SEL = '.btn, .car-chip, .faq-item > summary, .step-d > summary';
    root.classList.add('fx-taps'); // our press replaces the browser's grey tap flash on these controls
    let t = null; // the touch being tracked
    const ripple = () => {
      const { node, x, y } = t, r = node.getBoundingClientRect();
      if (!r.width) return;
      const cs = getComputedStyle(node);
      if (cs.position === 'static') { node.style.position = 'relative'; t.unpos = true; }
      const size = Math.min(2 * Math.hypot(Math.max(x - r.left, r.right - x), Math.max(y - r.top, r.bottom - y)), 300);
      const box = el('span', 'fx-rip'), ring = el('i');
      // offset by the border so the ring is centred on the finger
      ring.style.cssText = `width:${size}px;height:${size}px;left:${x - r.left - node.clientLeft - size / 2}px;top:${y - r.top - node.clientTop - size / 2}px`;
      box.append(ring); node.append(box); t.box = box;
      const gone = unpos => { box.remove(); if (unpos && !$(':scope > .fx-rip', node)) node.style.position = ''; };
      const unpos = t.unpos; ring.addEventListener('animationend', () => gone(unpos), { once: true });
      setTimeout(() => gone(unpos), 900);
    };
    const start = () => { if (!t || t.live) return; t.live = true; clearTimeout(t.timer); t.node.classList.add('fx-press'); safe(ripple); };
    const end = (cancelled) => {
      if (!t) return; const cur = t; t = null; clearTimeout(cur.timer);
      if (cancelled) { cur.node.classList.remove('fx-press'); if (cur.box) cur.box.classList.add('fx-out'); return; }
      // a quick tap lifts before the hold delay: still show the press, briefly
      if (!cur.live) { t = cur; start(); t = null; }
      setTimeout(() => cur.node.classList.remove('fx-press'), cur.quick ? 110 : 0);
    };
    d.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || !e.isPrimary || !(e.target instanceof Element)) return;
      const node = e.target.closest(SEL); if (!node || node.disabled || node.getAttribute('aria-disabled') === 'true') return;
      if (t) end(true);
      const me = t = { id: e.pointerId, node, x: e.clientX, y: e.clientY, live: false, quick: true };
      // short hold before showing anything, so a swipe that starts on a button stays quiet
      t.timer = setTimeout(() => { if (t === me) { me.quick = false; start(); } }, 70);
    }, { passive: true, capture: true });
    d.addEventListener('pointermove', e => { if (t && e.pointerId === t.id && Math.hypot(e.clientX - t.x, e.clientY - t.y) > 8) end(true); }, { passive: true, capture: true });
    d.addEventListener('pointerup', e => { if (t && e.pointerId === t.id) end(false); }, { passive: true, capture: true });
    d.addEventListener('pointercancel', e => { if (t && e.pointerId === t.id) end(true); }, { passive: true, capture: true });
    addEventListener('scroll', () => { if (t) end(true); }, { passive: true });
  }

  // ---------- 5. Answers ease in when opened (set after load so nothing animates on first paint) ----------
  function answers() { if (!still) setTimeout(() => root.classList.add('fx-ease'), 1200); }

  const boot = () => { [steps, cuts, stars, taps, answers].forEach(safe); };
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
