// Binge Log public page. The list lives in /data/list.json; Harsh edits it from /admin/.
import { KIND, GROUPS, FORMATS, M, parts, fmt, when, keyDate, yearOf, days, span, episodes, esc, sortKey, letter, posterSrc, infoLinks, SOURCE_NAME, MARK_TIP, MARK_KEY, released, shownYear, frIds, genPoster, slug, FR_GROUPS, frGroup } from './shared.js?v=12';
import { FORMATS as XFORMATS, build as buildExport, download } from './exporters.js?v=8';

const LIVE = location.hostname === 'binge.harver.in';
const GOATCOUNTER = 'https://bingelog.goatcounter.com/count'; // site code "bingelog" in Harsh's GoatCounter account
const GA_ID = 'G-LHD2E6JC1V'; // the harver.in GA4 stream, shared by every harver.in site (split reports by hostname)
const W3F_KEY = 'ad2137f2-0b35-45ff-96b4-039b2f26f827'; // Web3Forms "Binge Log" form (public by design). Empty: Send opens the email app instead.
const CONSENT_KEY = 'bl-cookies';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } return v; }
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/* ---------- theme ---------- */
function paintTheme() {
  const dark = document.documentElement.dataset.theme !== 'light';
  $$('[data-theme-toggle]').forEach(b => b.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme'));
  const tc = $('meta[name=theme-color]'); if (tc) tc.content = dark ? '#131313' : '#faf9f7';
}
$$('[data-theme-toggle]').forEach(b => b.addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = t; store('bl-theme', t); paintTheme();
}));
paintTheme();

/* ---------- images: fade in once loaded, letter tile if a poster fails ---------- */
document.addEventListener('load', e => { if (e.target.tagName === 'IMG') e.target.classList.add('ok'); }, true);
document.addEventListener('error', e => {
  const img = e.target;
  if (img.tagName !== 'IMG' || !img.dataset.letter) return;
  const host = img.closest('[data-id]'), it = byId.get(img.dataset.for || (host && host.dataset.id));
  if (it) { img.insertAdjacentHTML('afterend', genPoster(it, img.className.replace(/\bok\b/, '').trim())); img.remove(); return; }
  const s = document.createElement('span');
  s.className = img.className.replace(/\bok\b/, '').trim() + ' ph';
  s.setAttribute('aria-hidden', 'true');
  s.textContent = img.dataset.letter;
  img.replaceWith(s);
}, true);

/* ---------- state ---------- */
const TABS = {
  anime: { has: it => it.kind === 'anime' && it.status !== 'next', unit: 'series', sorts: [['new', 'Newest first'], ['old', 'Oldest first'], ['az', 'A to Z'], ['long', 'Longest watch']] },
  movies: { has: it => it.kind === 'movie' && it.status !== 'next', unit: 'movies', sorts: [['release', 'Release order'], ['az', 'A to Z']] }, // always by series
  web: { has: it => it.kind === 'web' && it.status !== 'next', unit: 'series', sorts: [['group', 'By group'], ['az', 'A to Z']] },
  // Movies opens the site (Harsh, 25 Dec 2026: "not everyone watches anime series"): most of the list is movies, and more people know them.
  // Franchises: shelves in groups like Series, A to Z inside each group, titles in release order. Movies live only here:
  // no Movies tab, since he does not log standalone films (Harsh, 19 Dec 2026). No progress counts: a list, not a course.
  // Release order only: "don't give watch order. just keep release order for movies" (Harsh, 20 Dec 2026). With one order the menu hides.
  franchises: { has: it => frOf.has(it.id), unit: 'movies', sorts: [['release', 'Release order']] },
  // Ongoing: Harsh has watched what is out and more is coming (his idea, 2 Dec 2026). These also stay in their own tab.
  ongoing: { has: it => it.status === 'ongoing', unit: 'series', sorts: [['recent', 'Last watched first'], ['az', 'A to Z']] },
  next: { has: it => it.status === 'next', unit: 'titles', sorts: [['list', 'List order'], ['az', 'A to Z'], ['eps', 'Fewest episodes']] },
};
// Anime movie series that keep Harsh's list order, the Indian one, under Release order: "keep this option for just doraemon and shinchan"
// (20 Dec 2026). Their years jump about, so the section heading says "Indian order".
const INDIAN_ORDER = new Set(['Doraemon', 'Shinchan']);
const state = { tab: 'franchises', q: '', sort: {}, genre: '', view: store('bl-view2') === 'list' ? 'list' : 'grid', open: {} };
let items = [], byId = new Map(), current = [], franchises = [], frOf = new Map();
const panel = $('#panel');
const az = (a, b) => sortKey(a.title).localeCompare(sortKey(b.title));
const solo = f => /^standalone$/i.test(f.name); // a Standalone shelf leads its group and sits side by side (Harsh, 19 Dec 2026: "put the standalone section on top")
const byShelf = (x, y) => solo(y) - solo(x) || sortKey(x.name).localeCompare(sortKey(y.name));
const genreOk = it => !state.genre || ((it.info && it.info.genres) || []).includes(state.genre);
const sortVal = () => { const v = state.sort[state.tab], all = TABS[state.tab].sorts; return all.some(([k]) => k === v) ? v : all[0][0]; }; // a sort the tab no longer has (Franchises A to Z) falls back
const tabOf = it => it.status === 'next' ? 'next' : it.kind === 'anime' ? 'anime' : it.kind === 'movie' ? 'movies' : it.kind === 'film' ? 'franchises' : 'web';

/* ---------- markup ---------- */
function hi(text) { // highlight the search words inside a title, accent-insensitive
  const words = fold(state.q).split(/\s+/).filter(Boolean);
  text = String(text);
  if (!words.length) return esc(text);
  let f = ''; const map = [];
  for (let i = 0; i < text.length; i++) for (const c of fold(text[i])) { f += c; map.push(i); }
  const marks = new Array(text.length).fill(false);
  words.forEach(w => { let i = f.indexOf(w); while (i !== -1) { for (let k = i; k < i + w.length; k++) marks[map[k]] = true; i = f.indexOf(w, i + w.length); } });
  let out = '', on = false;
  for (let i = 0; i < text.length; i++) {
    if (marks[i] !== on) { out += marks[i] ? '<mark>' : '</mark>'; on = marks[i]; }
    out += esc(text[i]);
  }
  return out + (on ? '</mark>' : '');
}
function pic(it, cls, w, h, small) {
  const L = esc(letter(it.title));
  if (!it.poster) return genPoster(it, cls);
  return `<img class="${cls}" src="${esc(posterSrc(it, small))}" width="${w}" height="${h}" alt="" loading="lazy" decoding="async" data-letter="${L}">`;
}
function stub(it) {
  const k = keyDate(it);
  if (!k) return '<span class="stub"></span>';
  const p = parts(k);
  if (p.d) return `<span class="stub"><b>${p.d}</b><span>${M[p.m - 1]}</span></span>`;
  if (p.m) return `<span class="stub"><b>${M[p.m - 1]}</b></span>`;
  return `<span class="stub"><span>${p.y}</span></span>`;
}
const dated = it => it.kind === 'anime' && it.status !== 'next';
function sub(it) {
  const b = [], info = it.info || {};
  if (state.q) b.push(it.status === 'next' ? 'To watch' : KIND[it.kind]);
  if (it.note) b.push(`<span class="note">${hi(it.note)}</span>`);
  if (it.kind === 'web' && (state.q || sortVal() === 'az')) b.push(esc(GROUPS[it.group] || ''));
  if (it.kind === 'web' && info.net) b.push(esc(info.net));
  if ((it.kind === 'movie' || it.kind === 'film' || it.kind === 'web') && shownYear(it)) b.push(shownYear(it));
  if (it.status === 'next' && it.kind === 'anime' && !/episode/i.test(it.note || '') && info.eps) b.push(info.eps + ' episodes');
  const g = (info.genres || []).slice(0, 3).join(', ');
  if (g) b.push(esc(g));
  return b.join(' &middot; ');
}
function row(it) {
  const d = dated(it), w = d ? when(it) : '', sp = d ? span(it) : '';
  let aside = '';
  if (it.status === 'watching') aside = `<span class="when"><span class="live">Watching now</span>${w ? `<small>${esc(w)}</small>` : ''}</span>`;
  else if (it.status === 'ongoing') aside = `<span class="when"><span class="live">Ongoing</span>${w ? `<small>${esc(w)}</small>` : ''}</span>`;
  else if (w) aside = `<span class="when">${esc(w)}${sp ? `<small>${sp}</small>` : ''}</span>`;
  else if (it.status === 'next' && state.tab !== 'next' && !state.q) aside = '<span class="when">To watch</span>'; // a franchise shelf mixes statuses: never let an unwatched title pass as watched
  return `<li><a class="row${d ? '' : ' nodate'}" href="#t/${encodeURIComponent(it.id)}" data-id="${esc(it.id)}">${pic(it, 'thumb', 48, 72, true)}${d ? stub(it) : ''}<span><span class="t">${it.mark ? `<span class="mark" title="${MARK_TIP}"></span>` : ''}${hi(it.title)}</span><span class="sub">${sub(it)}</span></span>${aside}</a></li>`;
}
function card(it) {
  const info = it.info || {};
  const w = it.status === 'watching' ? 'Watching now' : it.status === 'ongoing' ? 'Ongoing' : it.status === 'next' && state.tab !== 'next' ? 'To watch' : dated(it) ? when(it) : it.kind === 'web' ? (info.net || GROUPS[it.group] || '') : shownYear(it);
  return `<li><a class="card" href="#t/${encodeURIComponent(it.id)}" data-id="${esc(it.id)}">${pic(it, 'poster', 160, 240, false)}<span class="ct">${it.mark ? `<span class="mark" title="${MARK_TIP}"></span>` : ''}${hi(it.title)}</span><span class="cw">${esc(w)}</span></a></li>`;
}
const listOf = arr => state.view === 'grid' ? `<ul class="grid">${arr.map(card).join('')}</ul>` : `<ul class="list">${arr.map(row).join('')}</ul>`;
function section(key, title, arr, opts = {}) {
  const saved = state.open[state.tab + ':' + key];
  const open = saved === undefined ? !!opts.open : saved;
  const n = arr.length, unit = n === 1 ? opts.unit.replace(/s$/, '').replace(/^serie$/, 'series') : opts.unit;
  return `<details class="sec" data-key="${esc(key)}"${opts.id ? ` id="${esc(opts.id)}"` : ''}${open ? ' open' : ''}><summary><h2${opts.small ? ' class="small"' : ''}>${esc(title)}</h2><span class="c">${n} ${unit}${opts.more ? ' &middot; ' + esc(opts.more) : ''}</span></summary>${opts.key || ''}${opts.body || listOf(arr)}</details>`;
}

/* ---------- toolbar ---------- */
const bar = $('[data-bar]'), sortSel = $('[data-sort]'), genreSel = $('[data-genre]'), jump = $('[data-jump]');
function fillBar() {
  if (state.tab === 'franchises') state.genre = ''; // no genre filter there
  sortSel.innerHTML = TABS[state.tab].sorts.map(([v, l]) => `<option value="${v}"${v === sortVal() ? ' selected' : ''}>${l}</option>`).join('');
  const counts = new Map();
  items.filter(TABS[state.tab].has).forEach(it => ((it.info && it.info.genres) || []).forEach(g => counts.set(g, (counts.get(g) || 0) + 1)));
  if (state.genre && !counts.has(state.genre)) state.genre = '';
  genreSel.innerHTML = '<option value="">All genres</option>' + [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([g, n]) => `<option value="${esc(g)}"${g === state.genre ? ' selected' : ''}>${esc(g)} (${n})</option>`).join('');
  $('[data-pickbtn]').hidden = state.tab !== 'next';
  genreSel.closest('label').hidden = state.tab === 'franchises';
  sortSel.closest('label').hidden = TABS[state.tab].sorts.length < 2;
  jump.hidden = state.tab !== 'franchises';
  bar.hidden = false;
}
sortSel.addEventListener('change', () => { state.sort[state.tab] = sortSel.value; render(); });
genreSel.addEventListener('change', () => { state.genre = genreSel.value; render(); });
$('[data-openall]').addEventListener('click', () => { fillAll(); $$('details.sec, details.fr', panel).forEach(d => { d.open = true; }); });
$('[data-closeall]').addEventListener('click', () => $$('details.sec, details.fr', panel).forEach(d => { d.open = false; }));
panel.addEventListener('toggle', e => { const d = e.target; if (d.matches && d.matches('details.sec, details.fr')) { if (d.open) fill(d); state.open[state.tab + ':' + d.dataset.key] = d.open; } }, true);
jump.addEventListener('click', e => { // a movie group, opened and brought to the top: the groups after Hollywood start far down the page
  const b = e.target.closest('[data-g]'), d = b && $(`details[data-key="g-${b.dataset.g}"]`, panel);
  if (!d) return;
  d.open = true;
  window.scrollTo(0, d.getBoundingClientRect().top + window.scrollY - $('[data-tabs]').offsetHeight); // at once: gliding past the shelves between would load all their posters
  $('summary', d).focus({ preventScroll: true });
});
panel.addEventListener('click', e => {
  const s = e.target.closest('.fr > summary');
  if (!s) return;
  fill(s.parentElement); // before it opens, so it never opens empty
  // a poster shelf opens in a row of its own below its neighbours, and closes back into its place: follow it
  if (s.closest('.shelves')) requestAnimationFrame(() => s.parentElement.scrollIntoView({ block: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' }));
});

/* ---------- closed shelves ---------- */
// Movies opens the site with some 900 cards in shelves nobody has opened yet. Drawn with the rest, they made the first screen of posters
// take 1.27 s instead of 0.92 s (a phone slowed down four times). So a closed shelf gets its cards in spare moments after that, or the moment it is opened.
const later = new Map(); // shelf key -> its html, not drawn yet
const idle = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 1500 }) // Safari has none: short turns on a timer
  : f => setTimeout(() => { const end = performance.now() + 8; f({ timeRemaining: () => end - performance.now() }); }, 50);
let filling = false;
function fill(d) { const html = later.get(d.dataset.key); if (html) { later.delete(d.dataset.key); $('.fr-in', d).innerHTML = html(); } }
function fillAll() { if (later.size) $$('details.fr', panel).forEach(fill); }
function fillSome(t) {
  for (const d of $$('details.fr', panel)) if (later.has(d.dataset.key)) { fill(d); if (t.timeRemaining() < 4) break; }
  filling = later.size > 0;
  if (filling) idle(fillSome);
}

/* ---------- render ---------- */
function render() {
  later.clear();
  $('[data-tabs]').classList.toggle('searching', !!state.q);
  panel.setAttribute('aria-busy', 'false');
  if (state.q) return renderSearch();
  fillBar();
  const t = state.tab, s = sortVal(), unit = TABS[t].unit;
  let arr = items.filter(TABS[t].has).filter(genreOk), html = '', grouped = false;
  if (t === 'anime' && (s === 'new' || s === 'old')) {
    grouped = true;
    const by = new Map();
    arr.forEach(it => { const y = yearOf(it), g = y >= 2021 ? String(y) : 'Before 2021'; if (!by.has(g)) by.set(g, []); by.get(g).push(it); });
    const keys = [...by.keys()].filter(k => k !== 'Before 2021').sort((a, b) => b - a);
    if (by.has('Before 2021')) keys.push('Before 2021');
    if (s === 'old') keys.reverse();
    const cmp = (a, b) => keyDate(a).localeCompare(keyDate(b)) || a.i - b.i;
    current = [];
    keys.forEach((k, n) => {
      const list = by.get(k).slice().sort((a, b) => s === 'new' ? cmp(b, a) : cmp(a, b));
      current.push(...list);
      const key = list.some(x => x.mark) ? `<p class="key"><span class="mark"></span>${MARK_KEY}</p>` : '';
      html += section(k, k, list, { open: n === 0, unit, key });
    });
  } else if (t === 'franchises') {
    // Groups like the Series tab, each franchise a row of its own, A to Z inside a group so it is quick to find.
    grouped = true; current = [];
    let first = true, jumps = '';
    Object.keys(FR_GROUPS).forEach(g => {
      const shelves = franchises.filter(f => frGroup(f) === g).sort(byShelf);
      let body = '';
      const groupFilms = new Set();
      const shown = shelves.filter(f => {
        if (f.link) { body += `<div class="fr fr-link"><a href="${esc(f.link)}" target="_blank" rel="noopener"><h3>${esc(f.name)}</h3><span class="c">${esc(f.note || '')}</span><span class="sr"> (opens in a new tab)</span></a></div>`; return true; }
        const fb = frBody(f, s, !state.open['franchises:fr-' + f.id]);
        if (!fb.arr.length) return false;
        current.push(...fb.arr); fb.arr.forEach(it => groupFilms.add(it.id));
        body += frBlock(f, fb, s);
        return true;
      });
      if (!shown.length) return;
      html += section('g-' + g, FR_GROUPS[g], shown, { open: first, unit: 'franchises', body: state.view === 'grid' ? `<div class="shelves">${body}</div>` : body, small: true, more: groupFilms.size + (groupFilms.size === 1 ? ' movie' : ' movies') });
      jumps += `<button type="button" data-g="${g}">${esc(FR_GROUPS[g])}</button>`;
      first = false;
    });
    jump.innerHTML = jumps;
    arr = current;
  } else if (t === 'web' && s === 'group') {
    grouped = true; current = [];
    // "order by year then by group" (Harsh, 20 Dec 2026): each group runs oldest first, but a series and its follow-ups stay together
    // in release order where the first of them falls ("ben 10, alien force, ultimate alien, then omniverse in order"). A follow-up is a
    // title that starts with another title of the same group plus a colon, dash or space (Ben 10: Alien Force, Tom and Jerry Tales).
    // A series whose source gives no year keeps its list place after the dated ones.
    const yr = it => (it.info && it.info.year) || 9999, byYear = (a, b) => yr(a) - yr(b) || a.i - b.i;
    const chrono = list => {
      const low = it => it.title.toLowerCase(), short = list.slice().sort((a, b) => low(a).length - low(b).length), blocks = new Map();
      list.forEach(it => {
        const root = short.find(o => low(o).length < low(it).length && low(it).startsWith(low(o)) && /^[\s:–-]/.test(low(it).slice(low(o).length))) || it;
        if (!blocks.has(root)) blocks.set(root, []);
        blocks.get(root).push(it);
      });
      return [...blocks.values()].map(b => b.sort(byYear)).sort((x, y) => byYear(x[0], y[0])).flat();
    };
    Object.keys(GROUPS).forEach((g, n) => {
      const list = chrono(arr.filter(x => x.group === g));
      if (!list.length) return;
      current.push(...list);
      html += section(g, GROUPS[g], list, { open: n === 0, unit, small: true });
    });
  } else if (t === 'movies') {
    // Always by series: "don't keep list order in anime movies, keep by a to z and by release order mandatory by series" (Harsh, 20 Dec 2026).
    // A series with two or more movies in this tab gets a section, as a franchise needs two films for a shelf on Movies; the rest share
    // Other movies, on top as Standalone is there. Release order runs oldest first by AniList's release day (else the year; A to Z breaks a tie),
    // except the series in INDIAN_ORDER, and puts the sections in order of their oldest movie; A to Z sorts the titles and the sections by name.
    // Sizes count the whole tab, so a genre filter moves nothing.
    grouped = true; current = [];
    const size = new Map(), by = new Map(), other = [], rel = s !== 'az';
    const cmp = rel ? (a, b) => released(a).localeCompare(released(b)) || az(a, b) : az;
    const oldest = list => list.reduce((m, it) => released(it) < m ? released(it) : m, '9999'), byName = (x, y) => sortKey(x[0]).localeCompare(sortKey(y[0]));
    items.filter(TABS[t].has).forEach(it => { if (it.series) size.set(it.series, (size.get(it.series) || 0) + 1); });
    arr.forEach(it => {
      if (size.get(it.series) > 1) { if (!by.has(it.series)) by.set(it.series, []); by.get(it.series).push(it); } else other.push(it);
    });
    const shelves = [...by].map(([name, list]) => [name, rel && INDIAN_ORDER.has(name) ? list.sort((a, b) => a.i - b.i) : list.sort(cmp)])
      .sort(rel ? (x, y) => oldest(x[1]).localeCompare(oldest(y[1])) || byName(x, y) : byName);
    [['Other movies', other.sort(cmp)], ...shelves].filter(([, list]) => list.length).forEach(([name, list], n) => {
      current.push(...list);
      html += section('s-' + slug(name), name, list, { open: n === 0, unit, small: true, more: rel && INDIAN_ORDER.has(name) ? 'Indian order' : '' });
    });
  } else if ((t === 'next' && s === 'list') || (t === 'ongoing' && s === 'recent')) {
    grouped = true; current = [];
    const recent = (a, b) => (b.to || b.from || '').localeCompare(a.to || a.from || '') || b.i - a.i; // last watched first
    [['film', 'Movies', 'movies'], ['web', 'Series', 'series'], ['anime', 'Anime series', 'series'], ['movie', 'Anime movies', 'movies']].forEach(([k, label, u]) => { // the order of the tabs
      const list = arr.filter(x => x.kind === k);
      if (t === 'ongoing') list.sort(recent);
      if (!list.length) return;
      current.push(...list);
      html += section(k, label, list, { open: true, unit: u, small: true });
    });
  } else {
    if (s === 'az') arr.sort(az);
    else if (s === 'long') arr.sort((a, b) => (days(b) ?? -1) - (days(a) ?? -1) || a.i - b.i);
    else if (s === 'eps') arr.sort((a, b) => (episodes(a) ?? 1e6) - (episodes(b) ?? 1e6) || az(a, b));
    current = arr;
    html = listOf(arr);
    if (s === 'long') html = '<p class="key">Only series with a start and finish day in the list have a length; the rest follow.</p>' + html;
  }
  $('[data-openall]').hidden = $('[data-closeall]').hidden = !grouped;
  if (!arr.length) {
    html = state.genre
      ? `<div class="state"><p>Nothing in this tab has the genre ${esc(state.genre)}.</p><button class="btn" type="button" data-allgenres>Show all genres</button></div>`
      : `<p class="state">${t === 'next' ? 'Nothing is queued up right now.' : 'Nothing here yet.'}</p>`;
    $('[data-openall]').hidden = $('[data-closeall]').hidden = true;
  }
  panel.innerHTML = html;
  if (later.size && !filling) { filling = true; idle(fillSome); }
}
// A franchise's sections and subsections, each a heading over its titles in release order. bare: only which titles, for a shelf drawn later.
function frBody(f, s, bare) {
  const arr = [];
  const one = f.sections.length === 1 && !(f.sections[0].sections || []).length;
  const walk = (secs, depth) => secs.map(sec => {
    let list = (sec.items || []).map(id => byId.get(id)).filter(it => it && it.kind === 'film').filter(genreOk);
    if (s === 'release') list = list.slice().sort((a, b) => released(a).localeCompare(released(b)) || a.i - b.i);
    arr.push(...list);
    const inner = walk(sec.sections || [], depth + 1);
    if (!list.length && !inner) return '';
    const h = depth ? 'h5' : 'h4';
    return `<div class="fr-sec${depth ? ' fr-sub' : ''}">${one ? '' : `<${h} class="fr-h">${esc(sec.name)}</${h}>`}${list.length && !bare ? listOf(list) : ''}${inner}</div>`;
  }).join('');
  const html = walk(f.sections, 0);
  return { arr, html };
}
// Where the details and the poster came from. A poster Harsh uploaded himself, or none, is credited to nobody.
function srcLine(it, info) {
  const S = SOURCE_NAME[info.src];
  if (!S) return '';
  const P = it.poster && it.posterFrom !== 'own' ? (SOURCE_NAME[it.posterFrom] || S) : '';
  // The name the source lists it under, when Harsh's title differs in more than punctuation (a Hindi dub name he knows,
  // an English release title). Punctuation alone (One-Punch Man, IMDb's hyphen for a dash) is not worth a line.
  const bare = s => fold(s).replace(/[^\p{L}\p{N}]+/gu, '');
  const alias = info.name && bare(info.name) !== bare(it.title) ? `, where it is listed as "${esc(info.name)}"` : '';
  let t;
  if (it.kind === 'film') { // a film: IMDb (or Wikipedia) gives the match and the poster, Wikidata the facts it has
    // A release day taken from Wikipedia names its own source in releasedFrom
    const RS = info.released && SOURCE_NAME[info.releasedFrom];
    const wd = [info.released && !RS && 'release date', (info.genres || []).length && 'genres'].filter(Boolean).join(' and ');
    t = [alias && P !== S && `listed on ${esc(S)} as "${esc(info.name)}"`, P && `poster from ${esc(P)}${P === S ? alias : ''}`, RS && `release date from ${esc(RS)}`,
      wd && `${wd} from Wikidata`].filter(Boolean).join('; ');
    if (!t) return '';
    t = t[0].toUpperCase() + t.slice(1);
  } else {
    // A year the source lacks (TVmaze lists some Indian shows undated), taken by hand from another, names that source in yearFrom
    const YS = info.year && SOURCE_NAME[info.yearFrom];
    t = (P === S ? `Poster and details from ${esc(S)}${alias}` : `Details from ${esc(S)}${alias}` + (P ? `; poster from ${esc(P)}` : '')) + (YS && YS !== S ? `; year from ${esc(YS)}` : '');
  }
  return `<p class="d-src">${t}.</p>`;
}
// In Posters view a shelf shows its posters (Harsh, 25 Dec 2026: "it should be interesting for people to navigate"): the first film in front,
// then one from the middle and the newest. Only films he has watched, so a shelf never passes a To-watch one off as seen.
function peek(arr) {
  if (state.view !== 'grid') return '';
  const seen = arr.filter(it => it.status !== 'next'), l = seen.length ? seen : arr;
  const few = l.length < 3 ? l : [l[0], l[l.length >> 1], l[l.length - 1]];
  return `<span class="peek n${few.length}" aria-hidden="true">${few.map((it, i) => `<span>${pic(it, 'poster', 160, 240, i > 0 && few.length > 2)}</span>`).join('')}</span>`;
}
// One franchise inside its group: a row that opens like a year (in Posters view, a tile), with its own sections inside.
function frBlock(f, fb, s) {
  const key = 'fr-' + f.id, open = !!state.open['franchises:' + key];
  const n = fb.arr.length, u = unitOf(fb.arr), unit = n === 1 ? u.replace(/s$/, '').replace(/^serie$/, 'series') : u;
  const inner = html => `${html}<p class="fr-tools"><button class="btn" type="button" data-export data-scope="fr:${esc(f.id)}">Export this franchise</button></p>`;
  if (!open) later.set(key, () => inner(frBody(f, s).html));
  return `<details class="fr" data-key="${esc(key)}" id="${esc(key)}"${open ? ' open' : ''}><summary data-art>${peek(fb.arr)}<h3>${esc(f.name)}</h3><span class="c">${n} ${unit}</span></summary>`
    + `<div class="fr-in${solo(f) ? ' fr-side' : ''}">${open ? inner(fb.html) : ''}</div></details>`;
}
function unitOf(arr) {
  const films = arr.every(it => it.kind === 'film' || it.kind === 'movie'), series = arr.every(it => it.kind === 'anime' || it.kind === 'web');
  return films ? 'movies' : series ? 'series' : 'titles';
}
function hay(it) {
  if (!it._hay) {
    const info = it.info || {};
    it._hay = fold([it.title, info.name, it.note, GROUPS[it.group], it.series, info.net, (info.genres || []).join(' '), when(it), KIND[it.kind], it.status === 'next' ? 'to watch' : it.status === 'ongoing' ? 'ongoing' : '', (frOf.get(it.id) || []).map(f => f.name).join(' ')].join(' '));
  }
  return it._hay;
}
function renderSearch() {
  bar.hidden = true;
  const words = fold(state.q).split(/\s+/).filter(Boolean);
  const first = fold(state.q.trim());
  const res = items.filter(it => words.every(w => hay(it).includes(w)))
    .sort((a, b) => (fold(b.title).startsWith(first) - fold(a.title).startsWith(first)) || az(a, b));
  current = res;
  const q = esc(state.q.trim());
  if (!res.length) {
    panel.innerHTML = `<div class="state"><p>No title matches "${q}".</p><p>Think Harsh should watch it?</p><button class="btn" type="button" data-feedback data-topic="suggest" data-title="${q}">Suggest it</button></div>`;
    return;
  }
  panel.innerHTML = `<p class="results-h"><b>${res.length}</b> ${res.length === 1 ? 'title matches' : 'titles match'} "${q}"</p>` + listOf(res);
}
panel.addEventListener('click', e => {
  if (e.target.closest('[data-allgenres]')) { state.genre = ''; render(); }
  const retry = e.target.closest('[data-retry]'); if (retry) load();
});

/* ---------- tabs ---------- */
const tabBtns = $$('[data-tab]');
function setTab(t, focus) {
  state.tab = t;
  tabBtns.forEach(b => {
    const on = b.dataset.tab === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1;
    if (on) { if (focus) b.focus(); const bar = b.parentElement; if (b.offsetLeft + b.offsetWidth > bar.scrollLeft + bar.clientWidth || b.offsetLeft < bar.scrollLeft) bar.scrollLeft = b.offsetLeft - 16; } // phones: keep the chosen tab in view
  });
  panel.setAttribute('aria-labelledby', 'tab-' + t);
}
// The tabs stay stuck to the top, so a tab picked far down the page opens at the start of its own list.
function toListStart() {
  const tabs = $('[data-tabs]'), first = $('[data-bar]:not([hidden])') || panel;
  const y = first.getBoundingClientRect().top + window.scrollY - tabs.offsetHeight;
  if (window.scrollY > y) window.scrollTo(0, y);
}
tabBtns.forEach((b, i) => {
  b.addEventListener('click', () => {
    if (state.q) { state.q = ''; $('#q').value = ''; }
    setTab(b.dataset.tab); render(); toListStart();
    history.replaceState(null, '', '#' + b.dataset.tab);
  });
  b.addEventListener('keydown', e => {
    const k = { ArrowRight: 1, ArrowLeft: -1, Home: -99, End: 99 }[e.key];
    if (k === undefined) return;
    e.preventDefault();
    const j = Math.max(0, Math.min(tabBtns.length - 1, k === -99 ? 0 : k === 99 ? tabBtns.length - 1 : i + k));
    tabBtns[j].click(); tabBtns[j].focus();
  });
});

/* ---------- search and view ---------- */
const q = $('#q');
let qTimer = null;
q.addEventListener('input', () => { clearTimeout(qTimer); qTimer = setTimeout(() => { state.q = q.value.trim(); render(); }, 90); });
q.addEventListener('keydown', e => { if (e.key === 'Escape' && q.value) { q.value = ''; state.q = ''; render(); } });
document.addEventListener('keydown', e => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const el = document.activeElement;
  if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) || document.querySelector('dialog[open]')) return;
  e.preventDefault(); q.focus(); q.select();
});
function paintView() { $$('[data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === state.view)); }
$$('[data-view]').forEach(b => b.addEventListener('click', () => { state.view = b.dataset.view; store('bl-view2', state.view); paintView(); if (items.length) render(); }));
paintView();

/* ---------- detail dialog ---------- */
const dd = $('[data-detail]'), dBody = $('[data-d-body]'), prevBtn = $('[data-d-prev]'), nextBtn = $('[data-d-next]'), copyBtn = $('[data-d-copy]');
let dList = [], dIndex = -1, pushed = false, opener = null;
function fillDetail(it) {
  const info = it.info || {}, facts = [], w = when(it), sp = span(it);
  if (it.status === 'watching') facts.push(['Status', 'Watching now']);
  if (it.status === 'ongoing') facts.push(['Status', 'Ongoing: caught up, more is coming']);
  if (w) facts.push([it.status === 'next' ? 'Date' : 'When', w + (sp ? ', ' + sp : '')]);
  if (it.note) facts.push(['Harsh\'s note', it.note]);
  if (it.kind === 'web') facts.push(['Group', GROUPS[it.group] || '']);
  if (info.format) facts.push(['Format', FORMATS[info.format] || info.format]);
  if (info.eps && it.kind !== 'movie') facts.push(['Episodes', String(info.eps)]);
  if (info.net) facts.push(['Network', info.net]);
  // A day or a year still ahead (THE ONE PIECE, 2027) is due, not released. en-CA writes today as YYYY-MM-DD.
  const due = (info.released || String(info.year || '')) > new Date().toLocaleDateString('en-CA');
  if (info.released) facts.push([due ? 'Due' : 'Released', fmt(parts(info.released))]);
  else if (info.year) facts.push([due ? 'Due' : it.kind === 'web' ? 'Premiered' : 'Released', String(info.year)]);
  if (info.genres && info.genres.length) facts.push(['Genres', info.genres.join(', ')]);
  if (it.mark) facts.push(['From', 'Harsh\'s childhood (green in his list)']);
  const links = infoLinks(info);
  const kind = it.status === 'next' ? 'To watch: ' + KIND[it.kind].toLowerCase() : KIND[it.kind];
  const src = srcLine(it, info);
  dBody.innerHTML = `<div class="d-head">${it.poster
    ? `<img class="d-poster" src="${esc(posterSrc(it))}" width="220" height="330" alt="Poster of ${esc(it.title)}" data-letter="${esc(letter(it.title))}" data-for="${esc(it.id)}">`
    : genPoster(it, 'd-poster')}<div class="d-titles"><h2 id="d-title" tabindex="-1">${esc(it.title)}</h2><p class="d-kind">${esc(kind)}</p></div></div>`
    + `<div class="d-info"><dl class="d-facts">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`
    + ((frOf.get(it.id) || []).length ? `<p class="d-fr">${frOf.get(it.id).map(f => `In <a href="#f/${encodeURIComponent(f.id)}" data-fr="${esc(f.id)}">${esc(f.name)}</a>`).join(' &middot; ')}</p>` : '')
    + (links.length ? `<div class="d-links">${links.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}<span class="sr"> (opens in a new tab)</span></a>`).join('')}</div>` : '')
    + src + '</div>';
  prevBtn.disabled = dIndex <= 0;
  nextBtn.disabled = dIndex >= dList.length - 1;
  copyBtn.textContent = 'Copy link';
}
function openDetail(id, push) {
  const it = byId.get(id);
  if (!it) return false;
  dList = current.some(x => x.id === id) ? current : [it];
  dIndex = dList.findIndex(x => x.id === id);
  fillDetail(it);
  if (push) { history.pushState({ d: 1 }, '', '#t/' + encodeURIComponent(id)); pushed = true; }
  if (!dd.open) { opener = document.activeElement; dd.showModal(); }
  dBody.scrollTop = 0;
  $('#d-title').focus({ preventScroll: true }); // start reading at the title, not the first link
  return true;
}
function step(n) {
  const j = dIndex + n;
  if (j < 0 || j >= dList.length) return;
  dIndex = j; fillDetail(dList[j]);
  history.replaceState(pushed ? { d: 1 } : null, '', '#t/' + encodeURIComponent(dList[j].id));
}
prevBtn.addEventListener('click', () => step(-1));
nextBtn.addEventListener('click', () => step(1));
dd.addEventListener('keydown', e => {
  if (e.target.closest('a, button') && (e.key === 'Enter' || e.key === ' ')) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
});
$('[data-d-close]').addEventListener('click', () => dd.close());
dd.addEventListener('click', e => { if (e.target === dd) dd.close(); });
let pendingFr = null;
dd.addEventListener('click', e => { const a = e.target.closest('a[data-fr]'); if (!a) return; e.preventDefault(); pendingFr = a.dataset.fr; dd.close(); });
dd.addEventListener('close', () => {
  if (pendingFr) { const id = pendingFr; pendingFr = null; pushed = false; history.replaceState(null, '', '#f/' + encodeURIComponent(id)); showFranchise(id); return; }
  if (pushed) { pushed = false; history.back(); }
  else if (/^#t\//.test(location.hash)) history.replaceState(null, '', '#' + state.tab);
  // return to the title last shown (Next may have walked into a closed year, shelf or group: open it)
  const find = () => dList[dIndex] && panel.querySelector(`[data-id="${CSS.escape(dList[dIndex].id)}"]`);
  let back = find();
  if (!back && later.size) { fillAll(); back = find(); } // its shelf was not drawn yet
  for (let d = back && back.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; // a shelf, and the group around it
  (back || opener || q).focus({ preventScroll: !back });
  if (back) back.scrollIntoView({ block: 'nearest' });
});
copyBtn.addEventListener('click', async () => {
  const url = location.origin + '/#t/' + encodeURIComponent(dList[dIndex].id);
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch (e) {
    const ta = document.createElement('textarea'); ta.value = url; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    dd.appendChild(ta); ta.select(); try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } ta.remove();
  }
  copyBtn.textContent = ok ? 'Link copied' : 'Copy failed';
  setTimeout(() => { copyBtn.textContent = 'Copy link'; }, 2200);
});
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-id]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  openDetail(a.dataset.id, true);
});
function showFranchise(id) {
  const f = franchises.find(x => x.id === id);
  if (!f) return;
  if (state.q) { state.q = ''; q.value = ''; }
  setTab('franchises'); state.open['franchises:fr-' + id] = true; state.open['franchises:g-' + frGroup(f)] = true; render();
  const sec = document.getElementById('fr-' + id);
  if (sec) { const top = sec.getBoundingClientRect().top + window.scrollY - $('[data-tabs]').offsetHeight - 8; window.scrollTo(0, top); $('summary', sec).focus({ preventScroll: true }); }
}
window.addEventListener('popstate', () => {
  const m = /^#t\/(.+)$/.exec(location.hash);
  if (m) { openDetail(decodeURIComponent(m[1]), false); return; }
  const fm = /^#f\/(.+)$/.exec(location.hash);
  if (fm) { if (dd.open) { pushed = false; dd.close(); } showFranchise(decodeURIComponent(fm[1])); return; }
  pushed = false;
  if (dd.open) dd.close();
  const t = location.hash.slice(1);
  if (TABS[t] && t !== state.tab) { setTab(t); render(); }
});

/* ---------- pick one for me ---------- */
const pk = $('[data-pick]'), pImg = $('[data-p-img]'), pPh = $('[data-p-ph]'), pTitle = $('[data-p-title]'), pMeta = $('[data-p-meta]');
let pickId = null, pTimer = null;
function pickMeta(it) {
  const e = episodes(it);
  return [it.kind === 'movie' ? 'Movie' : KIND[it.kind], it.kind !== 'movie' && e ? e + ' episodes' : '', ((it.info && it.info.genres) || []).slice(0, 2).join(', ')].filter(Boolean).join(' · ');
}
function showPick(it, small) {
  if (it.poster) { pImg.hidden = false; pPh.hidden = true; pImg.src = posterSrc(it, small); pImg.alt = small ? '' : 'Poster of ' + it.title; }
  else { pImg.hidden = true; pPh.hidden = false; pPh.innerHTML = genPoster(it, 'p-gen'); }
  pTitle.textContent = it.title;
  pMeta.textContent = pickMeta(it);
}
function runPick() {
  const pool = items.filter(it => it.status === 'next').filter(genreOk);
  if (!pool.length) return;
  let final = pool[Math.floor(Math.random() * pool.length)];
  if (pool.length > 1) while (final.id === pickId) final = pool[Math.floor(Math.random() * pool.length)];
  clearTimeout(pTimer);
  const lock = on => { $('[data-p-again]').disabled = on; $('[data-p-open]').disabled = on; };
  const done = () => { pickId = final.id; showPick(final, false); pk.classList.remove('shuffling'); $('[data-p-status]').textContent = 'Picked: ' + final.title; lock(false); };
  if (reduce.matches || pool.length < 3) return done();
  pk.classList.add('shuffling'); lock(true);
  let n = 0;
  const tick = () => {
    if (n++ < 12) { showPick(pool[Math.floor(Math.random() * pool.length)], true); pTimer = setTimeout(tick, 35 + n * n * 1.4); } // about 1.3 s, slowing down
    else done();
  };
  tick();
}
$('[data-pickbtn]').addEventListener('click', () => { pk.showModal(); runPick(); });
$('[data-p-again]').addEventListener('click', runPick);
$('[data-p-close]').addEventListener('click', () => pk.close());
$('[data-p-open]').addEventListener('click', () => { const id = pickId; pk.close(); if (id) openDetail(id, true); });
pk.addEventListener('click', e => { if (e.target === pk) pk.close(); });
pk.addEventListener('close', () => { clearTimeout(pTimer); pk.classList.remove('shuffling'); $('[data-pickbtn]').focus(); });

/* ---------- watching now ---------- */
function paintNow() {
  const now = items.filter(it => it.status === 'watching');
  $('[data-now]').hidden = !now.length;
  $('[data-now-list]').innerHTML = now.map(it => `<li><a href="#t/${encodeURIComponent(it.id)}" data-id="${esc(it.id)}">${pic(it, 'thumb', 48, 72, true)}<span><b>${esc(it.title)}</b><small>${esc(when(it) || KIND[it.kind])}</small></span></a></li>`).join('');
}

/* ---------- load ---------- */
async function load() {
  panel.setAttribute('aria-busy', 'true');
  panel.innerHTML = '<p class="state">Loading the list...</p>';
  try {
    const r = await fetch('/data/list.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    items = data.items.map((it, i) => Object.assign({ i }, it));
    byId = new Map(items.map(it => [it.id, it]));
    franchises = data.franchises || []; frOf = new Map();
    franchises.forEach(f => frIds(f).forEach(id => { if ((byId.get(id) || {}).kind !== 'film') return; if (!frOf.has(id)) frOf.set(id, []); frOf.get(id).push(f); })); // franchises hold movies only (Harsh, 19 Dec 2026)
  } catch (e) {
    panel.setAttribute('aria-busy', 'false');
    panel.innerHTML = '<div class="state"><p>The list did not load. Check your connection and try again.</p><button class="btn" type="button" data-retry>Try again</button></div>';
    return;
  }
  Object.keys(TABS).forEach(t => { const c = $(`[data-count="${t}"]`); if (c) c.textContent = items.filter(TABS[t].has).length; }); // the Franchises count is its movies (Harsh: "total movies written beside franchises")
  q.placeholder = `Search ${items.length} titles`;
  paintNow();
  const m = /^#t\/(.+)$/.exec(location.hash), h = location.hash.slice(1);
  if (m && byId.has(decodeURIComponent(m[1]))) setTab(tabOf(byId.get(decodeURIComponent(m[1]))));
  else if (TABS[h]) setTab(h);
  else if (h === 'films') setTab('franchises'); // the Movies tab (19 Dec 2026 only) became part of Franchises
  const fm = /^#f\/(.+)$/.exec(location.hash);
  if (fm) { showFranchise(decodeURIComponent(fm[1])); return; }
  render();
  if (m) openDetail(decodeURIComponent(m[1]), false);
}
load();

/* ---------- export: copy the list into another site (formats in exporters.js) ---------- */
const xp = $('[data-xp]'), xf = $('[data-xp-form]'), xsum = $('[data-xp-sum]'), xgo = $('[data-xp-go]');
const TAB_NAME = { anime: 'Anime series', movies: 'Anime movies', web: 'Series', franchises: 'Movies', ongoing: 'Ongoing', next: 'To watch' };
$('[data-xp-fmts]').innerHTML = Object.entries(XFORMATS).map(([k, f], n) => `<label class="xp-opt"><input type="radio" name="fmt" value="${k}"${n ? '' : ' checked'}><span><b>${esc(f.label)}</b><small>${esc(f.where)}</small></span></label>`).join('');
// "Pick franchises or titles" (Harsh, 19 Dec 2026): tick whole franchises, or open one and tick single titles.
const picked = new Set(), xpPick = $('[data-xp-pick]'), xpTree = $('[data-xp-tree]');
function shelves() { // franchises with titles on the site, as the tab shows them: by group, A to Z
  return Object.keys(FR_GROUPS).flatMap(g => franchises.filter(f => !f.link && frGroup(f) === g).sort(byShelf))
    .map(f => [f, frIds(f).filter(id => byId.has(id))]).filter(([, ids]) => ids.length);
}
function scopeList(v) {
  if (v === 'all') return items;
  if (v === 'tab') return items.filter(TABS[state.tab].has);
  return v === 'pick' ? items.filter(it => picked.has(it.id)) : [];
}
function fillScope(pre) {
  const opts = [['all', `Everything (${items.length} titles)`]];
  if (state.tab !== 'franchises') opts.push(['tab', `This tab: ${TAB_NAME[state.tab]} (${items.filter(TABS[state.tab].has).length})`]);
  opts.push(['pick', 'Pick franchises or titles']);
  const sel = xf.elements.scope;
  sel.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  picked.clear();
  const f = /^fr:/.test(pre || '') && franchises.find(x => x.id === pre.slice(3));
  if (f) frIds(f).forEach(id => { if (byId.has(id)) picked.add(id); });
  sel.value = f || state.tab === 'franchises' ? 'pick' : 'tab';
  drawPick(f ? f.id : null);
}
function drawPick(openId) {
  xpPick.hidden = xf.elements.scope.value !== 'pick';
  if (xpPick.hidden) return;
  let html = '', g0 = null;
  shelves().forEach(([f, ids]) => {
    const g = frGroup(f), open = f.id === openId, n = ids.length;
    if (g !== g0) { html += (g0 ? '</ul>' : '') + `<h3 class="xp-gh">${esc(FR_GROUPS[g])}</h3><ul class="xp-fs">`; g0 = g; }
    html += `<li class="xp-f"><span class="xp-frow"><label><input type="checkbox" data-xf="${esc(f.id)}"><span>${esc(f.name)}</span></label>`
      + `<button class="btn xp-more" type="button" aria-expanded="${open}" aria-controls="xpt-${esc(f.id)}" aria-label="Pick single titles from ${esc(f.name)} (${n})">${n} ${n === 1 ? 'title' : 'titles'}</button></span>`
      + `<ul class="xp-ts" id="xpt-${esc(f.id)}"${open ? '' : ' hidden'}>` + ids.map(id => { const it = byId.get(id), y = released(it).slice(0, 4); return `<li><label><input type="checkbox" data-xt value="${esc(id)}"><span>${esc(it.title)}</span>${y < '9999' ? `<small>${y}</small>` : ''}</label></li>`; }).join('') + '</ul></li>';
  });
  xpTree.innerHTML = html + (g0 ? '</ul>' : '');
  syncPick();
}
function syncPick() { // a franchise is ticked when all its titles are, half-ticked when some are; a title in two franchises counts in both
  $$('input[data-xt]', xpTree).forEach(c => { c.checked = picked.has(c.value); });
  $$('input[data-xf]', xpTree).forEach(c => {
    const ids = $$('input[data-xt]', c.closest('.xp-f')).map(x => x.value), n = ids.filter(id => picked.has(id)).length;
    c.checked = n > 0 && n === ids.length; c.indeterminate = n > 0 && n < ids.length;
  });
}
xpTree.addEventListener('change', e => {
  const c = e.target;
  if (c.matches('[data-xf]')) $$('input[data-xt]', c.closest('.xp-f')).forEach(x => { if (c.checked) picked.add(x.value); else picked.delete(x.value); });
  else if (c.matches('[data-xt]')) { if (c.checked) picked.add(c.value); else picked.delete(c.value); }
  syncPick(); fitFormat(); xpBuild();
});
xpTree.addEventListener('click', e => {
  const b = e.target.closest('.xp-more'); if (!b) return;
  const open = b.getAttribute('aria-expanded') !== 'true';
  b.setAttribute('aria-expanded', String(open)); document.getElementById(b.getAttribute('aria-controls')).hidden = !open;
});
$('[data-xp-all]').addEventListener('click', () => { shelves().forEach(([, ids]) => ids.forEach(id => picked.add(id))); syncPick(); fitFormat(); xpBuild(); });
$('[data-xp-none]').addEventListener('click', () => { picked.clear(); syncPick(); xpBuild(); });
function pickName() { // one whole franchise names the file after itself
  const one = shelves().find(([, ids]) => ids.length === picked.size && ids.every(id => picked.has(id)));
  return one ? one[0].id : 'picked';
}
function xpBuild() {
  const v = xf.elements.scope.value;
  if (v === 'pick' && !picked.size) { xsum.textContent = 'Tick a franchise, or press its title count and tick single titles.'; xgo.disabled = true; return { count: 0 }; }
  const frNames = new Map([...frOf].map(([id, fs]) => [id, fs.map(f => f.name)]));
  const r = buildExport(xf.elements.fmt.value, scopeList(v), { plan: xf.elements.as.value === 'plan', franchises, frNames, all: v === 'all' });
  xsum.textContent = r.count ? `${r.count} ${r.count === 1 ? 'title' : 'titles'} in the file.` + (r.left.length ? ' Left out: ' + r.left.join('; ') + '.' : '')
    : 'Nothing in this choice fits this format' + (r.left.length ? ' (' + r.left.join('; ') + ')' : '') + '. Pick another format or another list.';
  xgo.disabled = !r.count;
  return r;
}
// A choice of films opens on Letterboxd, of anime on MyAnimeList: when the format in use holds none of it, take the first that does.
function fitFormat() {
  const v = xf.elements.scope.value, list = scopeList(v), plan = xf.elements.as.value === 'plan';
  const count = k => buildExport(k, list, { plan, franchises, frNames: new Map(), all: v === 'all' }).count;
  if (!list.length || count(xf.elements.fmt.value)) return;
  const k = Object.keys(XFORMATS).find(count);
  if (k) xf.elements.fmt.value = k;
}
xf.addEventListener('change', e => {
  if (xpTree.contains(e.target)) return; // the pick list has its own handler
  if (e.target.name === 'scope') { drawPick(null); fitFormat(); }
  xpBuild();
});
xf.addEventListener('submit', e => {
  e.preventDefault();
  const r = xpBuild(); if (!r.count) return;
  const v = xf.elements.scope.value, name = v === 'all' ? 'everything' : v === 'tab' ? slug(TAB_NAME[state.tab]) : pickName();
  download(`binge-log-${name}-${xf.elements.fmt.value}.${r.ext}`, r.type, r.text);
  xsum.textContent = 'Downloaded. ' + xsum.textContent;
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-export]'); if (!b || !items.length) return;
  fillScope(b.dataset.scope); fitFormat(); xpBuild(); xp.showModal(); xf.elements.scope.focus();
});
$('[data-xp-close]').addEventListener('click', () => xp.close());
xp.addEventListener('click', e => { if (e.target === xp) xp.close(); });

/* ---------- feedback dialog (Web3Forms; the Marvel Timelines and Exam Stash pattern) ---------- */
const fb = $('[data-fb]'), ff = $('[data-fb-form]'), fbDone = $('[data-fb-done]'), fbStatus = $('[data-fb-status]'), sendBtn = $('[data-fb-send]');
const stars = $$('[data-star]', fb), WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
let rating = 0, fbOpener = null;
$$('[data-feedback]').forEach(b => { b.hidden = false; });
function paintStars(n) { stars.forEach(b => b.classList.toggle('on', +b.dataset.star <= n)); $('[data-star-word]').textContent = n ? WORDS[n] : ''; }
function setRating(n) { rating = n; stars.forEach(b => { const k = +b.dataset.star; b.setAttribute('aria-checked', String(k === n)); b.tabIndex = (n ? k === n : k === 1) ? 0 : -1; }); paintStars(n); }
stars.forEach(b => {
  b.addEventListener('click', () => setRating(+b.dataset.star === rating ? 0 : +b.dataset.star));
  b.addEventListener('mouseenter', () => paintStars(+b.dataset.star));
  b.addEventListener('keydown', e => {
    const k = +b.dataset.star; let n = 0;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') n = Math.min(5, k + 1);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') n = Math.max(1, k - 1);
    if (n) { e.preventDefault(); setRating(n); stars[n - 1].focus(); }
  });
});
$('.stars', fb).addEventListener('mouseleave', () => paintStars(rating));
const topic = ff.elements.topic;
function syncTopic() {
  const t = topic.value;
  $('[data-fb-titlebox]').hidden = t !== 'suggest';
  $('[data-fb-ratebox]').hidden = t !== 'feedback';
  $('[data-msg-opt]').textContent = t === 'suggest' ? '(optional, say why)' : t === 'feedback' ? '(optional if you leave a rating)' : '(required)';
}
topic.addEventListener('change', syncTopic);
function setErr(field, bad) { field.setAttribute('aria-invalid', bad ? 'true' : 'false'); document.getElementById(field.getAttribute('aria-describedby').split(' ').pop()).hidden = !bad; }
function say(text, cls) { fbStatus.textContent = text; fbStatus.className = 'form-status' + (cls ? ' ' + cls : ''); }
function resetFb() {
  ff.reset(); setRating(0); say('');
  $$('[aria-invalid]', ff).forEach(f => f.setAttribute('aria-invalid', 'false'));
  $$('.err', ff).forEach(p => { p.hidden = true; });
  ff.hidden = false; fbDone.hidden = true; syncTopic();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-feedback]');
  if (b) {
    fbOpener = b; resetFb();
    if (b.dataset.topic) { topic.value = b.dataset.topic; syncTopic(); }
    if (b.dataset.title) ff.elements.title.value = b.dataset.title;
    fb.showModal();
    (topic.value === 'suggest' ? (ff.elements.title.value ? ff.elements.message : ff.elements.title) : topic).focus();
    return;
  }
  if (e.target.closest('[data-fb-close]')) fb.close();
});
fb.addEventListener('click', e => { if (e.target === fb) fb.close(); });
fb.addEventListener('close', () => { if (fbOpener && fbOpener.isConnected) fbOpener.focus(); });
ff.addEventListener('submit', e => {
  e.preventDefault();
  if (ff.elements.botcheck.value) return; // a bot filled the hidden field
  const t = topic.value, label = topic.options[topic.selectedIndex].text;
  const msg = ff.elements.message.value.trim(), mail = ff.elements.email.value.trim(), title = ff.elements.title.value.trim();
  const bad = [];
  const check = (field, isBad) => { setErr(field, isBad); if (isBad) bad.push(field); };
  if (t === 'suggest') { check(ff.elements.title, !title); check(ff.elements.message, false); }
  else check(ff.elements.message, t === 'feedback' ? !rating && msg.length < 2 : msg.length < 5);
  check(ff.elements.email, mail !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail));
  if (bad.length) { bad[0].focus(); say('Fix the highlighted field.', 'bad'); return; }
  const data = {
    access_key: W3F_KEY, from_name: 'Binge Log',
    subject: 'Binge Log: new message, ' + label + (rating ? ', ' + rating + '/5' : ''),
    topic: label,
    message: msg || '(no message)',
    page: document.title + ' · ' + location.href
  };
  if (t === 'suggest') data.suggested_title = title;
  if (t === 'feedback') data.rating = rating ? rating + '/5 (' + WORDS[rating] + ')' : 'Not given';
  if (ff.elements.name.value.trim()) data.name = ff.elements.name.value.trim();
  if (mail) data.email = mail;
  const finish = text => { $('[data-fb-done-text]').textContent = text; ff.hidden = true; fbDone.hidden = false; $('button', fbDone).focus(); };
  if (!W3F_KEY) { // no form key yet: hand the message to the visitor's email app
    const to = ['harshkrish2323', 'gmail.com'].join('@');
    const body = Object.entries(data).filter(([k]) => !['access_key', 'from_name', 'subject'].includes(k)).map(([k, v]) => k.replace(/_/g, ' ') + ': ' + v).join('\n');
    location.href = 'mailto:' + to + '?subject=' + encodeURIComponent(data.subject) + '&body=' + encodeURIComponent(body);
    finish('Your email app should open with the message filled in. Send it from there.');
    return;
  }
  sendBtn.disabled = true; sendBtn.textContent = 'Sending...'; say('');
  fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) })
    .then(r => r.json().catch(() => ({})).then(j => r.ok && j.success))
    .then(ok => { if (ok) finish('Your message was sent' + (mail ? ', and Harsh can reply to the email you gave.' : '.')); else say('It did not send. Try again in a minute.', 'bad'); })
    .catch(() => say('It did not send (no connection?). Try again in a minute.', 'bad'))
    .then(() => { sendBtn.disabled = false; sendBtn.textContent = 'Send'; });
});

document.querySelectorAll('[data-mail]').forEach(a => { a.href = 'mailto:' + ['harshkrish2323', 'gmail.com'].join('@') + '?subject=' + encodeURIComponent('Binge Log'); });
/* ---------- visitor counts and the cookie bar ---------- */
if (LIVE) { // GoatCounter: no cookies, live site only
  const gc = document.createElement('script');
  gc.async = true; gc.src = 'https://gc.zgo.at/count.v4.js'; gc.integrity = 'sha384-nRw6qfbWyJha9LhsOtSb2YJDyZdKvvCFh0fJYlkquSFjUxp9FVNugbfy8q1jdxI+'; gc.crossOrigin = 'anonymous'; gc.setAttribute('data-goatcounter', GOATCOUNTER);
  document.head.appendChild(gc);
}
const banner = $('[data-cookie-banner]');
if (GA_ID && banner) { // Google Analytics 4 only after "Accept all"
  const show = on => { banner.hidden = !on; document.body.style.paddingBottom = on ? banner.offsetHeight + 'px' : ''; };
  window.addEventListener('resize', () => { if (!banner.hidden) show(true); });
  $('[data-cookie-row]').hidden = false;
  const loadGA = () => {
    if (!LIVE || window.gtag) return;
    const s = document.createElement('script');
    s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', GA_ID);
  };
  const choose = val => { store(CONSENT_KEY, val); show(false); if (val === 'all') loadGA(); else if (window.gtag) location.reload(); };
  const saved = store(CONSENT_KEY);
  if (saved === 'all') loadGA();
  else if (saved !== 'essential') show(true);
  $('[data-cookie-accept]').addEventListener('click', () => choose('all'));
  $('[data-cookie-essential]').addEventListener('click', () => choose('essential'));
  $('[data-cookie-settings]').addEventListener('click', () => { show(true); $('[data-cookie-accept]').focus(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !banner.hidden && store(CONSENT_KEY)) show(false); });
}
