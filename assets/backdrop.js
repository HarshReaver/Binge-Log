// The page behind the list takes on the title you point at: its poster, blurred and dimmed, the way TV apps do it
// (Harsh, 19 Dec 2026: "make the page of each section interactive. like there should be something in the background";
// he picked this "Poster art" version over a colour-only wash).
// Mouse: the title under the pointer. Keyboard: the focused title. Touch: the title crossing the middle of the screen.
// A shelf of posters on Movies ([data-art]) counts as its front poster. Each section starts from its first title. Reduced motion keeps that first title and drops the live changes.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const main = document.querySelector('main');
const layer = document.createElement('div');
layer.className = 'backdrop';
layer.setAttribute('aria-hidden', 'true');
layer.append(document.createElement('i'), document.createElement('i'));
document.body.prepend(layer);
let front = layer.firstChild, cur = '', tab, timer = 0;

const srcOf = el => { const img = el && el.querySelector('img'); return img ? img.currentSrc || img.src : ''; };
function show(src) {
  if (!src || src === cur) return;
  cur = src;
  const back = front === layer.firstChild ? layer.lastChild : layer.firstChild;
  const im = new Image();
  im.src = src;
  im.decode().catch(() => {}).then(() => {
    if (src !== cur) return;
    back.style.backgroundImage = `url("${src}")`;
    back.classList.add('on'); front.classList.remove('on'); front = back;
  });
}
const soon = (el, ms) => { clearTimeout(timer); timer = setTimeout(() => show(srcOf(el)), ms); };

// A new section, however it was opened (click, keyboard, link, back button), starts again from its first title.
function section() {
  const on = document.querySelector('[data-tab][aria-selected="true"]');
  const t = on && on.dataset.tab;
  if (t === tab && cur) return;
  tab = t;
  const img = main.querySelector('[data-art] img, [data-id] img');
  if (img) show(img.currentSrc || img.src);
}
new MutationObserver(section).observe(main, { childList: true, subtree: true });
section();

if (!calm) {
  const T = '[data-id], [data-art]';
  main.addEventListener('focusin', e => { const el = e.target.closest(T); if (el) soon(el, 0); });
  if (matchMedia('(hover: hover)').matches) {
    main.addEventListener('pointerover', e => { const el = e.target.closest(T); if (el) soon(el, 120); });
  } else {
    const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) soon(e.target, 250); }, { rootMargin: '-48% 0px -48% 0px' });
    const watch = () => main.querySelectorAll(T).forEach(el => io.observe(el));
    new MutationObserver(() => { io.disconnect(); watch(); }).observe(main, { childList: true, subtree: true });
    watch();
  }
}
