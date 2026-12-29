// Phone menu: a "Menu" button in the header that drops down a list of every page
// and section, styled like the owner side's More list. Same list on every page.
(() => {
  // iPhones only show a button's pressed look when the page listens for touches.
  document.addEventListener('touchstart', () => { }, { passive: true });
  const row = document.querySelector('#nav .nav-row');
  if (!row) return;
  const home = !!document.getElementById('sheet'); // the homepage has the booking sheet
  const at = h => (home && h.startsWith('/#') ? h.slice(1) : h);
  const svg = d => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const I = {
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    tag: '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3-8.7 8.7-8.3-8.3Z"/><circle cx="8" cy="8" r="1.4"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    book: '<path d="M5 4.5h10a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3v-12Z"/><path d="M5 16.5a3 3 0 0 1 3-3h10"/>',
    drop: '<path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5Z"/>',
    star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9L12 3.5Z"/>',
    help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.4M12 16.6v.1"/>',
    user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/>',
    mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>',
    ig: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r=".6"/>',
    cal: '<path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>'
  };
  const items = [
    ['/#appointment', 'My appointment', 'clock', 'Check, change or cancel'],
    ['/#services', 'Prices', 'tag'],
    ['/portfolio', 'Portfolio', 'grid'],
    ['/#story', 'My Story', 'book'],
    ['/products', 'Styling Products', 'drop'],
    ['/#reviews', 'Reviews', 'star'],
    ['/#faq', 'FAQ', 'help'],
    ['/miguel-lopez', 'About Miguel', 'user'],
    ['/#contact', 'Contact', 'mail']
  ];
  const here = location.pathname.replace(/\.html$/, '').replace(/\/index$/, '/') || '/';

  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'menu-btn'; btn.id = 'navMenuBtn';
  btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'navMenu'); btn.setAttribute('aria-label', 'Menu');
  btn.innerHTML = svg(I.menu);

  const panel = document.createElement('div');
  panel.className = 'menu-panel'; panel.id = 'navMenu'; panel.hidden = true;
  panel.innerHTML = `<nav class="wrap menu-list" aria-label="Menu">${items.map(([href, label, ic, sub]) =>
    `<a class="menu-item" href="${at(href)}"${href === here ? ' aria-current="page"' : ''}><span class="menu-ic">${svg(I[ic])}</span><span class="menu-t">${label}${sub ? `<small>${sub}</small>` : ''}</span>${svg(I.chev)}</a>`).join('')}
    <div class="menu-foot">
      <a class="btn gold block" href="${at('/#book')}">${svg(I.cal)}Book your cut</a>
      <a class="menu-ig" href="https://www.instagram.com/lopezcuts.dmv/" target="_blank" rel="noopener">${svg(I.ig)}@lopezcuts.dmv</a>
    </div></nav>`;

  row.append(btn);
  row.closest('#nav').append(panel);

  const set = open => {
    panel.hidden = !open; btn.setAttribute('aria-expanded', String(open));
    btn.innerHTML = svg(open ? I.x : I.menu); btn.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
    document.documentElement.classList.toggle('menu-open', open);
  };
  btn.addEventListener('click', e => { e.stopPropagation(); set(panel.hidden); });
  panel.addEventListener('click', e => { if (e.target.closest('a')) set(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) { set(false); btn.focus(); } });
  document.addEventListener('click', e => { if (!panel.hidden && !e.target.closest('#nav')) set(false); });
  matchMedia('(min-width: 961px)').addEventListener?.('change', e => { if (e.matches) set(false); });
})();
