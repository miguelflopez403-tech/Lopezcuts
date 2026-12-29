/* Lopezcuts public site: portfolio, prices, reviews, live next opening, booking sheet. */
(function () {
  'use strict';
  const { T, money, fmtPhone } = LC;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  // Years of experience: started in 2022, goes up by one every January 1st (Salt Lake time).
  const STARTED = 2022;
  const yearsCutting = (+new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', year: 'numeric' }).format(new Date())) - STARTED;
  $$('[data-years]').forEach(el => { if ('count' in el.dataset) { el.dataset.count = yearsCutting; el.textContent = yearsCutting + (el.dataset.suffix || ''); } else el.textContent = yearsCutting; });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat(9).forEach(k => { if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k))); });
    return e;
  }
  const icon = (id, cls = 'ic') => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true'); const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#i-' + id); s.append(u); return s; };
  // " ET" after a time on a day Miguel cuts in another time zone (like Virginia over break), else ''
  const zt = x => { const z = T.zoneTag(x); return z ? ' ' + z : ''; };
  // Can this service be booked on this day? Special days can be kept for some services
  // (winter break days are Hometown Haircuts only), and a "special days only" service needs one of those days.
  function svcOk(day, sid) {
    const sp = T.special[day]; const sv = (state.services || []).find(x => x.id === sid) || {};
    const list = sp && sp.services && sp.services.length ? sp.services : null;
    return sp && list ? list.includes(sid) : !sv.special_days_only;
  }
  const svcDays = sid => Object.keys(T.special).filter(d => d >= T.today() && svcOk(d, sid)).sort();
  const listDays = days => { const l = days.map(d => T.dayLabel(d, { month: 'short', day: 'numeric' })); const m = days.length && days.every(d => d.slice(0, 7) === days[0].slice(0, 7)); const x = m ? [l[0], ...days.slice(1).map(d => String(+d.slice(8)))] : l; return x.length > 1 ? x.slice(0, -1).join(', ') + ' and ' + x.at(-1) : (x[0] || ''); };
  const ZONE_WORDS = { 'America/New_York': 'Eastern time (ET)', 'America/Chicago': 'Central time (CT)', 'America/Denver': 'Mountain time (MT)', 'America/Los_Angeles': 'Pacific time (PT)', 'America/Phoenix': 'Arizona time' };
  // ---------- calendar answers, kept for a moment ----------
  // Open days and open times are asked for once and kept for 90 seconds, and the likely next ones are
  // fetched ahead, so picking a service, a day or stepping back shows at once instead of after a wait.
  // The database still checks every booking, and anything that changes the calendar empties this.
  const CAL_TTL = 90000, calMem = new Map(), rpcRaw = LC.rpc.bind(LC);
  function cal(name, args) {
    const k = name + JSON.stringify(args), hit = calMem.get(k);
    if (hit && Date.now() - hit.t < CAL_TTL) return hit.p;
    const e = { t: Date.now(), p: rpcRaw(name, args) };
    calMem.set(k, e); e.p.catch(() => { if (calMem.get(k) === e) calMem.delete(k); });
    return e.p;
  }
  const warm = (name, args) => { try { cal(name, args).catch(() => { }); } catch { } };
  LC.rpc = (name, args) => {
    const p = rpcRaw(name, args);
    if (/^(book_appointment|change_booking|reschedule_booking|cancel_booking|request_rush)$/.test(name)) { const c = () => calMem.clear(); p.then(c, c); }
    return p;
  };
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600); }
  async function copy(text) { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Copy: ' + text); } }

  const state = { settings: null, services: [], staff: [], reviews: [], portfolio: [], filter: 'All' };
  $('#year').textContent = new Date().getFullYear();
  if (LC.mode === 'demo') $('#demoPill').hidden = false;

  // ---------------- Nav ----------------
  const nav = $('#nav');
  const onScroll = () => nav.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  if ('IntersectionObserver' in window) {
    const links = new Map($$('.nav-links a').map(a => [a.getAttribute('href').slice(1), a]));
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { links.forEach(a => a.classList.remove('active')); links.get(e.target.id)?.classList.add('active'); } }), { rootMargin: '-45% 0px -50% 0px' });
    links.forEach((_, id) => { const s = document.getElementById(id); if (s) io.observe(s); });
  }
  $$('[data-copy]').forEach(b => b.addEventListener('click', () => copy(b.dataset.copy)));

  // ---------------- Reveal + count-up (only for content below the fold) ----------------
  function setupReveal() {
    if (reduced || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return; const el = e.target; io.unobserve(el);
      el.classList.add('revealed'); el.classList.remove('pre'); countUp(el);
    }), { rootMargin: '0px 0px -8% 0px' });
    $$('[data-reveal]').forEach((el, i) => {
      if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('pre'); el.style.transitionDelay = (i % 4) * 70 + 'ms'; io.observe(el); }
    });
  }
  // Phones: long parts of the homepage start folded into tap-to-open dropdowns (desktop shows them open).
  function foldForPhones() { if (matchMedia('(max-width: 760px)').matches) $$('details[data-fold]').forEach(d => { d.open = false; }); }
  // Section headlines slide up word by word as they come into view.
  function setupHeadlines() {
    if (reduced || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; const h2 = e.target; h2.classList.add('go'); io.unobserve(h2); }), { rootMargin: '0px 0px -10% 0px' });
    $$('main section h2').forEach(h2 => {
      if (h2.closest('.hero') || h2.getBoundingClientRect().top < innerHeight) return;
      let n = 0; const walk = node => [...node.childNodes].forEach(c => {
        if (c.nodeType === 3) { const frag = document.createDocumentFragment();
          c.textContent.split(/(\s+)/).forEach(t => { if (!t) return; if (/^\s+$/.test(t)) { frag.append(t); return; }
            const w = document.createElement('span'); w.className = 'w'; const inner = document.createElement('span'); inner.textContent = t; inner.style.setProperty('--i', n++); w.append(inner); frag.append(w); });
          c.replaceWith(frag); }
        else if (c.nodeType === 1) walk(c); });
      walk(h2); h2.classList.add('split'); io.observe(h2);
    });
  }
  // A soft gold light follows the pointer across cards (desktop only).
  if (!reduced && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.addEventListener('pointermove', e => { const c = e.target.closest?.('.fit-card, .price-card, .review'); if (!c) return;
      const r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px'); }, { passive: true });
  }
  // Barber-pole progress bar along the top as you scroll.
  { const bar = h('div', { class: 'pole-bar', 'aria-hidden': 'true' }); document.body.append(bar); let tick = false;
    const upd = () => { tick = false; const max = document.documentElement.scrollHeight - innerHeight; bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`; };
    addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(upd); } }, { passive: true }); upd(); }
  function countUp(root) {
    $$('[data-count]', root).forEach(el => {
      const to = +el.dataset.count, suf = el.dataset.suffix || '', plain = 'plain' in el.dataset; const from = plain ? to - 6 : 0; const t0 = performance.now();
      const step = now => { const k = Math.min(1, (now - t0) / 1100); const v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); el.textContent = v + suf; if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }

  // ---------------- Portfolio ----------------
  const LOOKS = ['Fades', 'Tapers', 'Lineups', 'Curly', 'Beards'];
  function placeholderArt(i) {
    const cat = LOOKS[i % LOOKS.length];
    const g = {
      Fades: `linear-gradient(180deg, #4a3f2c 0%, #2a251c 45%, #15130f 100%), repeating-linear-gradient(0deg, rgb(255 255 255 / 4%) 0 1px, transparent 1px 5px)`,
      Tapers: `linear-gradient(160deg, #3b3427 0%, #1d1a15 60%), repeating-linear-gradient(115deg, rgb(255 255 255 / 4%) 0 1px, transparent 1px 7px)`,
      Lineups: `linear-gradient(135deg, transparent 49.6%, rgb(227 196 122 / 55%) 49.8% 50.2%, transparent 50.4%), linear-gradient(180deg, #2c271f, #121110)`,
      Curly: `radial-gradient(circle at 30% 30%, rgb(255 255 255 / 6%) 0 2px, transparent 3px) 0 0 / 14px 14px, radial-gradient(circle at 70% 70%, rgb(201 162 74 / 10%) 0 3px, transparent 4px) 0 0 / 18px 18px, linear-gradient(200deg, #3d3326, #15130f)`,
      Designs: `repeating-linear-gradient(60deg, transparent 0 18px, rgb(227 196 122 / 14%) 18px 19px), repeating-linear-gradient(-60deg, transparent 0 18px, rgb(227 196 122 / 10%) 18px 19px), linear-gradient(180deg, #27231c, #121110)`,
      Beards: `conic-gradient(from 200deg at 50% 110%, #463b29, #1b1915 40%, #2e281e 60%, #15130f), repeating-linear-gradient(90deg, rgb(255 255 255 / 3%) 0 1px, transparent 1px 4px)`,
    };
    const hue = (i * 23) % 40 - 20;
    return h('div', { class: 'ph', style: `background:${g[cat] || g.Fades};filter:hue-rotate(${hue}deg)` });
  }
  // Photos are grouped into boxes by their category. The first photo (lowest sort) is the cover;
  // tapping a box opens all of its photos. Tiles without a photo only show while there are no real photos.
  function galleryBoxes() {
    const withImg = state.portfolio.filter(p => p.image_url);
    if (!withImg.length) return state.portfolio.map(p => ({ title: p.title, desc: p.description, photos: [], ph: p }));
    const map = new Map();
    withImg.slice().sort((x, y) => (x.sort || 0) - (y.sort || 0)).forEach(p => {
      const key = (p.category || p.title || 'Cuts').trim();
      if (!map.has(key)) map.set(key, { title: key, photos: [] });
      map.get(key).photos.push(p);
    });
    return [...map.values()];
  }
  // One category at a time: chips on top pick the box, the strip auto-advances through that box,
  // then moves on to the next box. Photos never mix between categories.
  let carTimer = null;
  function renderGallery() {
    const boxes = galleryBoxes(), real = boxes.filter(b => b.photos.length);
    // Miguel (2026-12-22): the header shows the whole portfolio's photo count, not just the homepage picks.
    { const w = document.getElementById('work'), all = state.portfolioAll || []; if (w && all.length) w.dataset.allPhotos = String(all.length); }
    $('#placeholderNote').hidden = !!real.length || !boxes.length;
    if (!real.length) {
      $('#gallery').className = 'gallery';
      $('#gallery').replaceChildren(...boxes.map((b, i) => h('button', { class: 'tile', type: 'button', 'aria-label': `${b.title} (placeholder)`, onclick: () => openLightbox(b, i) }, placeholderArt(i), icon('scissors', 'scissor'), h('span', { class: 'badge' }, 'Placeholder'), h('span', { class: 'cap' }, h('b', {}, b.title)))));
      return;
    }
    // Smooth nonstop glide: the strip drifts left at a steady speed, looping through one category.
    // After a full loop it fades into the next category. Hover slows it to a stop; fingers can drag it.
    let cur = -1, swapT = 0, swapN = 0, setW = 0, x = 0, v = 0, loops = 0, last = 0, raf = 0, drag = null, moved = 0, nudge = null;
    let visible = false, hovering = false, resumeAt = 0;
    const phone = matchMedia('(max-width: 600px)').matches;
    const SPEED = phone ? 42 : 56; // pixels per second
    const chipEls = real.map((b, i) => h('button', { class: 'car-chip', type: 'button', role: 'tab', 'aria-selected': 'false', onclick: () => { show(i); } },
      h('span', {}, b.title), h('small', {}, String(b.photos.length)), h('i', { class: 'car-prog', 'aria-hidden': 'true' })));
    const chips = h('div', { class: 'car-chips', role: 'tablist', 'aria-label': 'Portfolio categories' }, chipEls);
    const row = h('div', { class: 'car-row' });
    const track = h('div', { class: 'car-track glide', 'aria-label': 'Portfolio photos' }, row);
    // Homepage strip uses a slightly wider crop of each repo photo (assets/img/portfolio/home/); falls back to the normal one.
    const homeSrc = u => /^\/assets\/img\/portfolio\/[^/]+\.jpg$/.test(u || '') ? u.replace('/portfolio/', '/portfolio/home/') : u;
    const card = (b, p, k, clone) => h('button', { class: 'car-card', type: 'button', tabindex: clone ? '-1' : '0', 'aria-hidden': clone ? 'true' : null, style: clone ? '' : `--d:${Math.min(k, 5) * 60}ms`, 'aria-label': `${b.title}, photo ${k + 1} of ${b.photos.length}`,
      onclick: e => { if (moved > 6) { e.preventDefault(); return; } LB = { box: b, i: k }; lbShow(); lb.showModal(); } },
      h('img', { src: homeSrc(p.image_url), alt: clone ? '' : `${b.title} by Lopez Cuts, barber in Salt Lake City`, loading: 'eager', decoding: 'async', draggable: 'false', onerror: e => { const im = e.target; if (im.src.includes('/portfolio/home/')) im.src = p.image_url; } }),
      h('span', { class: 'car-cap' }, h('b', {}, b.title), h('small', {}, `${k + 1}/${b.photos.length}`)));
    let lastP = -1;
    const place = () => { if (setW) { x = ((x % setW) + setW) % setW; } row.style.transform = `translate3d(${(-x).toFixed(2)}px,0,0)`;
      const c = chipEls[cur]; if (c && setW) { const pr = Math.round(Math.min(1, (loops * setW + x) / setW) * 200) / 200; if (pr !== lastP) { lastP = pr; c.style.setProperty('--p', pr); } } };
    // Decode the next category's photos before swapping so the switch never stutters or flashes.
    const preload = b => Promise.race([Promise.all(b.photos.slice(0, 8).map(p => { const im = new Image(); im.decoding = 'async'; im.src = homeSrc(p.image_url); return (im.decode ? im.decode() : Promise.resolve()).catch(() => { }); })), new Promise(res => setTimeout(res, 900))]);
    function build() {
      const b = real[cur]; const base = b.photos.map((p, k) => card(b, p, k, false));
      row.replaceChildren(...base);
      const gap = 14, cw = base[0].getBoundingClientRect().width || 260;
      setW = (cw + gap) * base.length;
      // Add copies until the strip is long enough to loop with no gap.
      let copies = 0; while ((copies + 1) * setW < track.clientWidth + setW + cw) { copies++; b.photos.forEach((p, k) => row.append(card(b, p, k, true))); }
      x = 0; loops = 0; lastP = -1; place();
    }
    function show(i) {
      cur = (i + real.length) % real.length;
      chipEls.forEach((c, k) => { c.classList.toggle('on', k === cur); c.setAttribute('aria-selected', String(k === cur)); if (k !== cur) c.style.removeProperty('--p'); });
      const chip = chipEls[cur]; chips.scrollTo({ left: chip.offsetLeft - (chips.clientWidth - chip.offsetWidth) / 2, behavior: reduced ? 'auto' : 'smooth' });
      clearTimeout(swapT); const token = ++swapN; const first = !row.children.length;
      // The fade-out starts with the tap and runs while the photos load, instead of after them.
      const fading = !first && !reduced; if (fading) track.classList.add('swap');
      Promise.all([preload(real[cur]), fading ? new Promise(res => { swapT = setTimeout(res, 200); }) : null]).then(() => {
        if (token !== swapN) return;
        if (!fading) { build(); return; }
        build(); requestAnimationFrame(() => track.classList.remove('swap')); resumeAt = performance.now() + 500;
        // Have the next type's photos ready before it is asked for.
        if (real.length > 1) setTimeout(() => { if (token === swapN) preload(real[(cur + 1) % real.length]); }, 1500);
      });
    }
    const stepBy = dir => { const c = row.querySelector('.car-card'); const w = c ? c.getBoundingClientRect().width + 14 : 280;
      if (reduced) { x += dir * w; place(); return; }
      nudge = { from: x, to: x + dir * w, t0: performance.now() }; resumeAt = performance.now() + 2500; };
    function frame(now) {
      raf = 0; const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
      if (nudge) { const k = Math.min(1, (now - nudge.t0) / 450), e = 1 - Math.pow(1 - k, 3); x = nudge.from + (nudge.to - nudge.from) * e; if (k >= 1) nudge = null; v = 0; }
      else if (!drag) {
        const target = hovering || now < resumeAt || reduced ? 0 : SPEED;
        const k = Math.abs(v) > SPEED * 1.5 ? 2.2 : 1.6; // friction for flings, softer ease for cruising
        v += (target - v) * (1 - Math.exp(-dt * k)); // frame-rate independent ease
        const before = x; x += v * dt;
        if (setW && x >= setW) { loops++; }
        if (setW && before < setW && x >= setW && loops >= 1 && real.length > 1) { place(); show(cur + 1); }
      }
      place();
      if (visible && !document.hidden && !lb.open) raf = requestAnimationFrame(frame); else last = 0;
    }
    const kick = () => { if (!raf && visible) { last = 0; raf = requestAnimationFrame(frame); } };
    // Drag / swipe
    track.addEventListener('pointerdown', e => { drag = { x0: e.clientX, y0: e.clientY, start: x, id: e.pointerId, lock: null, samples: [[performance.now(), x]] }; moved = 0; nudge = null; });
    track.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (drag.lock == null && Math.abs(dx) + Math.abs(dy) > 6) drag.lock = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (drag.lock === 'x') { moved = Math.abs(dx); x = drag.start - dx; place(); const t = performance.now(); drag.samples.push([t, x]); while (drag.samples.length > 2 && t - drag.samples[0][0] > 100) drag.samples.shift(); if (e.pointerType !== 'touch') track.setPointerCapture?.(drag.id); }
      if (drag.lock === 'y') drag = null; });
    const endDrag = () => { if (!drag) return;
      // Keep the swipe's momentum and let it glide down smoothly instead of stopping dead.
      const sm = drag.samples, a = sm[0], b = sm[sm.length - 1], dtS = (b[0] - a[0]) / 1000;
      const fling = drag.lock === 'x' && dtS > 0.01 && performance.now() - b[0] < 80 ? (b[1] - a[1]) / dtS : 0;
      drag = null; v = Math.max(-2600, Math.min(2600, fling)); resumeAt = performance.now() + (Math.abs(v) > 200 ? 900 : 1400); kick(); };
    // Trackpad / shift-wheel side scrolling moves the strip too.
    track.addEventListener('wheel', e => { if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; e.preventDefault(); nudge = null; x += e.deltaX; v = 0; resumeAt = performance.now() + 1200; place(); kick(); }, { passive: false });
    ['pointerup', 'pointercancel'].forEach(ev => track.addEventListener(ev, endDrag));
    track.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hovering = true; });
    track.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hovering = false; endDrag(); kick(); });
    track.addEventListener('focusin', () => { hovering = true; });
    track.addEventListener('focusout', () => { hovering = false; kick(); });
    const wrap = h('div', { class: 'carousel' }, track,
      h('button', { class: 'icon-btn car-nav prev', type: 'button', 'aria-label': 'Previous photos', onclick: () => { stepBy(-1); kick(); } }, icon('back')),
      h('button', { class: 'icon-btn car-nav next', type: 'button', 'aria-label': 'Next photos', onclick: () => { stepBy(1); kick(); } }, icon('arrow')));
    $('#gallery').className = 'gallery-car';
    $('#gallery').replaceChildren(chips, wrap);
    show(0);
    if ('IntersectionObserver' in window) new IntersectionObserver(es => { visible = es[0].isIntersecting; kick(); }).observe(wrap); else { visible = true; kick(); }
    document.addEventListener('visibilitychange', kick);
    lb.addEventListener('close', kick);
    let rw = innerWidth; addEventListener('resize', () => { if (Math.abs(innerWidth - rw) > 40) { rw = innerWidth; build(); } });
    clearInterval(carTimer);
  }
  const lb = $('#lightbox'); let LB = { box: null, i: 0 };
  function lbShow() {
    const { box, i } = LB, p = box.photos[i];
    $('#lbMedia').replaceChildren(h('img', { src: p.image_url, alt: `${box.title}, photo ${i + 1}` }),
      box.photos.length > 1 ? h('button', { class: 'icon-btn lb-nav prev', type: 'button', 'aria-label': 'Previous photo', onclick: () => lbStep(-1) }, icon('back')) : null,
      box.photos.length > 1 ? h('button', { class: 'icon-btn lb-nav next', type: 'button', 'aria-label': 'Next photo', onclick: () => lbStep(1) }, icon('arrow')) : null);
    const label = LB.labels ? LB.labels[i] : box.title;
    $('#lbCap').textContent = box.photos.length > 1 ? `${label} · ${i + 1} of ${box.photos.length}` : label;
    const nx = box.photos[(i + 1) % box.photos.length]; if (nx) { const pre = new Image(); pre.src = nx.image_url; }
  }
  function lbStep(d) { const n = LB.box.photos.length; LB.i = (LB.i + d + n) % n; lbShow(); }
  function openLightbox(box, idx) {
    if (!box.photos.length) {
      $('#lbMedia').replaceChildren(placeholderArt(idx), h('div', { class: 'lb-ph-text' }, h('div', {}, h('b', {}, box.title), 'Placeholder tile. Real photo coming soon.')));
      $('#lbCap').textContent = box.title; lb.showModal(); return;
    }
    LB = { box, i: 0 }; lbShow(); lb.showModal();
  }
  lb.addEventListener('keydown', e => { if (!LB.box || LB.box.photos.length < 2) return; if (e.key === 'ArrowRight') lbStep(1); if (e.key === 'ArrowLeft') lbStep(-1); });
  let tx = null;
  lb.addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', e => { if (tx == null || !LB.box || LB.box.photos.length < 2) return; const dx = e.changedTouches[0].clientX - tx; tx = null; if (Math.abs(dx) > 40) lbStep(dx < 0 ? 1 : -1); });
  $('#lbClose').addEventListener('click', () => lb.close());
  lb.addEventListener('click', e => { if (e.target === lb) lb.close(); });

  // ---------------- Reviews ----------------
  function renderReviews() {
    const withText = state.reviews.filter(r => (r.body || '').trim());
    const cap = matchMedia('(max-width: 760px)').matches ? 3 : 6, list = state.showAllReviews ? withText : withText.slice(0, cap);
    const more = $('#moreReviews');
    if (more) { more.hidden = withText.length <= cap; more.textContent = state.showAllReviews ? 'Show fewer' : 'Read more reviews'; more.onclick = () => { state.showAllReviews = !state.showAllReviews; renderReviews(); if (!state.showAllReviews) $('#reviews').scrollIntoView({ behavior: 'smooth' }); }; }
    $('#reviewList').replaceChildren(...list.map(r => h('article', { class: 'review', 'data-reveal': '' },
      h('span', { class: 'stars', 'aria-label': `${r.rating} out of 5 stars` }, '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating)),
      h('q', {}, r.body),
      r.reply ? h('p', { class: 'reply' }, 'Miguel: ' + r.reply) : null,
      h('div', { class: 'who' }, h('span', { class: 'av', 'aria-hidden': 'true' }, (r.display_name || 'C')[0]), h('span', {}, h('b', {}, r.display_name), h('br'), h('span', { class: 'src' }, [r.label, r.created_at ? T.date(r.created_at, { month: 'short', year: 'numeric' }) : ''].filter(Boolean).join(' · ')))))));
    const s = state.settings; if (!s) return;
    const site = state.reviews.filter(r => r.source === 'site');
    const count = (+s.booksy_review_count || 0) + site.length;
    const avg = count ? (((+s.booksy_rating || 5) * (+s.booksy_review_count || 0)) + site.reduce((t, r) => t + r.rating, 0)) / count : 5;
    $('#ratingBadge .rating-n').textContent = avg.toFixed(1);
    $('#ratingCount').textContent = `${count} reviews`;
    $('#heroRating').textContent = `${avg.toFixed(1)} · ${count} reviews`;
    const ha = $('#heroAvg'); if (ha) ha.textContent = avg.toFixed(1);
  }

  // ---------------- Prices from the database ----------------
  function renderPrices() {
    const mains = state.services.filter(s => !s.is_addon && s.bookable && s.active);
    const first = mains.find(s => s.first_visit_only) || mains.find(s => s.new_client_price != null);
    const back = mains.find(s => !s.first_visit_only && !s.on_request && !/hometown/i.test(s.name)) || first;
    const home = mains.find(s => /hometown/i.test(s.name));
    if (first || back) {
      const feat = $('.price-card.feature'); const b = $$('.pc-prices .big', feat);
      const firstPrice = first ? (first.first_visit_only ? first.price : (first.new_client_price ?? first.price)) : back.price;
      if (b[0]) b[0].textContent = money(firstPrice);
      if (b[1] && back) b[1].textContent = money(back.price);
      $('.tag', feat).textContent = `Up to ${(back || first).duration_min} min`;
    }
    if (home) {
      const hp = $('.ht-price'); if (hp) hp.textContent = `${money(home.price)} · up to ${home.duration_min} min`;
      const hb = $('#homeBook'); if (hb) { hb.dataset.svc = home.id; hb.textContent = 'Book a hometown cut'; }
      const hd = $('#homeDays'), days = svcDays(home.id);
      if (hd) { hd.hidden = !days.length; hd.textContent = days.length ? `Next trip: ${listDays(days)}${T.placeOfDay(days[0]) ? ' in ' + T.placeOfDay(days[0]) : ''}. Those days are just for hometown cuts.` : ''; }
      $$('[data-home]').forEach(x => { x.dataset.svc = home.id; });
    }
    // Skip the Line card: its button opens the booking sheet with it picked (hidden if it's turned off)
    const rush = mains.find(s => s.on_request); const rc = $('#rushCard');
    if (rc) {
      rc.hidden = !rush;
      if (rush) { $('.big', rc).textContent = money(rush.price); $$('[data-rush]').forEach(x => { x.dataset.svc = rush.id; }); }
    }
    const adds = state.services.filter(s => s.is_addon && s.active);
    if (adds.length) $('.addon-list').replaceChildren(...adds.map(a => h('li', {}, h('span', {}, a.name), h('b', {}, '+' + money(a.price)))));
  }

  // ---------------- Top banner: news for clients + fully booked ----------------
  // News shows from the day the site goes live through `until` (Salt Lake time), then hides on its own.
  // To post new news, change the text and date here.
  const NEWS = { until: '2026-12-27', bold: '', text: 'I\u2019m home cutting in VA Dec\u00a023, 24, 26 and\u00a027.', link: 'Get a hometown cut', href: '#hometown' };
  const IG = 'https://instagram.com/lopezcuts.dmv';
  function showNotice() {
    const n = $('#siteNotice'); if (!n) return;
    const parts = [];
    if (NEWS && T.today() <= NEWS.until) parts.push(h('span', { class: 'news' }, NEWS.bold ? h('b', {}, NEWS.bold) : '', NEWS.bold ? ' ' : '', NEWS.text, ' ', h('a', { href: NEWS.href }, NEWS.link)));
    if (state.full) parts.push(h('span', {}, h('b', {}, 'No open times right now.'), ' Text Miguel or ', h('a', { href: IG, target: '_blank', rel: 'noopener' }, 'DM @lopezcuts.dmv'), ' to get on the list.'));
    n.hidden = !parts.length; n.replaceChildren(...parts);
  }
  showNotice(); // the news line does not depend on the calendar, so show it right away (no page jump when it appears)
  // When nothing is open, every booking button says Fully booked and can't be tapped.
  function setFull(on) {
    state.full = on; document.body.classList.toggle('is-full', on);
    const st = $('#seeTimes'); if (st) st.hidden = on;  // only shown when there are open times
    // Skip the Line has no times to fill up, so its button stays open even when every time is taken
    $$('[data-book]:not([data-rush])').forEach(b => {
      if (on) {
        if (!('origHtml' in b.dataset)) b.dataset.origHtml = b.innerHTML;
        b.setAttribute('aria-disabled', 'true'); b.tabIndex = -1; if (b.tagName === 'BUTTON') b.disabled = true;
        if (b.classList.contains('fit-row')) { const p = b.querySelector('.fit-p'); if (p) p.textContent = 'Fully booked'; }
        else if (b.classList.contains('btn') || b.classList.contains('link-btn')) b.textContent = 'Fully booked';
      } else if ('origHtml' in b.dataset) {
        b.innerHTML = b.dataset.origHtml; delete b.dataset.origHtml; b.removeAttribute('aria-disabled'); b.removeAttribute('tabindex'); if (b.tagName === 'BUTTON') b.disabled = false;
      }
    });
    showNotice();
  }
  document.addEventListener('click', e => { if (state.full && e.target.closest('[data-book]:not([data-rush])')) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  // ---------------- Next opening ----------------
  const winDays = () => Math.min((+state.settings?.booking_window_days || 90) + 1, 93);
  async function nextOpening() {
    const staff = state.staff[0]; const cut = state.services.find(s => !s.is_addon && s.bookable && !s.special_days_only && !s.on_request) || state.services.find(s => !s.is_addon && s.bookable && !s.on_request);
    showNotice();
    if (!staff || !cut) return;
    const noTimes = () => {
      setFull(true); window.LC_NEXT = { full: true }; dispatchEvent(new CustomEvent('lc:next', { detail: window.LC_NEXT }));
      $('#nextWhen').textContent = 'No open times right now'; $('#nextSub').replaceChildren('Text Miguel or ', h('a', { href: IG, target: '_blank', rel: 'noopener' }, 'DM @lopezcuts.dmv'), ' to get on the list');
    };
    if (state.settings && !state.settings.booking_open) { noTimes(); return; }
    try {
      const days = await cal('get_open_days', { p_staff_id: staff.id, p_from: T.today(), p_days: winDays(), p_duration: cut.duration_min });
      const d = days.find(x => x.openings > 0 && svcOk(x.day, cut.id));
      if (!d) { noTimes(); return; }
      setFull(false);
      const slots = await cal('get_available_slots', { p_staff_id: staff.id, p_day: d.day, p_duration: cut.duration_min });
      const s = slots[0]; if (!s) return;
      const rel = d.day === T.today() ? 'Today' : d.day === T.addDays(T.today(), 1) ? 'Tomorrow' : T.dayLabel(d.day, { weekday: 'long' });
      const date = rel === 'Today' || rel === 'Tomorrow' ? `${rel}, ${T.dayLabel(d.day, { month: 'short', day: 'numeric' })}` : T.dayLabel(d.day, { weekday: 'short', month: 'short', day: 'numeric' });
      $('#nextWhen').replaceChildren(h('small', {}, date), h('em', {}, T.time(s) + zt(s)));
      const left = `${d.openings} ${d.openings === 1 ? 'spot' : 'spots'} left that day`;
      const sub = $('#nextSub'), cd = h('b', {}); sub.replaceChildren('Opens in ', cd, ' · ' + left);
      const at = new Date(s).getTime();
      const tick = () => { const ms = at - Date.now(); if (ms <= 0) { cd.textContent = 'now'; return; }
        const dd = Math.floor(ms / 864e5), hh = Math.floor(ms % 864e5 / 36e5), mm = Math.floor(ms % 36e5 / 6e4), ss = Math.floor(ms % 6e4 / 1e3);
        const th = dd * 24 + hh; cd.textContent = th >= 48 ? `${dd} days` : th ? `${th}h ${String(mm).padStart(2, '0')}m` : `${mm}m ${String(ss).padStart(2, '0')}s`; };
      tick(); clearInterval(nextOpening.t); nextOpening.t = setInterval(tick, 1000);
      const btn = $('#nextBtn'); btn.dataset.slot = s; btn.dataset.day = d.day;
      window.LC_NEXT = { at: s, when: rel, time: T.time(s) + zt(s) }; dispatchEvent(new CustomEvent('lc:next', { detail: window.LC_NEXT }));
      btn.replaceChildren(`Grab ${T.time(s)}${zt(s)}`, icon('arrow'));
    } catch (e) { $('#nextWhen').textContent = 'Book online'; $('#nextSub').textContent = 'See all open times'; }
  }

  // =====================================================================
  //  Booking sheet
  // =====================================================================
  const sheet = $('#sheet'), body = $('#sheetBody'), nextBtn = $('#sheetNext'), backBtn = $('#sheetBack');
  const B = { step: 0, serviceId: null, addons: new Set(), staffId: null, day: null, slot: null, days: [], slots: null, form: { name: '', phone: '', email: '', note: '', remember: true }, result: null, error: '' };
  // "How did you find me?" Links like lopezcuts.com/?src=ig (Instagram bio) or ?src=flyer (QR code) pre-fill the answer.
  const FOUND = [['instagram', 'Instagram'], ['friend', 'A friend told me'], ['snapchat', 'Snapchat'], ['tiktok', 'TikTok'], ['google', 'Google search'], ['flyer', 'Flyer or QR code'], ['booksy', 'Booksy'], ['other', 'Something else']];
  const SRC_ALIAS = { ig: 'instagram', insta: 'instagram', instagram: 'instagram', friend: 'friend', ref: 'friend', referral: 'friend', snap: 'snapchat', snapchat: 'snapchat', tiktok: 'tiktok', tt: 'tiktok', google: 'google', gbp: 'google', maps: 'google', qr: 'flyer', flyer: 'flyer', poster: 'flyer', booksy: 'booksy' };
  try {
    const qs = new URLSearchParams(location.search); const raw = String(qs.get('src') || qs.get('utm_source') || '').toLowerCase();
    if (SRC_ALIAS[raw]) sessionStorage.setItem('lopezcuts-src', SRC_ALIAS[raw]);
    B.form.found = sessionStorage.getItem('lopezcuts-src') || '';
  } catch { B.form.found = ''; }
  // Bring a friend: lopezcuts.com/?ref=CODE (from a client's booking link or thank-you text).
  // The code is kept on this device for 60 days and linked to the booking right after it goes through.
  const FRIEND_KEY = 'lopezcuts-friend';
  const friendCode = () => { try { const f = JSON.parse(localStorage.getItem(FRIEND_KEY) || 'null'); return f && /^[A-Z0-9]{6}$/.test(f.code) && Date.now() - f.at < 60 * 864e5 ? f.code : ''; } catch { return ''; } };
  let friendArrived = false;
  try {
    const code = String(new URLSearchParams(location.search).get('ref') || '').trim().toUpperCase();
    if (/^[A-Z0-9]{6}$/.test(code)) {
      friendArrived = true;
      localStorage.setItem(FRIEND_KEY, JSON.stringify({ code, at: Date.now() }));
      try { sessionStorage.setItem('lopezcuts-src', 'friend'); } catch { }
      if (!B.form.found) B.form.found = 'friend';
    }
  } catch { }
  if (friendArrived) setTimeout(() => toast('A friend sent you! Your first cut with Miguel is $25.'), 900);
  const STEPS = ['Choose your service', 'Pick a time', 'Your details', 'You\'re booked'];
  const svc = () => state.services.find(s => s.id === B.serviceId);
  // Skip the Line: no time to pick. The client says the day they need it by and Miguel reaches out with a time.
  const isRush = () => !!svc()?.on_request;
  const addonList = () => state.services.filter(s => s.is_addon && s.active && s.bookable);
  const duration = () => (svc()?.duration_min || 40) + addonList().filter(a => B.addons.has(a.id)).reduce((t, a) => t + a.duration_min, 0);
  const addonsPrice = () => addonList().filter(a => B.addons.has(a.id)).reduce((t, a) => t + +a.price, 0);

  try { const saved = JSON.parse(localStorage.getItem('lopezcuts-me') || 'null'); if (saved) Object.assign(B.form, saved); } catch { }
  // Returning on the same device: details are already filled in, so the last step shows a short "Welcome back" card instead of the form.
  const validEmail = v => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v || '').trim());
  // A returning client can book with just their first and last name: the booking system finds them on Miguel's client
  // list and uses the number and email already on file (never sent back to the browser). `quick` marks a device that
  // was remembered that way, so it has no number or email saved.
  const twoNames = () => B.form.name.trim().split(/\s+/).filter(Boolean).length >= 2;
  const knownClient = () => twoNames() && (B.form.quick || (!!LC.normPhone(B.form.phone) && validEmail(B.form.email)));
  B.known = knownClient(); B.editMe = false; B.quickMode = null;
  const quickDefault = () => { const s = svc(); return !!s && !s.first_visit_only && !s.on_request && !s.special_days_only && state.services.some(x => x.first_visit_only && x.active); };
  const firstName = () => { const n = B.form.name.trim().split(' ')[0]; return n.charAt(0).toUpperCase() + n.slice(1); };
  const usingQuick = () => (B.quickMode == null ? quickDefault() : B.quickMode);
  // True when this booking goes in without an email typed (short form, or a device remembered from the short form).
  const noEmail = () => (B.known && !B.editMe && knownClient()) ? !!B.form.quick : usingQuick();
  // Reference photo: picked on /portfolio ("Use as my reference") or inside the booking sheet.
  // It rides along in the booking note as "Reference photo: <url>", and the owner dashboard shows the picture.
  const readRef = () => { try { const r = JSON.parse(localStorage.getItem('lopezcuts-ref') || 'null'); return r && r.url ? r : null; } catch { return null; } };
  const saveRef = r => { B.ref = r; try { r ? localStorage.setItem('lopezcuts-ref', JSON.stringify(r)) : localStorage.removeItem('lopezcuts-ref'); } catch { } };
  B.ref = readRef(); B.picking = false; B.pickCat = 'All';
  const absUrl = u => { try { return new URL(u, location.origin).href; } catch { return u; } };

  function openBooking(opts = {}) {
    if (!state.services.length) { toast('Loading services, try again in a second'); return; }
    const mains = state.services.filter(s => !s.is_addon && s.bookable && s.active);
    // Nobody gets a service picked for them: the client chooses (unless a button names one, like Hometown or Book this again).
    if (opts.serviceId) { B.serviceId = opts.serviceId; B.slot = null; }
    if (B.serviceId && !mains.some(s => s.id === B.serviceId)) B.serviceId = null;
    B.staffId = B.staffId || state.staff[0]?.id;
    B.error = ''; B.result = null; B.step = 0; B.picking = false; B.ref = readRef() || B.ref;
    if (opts.addons) B.addons = new Set(opts.addons.filter(id => addonList().some(a => a.id === id)));
    if (opts.note != null) B.form.note = opts.note;
    if (opts.ref) B.ref = opts.ref;
    // "Next opening" button: hold that day and time while the client picks a service.
    B.hold = opts.day && opts.slot ? { day: opts.day, slot: opts.slot } : null;
    B.held = B.hold; // kept so the time comes back if they pick Skip the Line or Hometown and then change their mind
    if (B.hold) { B.day = B.hold.day; B.slot = B.hold.slot; }
    lastStepKey = null; sheet.showModal(); render();
  }
  $$('[data-book]').forEach(b => b.addEventListener('click', e => { if (b.id === 'homeBook' && !b.dataset.svc) return; if ('home' in b.dataset && !b.dataset.svc) { e.preventDefault(); document.getElementById('book')?.scrollIntoView({ behavior: 'smooth' }); return; } e.preventDefault(); openBooking(b.dataset.slot ? { day: b.dataset.day, slot: b.dataset.slot } : b.dataset.svc ? { serviceId: b.dataset.svc } : {}); }));
  $('#sheetClose').addEventListener('click', () => sheet.close());
  sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
  sheet.addEventListener('close', () => { if (location.hash.startsWith('#manage-') || location.hash === '#book' || location.hash === '#appointment') history.replaceState(null, '', location.pathname + location.search); });
  backBtn.addEventListener('click', () => go(B.step === 2 && isRush() ? 0 : B.step - 1));
  nextBtn.addEventListener('click', () => next());

  function go(step) { B.step = Math.max(0, step); B.error = ''; render(); body.scrollTop = 0; if (B.step === 1) loadDays(); }

  function header(title, stepTxt, pct) {
    $('#sheetTitle').textContent = title; $('#sheetStep').textContent = stepTxt; $('#progressBar').style.transform = `scaleX(${pct / 100})`;
  }
  let lastStepKey = null;
  function render() {
    const s = B.step;
    backBtn.hidden = !(s === 1 || s === 2);
    $('#sheetFoot').hidden = s === 3 || s === 9 || (s === 2 && B.picking);
    const rush = isRush() && s <= 3;
    const title = s === 2 && B.picking ? 'Pick your reference' : rush && s === 3 ? 'Request sent' : (STEPS[s] || 'Your booking');
    header(title, s < 3 ? (rush ? `Step ${s === 0 ? 1 : 2} of 2` : `Step ${s + 1} of 3`) : (s === 3 ? (rush ? 'Sent' : 'Confirmed') : 'Manage'), s < 3 ? (rush ? (s === 0 ? 50 : 100) : (s + 1) * 33.4) : 100);
    const view = s === 0 ? stepService() : s === 1 ? stepTime() : s === 2 ? stepDetails() : s === 3 ? stepDone() : null;
    // The slide-in plays when the step changes, not on every tap inside a step (that made each pick fade the whole list out and back).
    const stepKey = s + (B.picking ? 'p' : '');
    if (view) { const wrap = h('div', { class: 'step-anim' + (stepKey === lastStepKey ? ' still' : '') }, view); body.replaceChildren(wrap); lastStepKey = stepKey; }
    paintFoot();
    if (s === 0) warmTimes();
  }
  function paintFoot() {
    const s = svc();
    if (!s) { $('#footSum').replaceChildren(h('b', {}, 'Pick a service'), h('br'), B.hold ? `${T.dayLabel(B.hold.day, { weekday: 'short', month: 'short', day: 'numeric' })} at ${T.time(B.hold.slot)}${zt(B.hold.slot)} is held for you` : 'Then choose a day and time'); nextBtn.textContent = 'Continue'; nextBtn.disabled = true; return; }
    if (s.on_request) {
      $('#footSum').replaceChildren(h('b', {}, s.name + (B.addons.size ? ' + ' + addonList().filter(a => B.addons.has(a.id)).map(a => a.name).join(' + ') : '')), h('br'), `No time to pick · ${money(+s.price + addonsPrice())}`);
      nextBtn.textContent = B.step === 2 ? 'Send request' : 'Continue'; nextBtn.disabled = !!B.busy; return;
    }
    const base = s.new_client_price != null ? `${money(s.new_client_price + addonsPrice())} first visit · ${money(+s.price + addonsPrice())} after` : money(+s.price + addonsPrice());
    const when = B.slot ? `${T.dayLabel(B.day, { weekday: 'short', month: 'short', day: 'numeric' })} at ${T.time(B.slot)}${zt(B.slot)}` : `${duration()} min`;
    $('#footSum').replaceChildren(h('b', {}, s.name + (B.addons.size ? ' + ' + addonList().filter(a => B.addons.has(a.id)).map(a => a.name).join(' + ') : '')), h('br'), `${when} · ${base}`);
    nextBtn.textContent = B.step === 2 ? 'Book it' : 'Continue';
    nextBtn.disabled = (B.step === 1 && !B.slot) || B.busy;
  }

  function stepService() {
    const mains = state.services.filter(s => !s.is_addon && s.bookable && s.active);
    // With a time held, Skip the Line and Hometown still show: picking one lets go of the held time (it comes back if they switch back).
    const fits = s => !B.held || (!s.on_request && svcOk(B.held.day, s.id));
    const pick = s => { B.serviceId = s.id; if (B.held) { B.hold = fits(s) ? B.held : null; B.day = B.hold ? B.hold.day : null; } B.slot = B.hold ? B.hold.slot : null; render(); };
    const adds = addonList();
    return [
      B.ref ? h('div', { class: 'ref-box', style: 'margin-bottom:12px' }, h('div', { class: 'ref-row' }, h('img', { src: B.ref.url, alt: '' }), h('div', {}, h('b', {}, 'Reference added'), h('span', { class: 'muted small' }, `${B.ref.cat || 'Your pick'}. Change it on the last step.`)), h('button', { class: 'btn sm ghost-dark ref-remove', type: 'button', 'aria-label': 'Remove reference photo', onclick: () => { saveRef(null); render(); } }, 'Remove'))) : null,
      B.hold ? h('div', { class: 'hold-note' }, icon('clock'), h('span', {}, h('b', {}, `${T.dayLabel(B.hold.day, { weekday: 'long', month: 'short', day: 'numeric' })} at ${T.time(B.hold.slot)}${zt(B.hold.slot)}`), ' is saved for you. Pick your service to keep going.')) : null,
      !B.hold && B.held && svc() ? h('div', { class: 'hold-note' }, icon('clock'), h('span', {}, isRush() ? h('b', {}, 'Skip the Line has no time to pick.') : h('b', {}, /hometown/i.test(svc().name) ? 'Hometown cuts have their own days.' : 'This one has its own days.'), isRush() ? ' Tell me when you need it by on the next step.' : ' Pick your day on the next step.')) : null,
      h('p', { class: 'opt-label' }, 'Service'),
      h('div', { class: 'svc-list', role: 'radiogroup', 'aria-label': 'Service' }, mains.map(s => h('button', { class: 'svc', type: 'button', role: 'radio', 'aria-checked': String(B.serviceId === s.id), onclick: () => pick(s) },
        h('span', { class: 'box' }, icon('check')),
        h('span', { class: 'grow' }, h('span', { class: 'nm' }, s.name, s.on_request ? h('span', { class: 'rush-tag' }, 'ASAP') : null), h('span', { class: 'ds' }, s.special_days_only ? (svcDays(s.id).length ? `Only ${listDays(svcDays(s.id))}${T.placeOfDay(svcDays(s.id)[0]) ? ' in ' + T.placeOfDay(svcDays(s.id)[0]) : ''}` : 'No hometown days open right now') : s.description)),
        h('span', { class: 'pr' }, s.new_client_price != null ? [money(s.new_client_price), h('small', {}, `first visit · ${money(s.price)} after`)] : money(s.price))))),
      adds.length ? h('p', { class: 'opt-label' }, 'Add-ons (optional)') : null,
      adds.length ? h('div', { class: 'svc-list' }, adds.map(a => h('button', { class: 'svc multi', type: 'button', 'aria-pressed': String(B.addons.has(a.id)), onclick: () => { B.addons.has(a.id) ? B.addons.delete(a.id) : B.addons.add(a.id); B.slot = B.hold ? B.hold.slot : null; render(); } },
        h('span', { class: 'box' }, icon('check')),
        h('span', { class: 'grow' }, h('span', { class: 'nm' }, a.name), h('span', { class: 'ds' }, a.description)),
        h('span', { class: 'pr' }, '+' + money(a.price))))) : null,
      state.staff.length > 1 ? [h('p', { class: 'opt-label' }, 'Barber'), h('div', { class: 'chips' }, state.staff.map(st => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(B.staffId === st.id), onclick: () => { B.staffId = st.id; B.slot = null; render(); } }, st.display_name)))] : null,
    ];
  }

  // Fetch ahead: as soon as a service is chosen, its open days and the times for the first few open days
  // are on their way, so the next screen is ready when Next is tapped.
  function warmTimes() {
    try {
      if (!B.staffId || !svc() || isRush()) return;
      const sid = B.serviceId, staff = B.staffId, dur = duration();
      cal('get_open_days', { p_staff_id: staff, p_from: T.today(), p_days: winDays(), p_duration: dur })
        .then(days => (days || []).filter(d => d.openings && svcOk(d.day, sid)).slice(0, 3).forEach(d => warm('get_available_slots', { p_staff_id: staff, p_day: d.day, p_duration: dur })))
        .catch(() => { });
    } catch { }
  }
  async function loadDays() {
    B.days = []; B.slots = null; render();
    try {
      B.days = (await cal('get_open_days', { p_staff_id: B.staffId, p_from: T.today(), p_days: winDays(), p_duration: duration() }))
        .filter(d => svcOk(d.day, B.serviceId));
      if (!B.day || !B.days.some(d => d.day === B.day && d.openings)) B.day = (B.days.find(d => d.openings) || {}).day || null;
      if (B.step !== 1) return; render(); if (B.day) loadSlots();
    } catch (e) { B.error = e.message; render(); }
  }
  async function loadSlots() {
    B.slots = null; render();
    try {
      const day = B.day; const list = await cal('get_available_slots', { p_staff_id: B.staffId, p_day: day, p_duration: duration() });
      if (B.day !== day) return; // a newer tap already moved on
      B.slots = list;
      // The next couple of open days are fetched ahead, so going day by day never waits.
      { const i = B.days.findIndex(d => d.day === day), dur = duration(); B.days.slice(i + 1).filter(d => d.openings).slice(0, 2).forEach(d => warm('get_available_slots', { p_staff_id: B.staffId, p_day: d.day, p_duration: dur })); }
      if (B.slot && !B.slots.includes(B.slot)) B.slot = null;
      if (B.step === 1) render();
      const sel = $('.day[aria-pressed="true"]', body); sel?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduced ? 'auto' : 'smooth' });
    } catch (e) { B.error = e.message; render(); }
  }
  function stepTime() {
    const out = [];
    if (B.error) out.push(h('div', { class: 'err', role: 'alert' }, B.error));
    out.push(h('p', { class: 'opt-label' }, 'Day'));
    out.push(B.days.length ? h('div', { class: 'days', role: 'group', 'aria-label': 'Choose a day' }, B.days.map(d => h('button', { class: 'day' + (T.special[d.day] ? ' away' : ''), type: 'button', disabled: !d.openings, 'aria-pressed': String(B.day === d.day), 'aria-label': `${T.dayLabel(d.day, { weekday: 'long', month: 'long', day: 'numeric' })}, ${d.openings ? d.openings + ' open' : 'no openings'}`, onpointerdown: () => { if (d.openings) warm('get_available_slots', { p_staff_id: B.staffId, p_day: d.day, p_duration: duration() }); }, onclick: () => { B.day = d.day; B.slot = null; loadSlots(); } },
      h('span', { class: 'dw' }, d.day === T.today() ? 'Today' : T.dayLabel(d.day, { weekday: 'short' })), h('span', { class: 'dn' }, T.dayLabel(d.day, { day: 'numeric' })), h('span', { class: 'do' }, d.openings ? `${d.openings} open` : 'No times'))))
      : h('div', { class: 'days' }, Array.from({ length: 6 }, () => h('div', { class: 'skeleton', style: 'width:70px;height:84px;flex:none' }))));
    if (!B.days.length) return out;
    if (!B.day) { out.push(h('div', { class: 'empty-slots' }, 'No openings in the next few weeks. DM @lopezcuts.dmv on Instagram and Miguel will try to fit you in.')); return out; }
    out.push(h('p', { class: 'opt-label' }, T.dayLabel(B.day, { weekday: 'long', month: 'long', day: 'numeric' })));
    if (T.placeOfDay(B.day) || zt(B.day)) out.push(h('p', { class: 'away-note' }, icon('pin'), h('span', {}, h('b', {}, T.placeOfDay(B.day) ? 'In ' + T.placeOfDay(B.day) : 'Away day'), zt(B.day) ? ` · times are ${ZONE_WORDS[T.tzOfDay(B.day)] || zt(B.day).trim()}` : '')));
    if (!B.slots) { out.push(h('div', { class: 'slots' }, Array.from({ length: 8 }, () => h('div', { class: 'skeleton' })))); return out; }
    if (!B.slots.length) { out.push(h('div', { class: 'empty-slots' }, 'That day just filled up. Try another day.')); return out; }
    const groups = { Morning: [], Afternoon: [], Evening: [] };
    B.slots.forEach(s => { const m = T.minutes(s); (m < 720 ? groups.Morning : m < 1020 ? groups.Afternoon : groups.Evening).push(s); });
    Object.entries(groups).forEach(([g, list]) => {
      if (!list.length) return;
      out.push(h('div', { class: 'slot-group' }, h('span', { class: 'muted small' }, g), h('div', { class: 'slots' }, list.map(s => h('button', { class: 'slot', type: 'button', 'aria-pressed': String(B.slot === s), onclick: ev => { B.slot = s; $$('.slot', body).forEach(x => x.setAttribute('aria-pressed', 'false')); ev.currentTarget.setAttribute('aria-pressed', 'true'); paintFoot(); } }, T.time(s))))));
    });
    return out;
  }
  function refField() {
    const pick = () => { B.picking = true; render(); body.scrollTop = 0; };
    if (B.ref) return h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Reference photo'),
      h('div', { class: 'ref-box' }, h('div', { class: 'ref-row' }, h('img', { src: B.ref.url, alt: `Reference: ${B.ref.cat || 'haircut'}` }), h('div', {}, h('b', {}, B.ref.cat || 'Your reference'), h('span', { class: 'muted small' }, 'Miguel will see this photo with your booking.'))),
        h('div', { class: 'ref-tools' }, h('button', { class: 'btn sm', type: 'button', onclick: pick }, 'Change'), h('button', { class: 'btn sm', type: 'button', onclick: () => { saveRef(null); render(); } }, 'Remove'))));
    return h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Reference photo (recommended)'),
      h('div', { class: 'ref-box' }, h('span', { class: 'muted small' }, 'Got a cut in mind? Pick one from Miguel\'s portfolio so he knows exactly what you want. You can also bring or text your own pic.'),
        h('div', { class: 'ref-tools' }, (state.portfolioAll || []).length ? h('button', { class: 'btn gold sm', type: 'button', onclick: pick }, 'Pick from portfolio') : null)));
  }
  function stepPick() {
    const all = state.portfolioAll || [];
    const cat = p => (p.category || p.title || 'Cuts').trim();
    const cats = ['All', ...new Set(all.map(cat))];
    const list = (B.pickCat === 'All' ? all : all.filter(p => cat(p) === B.pickCat)).slice().sort((a, b) => (new Date(b.created_at || 0) - new Date(a.created_at || 0)) || ((b.sort || 0) - (a.sort || 0)));
    return h('div', { class: 'ref-pick' },
      h('p', { class: 'muted small', style: 'margin:0' }, 'Tap the cut you want. Newest first.'),
      h('div', { class: 'ref-chips', role: 'group', 'aria-label': 'Filter by cut' }, cats.map(c => h('button', { type: 'button', 'aria-pressed': String(B.pickCat === c), onclick: () => { B.pickCat = c; render(); } }, c))),
      h('div', { class: 'ref-grid' }, list.map(p => h('button', { type: 'button', 'aria-pressed': String(B.ref?.url === absUrl(p.image_url)), 'aria-label': `Use this ${cat(p)} as my reference`, onclick: () => { saveRef({ id: p.id, url: absUrl(p.image_url), cat: cat(p) }); B.picking = false; render(); body.scrollTop = body.scrollHeight; } },
        h('img', { src: p.image_url, alt: cat(p), loading: 'lazy' })))),
      h('button', { class: 'btn sm', type: 'button', style: 'justify-self:start', onclick: () => { B.picking = false; render(); } }, 'Back to my details'));
  }
  function rushFields() {
    const f = B.form; const today = T.today(); const max = T.addDays(today, +state.settings?.booking_window_days || 90);
    const set = v => { f.needBy = v; if (B.error) { B.error = ''; body.querySelector('.err')?.remove(); } const inp = $('#bNeedBy'); if (inp) inp.value = v; $$('.need-chips button', body).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.day === v))); };
    const quick = [[today, 'Today'], [T.addDays(today, 1), 'Tomorrow'], [T.addDays(today, 2), T.dayLabel(T.addDays(today, 2), { weekday: 'short' })], [T.addDays(today, 3), T.dayLabel(T.addDays(today, 3), { weekday: 'short' })]];
    return [
      h('div', { class: 'field' }, h('label', { for: 'bNeedBy' }, 'When do you need it by?'),
        h('div', { class: 'need-chips', role: 'group', 'aria-label': 'Quick pick' }, quick.map(([d, l]) => h('button', { type: 'button', 'data-day': d, 'aria-pressed': String(f.needBy === d), onclick: () => set(d) }, l))),
        h('input', { id: 'bNeedBy', type: 'date', required: true, min: today, max, value: f.needBy || '', onchange: e => set(e.target.value) }),
        h('span', { class: 'hint' }, 'Pick a day above or any date.')),
      h('div', { class: 'field' }, h('label', { for: 'bNote' }, 'Times that work for you (optional)'), h('textarea', { id: 'bNote', maxlength: '300', placeholder: 'e.g. free after 3 PM Tue or Wed. Need it before Friday\'s formal.', oninput: e => { f.note = e.target.value; } }, f.note)),
    ];
  }
  function stepDetails() {
    if (B.picking) return stepPick();
    const f = B.form;
    const bind = (k) => e => { f[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; };
    const short = B.known && !B.editMe && knownClient();
    const who = short
      ? [h('div', { class: 'welcome-back' },
          h('div', {}, h('b', {}, `Welcome back, ${firstName()}!`), h('span', { class: 'muted small' }, [fmtPhone(LC.normPhone(f.phone)) || f.phone, f.email].filter(Boolean).join(' · '))),
          h('button', { class: 'btn sm', type: 'button', onclick: () => { B.editMe = true; B.quickMode = false; render(); $('#bName')?.focus(); } }, 'Not you? Edit'))]
      : usingQuick()
      ? [h('p', { class: 'quick-lead' }, h('b', {}, 'Been here before?'), ' Just your first and last name. I already have the rest.'),
        h('div', { class: 'field' }, h('label', { for: 'bName' }, 'First and last name'), h('input', { id: 'bName', autocomplete: 'name', required: true, value: f.name, oninput: bind('name'), maxlength: '80' })),
        h('button', { class: 'link-btn quick-switch', type: 'button', onclick: () => { B.quickMode = false; B.error = ''; render(); $('#bName')?.focus(); } }, 'First time booking here? Enter your details')]
      : [h('button', { class: 'link-btn quick-switch', type: 'button', onclick: () => { B.quickMode = true; B.error = ''; render(); $('#bName')?.focus(); } }, 'Booked with Miguel before? Just use your name'),
        h('div', { class: 'field' }, h('label', { for: 'bName' }, 'First and last name'), h('input', { id: 'bName', autocomplete: 'name', required: true, value: f.name, oninput: bind('name'), maxlength: '80' })),
        h('div', { class: 'field-row' },
          h('div', { class: 'field' }, h('label', { for: 'bPhone' }, 'Mobile number'), h('input', { id: 'bPhone', type: 'tel', inputmode: 'tel', autocomplete: 'tel', required: true, placeholder: '(801) 555-1234', value: f.phone, oninput: bind('phone') }), h('span', { class: 'hint' }, 'For your confirmation text. Never shared.')),
          h('div', { class: 'field' }, h('label', { for: 'bEmail' }, 'Email'), h('input', { id: 'bEmail', type: 'email', inputmode: 'email', autocomplete: 'email', required: true, placeholder: 'you@example.com', value: f.email, oninput: bind('email'), maxlength: '200' }), h('span', { class: 'hint' }, 'For your confirmation and reminder. Never shared.')))];
    if (isRush()) return [
      B.error ? h('div', { class: 'err', role: 'alert' }, B.error) : null,
      h('div', { class: 'rush-note' }, icon('clock'), h('span', {}, h('b', {}, 'No time to pick.'), ' Leave a note with when you need it by, and I\'ll reach out to lock in your time ASAP.')),
      ...rushFields(),
      ...who,
      refField(),
      short ? null : h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'bRemember', checked: f.remember, onchange: bind('remember') }), 'Remember me on this device so booking is faster next time'),
      h('div', { class: 'summary' },
        h('div', { class: 'row' }, h('span', {}, 'Service'), h('b', {}, svc().name + (B.addons.size ? ' + ' + addonList().filter(a => B.addons.has(a.id)).map(a => a.name).join(' + ') : ''))),
        h('div', { class: 'row' }, h('span', {}, 'When'), h('b', {}, 'Miguel reaches out with a time')),
        h('div', { class: 'row' }, h('span', {}, 'Price'), h('b', {}, money(+svc().price + addonsPrice())))),
      h('p', { class: 'muted small' }, 'Miguel gets your request right away. Most get a time within 24 hours, 72 at the most, sometimes the same day. Pay at your appointment.'),
    ];
    return [
      B.error ? h('div', { class: 'err', role: 'alert' }, B.error) : null,
      ...who,
      refField(),
      h('div', { class: 'field' }, h('label', { for: 'bNote' }, 'Anything Miguel should know? (optional)'), h('textarea', { id: 'bNote', maxlength: '300', placeholder: 'Style you want, how short on the sides, first time, etc.', oninput: bind('note') }, f.note)),
      // Only asked on the First Time Haircut (most clients are regulars).
      friendCode() && svc().first_visit_only ? h('div', { class: 'friend-note' }, '🤝 A friend sent you. Your first cut with Miguel is $25.') : null,
      svc().first_visit_only ? h('div', { class: 'field' }, h('label', { for: 'bFound' }, 'How did you find Miguel? (optional)'), h('select', { id: 'bFound', onchange: bind('found') }, h('option', { value: '' }, 'Pick one'), FOUND.map(([v, l]) => h('option', { value: v, selected: f.found === v }, l)))) : null,
      short ? null : h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'bRemember', checked: f.remember, onchange: bind('remember') }), 'Remember me on this device so booking is faster next time'),
      h('div', { class: 'summary' },
        h('div', { class: 'row' }, h('span', {}, 'When'), h('b', {}, `${T.dayLabel(B.day, { weekday: 'long', month: 'short', day: 'numeric' })}, ${T.time(B.slot)}${zt(B.slot)}`)),
        T.placeOfDay(B.day) ? h('div', { class: 'row' }, h('span', {}, 'Where'), h('b', {}, T.placeOfDay(B.day))) : null,
        h('div', { class: 'row' }, h('span', {}, 'Service'), h('b', {}, svc().name + (B.addons.size ? ' + ' + addonList().filter(a => B.addons.has(a.id)).map(a => a.name).join(' + ') : ''))),
        h('div', { class: 'row' }, h('span', {}, 'Barber'), h('b', {}, (state.staff.find(s => s.id === B.staffId) || {}).display_name)),
        h('div', { class: 'row' }, h('span', {}, 'Price'), h('b', {}, svc().new_client_price != null ? `${money(+svc().new_client_price + addonsPrice())} if it's your first visit, ${money(+svc().price + addonsPrice())} if you've been before` : money(+svc().price + addonsPrice())))),
      h('p', { class: 'muted small' }, `Pay at your appointment. Need to cancel? Use your booking link up to ${state.settings?.cancel_cutoff_hours ?? 6} hours before, or reply to Miguel's text.`),
    ];
  }
  // Keep the client's details on this device (unless they unticked it) so next time is one tap.
  function rememberMe(quick) {
    const f = B.form; if (quick) { f.email = ''; f.phone = ''; } f.quick = !!quick;
    try { if (f.remember) localStorage.setItem('lopezcuts-me', JSON.stringify({ name: f.name.trim(), phone: f.phone, email: f.email, quick: f.quick, remember: true })); else localStorage.removeItem('lopezcuts-me'); } catch { }
  }
  // The short form could not be matched to the client list: fall back to the full form once, keeping what they typed.
  function quickMiss(e) {
    if (!/enter your email|valid phone/i.test(e.message)) return false;
    B.quickMode = false; B.editMe = true; B.form.quick = false; B.busy = false;
    B.error = 'I couldn\'t find that name on my list, so fill this in once and you\'re set for next time.';
    render(); body.scrollTop = 0; $('#bName')?.focus(); return true;
  }
  async function next() {
    if (B.step === 0) { if (!svc()) return; if (isRush()) return go(2); if (B.hold) B.day = B.hold.day; return go(1); }
    if (B.step === 1) { if (B.slot) go(2); return; }
    if (B.step === 2) {
      const f = B.form;
      const quick = noEmail();
      if (!twoNames()) { B.error = 'Please enter your first and last name.'; if (!quick) B.editMe = true; render(); $('#bName')?.focus(); return; }
      if (!quick && !LC.normPhone(f.phone)) { B.error = 'Please enter a valid mobile number.'; B.editMe = true; render(); $('#bPhone')?.focus(); return; }
      if (!quick && !validEmail(f.email)) { B.error = f.email.trim() ? 'That email address doesn\'t look right.' : 'Please enter your email so we can send your confirmation.'; B.editMe = true; render(); $('#bEmail')?.focus(); return; }
      if (isRush()) return sendRush();
      B.busy = true; nextBtn.disabled = true; nextBtn.textContent = 'Booking…';
      try {
        const r = await LC.rpc('book_appointment', { p_name: f.name.trim(), p_phone: quick ? null : f.phone, p_email: quick ? null : f.email.trim() || null, p_service_id: B.serviceId, p_addon_ids: [...B.addons], p_staff_id: B.staffId, p_starts_at: B.slot, p_note: (f.note.trim().slice(0, 300) + (B.ref ? `\nReference photo: ${B.ref.url}` : '')).trim().slice(0, 500) });
        rememberMe(quick);
        if (f.found && svc().first_visit_only && r?.token) LC.rpc('set_heard_from', { p_token: r.token, p_heard_from: f.found }).catch(() => { });
        const fc = friendCode();
        if (fc && r?.token) LC.rpc('set_referral', { p_token: r.token, p_code: fc }).catch(() => { }).finally(() => { try { localStorage.removeItem(FRIEND_KEY); } catch { } });
        B.known = !!f.remember && knownClient(); B.editMe = false;
        rememberBooking(r); B.result = r; B.form.note = ''; saveRef(null); B.busy = false; go(3); nextOpening();
      } catch (e) {
        if (quick && quickMiss(e)) return;
        B.busy = false; B.error = e.message;
        if (/taken/i.test(e.message)) { B.slot = null; go(1); B.error = e.message; } else { if (/name|number|email/i.test(e.message)) B.editMe = true; render(); }
      }
    }
  }
  async function sendRush() {
    const f = B.form; const today = T.today(); const quick = noEmail();
    if (!f.needBy || f.needBy < today) { B.error = f.needBy ? 'That day already passed. Pick the day you need your cut by.' : 'Pick the day you need your cut by.'; render(); $('#bNeedBy')?.focus(); body.scrollTop = 0; return; }
    B.busy = true; nextBtn.disabled = true; nextBtn.textContent = 'Sending…';
    try {
      const r = await LC.rpc('request_rush', { p_name: f.name.trim(), p_phone: quick ? null : f.phone, p_email: quick ? null : f.email.trim() || null, p_service_id: B.serviceId, p_addon_ids: [...B.addons], p_need_by: f.needBy, p_note: (f.note.trim().slice(0, 300) + (B.ref ? `\nReference photo: ${B.ref.url}` : '')).trim().slice(0, 500) });
      rememberMe(quick);
      B.known = !!f.remember && knownClient(); B.editMe = false;
      B.result = { ...r, rush: true }; B.form.note = ''; B.form.needBy = ''; saveRef(null); B.busy = false; go(3);
    } catch (e) {
      if (quick && quickMiss(e)) return;
      B.busy = false; B.error = e.message; if (/name|number|email/i.test(e.message)) B.editMe = true; render(); body.scrollTop = 0;
    }
  }
  const manageUrl = token => (LC.mode === 'live' && LC.config.siteUrl && !/localhost|127\.0\.0\.1/.test(location.host) ? location.origin + location.pathname : location.href.split('#')[0]) + '#manage-' + token;
  function gcal(r) {
    const f = d => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const p = new URLSearchParams({ action: 'TEMPLATE', text: `Lopezcuts: ${r.service}${r.addons?.length ? ' + ' + r.addons.join(' + ') : ''}`, dates: `${f(r.starts_at)}/${f(r.ends_at)}`, details: `With ${r.staff}. Miguel texts the address the morning of. Manage your booking: ${manageUrl(r.token)}`, location: T.placeOfDay(T.day(r.starts_at)) || 'Salt Lake City, UT' });
    return 'https://calendar.google.com/calendar/render?' + p;
  }
  function stepDone() {
    const r = B.result;
    if (r && r.rush) return h('div', { class: 'done' },
      h('div', { class: 'done-check' }, icon('check')),
      h('h3', {}, `Got it, ${firstName()}!`),
      h('p', { class: 'muted' }, 'Miguel just got your request and will reach out shortly to lock in your time. Usually within 24 hours, never more than 72, sometimes the same day.'),
      h('div', { class: 'big-ticket' },
        h('span', { class: 'price' }, money(r.price)),
        h('span', { class: 'when' }, 'Need it by'),
        h('span', { style: 'font:400 1.6rem/1 var(--display)' }, T.dayLabel(r.need_by, { weekday: 'long', month: 'short', day: 'numeric' })),
        h('span', { class: 'what' }, `${r.service}${r.addons?.length ? ' + ' + r.addons.join(' + ') : ''} · time coming soon`)),
      h('p', { class: 'muted small' }, 'Check your email for a copy. Once Miguel sets your time, you get a "You\'re booked" email and a reminder the day before.'),
      h('div', { class: 'done-actions' }, h('button', { class: 'btn gold', type: 'button', onclick: () => sheet.close() }, 'Done')));
    return h('div', { class: 'done' },
      h('div', { class: 'done-check' }, icon('check')),
      h('h3', {}, `See you soon, ${firstName()}!`),
      h('p', { class: 'muted' }, `Miguel will text you the morning of your appointment with the address. ${r.new_client ? (svc()?.first_visit_only ? 'First visit, so you get the first-cut price.' : '') : 'Welcome back.'}`),
      h('div', { class: 'big-ticket' },
        h('span', { class: 'price' }, money(r.price)),
        h('span', { class: 'when' }, `${T.date(r.starts_at, { weekday: 'long', month: 'short', day: 'numeric' })}`),
        h('span', { style: 'font:400 1.6rem/1 var(--display)' }, `${T.time(r.starts_at)} – ${T.time(r.ends_at)}${zt(r.starts_at)}`),
        h('span', { class: 'what' }, `${r.service}${r.addons?.length ? ' + ' + r.addons.join(' + ') : ''} · ${r.staff}${T.placeOfDay(T.day(r.starts_at)) ? ' · ' + T.placeOfDay(T.day(r.starts_at)) : ''}`)),
      h('p', { class: 'opt-label', style: 'margin-top:6px' }, 'Your booking link'),
      h('div', { class: 'linkbox' }, h('code', {}, manageUrl(r.token)), h('button', { class: 'btn sm ghost-dark', type: 'button', onclick: () => copy(manageUrl(r.token)) }, icon('copy'), 'Copy')),
      h('p', { class: 'muted small' }, 'Save it to confirm, change your time, cancel or leave a review later. Forgot your time? Tap My appointment at the top of the site and enter your number and first name.'),
      h('div', { class: 'done-actions' },
        h('a', { class: 'btn gold', href: gcal(r), target: '_blank', rel: 'noopener' }, icon('cal'), 'Add to Google Calendar'),
        h('button', { class: 'btn ghost-dark', type: 'button', onclick: () => sheet.close() }, 'Done')));
  }

  // ---------------- Cut card + bring a friend (on the client's booking link) ----------------
  function bookSame(cut) {
    const mains = state.services.filter(x => !x.is_addon && x.bookable && x.active);
    const same = mains.find(x => x.id === cut.service_id && !x.first_visit_only && !x.on_request);
    const svcId = (same || mains.find(x => !x.first_visit_only && !x.on_request && !/hometown/i.test(x.name)) || mains[0])?.id;
    const when = T.date(cut.date, { month: 'short', day: 'numeric' });
    sheet.close();
    openBooking({ serviceId: svcId, addons: cut.addon_ids || [], note: `Same as my last cut (${when}).`, ref: cut.photo ? { url: absUrl(cut.photo), cat: 'My last cut' } : null });
  }
  function cutCard(cut) {
    return h('div', { class: 'cut-card' },
      h('p', { class: 'opt-label' }, 'Your last cut'),
      h('div', { class: 'cut-row' },
        cut.photo ? h('img', { src: cut.photo, alt: 'Your last cut', loading: 'lazy' }) : null,
        h('div', {}, h('b', {}, `${cut.service || 'Haircut'} · ${T.date(cut.date, { month: 'short', day: 'numeric' })}`),
          cut.notes ? h('p', { class: 'cut-notes' }, cut.notes) : h('p', { class: 'muted small' }, 'Miguel saved a photo of this cut.'))),
      h('button', { class: 'btn gold block', type: 'button', onclick: () => bookSame(cut) }, icon('cal'), 'Book this again'),
      h('p', { class: 'muted small' }, 'Most cuts look best rebooked in 4 to 5 weeks.'));
  }
  function friendCard(bk) {
    const link = `${location.origin}/?ref=${bk.ref_code}`;
    const f = bk.friends || {}; const credit = +f.credit || 0;
    const shareText = `I get my hair cut by Miguel at Lopez Cuts. First cuts are $25. Book here:`;
    const share = async () => {
      if (navigator.share) { try { await navigator.share({ title: 'Lopez Cuts', text: shareText, url: link }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
      copy(`${shareText} ${link}`);
    };
    return h('div', { class: 'friend-card' },
      h('p', { class: 'opt-label' }, 'Bring a friend'),
      h('p', {}, credit > 0 ? `Send a friend your link. Their first cut is $25, and when they come in you get ${money(credit)} off your next cut.` : 'Send a friend your link. Their first cut is $25.'),
      f.available > 0 && credit > 0 ? h('p', { class: 'friend-earned' }, `🎉 You have ${money(f.available * credit)} off waiting. Miguel takes it off at checkout.`) : f.friends > 0 ? h('p', { class: 'muted small' }, `${f.friends} friend${f.friends === 1 ? '' : 's'} came in from your link. Thank you!`) : null,
      h('div', { class: 'linkbox' }, h('code', {}, link.replace(/^https?:\/\//, '')), h('button', { class: 'btn sm ghost-dark', type: 'button', onclick: () => copy(link) }, icon('copy'), 'Copy')),
      h('button', { class: 'btn ghost-dark block', type: 'button', onclick: share }, icon('msg'), 'Send it to a friend'));
  }

  // ---------------- Manage a booking (#manage-<token>) ----------------
  async function openManage(token) {
    B.step = 9; sheet.showModal(); render(); header('Your booking', 'Manage', 100); $('#sheetFoot').hidden = true; backBtn.hidden = true;
    body.replaceChildren(h('div', { class: 'skeleton', style: 'height:160px' }));
    let bk;
    try { bk = await LC.rpc('get_booking', { p_token: token }); } catch (e) { body.replaceChildren(h('div', { class: 'err' }, e.message)); return; }
    if (!bk) { forgetBooking(token); }
    else if (['booked', 'confirmed', 'completed'].includes(bk.status) && bk.starts_at) rememberBooking({ token, starts_at: bk.starts_at, ends_at: bk.ends_at }, bk.reviewed ? { reviewed: true } : {});
    else forgetBooking(token);
    if (!bk) { body.replaceChildren(h('div', { class: 'err' }, 'We couldn\'t find that booking. Check the link or DM @lopezcuts.dmv on Instagram.')); return; }
    const label = { booked: 'Booked', confirmed: 'Confirmed', completed: 'Completed', no_show: 'Missed', cancelled: 'Cancelled' }[bk.status];
    const view = [
      h('div', { class: 'big-ticket' }, h('span', { class: 'price' }, money(bk.price)), h('span', { class: 'when' }, T.date(bk.starts_at, { weekday: 'long', month: 'short', day: 'numeric' })), h('span', { style: 'font:400 1.6rem/1 var(--display)' }, `${T.time(bk.starts_at)} – ${T.time(bk.ends_at)}${zt(bk.starts_at)}`), h('span', { class: 'what' }, `${bk.service}${bk.addons?.length ? ' + ' + bk.addons.join(' + ') : ''} · ${bk.staff}`)),
      h('p', {}, h('span', { class: 'status-pill ' + bk.status }, label), '  ', h('span', { class: 'muted' }, `Hi ${bk.first_name}. ` + ({ cancelled: 'This appointment is cancelled. Nothing else to do.', completed: 'Thanks for coming in!', no_show: 'We missed you at this one.' }[bk.status] || 'You\'re all set.'))),
    ];
    // Their latest cut, with one-tap rebook. Shown first on a finished visit, after the booking actions otherwise.
    if (bk.cut && bk.status === 'completed') view.push(cutCard(bk.cut));
    const msg = h('div', { role: 'status' });
    const act = async (fn, okMsg) => { try { await fn(); toast(okMsg); openManage(token); } catch (e) { msg.replaceChildren(h('div', { class: 'err' }, e.message)); } };
    if (bk.can_confirm) view.push(h('button', { class: 'btn gold block', type: 'button', onclick: () => act(() => LC.rpc('confirm_booking', { p_token: token }), 'Confirmed. See you then!') }, icon('check'), 'Confirm I\'ll be there'));
    if (bk.can_reschedule && bk.staff_id) view.push(h('button', { class: 'btn ghost-dark block', type: 'button', onclick: () => openReschedule(token, bk) }, icon('cal'), bk.can_change_type ? 'Change day, time or type of cut' : 'Change day or time'));
    if (bk.can_cancel) {
      const reason = h('input', { id: 'cReason', placeholder: 'Reason (optional)', maxlength: '300' });
      const confirmRow = h('div', { class: 'field', hidden: true }, h('label', { for: 'cReason' }, 'Cancel this appointment?'), reason,
        h('div', { class: 'done-actions', style: 'justify-content:flex-start' }, h('button', { class: 'btn ink', type: 'button', onclick: () => act(() => LC.rpc('cancel_booking', { p_token: token, p_reason: reason.value }), 'Cancelled') }, 'Yes, cancel it'), h('button', { class: 'btn ghost-dark', type: 'button', onclick: () => { confirmRow.hidden = true; } }, 'Keep it')));
      view.push(h('button', { class: 'btn ghost-dark block', type: 'button', onclick: () => { confirmRow.hidden = false; reason.focus(); } }, 'Cancel appointment'), confirmRow);
    } else if (['booked', 'confirmed'].includes(bk.status)) view.push(h('p', { class: 'muted small' }, 'It\'s too close to your appointment to cancel online. Please reply to Miguel\'s text.'));
    if (bk.can_review) {
      let rating = 5; const stars = h('div', { class: 'star-pick', role: 'radiogroup', 'aria-label': 'Rating' });
      const paint = () => [...stars.children].forEach((b, i) => { b.classList.toggle('on', i < rating); b.setAttribute('aria-checked', String(i + 1 === rating)); });
      for (let i = 1; i <= 5; i++) stars.append(h('button', { type: 'button', role: 'radio', 'aria-label': `${i} star${i > 1 ? 's' : ''}`, onclick: () => { rating = i; paint(); } }, icon('star')));
      paint();
      const text = h('textarea', { id: 'rvBody', maxlength: '1000', placeholder: 'How was your cut?' });
      const nm = h('input', { id: 'rvName', maxlength: '40', value: bk.first_name || '' });
      view.push(h('p', { class: 'opt-label' }, 'Leave a review'), stars, h('div', { class: 'field' }, h('label', { for: 'rvBody' }, 'Your review'), text), h('div', { class: 'field' }, h('label', { for: 'rvName' }, 'Name to show'), nm),
        h('button', { class: 'btn gold block', type: 'button', onclick: () => act(() => LC.rpc('submit_review', { p_token: token, p_rating: rating, p_body: text.value, p_display_name: nm.value }), 'Thanks! Your review will show up once Miguel approves it.') }, 'Post review'));
    }
    if (bk.reviewed) view.push(h('p', { class: 'muted' }, 'Thanks for your review!'));
    if (bk.cut && bk.status !== 'completed') view.push(cutCard(bk.cut));
    if (bk.ref_code && bk.status !== 'cancelled') view.push(friendCard(bk));
    view.push(msg, bk.cut ? null : h('button', { class: 'btn ghost-dark block', type: 'button', onclick: () => { sheet.close(); openBooking(); } }, icon('cal'), 'Book another cut'));
    body.replaceChildren(h('div', { class: 'step-anim' }, view));
  }
  // Change a booking: another open time, another type of cut, or both (same cutoff as cancelling).
  // The days follow the type that is picked, so a Hometown Haircut only offers the hometown days.
  async function openReschedule(token, bk) {
    header('Change your appointment', 'Manage', 100); $('#sheetFoot').hidden = true; backBtn.hidden = true;
    const R = { all: null, days: [], day: null, slots: null, slot: null, busy: false, error: '', sid: bk.service_id || null };
    const dur = +bk.duration_min || 40;
    const curDay = T.day(bk.starts_at);
    // other types this client can switch to (not shown until the database knows about type changes)
    const types = bk.can_change_type && bk.service_id ? state.services.filter(s => !s.is_addon && s.bookable && s.active && !s.on_request && (s.id === bk.service_id || !s.first_visit_only || bk.first_visit)) : [];
    const canType = types.length > 1 && types.some(s => s.id === bk.service_id);
    const typeOf = () => types.find(s => s.id === R.sid) || {};
    const changed = () => canType && R.sid !== bk.service_id;
    const keepTime = () => changed() && svcOk(curDay, R.sid);   // the type can change without moving
    const newPrice = () => { const o = types.find(s => s.id === bk.service_id), n = typeOf(); const base = s => +(bk.first_visit && s.new_client_price != null ? s.new_client_price : s.price); return Math.max(0, +bk.price - base(o) + base(n)); };
    const paint = () => {
      const out = [h('div', { class: 'big-ticket' }, h('span', { class: 'what' }, 'Right now'), h('span', { class: 'when' }, T.date(bk.starts_at, { weekday: 'long', month: 'short', day: 'numeric' })), h('span', { style: 'font:400 1.6rem/1 var(--display)' }, `${T.time(bk.starts_at)} – ${T.time(bk.ends_at)}${zt(bk.starts_at)}`), canType ? h('span', { class: 'what' }, bk.service) : null)];
      if (R.error) out.push(h('div', { class: 'err', role: 'alert' }, R.error));
      if (canType) out.push(h('p', { class: 'opt-label' }, 'Type of cut'),
        h('div', { class: 'svc-list', role: 'radiogroup', 'aria-label': 'Type of cut' }, types.map(s => h('button', { class: 'svc', type: 'button', role: 'radio', 'aria-checked': String(R.sid === s.id), onclick: () => pickType(s.id) },
          h('span', { class: 'box' }, icon('check')),
          h('span', { class: 'grow' }, h('span', { class: 'nm' }, s.name), h('span', { class: 'ds' }, s.special_days_only ? (svcDays(s.id).length ? `Only ${listDays(svcDays(s.id))}${T.placeOfDay(svcDays(s.id)[0]) ? ' in ' + T.placeOfDay(svcDays(s.id)[0]) : ''}` : 'No hometown days open right now') : (s.id === bk.service_id ? 'What you have now' : s.description))),
          h('span', { class: 'pr' }, money(bk.first_visit && s.new_client_price != null ? s.new_client_price : s.price))))));
      out.push(h('p', { class: 'opt-label' }, changed() ? `Pick a day for your ${typeOf().name}` : 'Pick a new day'));
      if (!R.all) out.push(h('div', { class: 'days' }, Array.from({ length: 6 }, () => h('div', { class: 'skeleton', style: 'width:70px;height:84px;flex:none' }))));
      else {
        out.push(h('div', { class: 'days', role: 'group', 'aria-label': 'Choose a day' }, R.days.map(d => h('button', { class: 'day' + (T.special[d.day] ? ' away' : ''), type: 'button', disabled: !d.openings, 'aria-pressed': String(R.day === d.day), 'aria-label': `${T.dayLabel(d.day, { weekday: 'long', month: 'long', day: 'numeric' })}, ${d.openings ? d.openings + ' open' : 'no openings'}`, onclick: () => pickDay(d.day) },
          h('span', { class: 'dw' }, d.day === T.today() ? 'Today' : T.dayLabel(d.day, { weekday: 'short' })), h('span', { class: 'dn' }, T.dayLabel(d.day, { day: 'numeric' })), h('span', { class: 'do' }, d.openings ? `${d.openings} open` : 'No times')))));
        if (!R.day) out.push(h('div', { class: 'empty-slots' }, changed() ? `No open times for a ${typeOf().name} right now. DM @lopezcuts.dmv on Instagram and Miguel will try to fit you in.` : 'No other openings right now. DM @lopezcuts.dmv on Instagram and Miguel will try to fit you in.'));
        else if (!R.slots) out.push(h('div', { class: 'slots' }, Array.from({ length: 6 }, () => h('div', { class: 'skeleton' }))));
        else if (!R.slots.length) out.push(h('div', { class: 'empty-slots' }, 'That day just filled up. Try another day.'));
        else out.push(h('p', { class: 'opt-label' }, T.dayLabel(R.day, { weekday: 'long', month: 'long', day: 'numeric' })),
          T.placeOfDay(R.day) || zt(R.day) ? h('p', { class: 'away-note' }, icon('pin'), h('span', {}, h('b', {}, T.placeOfDay(R.day) ? 'In ' + T.placeOfDay(R.day) : 'Away day'), zt(R.day) ? ` · times are ${ZONE_WORDS[T.tzOfDay(R.day)] || zt(R.day).trim()}` : '')) : null,
          h('div', { class: 'slots' }, R.slots.map(s => h('button', { class: 'slot', type: 'button', 'aria-pressed': String(R.slot === s), onclick: () => { R.slot = s; R.error = ''; paint(); } }, T.time(s)))));
      }
      const when = () => `${T.dayLabel(R.day, { weekday: 'short', month: 'short', day: 'numeric' })} at ${T.time(R.slot)}${zt(R.slot)}`;
      const label = R.busy ? 'Saving…' : R.slot ? `Move to ${when()}` : keepTime() ? `Switch to ${typeOf().name}, keep my time` : changed() ? 'Pick a day and time' : 'Pick a new time';
      if (changed()) out.push(h('p', { class: 'muted small change-note' }, `Switching to ${typeOf().name}${newPrice() !== +bk.price ? `. New price ${money(newPrice())}` : ''}.`));
      out.push(h('button', { class: 'btn gold block', type: 'button', disabled: R.busy || !(R.slot || keepTime()), onclick: save }, icon('check'), label),
        h('button', { class: 'btn ghost-dark block', type: 'button', onclick: () => openManage(token) }, 'Keep it how it is'));
      body.replaceChildren(h('div', { class: 'step-anim' + (R.painted ? ' still' : '') }, out)); R.painted = true; // slide in once, not on every tap
    };
    // the days offered follow the type: its allowed days only
    const setDays = async () => {
      R.days = (R.all || []).filter(d => !R.sid || svcOk(d.day, R.sid));
      const keep = R.days.find(d => d.day === R.day && d.openings) || R.days.find(d => d.openings);
      if (keep) await pickDay(keep.day); else { R.day = null; R.slot = null; R.slots = null; paint(); }
    };
    const pickType = sid => { if (R.busy || R.sid === sid) return; R.sid = sid; R.error = ''; R.slot = null; if (R.all) setDays(); else paint(); };
    const pickDay = async day => {
      R.day = day; R.slot = null; R.slots = null; paint();
      try { const list = await cal('get_available_slots', { p_staff_id: bk.staff_id, p_day: day, p_duration: dur }); if (R.day === day) R.slots = (list || []).filter(s => +new Date(s) !== +new Date(bk.starts_at));
        { const i = (R.days || []).findIndex(d => d.day === day); (R.days || []).slice(i + 1).filter(d => d.openings).slice(0, 2).forEach(d => warm('get_available_slots', { p_staff_id: bk.staff_id, p_day: d.day, p_duration: dur })); } } // next two open days fetched ahead
      catch (e) { R.slots = []; R.error = e.message; }
      paint();
      $('.day[aria-pressed="true"]', body)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'auto' });
    };
    const save = async () => {
      if (R.busy || !(R.slot || keepTime())) return; R.busy = true; R.error = ''; paint();
      try {
        const nb = canType ? await LC.rpc('change_booking', { p_token: token, p_service_id: changed() ? R.sid : null, p_starts_at: R.slot || null })
          : await LC.rpc('reschedule_booking', { p_token: token, p_starts_at: R.slot });
        if (nb && nb.starts_at) rememberBooking({ token, starts_at: nb.starts_at, ends_at: nb.ends_at });
        toast(changed() ? (R.slot ? 'Switched and moved. See you then!' : 'Switched. See you then!') : 'Moved. See you then!'); nextOpening(); openManage(token);
      } catch (e) { R.busy = false; R.error = e.message || 'Something went wrong. Please try again.'; R.slot = null; if (R.day) pickDay(R.day); else paint(); }
    };
    paint();
    try {
      const days = await cal('get_open_days', { p_staff_id: bk.staff_id, p_from: T.today(), p_days: winDays(), p_duration: dur });
      R.all = (days || []).filter(d => d.openings || d.day >= T.today()).slice(0, 93);
      await setDays();
    } catch (e) { R.error = e.message; R.all = [{ day: T.today(), openings: 0 }]; R.days = R.all; paint(); }
  }
  // This device remembers upcoming bookings so "My booking" in the top bar opens them.
  // Past visits stay for 60 days so the same device can leave a review.
  const allBookings = () => { try { return (JSON.parse(localStorage.getItem('lopezcuts-bookings') || '[]') || []).filter(b => b && b.token && new Date(b.ends_at || b.starts_at) > Date.now() - 60 * 864e5); } catch { return []; } };
  const savedBookings = () => allBookings().filter(b => !b.cancelled && new Date(b.ends_at || b.starts_at) > Date.now());
  const pastBookings = () => allBookings().filter(b => !b.cancelled && !b.reviewed && new Date(b.ends_at || b.starts_at) <= Date.now()).sort((a, b) => +new Date(b.starts_at) - +new Date(a.starts_at));
  function saveBookings(list) { try { localStorage.setItem('lopezcuts-bookings', JSON.stringify(list.slice(-8))); } catch { } showMyBooking(); }
  function rememberBooking(r, extra = {}) { saveBookings([...allBookings().filter(b => b.token !== r.token), { token: r.token, starts_at: r.starts_at, ends_at: r.ends_at, ...extra }]); }
  function forgetBooking(token) { saveBookings(allBookings().filter(b => b.token !== token)); }
  function showMyBooking() { }  // the My appointment button is always shown; its sheet lists this device's bookings
  function checkHash() { if (location.hash === '#book') { openBooking(); return; } if (location.hash === '#appointment') { openLookup(); return; } const m = location.hash.match(/^#manage-([0-9a-f-]{36})$/i); if (m) openManage(m[1]); }
  addEventListener('hashchange', checkHash);
  // ---------------- My appointment (lookup) ----------------
  // Anyone can check their upcoming cut with the mobile number + first name they booked with.
  // It only shows the time (no booking link), so nobody can change someone else's booking.
  const ticket = (a, extra) => h('div', { class: 'big-ticket' },
    h('span', { class: 'when' }, T.date(a.starts_at, { weekday: 'long', month: 'short', day: 'numeric' })),
    h('span', { style: 'font:400 1.6rem/1 var(--display)' }, `${T.time(a.starts_at)} – ${T.time(a.ends_at)}${zt(a.starts_at)}`),
    h('span', { class: 'what' }, `${a.service || 'Haircut'}${a.addons?.length ? ' + ' + a.addons.join(' + ') : ''}${a.staff ? ' · ' + a.staff : ''}`), extra || null);
  function openLookup() {
    B.step = 9; if (!sheet.open) sheet.showModal(); header('My appointment', 'Look it up', 100); $('#sheetFoot').hidden = true; backBtn.hidden = true;
    if (location.hash !== '#appointment') history.replaceState(null, '', '#appointment');
    const saved = savedBookings().sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at));
    const me = (() => { try { return JSON.parse(localStorage.getItem('lopezcuts-me') || 'null') || {}; } catch { return {}; } })();
    const ph = h('input', { id: 'luPhone', type: 'tel', inputmode: 'tel', autocomplete: 'tel', placeholder: '(801) 555-1234', value: me.phone || '' });
    const nm = h('input', { id: 'luName', autocomplete: 'given-name', maxlength: '40', placeholder: 'e.g. Jordan', value: (me.name || '').split(' ')[0] });
    const out = h('div', { role: 'status', 'aria-live': 'polite', class: 'lookup-out' });
    const goLabel = h('span', {}, 'Find my appointment');
    const go = h('button', { class: 'btn gold block', type: 'submit' }, icon('cal'), goLabel);
    const form = h('form', { class: 'lookup-form', novalidate: true },
      h('div', { class: 'field-row' },
        h('div', { class: 'field' }, h('label', { for: 'luPhone' }, 'Mobile number'), ph),
        h('div', { class: 'field' }, h('label', { for: 'luName' }, 'First name'), nm)),
      h('span', { class: 'hint' }, 'Use the number and first name you booked with.'), go);
    // Changing or cancelling needs the private link, which is only ever emailed to the address on the booking.
    const linkBtn = () => {
      const label = h('span', {}, 'Email me my change or cancel link');
      const btn = h('button', { class: 'btn ghost-dark block', type: 'button' }, icon('cal'), label);
      btn.addEventListener('click', async () => {
        btn.disabled = true; label.textContent = 'Sending…';
        try {
          const r = await LC.rpc('request_booking_link', { p_phone: ph.value, p_first_name: nm.value });
          if (r && r.sent) btn.replaceWith(h('div', { class: 'note-ok', role: 'status' }, 'Sent! Check your email for the link (and your spam folder). It can take a minute.'));
          else { btn.disabled = false; label.textContent = 'Email me my change or cancel link'; toast('We couldn\'t send it. Please DM @lopezcuts.dmv on Instagram.'); }
        } catch (err) { btn.replaceWith(h('div', { class: 'err', role: 'alert' }, err.message || 'Something went wrong. Please try again.')); }
      });
      return btn;
    };
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!LC.normPhone(ph.value)) { toast('Please enter a valid mobile number'); ph.focus(); return; }
      if (nm.value.trim().length < 1) { toast('Please enter your first name'); nm.focus(); return; }
      go.disabled = true; goLabel.textContent = 'Looking…';
      try {
        const r = await LC.rpc('find_appointment', { p_phone: ph.value, p_first_name: nm.value });
        const list = (r && r.appointments) || [];
        if (!r || !r.found) out.replaceChildren(h('div', { class: 'err' }, 'We couldn\'t find a booking with that number and first name. Check for typos, or DM @lopezcuts.dmv on Instagram.'));
        else if (!list.length) out.replaceChildren(h('p', { class: 'muted' }, `Hi ${r.first_name}! You don't have an upcoming appointment right now.`), h('button', { class: 'btn gold block', type: 'button', onclick: () => { sheet.close(); openBooking(); } }, icon('cal'), 'Book a cut'));
        else out.replaceChildren(h('p', {}, h('b', {}, `Hi ${r.first_name}! `), list.length > 1 ? `You have ${list.length} upcoming appointments.` : 'Here\'s your next appointment.'),
          ...list.flatMap(a => [ticket(a, h('span', { class: 'status-pill ' + a.status, style: 'justify-self:start;margin-top:6px' }, a.status === 'confirmed' ? 'Confirmed' : 'Booked')),
          ]),
          list.some(a => a.can_email) ? linkBtn() : null,
          h('p', { class: 'muted small' }, list.some(a => a.can_email)
            ? `Miguel texts you the address the morning of. To change or cancel, we email your private link to the address you booked with, so only you can make changes. You can do it up to ${state.settings?.cancel_cutoff_hours ?? 6} hours before.`
            : 'Miguel texts you the address the morning of. To cancel or change your time, use the link in your confirmation email, or DM @lopezcuts.dmv.'));
      } catch (err) { out.replaceChildren(h('div', { class: 'err' }, err.message || 'Something went wrong. Please try again.')); }
      go.disabled = false; goLabel.textContent = 'Find my appointment';
    });
    const link = h('input', { id: 'findLink', placeholder: 'Paste your booking link' });
    body.replaceChildren(h('div', { class: 'step-anim' },
      saved.length ? [h('p', { class: 'opt-label' }, 'Booked on this device'), ...saved.slice(0, 3).map(b => h('button', { class: 'btn ghost-dark block', type: 'button', onclick: () => openManage(b.token) }, icon('cal'), `${T.date(b.starts_at, { weekday: 'short', month: 'short', day: 'numeric' })} at ${T.time(b.starts_at)}${zt(b.starts_at)}`)), h('p', { class: 'opt-label' }, 'Or look it up')] : null,
      form, out,
      h('details', { class: 'lookup-link' }, h('summary', {}, 'Have your booking link? Paste it to confirm, change or cancel'),
        h('div', { class: 'field' }, h('label', { for: 'findLink' }, 'Booking link'), link),
        h('button', { class: 'btn ghost-dark block', type: 'button', onclick: () => { const m = link.value.match(/manage-([0-9a-f-]{36})/i); if (m) openManage(m[1]); else toast('That link doesn\'t look right'); } }, 'Open booking'))));
    if (!me.phone) setTimeout(() => ph.focus(), 50);
  }
  $$('[data-lookup]').forEach(b => b.addEventListener('click', openLookup));

  // ---------------- Leave a review ----------------
  function openReview() {
    const past = pastBookings();
    B.step = 9; sheet.showModal(); header('Leave a review', 'Reviews', 100); $('#sheetFoot').hidden = true; backBtn.hidden = true;
    let rating = 5; const stars = h('div', { class: 'star-pick', role: 'radiogroup', 'aria-label': 'Rating' });
    const paint = () => [...stars.children].forEach((b, i) => { b.classList.toggle('on', i < rating); b.setAttribute('aria-checked', String(i + 1 === rating)); });
    for (let i = 1; i <= 5; i++) stars.append(h('button', { type: 'button', role: 'radio', 'aria-label': `${i} star${i > 1 ? 's' : ''}`, onclick: () => { rating = i; paint(); } }, icon('star')));
    paint();
    const text = h('textarea', { id: 'orBody', maxlength: '1000', placeholder: 'How was your cut?' });
    const nm = h('input', { id: 'orName', maxlength: '40', autocomplete: 'name', placeholder: 'e.g. Jordan M.' });
    const ph = h('input', { id: 'orPhone', type: 'tel', inputmode: 'tel', autocomplete: 'tel', placeholder: 'Optional' });
    const send = h('button', { class: 'btn gold block', type: 'button' }, icon('star'), 'Post review');
    send.onclick = async () => {
      if (nm.value.trim().length < 2) { toast('Please add your name'); nm.focus(); return; }
      send.disabled = true;
      try {
        await LC.rpc('submit_open_review', { p_rating: rating, p_body: text.value, p_display_name: nm.value, p_phone: ph.value });
        body.replaceChildren(h('div', { class: 'step-anim' }, h('div', { class: 'done' }, h('div', { class: 'done-check' }, icon('check')), h('h3', {}, 'Thank you!'),
          h('p', { class: 'muted' }, 'Your review will show up on the site once Miguel approves it.'),
          h('button', { class: 'btn ghost-dark block', type: 'button', onclick: () => sheet.close() }, 'Done'))));
      } catch (e) { toast(e.message || 'Something went wrong. Please try again.'); send.disabled = false; }
    };
    const recent = past.length ? [h('p', { class: 'opt-label' }, 'Your recent visits'), ...past.slice(0, 2).map(b => h('button', { class: 'btn ghost-dark block', type: 'button', onclick: () => openManage(b.token) }, icon('star'), `Review my ${T.date(b.starts_at, { weekday: 'short', month: 'short', day: 'numeric' })} cut`)), h('p', { class: 'opt-label' }, 'Or write one here')] : [];
    body.replaceChildren(h('div', { class: 'step-anim' },
      h('p', { class: 'muted' }, 'Thanks for taking a minute! Reviews help other people find me.'),
      ...recent, stars,
      h('div', { class: 'field' }, h('label', { for: 'orBody' }, 'Your review'), text),
      h('div', { class: 'field' }, h('label', { for: 'orName' }, 'Name to show'), nm),
      h('div', { class: 'field' }, h('label', { for: 'orPhone' }, 'Phone you booked with'), ph, h('p', { class: 'muted small' }, 'Optional. Marks you as a verified client. Never shown on the site.')),
      send));
  }
  document.addEventListener('click', e => { const t = e.target.closest('[data-review]'); if (t) { e.preventDefault(); openReview(); } });
  if (location.hash === '#review') setTimeout(openReview, 0);

  // ---------------- Load ----------------
  async function load() {
    try {
      const [settings, services, staff, reviews, portfolio, special] = await Promise.all([
        LC.rpc('get_public_settings'),
        LC.list('services', { eq: { active: true }, order: 'sort' }),
        LC.list('staff', { eq: { active: true, accepts_online: true }, order: 'sort' }),
        LC.list('reviews', { eq: { status: 'published' }, order: 'created_at', asc: false }),
        LC.list('portfolio_items', { eq: { published: true }, order: 'sort' }),
        // days Miguel cuts somewhere else (another town or time zone); older databases don't have this yet
        LC.rpc('get_special_days', { p_from: T.addDays(T.today(), -30), p_days: 150 }).catch(() => []),
      ]);
      // Homepage shows only the picked photos; everything else lives on /portfolio.
      Object.assign(state, { settings, services, staff, reviews, portfolioAll: portfolio.filter(p => p.image_url), portfolio: portfolio.filter(p => p.on_homepage !== false) });
      if (settings?.timezone) T.tz = settings.timezone;
      T.setSpecial(special);
      renderGallery(); renderReviews(); renderPrices(); nextOpening(); foldForPhones(); setupReveal(); setupHeadlines(); showMyBooking(); checkHash();
    } catch (e) {
      console.error(e);
      $('#nextWhen').textContent = 'DM to book'; $('#nextSub').textContent = '@lopezcuts.dmv on Instagram';
      toast('Online booking is having trouble. DM @lopezcuts.dmv on Instagram to book.');
      setupReveal(); setupHeadlines();
    }
  }
  LC.onData(t => { if (t === '*' || t === 'appointments') nextOpening(); });
  load();
})();
