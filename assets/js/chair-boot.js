// Decides, before the page paints, whether this visitor gets the 3D chair opening (assets/js/chair.js) or the classic hero.
// Classic hero: reduced motion, data saver, no WebGL, very short screens, or if the scene does not start in time.
(() => {
  const root = document.documentElement, nope = () => root.classList.remove('chair-on', 'chair-ready');
  const webgl = () => { try { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return false; g.getExtension('WEBGL_lose_context')?.loseContext(); return true; } catch (e) { return false; } };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData || innerHeight < 580 || !CSS.supports('overflow', 'clip') || !CSS.supports('height', '1svh') || !webgl()) return;
  root.classList.add('chair-on');
  window.LC_CHAIR = { off: nope };
  addEventListener('DOMContentLoaded', () => {
    const s = document.createElement('script'), late = setTimeout(() => { if (!root.classList.contains('chair-ready')) { s.remove(); nope(); } }, 8000);
    s.src = 'assets/js/chair.js'; s.onerror = () => { clearTimeout(late); nope(); }; document.body.append(s);
  });
})();
