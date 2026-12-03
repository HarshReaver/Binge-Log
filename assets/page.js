// Theme switch for the plain pages (privacy, 404). GoatCounter counts them on the live site.
const root = document.documentElement;
function paint() {
  const dark = root.dataset.theme !== 'light';
  document.querySelectorAll('[data-theme-toggle]').forEach(b => b.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme'));
}
document.querySelectorAll('[data-theme-toggle]').forEach(b => b.addEventListener('click', () => {
  const t = root.dataset.theme === 'light' ? 'dark' : 'light';
  root.dataset.theme = t;
  try { localStorage.setItem('bl-theme', t); } catch (e) { /* private mode */ }
  paint();
}));
paint();
if (location.hostname === 'binge.harver.in') {
  const gc = document.createElement('script');
  gc.async = true; gc.src = 'https://gc.zgo.at/count.v4.js'; gc.integrity = 'sha384-nRw6qfbWyJha9LhsOtSb2YJDyZdKvvCFh0fJYlkquSFjUxp9FVNugbfy8q1jdxI+'; gc.crossOrigin = 'anonymous';
  gc.setAttribute('data-goatcounter', 'https://bingelog.goatcounter.com/count');
  document.head.appendChild(gc);
}
document.querySelectorAll('[data-mail]').forEach(a => { a.href = 'mailto:' + ['harshkrish2323', 'gmail.com'].join('@') + '?subject=' + encodeURIComponent('Binge Log'); });
