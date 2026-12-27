// Clickjacking guard: the admin page holds a GitHub token, so it refuses to run inside another site's frame.
if (window.top !== window.self) { document.documentElement.textContent = ''; throw new Error('Binge Log admin cannot run inside a frame.'); }
// Binge Log admin: add, edit and delete titles by committing data/list.json (and posters)
// to HarshReaver/Binge-Log through the GitHub API. The token lives only in this browser.
import { KIND, GROUPS, FORMATS, when, esc, sortKey, slug, letter, posterSrc, frIds, FR_GROUPS, frGroup } from './shared.js?v=12';
import { readBingeJSON, readMAL, gunzip, readAniList, readLetterboxd, readIMDb, readCSV, searchFilms, filmFacts } from './importers.js?v=4';

const OWNER = 'HarshReaver', REPO = 'Binge-Log', BRANCH = 'main', LIST = 'data/list.json';
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const API = (LOCAL && new URLSearchParams(location.search).get('api')) || 'https://api.github.com'; // ?api= is for local tests only
const TOKEN_KEY = 'bl-admin-token';
const R = `/repos/${OWNER}/${REPO}`;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/* ---------- theme ---------- */
function paintTheme() { const dark = document.documentElement.dataset.theme !== 'light'; $$('[data-theme-toggle]').forEach(b => b.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme')); }
$$('[data-theme-toggle]').forEach(b => b.addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = t; try { localStorage.setItem('bl-theme', t); } catch (e) { /* private mode */ } paintTheme();
}));
paintTheme();
document.addEventListener('load', e => { if (e.target.tagName === 'IMG') e.target.classList.add('ok'); }, true);
document.addEventListener('error', e => {
  const img = e.target; if (img.tagName !== 'IMG' || !img.dataset.letter) return;
  const s = document.createElement('span'); s.className = img.className.replace(/\bok\b/, '').trim() + ' ph'; s.textContent = img.dataset.letter; s.setAttribute('aria-hidden', 'true'); img.replaceWith(s);
}, true);

/* ---------- token ---------- */
function getToken() { try { return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
function keepToken(t, remember) { try { (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t); } catch (e) { /* storage blocked: works for this page only */ } }
function dropToken() { try { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* nothing stored */ } }
let token = getToken();

/* ---------- GitHub API ---------- */
async function gh(path, opts = {}) {
  let r;
  try {
    r = await fetch(API + path, {
      method: opts.method || 'GET', cache: 'no-store',
      headers: Object.assign({ Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token }, opts.body ? { 'Content-Type': 'application/json' } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
  } catch (e) { const err = new Error('No connection to GitHub. Check the internet and try again.'); err.status = 0; throw err; }
  if (!r.ok) { const j = await r.json().catch(() => ({})); const err = new Error(j.message || r.statusText || 'GitHub error'); err.status = r.status; throw err; }
  return r.status === 204 ? null : r.json();
}
function explain(e) {
  if (e.status === 0 || e.status === undefined) return e.message;
  if (e.status === 401) return 'GitHub did not accept the token. It may have expired or been deleted. Forget it and connect with a new one.';
  if (e.status === 403) return 'This token cannot change HarshReaver/Binge-Log. Check that Contents is set to Read and write for that repository.';
  if (e.status === 404) return 'GitHub could not find HarshReaver/Binge-Log with this token. Check that the token has access to that repository.';
  if (e.status === 409 || e.status === 422) return 'Another save landed at the same moment, three times in a row. Wait a few seconds and try again.';
  return 'GitHub said: ' + e.message;
}
function b64ToText(b64) { const bin = atob(String(b64).replace(/\s/g, '')); return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))); }
async function blobToB64(blob) {
  const u8 = new Uint8Array(await blob.arrayBuffer()); let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
// The list comes from GitHub's file server at an exact commit: from Harsh's connection the API took 9 to 10 seconds to send its
// 469 KB, the file server about 0.4 (measured 20 Dec 2026). A commit's copy never changes, so it cannot be out of date, and the
// repository is public, so it needs no token. The local test server has no file server; there, or if the file server fails, the API.
const RAW = API === 'https://api.github.com' ? `https://raw.githubusercontent.com/${OWNER}/${REPO}/` : '';
const headSha = async () => (await gh(`${R}/git/ref/heads/${BRANCH}`)).object.sha;
async function readList(ref) {
  if (RAW && /^[0-9a-f]{40}$/.test(ref)) {
    try { const r = await fetch(RAW + ref + '/' + LIST); if (r.ok) return await r.json(); } catch (e) { /* the API below */ }
  }
  const j = await gh(`${R}/contents/${LIST}?ref=${encodeURIComponent(ref || BRANCH)}`);
  const b64 = j.content || (await gh(`${R}/git/blobs/${j.sha}`)).content; // the contents API leaves files over 1 MB empty
  return JSON.parse(b64ToText(b64));
}
// One commit with the new list plus any poster files. mutate(list) edits the fresh list and may return
// more paths to delete. If another save moved the branch meanwhile, start again from the new version.
async function save(message, mutate, files = []) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    const head = await headSha();
    const [base, fresh] = await Promise.all([gh(`${R}/git/commits/${head}`), readList(head)]);
    const dels = mutate(fresh) || [];
    fresh.updated = today();
    const tree = [];
    for (const f of files) {
      const b = await gh(`${R}/git/blobs`, { method: 'POST', body: { content: f.b64, encoding: 'base64' } });
      tree.push({ path: f.path, mode: '100644', type: 'blob', sha: b.sha });
    }
    dels.filter(p => !files.some(f => f.path === p)).forEach(p => tree.push({ path: p, mode: '100644', type: 'blob', sha: null }));
    tree.push({ path: LIST, mode: '100644', type: 'blob', content: JSON.stringify(fresh, null, 1) + '\n' });
    const t = await gh(`${R}/git/trees`, { method: 'POST', body: { base_tree: base.tree.sha, tree } });
    const c = await gh(`${R}/git/commits`, { method: 'POST', body: { message, tree: t.sha, parents: [head] } });
    try { await gh(`${R}/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: c.sha } }); data = fresh; return c.sha; }
    catch (e) { last = e; if (e.status !== 422 && e.status !== 409) throw e; }
  }
  throw last;
}
const commitUrl = sha => `https://github.com/${OWNER}/${REPO}/commit/${sha}`;

/* ---------- posters ---------- */
const made = new Map(); // id -> object URL of posters made on this page, shown before the site rebuilds
function encode(bmp, w, h, q) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  const s = Math.max(w / bmp.width, h / bmp.height), dw = bmp.width * s, dh = bmp.height * s;
  g.drawImage(bmp, (w - dw) / 2, (h - dh) / 2, dw, dh);
  return new Promise((res, rej) => c.toBlob(b => {
    if (b && b.type === 'image/webp') return res(b);
    c.toBlob(j => j ? res(j) : rej(new Error('This browser could not make the poster image.')), 'image/jpeg', 0.82); // Safari cannot write WebP
  }, 'image/webp', q));
}
// Try the full-size poster, then the smaller one, then the same image through the public wsrv.nl image
// relay. Some browsers or extensions block a direct download that works elsewhere (seen 1 Dec 2026 with
// TVmaze in Harsh's browser, while the same download worked in another), so one failure is not the end.
async function download(urls) {
  const tries = [];
  urls.filter(Boolean).forEach(u => tries.push(u));
  urls.filter(Boolean).forEach(u => tries.push('https://wsrv.nl/?url=' + encodeURIComponent(u.replace(/^https?:\/\//, ''))));
  let last = '';
  for (const u of [...new Set(tries)]) {
    try {
      const r = await fetch(u, { mode: 'cors', cache: 'reload' });
      if (r.ok) { const b = await r.blob(); if (b.size > 500 && /^image\//.test(b.type)) return b; last = 'not an image'; }
      else last = 'HTTP ' + r.status;
    } catch (e) { last = e.message || String(e); }
  }
  throw new Error(`This browser could not download the poster (${last}). Press Save again, pick another match, or save the picture and use "Use my own image".`);
}
async function makePoster(id, source) {
  const blob = source instanceof Blob ? source : await download(Array.isArray(source) ? source : [source]);
  let bmp;
  try { bmp = await createImageBitmap(blob); } catch (e) { throw new Error('That file is not an image this browser can read.'); }
  const big = await encode(bmp, 320, 480, 0.8), small = await encode(bmp, 96, 144, 0.72);
  const ext = big.type === 'image/webp' ? 'webp' : 'jpg', name = `${id}.${ext}`;
  made.set(id, URL.createObjectURL(small));
  return { name, files: [{ path: `posters/${name}`, b64: await blobToB64(big) }, { path: `posters/t/${name}`, b64: await blobToB64(small) }] };
}
const posterPaths = name => name ? [`posters/${name}`, `posters/t/${name}`] : [];

/* ---------- poster search (AniList for anime, TVmaze for TV and web) ---------- */
const AL_FIELDS = 'id idMal format episodes seasonYear startDate{year month day} genres synonyms title{romaji english} coverImage{extraLarge large medium}';
// A movie's release day from AniList, as the site sorts Anime movies by it (a series keeps only its year).
const alDay = m => { const d = m.startDate || {}; return m.format === 'MOVIE' && d.year && d.month ? [d.year, String(d.month).padStart(2, '0'), d.day && String(d.day).padStart(2, '0')].filter(Boolean).join('-') : undefined; };
async function searchAniList(q, kind, perPage = 9) {
  const r = await fetch('https://graphql.anilist.co', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: `query($s:String){Page(perPage:${perPage}){media(search:$s,type:ANIME,sort:[SEARCH_MATCH]){${AL_FIELDS}}}}`, variables: { s: q } })
  });
  if (r.status === 429) throw new Error('AniList is busy (rate limit). Wait a minute and search again.');
  if (!r.ok) throw new Error('AniList search failed (' + r.status + ').');
  const list = (await r.json()).data.Page.media || [];
  const want = kind === 'movie' ? ['MOVIE'] : ['TV', 'TV_SHORT', 'ONA'];
  list.sort((a, b) => (want.includes(b.format) ? 1 : 0) - (want.includes(a.format) ? 1 : 0));
  return list.filter(m => m.coverImage).map(m => ({
    label: m.title.english || m.title.romaji,
    sub: [FORMATS[m.format] || m.format, m.seasonYear || (m.startDate || {}).year, m.episodes && m.format !== 'MOVIE' ? m.episodes + ' eps' : ''].filter(Boolean).join(' · '),
    thumb: m.coverImage.medium || m.coverImage.large, image: m.coverImage.extraLarge || m.coverImage.large,
    names: [m.title.english, m.title.romaji].concat(m.synonyms || []).filter(Boolean),
    info: { src: 'anilist', id: m.id, mal: m.idMal, name: m.title.english || m.title.romaji, format: m.format, eps: m.episodes, year: m.seasonYear || (m.startDate || {}).year, released: alDay(m), genres: m.genres || [] }
  }));
}
async function searchTVmaze(q) {
  const r = await fetch('https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(q));
  if (r.status === 429) throw new Error('TVmaze is busy. Wait a few seconds and search again.');
  if (!r.ok) throw new Error('TVmaze search failed (' + r.status + ').');
  return (await r.json()).map(x => x.show).filter(s => s.image).slice(0, 9).map(s => {
    const ch = s.network || s.webChannel || {};
    return {
      label: s.name, sub: [ch.name, s.premiered && s.premiered.slice(0, 4)].filter(Boolean).join(' · '),
      thumb: s.image.medium, image: s.image.original || s.image.medium, names: [s.name],
      info: { src: 'tvmaze', id: s.id, name: s.name, year: s.premiered ? +s.premiered.slice(0, 4) : null, net: ch.name || null, genres: s.genres || [] }
    };
  });
}

/* ---------- page state ---------- */
let data = null, who = '', editing = null, cands = [];
// The poster picked by hand (a candidate, or 'keep', 'auto', 'none', 'file') and its image file. A lookup still running (IMDb,
// TVmaze, AniList) redraws the choices when it answers; the pick survives that. A new title, search or edit starts again.
let choice = null, choiceFile = null;
let lookup = 0; // goes up with every title clicked and every search: one that answers late, after another began, changes nothing
const connect = $('[data-connect]'), app = $('[data-app]'), loading = $('[data-loading]');
const cform = $('[data-connect-form]'), cstatus = $('[data-connect-status]');
const form = $('[data-form]'), fstatus = $('[data-status]'), saveBtn = $('[data-save]'), lstatus = $('[data-list-status]');
function say(el, text, cls, link) {
  el.className = 'form-status' + (cls ? ' ' + cls : '');
  el.textContent = text;
  if (link) { el.append(' '); const a = document.createElement('a'); a.href = link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'See the change on GitHub'; el.append(a); }
}
function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

/* ---------- connect ---------- */
function showConnect(msg) { loading.hidden = true; app.hidden = true; connect.hidden = false; if (msg) say(cstatus, msg, 'bad'); }
cform.addEventListener('submit', async e => {
  e.preventDefault();
  const t = cform.elements.token.value.trim(), field = cform.elements.token;
  field.setAttribute('aria-invalid', String(!t)); $('#tok-err').hidden = !!t;
  if (!t) { field.focus(); return; }
  token = t; $('[data-connect-btn]').disabled = true; say(cstatus, 'Checking the token...');
  try {
    const [me] = await Promise.all([gh('/user'), gh(R)]);
    keepToken(t, cform.elements.remember.checked);
    cform.reset(); who = me.login; say(cstatus, '');
    await start();
  } catch (err) { token = ''; say(cstatus, err.status === 401 ? 'GitHub did not accept that token. Check that you copied all of it, or make a new one.' : explain(err), 'bad'); }
  $('[data-connect-btn]').disabled = false;
});
$('[data-forget]').addEventListener('click', () => { dropToken(); token = ''; data = null; showConnect(); say(cstatus, 'The token was removed from this browser.', 'good'); $('#tok').focus(); });

async function start() {
  loading.hidden = false; connect.hidden = true;
  try {
    // Who is connected and the list at the latest commit, side by side: one wait for GitHub, not two
    [who, data] = await Promise.all([who || gh('/user').then(u => u.login), headSha().then(readList)]);
  } catch (err) { if (err.status === 401) { dropToken(); token = ''; } showConnect(explain(err)); return; }
  loading.hidden = true; app.hidden = false;
  $('[data-who]').innerHTML = `Connected to <b>${OWNER}/${REPO}</b> as <b>${esc(who)}</b>${API !== 'https://api.github.com' ? ' (local test server)' : ''}.`;
  resetForm(); refreshAll(); setImSrc();
}

/* ---------- the form ---------- */
const F = form.elements;
// Series groups come from GROUPS, as the franchise groups come from FR_GROUPS, so a new one (Cartoons, 20 Dec 2026) reaches this list:
// a group missing here would make a save move the series to the first option. Indian stays the default for a new series.
F.group.innerHTML = Object.entries(GROUPS).map(([k, v]) => `<option value="${k}"${k === 'indian' ? ' selected' : ''}>${esc(v)}</option>`).join('');
function setPrec(sel, input) {
  const p = sel.value, v = input.value;
  input.type = p === 'day' ? 'date' : p === 'month' ? 'month' : 'number';
  if (p === 'year') { input.min = 1980; input.max = 2100; input.placeholder = String(new Date().getFullYear()); input.inputMode = 'numeric'; } else { input.removeAttribute('min'); input.removeAttribute('max'); input.placeholder = ''; }
  input.value = !v ? '' : p === 'day' ? (v.length === 10 ? v : '') : p === 'month' ? v.slice(0, 7) : v.slice(0, 4);
}
F.fromPrec.addEventListener('change', () => setPrec(F.fromPrec, F.from));
F.toPrec.addEventListener('change', () => setPrec(F.toPrec, F.to));
function putDate(sel, input, v) {
  sel.value = !v ? 'day' : v.length === 10 ? 'day' : v.length === 7 ? 'month' : 'year';
  setPrec(sel, input); input.value = v || '';
}
function readDate(sel, input) {
  const v = input.value.trim(); if (!v) return '';
  if (sel.value === 'year') return /^\d{4}$/.test(v) ? v : null;
  return v;
}
function syncForm() {
  const kind = F.kind.value, status = F.status.value;
  $('[data-groupbox]').hidden = kind !== 'web';
  $('[data-seriesbox]').hidden = kind !== 'movie'; // an anime movie's series: two or more make a section on the site (Harsh, 20 Dec 2026)
  if (kind === 'movie') $('#f-series-list').innerHTML = [...new Set(((data && data.items) || []).filter(x => x.kind === 'movie' && x.series).map(x => x.series))].sort().map(n => `<option value="${esc(n)}"></option>`).join('');
  $('[data-frbox]').hidden = kind !== 'film'; // franchises hold movies only (Harsh, 19 Dec 2026)
  $('[data-datebox]').hidden = status === 'next';
  $('[data-tobox]').hidden = status !== 'watched' && status !== 'ongoing'; // ongoing: the day you caught up
  $('[data-source]').value = kind === 'web' ? 'tvmaze' : kind === 'film' ? 'films' : 'anilist';
}
$$('input[name=kind], input[name=status]', form).forEach(r => r.addEventListener('change', syncForm));
function resetForm() {
  editing = null; cands = []; picked = null; choice = choiceFile = null; form.reset();
  dupeNote.hidden = true; closeSugg(); frHelp(null);
  putDate(F.fromPrec, F.from, ''); putDate(F.toPrec, F.to, '');
  $('[data-form-h]').textContent = 'Add a title'; saveBtn.textContent = 'Add to Binge Log';
  $('[data-cancel-edit]').hidden = true; $('[data-posterbox]').hidden = true; $('[data-cands]').innerHTML = '';
  $$('[aria-invalid]', form).forEach(f => f.setAttribute('aria-invalid', 'false')); $$('.err', form).forEach(p => { p.hidden = true; });
  syncForm();
}
$('[data-clear]').addEventListener('click', () => { resetForm(); say(fstatus, ''); F.title.focus(); });
$('[data-cancel-edit]').addEventListener('click', () => { resetForm(); say(fstatus, 'Edit cancelled. Nothing was changed.'); });

function candHTML(c, i) {
  return `<label class="cand"><input type="radio" name="poster" value="c${i}"><img src="${esc(c.thumb)}" alt="" width="118" height="177" loading="lazy" data-letter="${esc(letter(c.label))}"><b>${esc(c.label)}</b><small>${esc(c.sub)}</small></label>`;
}
function renderCands(note, preselect, temp) {
  if (temp) cands = temp; // a placeholder list while a better match loads
  const box = $('[data-cands]'), keep = editing && editing.poster;
  box.innerHTML = (keep ? `<label class="cand"><input type="radio" name="poster" value="keep" checked><img src="${esc(made.get(editing.id) || posterSrc(editing, true))}" alt="" width="118" height="177" data-letter="${esc(letter(editing.title))}"><b>Keep the current poster</b><small>No change</small></label>` : '')
    + cands.map(candHTML).join('')
    + `<label class="cand"><input type="radio" name="poster" value="auto"${keep || cands.length ? '' : ' checked'}><span class="ph">Find it for me</span><b>Find it for me</b><small>GitHub looks on AniList, TVmaze and IMDb and adds it in a minute or two</small></label>`
    + `<label class="cand"><input type="radio" name="poster" value="none"><span class="ph">No poster</span><b>No poster</b><small>Shows the first letter</small></label>`
    + `<label class="cand"><input type="radio" name="poster" value="file"><span class="ph">From this device</span><b>Use my own image</b><small><input class="upl" type="file" accept="image/*" data-file aria-label="Choose an image for the poster"></small></label>`;
  if (!keep && cands.length) box.querySelector('input[value=c0]').checked = true;
  if (preselect === 'auto') box.querySelector('input[value=auto]').checked = true;
  // "even when i select a poster, it automatically switches to find it for me" (Harsh, 20 Dec 2026): a hand pick beats the defaults
  const mine = typeof choice === 'string' ? box.querySelector(`input[value=${choice}]`) : cands.includes(choice) ? box.querySelector(`input[value=c${cands.indexOf(choice)}]`) : null;
  if (mine) mine.checked = true;
  if (choice === 'file' && choiceFile) try { const dt = new DataTransfer(); dt.items.add(choiceFile); $('[data-file]', box).files = dt.files; } catch (e) { /* saving still uses choiceFile */ }
  $('[data-poster-help]').textContent = note || (cands.length ? 'Pick the right one. Its poster, year, format and genres are saved with the title.' : 'No matches here. Keep "Find it for me" and GitHub searches AniList, TVmaze and IMDb after you save.');
  $('[data-posterbox]').hidden = false;
  const file = $('[data-file]', box);
  file.addEventListener('change', () => { if (file.files[0]) box.querySelector('input[value=file]').checked = true; });
}
$('[data-cands]').addEventListener('change', e => {
  const el = e.target;
  if (el.name === 'poster') choice = el.value.startsWith('c') ? cands[+el.value.slice(1)] : el.value;
  else if (el.matches('[data-file]') && el.files[0]) { choice = 'file'; choiceFile = el.files[0]; }
});
async function find() {
  const q = F.title.value.trim();
  if (!q) { F.title.setAttribute('aria-invalid', 'true'); $('#f-title-err').hidden = false; F.title.focus(); return; }
  const mine = ++lookup; choice = choiceFile = null; // a new search: pick again
  const btn = $('[data-find]'); btn.disabled = true; btn.textContent = 'Searching...';
  const src = $('[data-source]').value;
  let list = [], note;
  try { list = src === 'tvmaze' ? await searchTVmaze(q) : src === 'films' ? await searchFilms(q, false) : await searchAniList(q, F.kind.value); }
  catch (e) { note = e.message || 'The search did not work. Check the connection and try again.'; }
  if (mine === lookup) renderCands(note, null, list);
  btn.disabled = false; btn.textContent = 'Find poster';
}
$('[data-find]').addEventListener('click', find);
$('[data-source]').addEventListener('change', () => { if (!$('[data-posterbox]').hidden) find(); });

/* ---------- already on the site? (any name, any list) ---------- */
// "Your Name." and "your name" are the same; so are titles that share an AniList, TVmaze or IMDb id.
const norm = s => fold(s).replace(/^the\s+/, '').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const relYear = x => (x.info && (x.info.year || +(x.info.released || '').slice(0, 4))) || x.year || null; // release year
// Remakes share a name (King Kong 1933, 1976, 2005): two years that are known and differ mean two titles.
const yearsDiffer = (x, c) => { const a = relYear(x), b = c && relYear(c); return !!(a && b && Math.abs(a - b) > 1); };
function dupesOf(title, cand, exceptId) {
  if (!data) return [];
  const names = new Set([title].concat((cand && cand.names) || []).map(norm).filter(Boolean));
  return data.items.filter(x => x.id !== exceptId && (
    (cand && cand.info && cand.info.id && x.info && x.info.src === cand.info.src && String(x.info.id) === String(cand.info.id))
    || ((names.has(norm(x.title)) || (x.info && x.info.name && names.has(norm(x.info.name)))) && !yearsDiffer(x, cand))));
}
function listName(x) {
  if (x.status === 'next') return 'To watch';
  if (x.status === 'watching') return 'Watching now';
  if (x.status === 'ongoing') return 'Ongoing';
  return { anime: 'Anime series', movie: 'Anime movies', film: 'Movies', web: 'Series' }[x.kind] + (when(x) ? ', ' + when(x) : '');
}
const describe = x => `"${x.title}" (${listName(x)})`;
const dupeNote = $('#f-dupe');
let picked = null; // the suggestion chosen for the current title, if any
function updateDupeNote() {
  const d = dupesOf(F.title.value.trim(), picked, editing && editing.id);
  dupeNote.hidden = !d.length || !F.title.value.trim();
  dupeNote.textContent = d.length ? 'Already on Binge Log: ' + d.slice(0, 3).map(describe).join(', ') + '.' : '';
}

/* ---------- suggestions while typing ---------- */
const sugg = $('#f-sugg');
let suggList = [], suggActive = -1, suggTimer = null, suggSeq = 0;
function closeSugg() { sugg.hidden = true; F.title.setAttribute('aria-expanded', 'false'); F.title.removeAttribute('aria-activedescendant'); suggActive = -1; }
function suggRow(s, i) {
  if (s.local) {
    const x = s.local, img = x.poster ? `<img src="${esc(made.get(x.id) || posterSrc(x, true))}" alt="" width="32" height="48" data-letter="${esc(letter(x.title))}">` : `<span class="ph" aria-hidden="true">${esc(letter(x.title))}</span>`;
    return `<li class="sugg-opt is-local" role="option" id="sugg-${i}" data-i="${i}" aria-selected="false">${img}<span><b>${esc(x.title)}</b><small class="on-site">On Binge Log: ${esc(listName(x))}. Pick to change it.</small></span></li>`;
  }
  const c = s.cand, d = dupesOf(c.label, c, editing && editing.id);
  return `<li class="sugg-opt" role="option" id="sugg-${i}" data-i="${i}" aria-selected="false"><img src="${esc(c.thumb)}" alt="" width="32" height="48" data-letter="${esc(letter(c.label))}"><span><b>${esc(c.label)}</b><small>${esc(c.sub)}${d.length ? ` <span class="on-site">· Already on Binge Log (${esc(listName(d[0]))})</span>` : ''}</small></span></li>`;
}
function renderSugg(list, busy) {
  suggList = list; suggActive = -1;
  sugg.innerHTML = list.map(suggRow).join('')
    + (busy ? '<li class="sugg-note" role="presentation">Searching...</li>' : list.length ? '' : '<li class="sugg-note" role="presentation">No matches yet. Keep typing, or press Find poster.</li>');
  sugg.hidden = false; F.title.setAttribute('aria-expanded', 'true'); F.title.removeAttribute('aria-activedescendant');
}
// Kitsu matches partial words ("frier" finds Frieren); AniList and TVmaze only match whole words.
const KITSU_FORMAT = { TV: 'TV', movie: 'MOVIE', ONA: 'ONA', OVA: 'OVA', special: 'SPECIAL', music: 'MUSIC' };
async function searchKitsu(q, kind) {
  const r = await fetch('https://kitsu.io/api/edge/anime?page%5Blimit%5D=8&filter%5Btext%5D=' + encodeURIComponent(q)
    + '&fields%5Banime%5D=canonicalTitle,titles,subtype,startDate,episodeCount,posterImage', { headers: { Accept: 'application/vnd.api+json' } });
  if (!r.ok) throw new Error('Kitsu search failed (' + r.status + ').');
  const want = kind === 'movie' ? ['movie'] : ['TV', 'ONA'];
  const list = ((await r.json()).data || []).filter(a => a.attributes.posterImage);
  list.sort((a, b) => (want.includes(b.attributes.subtype) ? 1 : 0) - (want.includes(a.attributes.subtype) ? 1 : 0));
  return list.map(a => {
    const t = a.attributes, p = t.posterImage, titles = t.titles || {};
    const label = titles.en || titles.en_us || t.canonicalTitle, year = t.startDate ? +t.startDate.slice(0, 4) : null;
    const format = KITSU_FORMAT[t.subtype] || t.subtype;
    return {
      label, kitsu: true,
      sub: [FORMATS[format] || format, year, t.episodeCount && t.subtype !== 'movie' ? t.episodeCount + ' eps' : ''].filter(Boolean).join(' · '),
      thumb: p.small || p.tiny || p.medium, image: p.large || p.original || p.medium,
      names: [label, t.canonicalTitle, titles.en_jp, titles.en_us].filter(Boolean), // not abbreviatedTitles: an ad lists "Your Name." there
      info: { src: 'kitsu', id: a.id, name: label, format, eps: t.episodeCount || null, year }
    };
  });
}
// Wikipedia matches the start of a title ("panch" finds Panchayat); keep only pages about shows and films.
async function searchWikipedia(q) {
  const r = await fetch('https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=prefixsearch&gpslimit=10&gpssearch='
    + encodeURIComponent(q) + '&prop=description%7Cpageimages&piprop=thumbnail&pithumbsize=480&pilicense=any'); // posters are non-free files, which page images skip by default
  if (!r.ok) throw new Error('Wikipedia search failed (' + r.status + ').');
  const pages = Object.values(((await r.json()).query || {}).pages || {}).sort((a, b) => a.index - b.index);
  return pages.filter(p => /\b(series|show|sitcom|anime|film|drama)\b/i.test(p.description || '') && !/\bseason\b/i.test(p.title)).map(p => {
    const label = p.title.replace(/\s*\([^()]*\b(series|film|show|TV)\b[^()]*\)$/i, '');
    return {
      label, wiki: true, sub: (p.description || '') + ' (Wikipedia)', thumb: p.thumbnail && p.thumbnail.source, image: p.thumbnail && p.thumbnail.source, wide: !!p.thumbnail && p.thumbnail.width >= p.thumbnail.height, names: [label],
      info: { src: 'wikipedia', name: p.title, page: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(p.title.replace(/ /g, '_')) }
    };
  });
}
async function suggest(q) {
  const seq = ++suggSeq, fq = fold(q), kind = F.kind.value;
  const local = data.items.filter(x => fold(x.title + ' ' + ((x.info && x.info.name) || '')).includes(fq)).slice(0, 3).map(x => ({ local: x }));
  renderSugg(local, true);
  const settle = p => p.then(v => v, () => []);
  let found;
  if (kind === 'web') {
    const [wiki, tvAll] = await Promise.all([settle(searchWikipedia(q)), q.length >= 3 ? settle(searchTVmaze(q)) : Promise.resolve([])]);
    const firstWord = fold(q).split(/\s+/)[0];
    const tv = tvAll.filter(c => fold(c.label).includes(firstWord)); // TVmaze also returns look-alikes ("Punch" for "panch")
    const seen = new Set(tv.map(c => norm(c.label)));
    found = tv.filter(c => norm(c.label).startsWith(norm(q).slice(0, 3))).concat(wiki.filter(c => !seen.has(norm(c.label)))).concat(tv.filter(c => !norm(c.label).startsWith(norm(q).slice(0, 3))));
  } else if (kind === 'film') { // Wikipedia (posters are non-free files: pilicense=any): the start of a title first, then a full-text search for the rest
    found = await settle(searchFilms(q, true));
    if (found.length < 4 && q.length >= 3) { const seen = new Set(found.map(c => c.wd)); found = found.concat((await settle(searchFilms(q, false))).filter(c => !seen.has(c.wd))); }
  } else {
    found = await settle(searchKitsu(q, kind));
    if (!found.length) found = await settle(searchAniList(q, kind, 8));
  }
  if (seq !== suggSeq || F.title.value.trim() !== q) return; // the text changed while we waited
  renderSugg(local.concat(found.slice(0, 7).map(c => ({ cand: c }))), false);
}
function moveSugg(step) {
  const opts = $$('.sugg-opt', sugg); if (!opts.length) return;
  suggActive = (suggActive + step + opts.length) % opts.length;
  opts.forEach((o, i) => { o.classList.toggle('active', i === suggActive); o.setAttribute('aria-selected', String(i === suggActive)); });
  F.title.setAttribute('aria-activedescendant', opts[suggActive].id);
  opts[suggActive].scrollIntoView({ block: 'nearest' });
}
function chooseSugg(i) {
  const s = suggList[i]; if (!s) return;
  closeSugg();
  if (s.local) {
    loadIntoForm(s.local);
    say(fstatus, `"${s.local.title}" is already on Binge Log (${listName(s.local)}). Change it here, for example the status or dates, then press Save changes.`);
    return;
  }
  const c = s.cand, kind = F.kind.value, others = suggList.filter(x => x.cand && x.cand !== c).map(x => x.cand);
  // The title clicked is the poster picked. A lookup may put a better copy of that title in its place, but never moves the pick to
  // "Find it for me": films did, two seconds after the click (Harsh, 27 Dec 2026). IMDb's copy is no sharper on a card, and often another picture.
  const mine = ++lookup, late = () => mine !== lookup || picked !== c; // another title, a search, Clear or typing came in between
  picked = c; choice = c.image && !c.wide ? c : null; choiceFile = null;
  F.title.value = c.label;
  updateDupeNote();
  F.title.focus();
  if (c.kitsu) { // prefer AniList's entry for the same show: genres, and links to AniList and MyAnimeList
    renderCands('Finding the best poster...', null, [c]);
    searchAniList(c.names[1] || c.label, kind, 8).then(al => {
      if (late()) return;
      const names = new Set(c.names.map(norm));
      const same = al.find(m => m.names.some(n => names.has(norm(n))));
      if (same) { picked = same; if (choice === c) choice = same; cands = [same, c].concat(al.filter(m => m !== same)); } else cands = [c].concat(al);
      renderCands(); updateDupeNote();
    }, () => { if (!late()) { cands = [c].concat(others); renderCands(); } });
    return;
  }
  if (c.film) { // Wikidata gives the IMDb id, release day and genres
    cands = [c].concat(others);
    renderCands('Checking IMDb and the release date...');
    withFacts(c).then(() => {
      if (mine !== lookup) return;
      updateDupeNote();
      $('[data-poster-help]').textContent = 'The poster you pick is saved with the title.' + (c.info.src === 'imdb' ? ' "Find it for me" takes IMDb\'s main one instead, which can be a different picture.' : '');
    });
    return;
  }
  if (c.wiki) { // Wikipedia knows the name; TVmaze usually has the poster
    const own = c.image ? [c] : [], start = choice ? null : 'auto'; // no picture there, or a wide title card: GitHub looks for a poster
    renderCands('Finding the poster...', start, own);
    searchTVmaze(c.label).then(tv => {
      if (late()) return;
      const same = tv.find(m => norm(m.label) === norm(c.label));
      if (same) { picked = same; if (choice === c) choice = same; cands = [same].concat(tv.filter(m => m !== same), own); renderCands(); }
      else { cands = own.concat(tv); renderCands(start ? 'No exact poster match. Keep "Find it for me" and GitHub also checks IMDb, or pick one.' : 'TVmaze has no poster for this one, so this is Wikipedia\'s. "Find it for me" checks IMDb instead.', start); }
      updateDupeNote();
    }, () => { if (!late()) { cands = own; renderCands(null, start); } });
    return;
  }
  cands = [c].concat(others);
  renderCands();
}
F.title.addEventListener('input', () => {
  picked = null; updateDupeNote();
  clearTimeout(suggTimer);
  const q = F.title.value.trim();
  if (q.length < 2 || !data) { closeSugg(); return; }
  suggTimer = setTimeout(() => suggest(q), 350);
});
F.title.addEventListener('keydown', e => {
  const open = !sugg.hidden;
  if (e.key === 'ArrowDown') { e.preventDefault(); if (!open && F.title.value.trim().length >= 2) suggest(F.title.value.trim()); else moveSugg(1); }
  else if (e.key === 'ArrowUp' && open) { e.preventDefault(); moveSugg(-1); }
  else if (e.key === 'Escape' && open) { e.preventDefault(); closeSugg(); }
  else if (e.key === 'Enter') { e.preventDefault(); if (open && suggActive >= 0) chooseSugg(+$$('.sugg-opt', sugg)[suggActive].dataset.i); else { closeSugg(); find(); } }
});
F.title.addEventListener('blur', () => setTimeout(closeSugg, 150));
sugg.addEventListener('mousedown', e => { const li = e.target.closest('.sugg-opt'); if (li) { e.preventDefault(); chooseSugg(+li.dataset.i); } });

/* ---------- a small question dialog ---------- */
const choiceDlg = $('[data-choice]');
function ask(heading, text, buttons) {
  return new Promise(resolve => {
    $('[data-ch-h]').textContent = heading;
    $('[data-ch-text]').textContent = text;
    const box = $('[data-ch-btns]');
    box.innerHTML = '';
    buttons.forEach(([value, label, main]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn' + (main ? ' btn-main' : ''); b.textContent = label;
      b.addEventListener('click', () => { choiceDlg.close(); resolve(value); });
      box.appendChild(b);
    });
    choiceDlg.onclose = () => resolve('cancel'); // Escape or the backdrop: do nothing
    choiceDlg.showModal();
    box.firstChild.focus();
  });
}
function newId(kind, status, title, taken) {
  const base = (status === 'next' ? 'next-' : '') + kind + '-' + (slug(title) || 'title');
  let id = base, n = 2;
  while (data.items.some(x => x.id === id) || (taken && taken.has(id))) id = `${base}-${n++}`;
  if (taken) taken.add(id);
  return id;
}
// Before a film is saved it gets its IMDb and TMDB ids and genres from Wikidata, and its release day from its Wikipedia article.
function withFacts(c) {
  if (!c || !c.film) return Promise.resolve(c);
  if (!c.factsP) c.factsP = filmFacts(c.wd, c.info.name, c.info.year).then(f => {
    const day = { year: c.info.year || (f.released ? +f.released.slice(0, 4) : null), released: f.released || undefined, releasedFrom: f.releasedFrom };
    c.info = f.imdb ? { src: 'imdb', id: f.imdb, name: c.label, ...day, tmdb: f.tmdb || undefined, genres: f.genres } : { ...c.info, ...day };
    return c;
  }, () => c);
  return c.factsP;
}
form.addEventListener('submit', async e => {
  e.preventDefault();
  const title = F.title.value.trim(), kind = F.kind.value, status = F.status.value;
  const from = status === 'next' ? '' : readDate(F.fromPrec, F.from), to = status === 'watched' || status === 'ongoing' ? readDate(F.toPrec, F.to) : '';
  F.title.setAttribute('aria-invalid', String(!title)); $('#f-title-err').hidden = !!title;
  const badOrder = from && to && to < from;
  F.to.setAttribute('aria-invalid', String(!!badOrder || to === null)); $('#f-to-err').hidden = !(badOrder || to === null);
  $('#f-to-err').textContent = to === null ? 'Type a four-digit year.' : 'The finish date is before the start date.';
  if (!title) { F.title.focus(); say(fstatus, 'Fix the highlighted field.', 'bad'); return; }
  if (from === null) { F.from.focus(); say(fstatus, 'Type a four-digit year for the start.', 'bad'); return; }
  if (badOrder || to === null) { F.to.focus(); say(fstatus, 'Fix the highlighted field.', 'bad'); return; }

  let was = editing;
  // Typing a different title while editing usually means "add this", not "turn that title into this"
  // (2 Dec 2026: an edit of Mahabharat became "your name" and was then deleted). Ask which one.
  if (was && fold(title) !== fold(was.title)) {
    const choice = await ask(`Change "${was.title}" or add "${title}"?`,
      `You are editing "${was.title}" and the title now says "${title}". Add "${title}" as a separate title and keep "${was.title}", or replace "${was.title}" with it?`,
      [['new', `Add "${title}"`, true], ['replace', `Replace "${was.title}"`], ['cancel', 'Cancel']]);
    if (choice === 'cancel') { say(fstatus, 'Nothing was saved.'); return; }
    if (choice === 'new') was = null;
  }
  const pickEl = form.querySelector('input[name=poster]:checked');
  let pick = (pickEl && pickEl.value) || (was && was.poster ? 'keep' : 'auto');
  if (pick === 'keep' && !(was && was.poster)) pick = 'auto'; // "keep" belonged to the title being edited
  const chosen = pick.startsWith('c') ? cands[+pick.slice(1)] : null;
  // The same show under another name, or in another list (to watch, watching): say so before adding it twice.
  if (!was) {
    const d = dupesOf(title, chosen || picked, null);
    if (d.length) {
      const c = await ask('Already on Binge Log',
        `${describe(d[0])} is already on the site${d.length > 1 ? `, and ${d.length - 1} more like it` : ''}. Update that one (for example move it from To watch to Watched), or add this as a separate title?`,
        [['update', `Update "${d[0].title}"`, true], ['add', 'Add anyway'], ['cancel', 'Cancel']]);
      if (c === 'cancel') { say(fstatus, 'Nothing was saved.'); return; }
      if (c === 'update') {
        const patch = { status }; if (from) patch.from = from; if (to) patch.to = to;
        const n = F.note.value.trim(); if (n) patch.note = n;
        loadIntoForm(d[0], patch);
        say(fstatus, `Now changing "${d[0].title}". Check the status and dates, then press Save changes.`);
        return;
      }
    }
  }
  const it = { id: was ? was.id : newId(kind, status, title), title, kind, status };
  if (kind === 'web') it.group = F.group.value;
  const seriesName = F.series.value.trim(); if (kind === 'movie' && seriesName) it.series = seriesName;
  if (from) it.from = from;
  if (to) it.to = to;
  const note = F.note.value.trim(); if (note) it.note = note;
  if (was && was.mark) it.mark = was.mark;

  const frTarget = kind === 'film' ? F.fr.value : ''; // "franchise-id|section path", or empty; movies only
  if (kind === 'film' && !frTarget && !(was && frPlaces(was.id).length)) { // no Movies tab: a film shows only inside a franchise (Harsh, 19 Dec 2026)
    say(fstatus, 'A movie shows on the site only inside a franchise. Pick one under Franchise, or make the franchise first under Movies.', 'bad'); F.fr.focus(); return;
  }
  saveBtn.disabled = true;
  let files = [], later = false;
  try {
    if (pick === 'keep') { it.poster = was.poster; if (was.info) it.info = was.info; if (was.posterFrom) it.posterFrom = was.posterFrom; }
    else if (chosen) {
      say(fstatus, chosen.film ? 'Checking IMDb and the release date...' : 'Making the poster...');
      await withFacts(chosen);
      it.info = chosen.info;
      if (chosen.film && it.info.src !== 'wikipedia') it.posterFrom = 'wikipedia'; // details from IMDb and Wikidata, this poster from Wikipedia
      try { const p = await makePoster(it.id, [chosen.image, chosen.thumb]); it.poster = p.name; files = p.files; }
      catch (err) { it.posterUrl = chosen.image || chosen.thumb; later = true; } // GitHub downloads it instead
    } else if (pick === 'auto') {
      if (picked && picked.film && fold(picked.label) === fold(title)) { await withFacts(picked); it.info = picked.info; } // the Action finds the poster by its IMDb id
      else if (was && was.info) it.info = was.info;
      later = true; // GitHub looks it up after the save (tools/fetch_posters.py --ci)
    } else if (pick === 'none') {
      it.noPoster = true;
      if (was && was.info) it.info = was.info;
    } else if (pick === 'file') {
      const f = $('[data-file]').files[0] || choiceFile;
      if (!f) throw new Error('Choose an image file first, or pick another option.');
      say(fstatus, 'Making the poster...');
      const p = await makePoster(it.id, f); it.poster = p.name; files = p.files; it.posterFrom = 'own'; // his own image: the site credits no source for it
      if (was && was.info) it.info = was.info;
    }
    say(fstatus, 'Saving to GitHub...');
    const verb = was ? (was.status !== 'watched' && status === 'watched' ? 'Mark watched' : was.status !== 'ongoing' && status === 'ongoing' ? 'Mark ongoing' : was.status === 'next' && status === 'watching' ? 'Start watching' : 'Edit') : 'Add';
    const sha = await save(`${verb}: ${title}`, list => {
      const i = list.items.findIndex(x => x.id === it.id);
      let dels = [];
      if (!was) { if (i !== -1) throw new Error('A title with this id was just added from somewhere else. Reload the page.'); list.items.push(it); }
      else {
        if (i === -1) throw new Error('This title was deleted from somewhere else. Reload the page.');
        const old = list.items[i]; list.items[i] = it;
        if (old.poster && old.poster !== it.poster) dels = posterPaths(old.poster);
      }
      if (frTarget) { dropFromFranchises(list, it.id); addToSection(list, frTarget, it.id); } // one place per movie: picking another moves it (Harsh, 19 Dec 2026: "i don't want any movie to be repeated anywhere at all")
      return dels;
    }, files);
    resetForm(); refreshAll();
    say(fstatus, `${was ? 'Saved' : 'Added'} "${title}". binge.harver.in shows it in about a minute` + (later ? '; GitHub adds the poster a minute or two after that.' : '.'), 'good', API === 'https://api.github.com' ? commitUrl(sha) : '');
    F.title.focus();
  } catch (err) { say(fstatus, err.status !== undefined ? explain(err) : err.message, 'bad'); }
  saveBtn.disabled = false;
});

/* ---------- the list on the site ---------- */
const rows = $('[data-rows]'), lq = $('[data-lq]'), lf = $('[data-lf]');
function rowHTML(it) {
  const src = made.get(it.id) || posterSrc(it, true);
  const pic = it.poster ? `<img class="thumb" src="${esc(src)}" width="40" height="60" alt="" loading="lazy" data-letter="${esc(letter(it.title))}">` : `<span class="thumb ph" aria-hidden="true">${esc(letter(it.title))}</span>`;
  const meta = [it.status === 'next' ? 'To watch' : it.status === 'watching' ? 'Watching now' : it.status === 'ongoing' ? 'Ongoing' : null, KIND[it.kind], it.kind === 'web' ? GROUPS[it.group] : it.kind === 'movie' && it.series ? it.series : null, when(it) || null, it.note || null,
    !it.poster && !it.noPoster ? (it.posterTried ? 'no poster found' : 'poster on its way') : null].filter(Boolean).join(' · ');
  const acts = [`<button class="btn" type="button" data-act="edit">Edit</button>`];
  if (it.status === 'next') acts.push(`<button class="btn" type="button" data-act="start">Start watching</button>`);
  if (it.status === 'ongoing') acts.push(`<button class="btn" type="button" data-act="done">Mark finished</button>`);
  else if (it.status !== 'watched') acts.push(`<button class="btn" type="button" data-act="done">Mark watched</button>`);
  acts.push(`<button class="btn" type="button" data-act="del">Delete</button>`);
  return `<li class="adm-row" data-id="${esc(it.id)}">${pic}<span><span class="t">${esc(it.title)}</span><span class="sub">${esc(meta)}</span></span><span class="adm-acts" aria-label="Actions for ${esc(it.title)}">${acts.join('')}</span></li>`;
}
function renderRows() {
  if (!data) return;
  const words = fold(lq.value).split(/\s+/).filter(Boolean), f = lf.value;
  const shown = data.items.filter(it => {
    if (f === 'next' && it.status !== 'next') return false;
    if (f === 'watching' && it.status !== 'watching') return false;
    if (f === 'ongoing' && it.status !== 'ongoing') return false;
    if (f === 'noposter' && it.poster) return false;
    if (['anime', 'movie', 'film', 'web'].includes(f) && (it.kind !== f || it.status === 'next')) return false;
    const h = fold(it.title + ' ' + (it.note || ''));
    return words.every(w => h.includes(w));
  });
  shown.reverse(); // newest additions first
  $('[data-total]').textContent = `(${data.items.length} titles)`;
  rows.innerHTML = shown.map(rowHTML).join('');
  const st = $('[data-rows-state]'); st.hidden = !!shown.length; st.textContent = 'Nothing matches. Clear the search or pick Everything.';
}
lq.addEventListener('input', renderRows);
lf.addEventListener('change', renderRows);
function loadIntoForm(it, patch) {
  resetForm();
  editing = it;
  const v = Object.assign({}, it, patch || {});
  form.querySelector(`input[name=kind][value=${v.kind}]`).checked = true;
  form.querySelector(`input[name=status][value=${v.status}]`).checked = true;
  syncForm();
  if (v.group) F.group.value = v.group;
  F.series.value = v.series || '';
  F.title.value = v.title; F.note.value = v.note || '';
  putDate(F.fromPrec, F.from, v.from || ''); putDate(F.toPrec, F.to, v.to || '');
  frHelp(it.id);
  $('[data-form-h]').textContent = 'Edit "' + it.title + '"';
  saveBtn.textContent = 'Save changes'; $('[data-cancel-edit]').hidden = false;
  cands = []; choice = choiceFile = null; renderCands(it.poster ? 'Keep the poster, or search again with Find poster to change it.' : 'This title has no poster. Use Find poster to look for one.');
  form.scrollIntoView({ block: 'start' });
  F.title.focus({ preventScroll: true });
}
const confirmDlg = $('[data-confirm]');
let toDelete = null;
rows.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const it = data.items.find(x => x.id === b.closest('[data-id]').dataset.id); if (!it) return;
  const act = b.dataset.act;
  if (act === 'edit') loadIntoForm(it);
  if (act === 'start') { loadIntoForm(it, { status: 'watching', from: it.from || today() }); say(fstatus, 'Check the start date, then press Save changes.'); }
  if (act === 'done') { loadIntoForm(it, { status: 'watched', to: today() }); say(fstatus, 'Check the dates, then press Save changes.'); }
  if (act === 'del') {
    toDelete = it;
    $('[data-cf-h]').textContent = `Delete "${it.title}"?`;
    const inFr = frPlaces(it.id);
    $('[data-cf-text]').textContent = 'It disappears from binge.harver.in, poster included' + (inFr.length ? ', and leaves ' + inFr.join(', ') : '') + '. GitHub keeps the old version in the repository history if you need it back.';
    confirmDlg.showModal(); $('[data-cf-no]').focus();
  }
});
$('[data-cf-no]').addEventListener('click', () => confirmDlg.close());
confirmDlg.addEventListener('click', e => { if (e.target === confirmDlg) confirmDlg.close(); });
$('[data-cf-yes]').addEventListener('click', async () => {
  const it = toDelete; confirmDlg.close(); if (!it) return;
  say(lstatus, `Deleting "${it.title}"...`);
  try {
    const sha = await save(`Delete: ${it.title}`, list => {
      const i = list.items.findIndex(x => x.id === it.id);
      if (i === -1) return [];
      const [old] = list.items.splice(i, 1);
      dropFromFranchises(list, it.id);
      return posterPaths(old.poster);
    });
    if (editing && editing.id === it.id) resetForm();
    refreshAll();
    lq.focus({ preventScroll: true }); // its row (and the button that was focused) is gone
    say(lstatus, `Deleted "${it.title}". The site updates in about a minute.`, 'good', API === 'https://api.github.com' ? commitUrl(sha) : '');
  } catch (err) { say(lstatus, err.status !== undefined ? explain(err) : err.message, 'bad'); }
});

/* ---------- franchises: his own shelves, any titles from any tab ---------- */
// A franchise is { id, name, sections: [{ name, items: [ids], sections?: [...] }] }, or a link card { id, name, link, note }.
// Sections are addressed by their path of indexes: "2" is the third section, "2.0" its first subsection.
function secAt(f, path) {
  let s = f;
  for (const i of String(path).split('.')) { s = ((s && s.sections) || [])[+i]; if (!s) return null; }
  return s;
}
function eachSec(secs, fn, depth = 0) { (secs || []).forEach(s => { fn(s, depth); eachSec(s.sections, fn, depth + 1); }); }
function secOptions(f) {
  const out = [];
  const walk = (secs, path, names) => (secs || []).forEach((s, i) => {
    const p = path.concat(i), n = names.concat(s.name || (secs.length === 1 && !path.length ? f.name : 'Untitled section')); // a plain list is just the franchise
    out.push([p.join('.'), n.join(' › ')]);
    walk(s.sections, p, n);
  });
  walk(f.sections, [], []);
  return out;
}
function addToSection(list, target, id) {
  const cut = target.indexOf('|'), fid = target.slice(0, cut), f = (list.franchises || []).find(x => x.id === fid), s = f && secAt(f, target.slice(cut + 1));
  if (!s) throw new Error('That franchise section was changed from somewhere else. Reload the page and pick it again.');
  s.items = s.items || [];
  if (!s.items.includes(id)) s.items.push(id);
}
function dropFromFranchises(list, id) { (list.franchises || []).forEach(f => eachSec(f.sections, s => { if (s.items) s.items = s.items.filter(x => x !== id); })); }
function frPlaces(id) {
  const out = [];
  ((data && data.franchises) || []).forEach(f => secOptions(f).forEach(([p, n]) => {
    if ((secAt(f, p).items || []).includes(id)) out.push(frLabel(f) + (f.sections.length > 1 || n.includes(' › ') ? ' › ' + n : ''));
  }));
  return out;
}
function noShelf(ids) { // of these titles, the movies left in no franchise: the site shows those only in search
  const on = new Set((data.franchises || []).flatMap(frIds)), l = ids.map(itemById).filter(x => x && x.kind === 'film' && !on.has(x.id));
  return l.length ? ` ${l.length === 1 ? `"${l[0].title}" is` : `${l.length} movies are`} in no franchise now: the site shows ${l.length === 1 ? 'it' : 'them'} only in search until you put ${l.length === 1 ? 'it' : 'them'} in one.` : '';
}
function frHelp(id) {
  const inn = id ? frPlaces(id) : [];
  $('[data-fr-help]').textContent = inn.length ? 'In ' + inn.join(', ') + '. Picking another place moves it there: a movie sits in one place only.' : 'Picking one adds the title to the end of that section. Change its place under Movies.';
}
// Both franchise lists: the Standalone shelves on top, where most movies go, then each group named once with its franchises under it. A heading
// per franchise had made 238 lines of 119 (Harsh, 25 Dec 2026: "shows every subsection with its section name again and again").
const isSolo = f => /^standalone$/i.test(f.name);
const frLabel = f => isSolo(f) ? `${FR_GROUPS[frGroup(f)]} ${f.name}` : f.name; // four groups have a Standalone: the closed list has to say whose
function frOptions(list, opts) {
  const groups = Object.keys(FR_GROUPS), solos = list.filter(isSolo).sort((x, y) => groups.indexOf(frGroup(x)) - groups.indexOf(frGroup(y)));
  return solos.map(opts).join('') + inGroups(list.filter(f => !isSolo(f))).map(([g, fs]) => `<optgroup label="${esc(FR_GROUPS[g])}">${fs.map(opts).join('')}</optgroup>`).join('');
}
function fillFrSelect() {
  const sel = F.fr, keep = sel.value;
  sel.innerHTML = '<option value="">None</option>' + frOptions((data.franchises || []).filter(f => !f.link && (f.sections || []).length), f => secOptions(f).map(([p, n], i, all) =>
    `<option value="${esc(f.id + '|' + p)}">${esc(all.length > 1 ? `${frLabel(f)} › ${n}` : frLabel(f))}</option>`).join(''));
  sel.value = keep;
  if (sel.value !== keep) sel.value = '';
}
function refreshAll() {
  renderRows(); fillFrSelect();
  if (!feDirty) openFr(fe && !fe.isNew ? fe.id : null); else renderFrPick();
}

const frPick = $('[data-fr-pick]'), frEd = $('[data-fr-ed]'), frSecs = $('[data-fr-secs]'), frStatus = $('[data-fr-status]');
let fe = null, feDirty = false; // a working copy of the franchise being edited, and whether it has unsaved changes
const itemById = id => data.items.find(x => x.id === id);
const byName = (a, b) => sortKey(a.name).localeCompare(sortKey(b.name));
const inGroups = list => Object.keys(FR_GROUPS).map(g => [g, list.filter(f => frGroup(f) === g).sort(byName)]).filter(([, fs]) => fs.length);
function renderFrPick() {
  const list = data.franchises || [];
  frPick.innerHTML = (fe && fe.isNew ? `<option value="">${esc(fe.name.trim() || 'New franchise')} (not saved yet)</option>` : '')
    + frOptions(list, f => `<option value="${esc(f.id)}">${esc(frLabel(f))} ${f.link ? '(link)' : `(${frIds(f).length})`}</option>`);
  frPick.value = fe ? (fe.isNew ? '' : fe.id) : '';
  frPick.disabled = !list.length && !fe;
}
function openFr(id) { // the franchise with this id, else the first one
  const list = data.franchises || [], f = list.find(x => x.id === id) || list[0];
  fe = f ? Object.assign(JSON.parse(JSON.stringify(f)), { pos: list.indexOf(f), had: frIds(f) }) : null;
  feDirty = false; say(frStatus, '');
  frEd.hidden = !fe;
  if (fe) { fillFeTop(); renderSecs(); }
  renderFrPick();
}
function fillFeTop() {
  $('[data-fr-name]').value = fe.name || ''; $('[data-fr-link]').value = fe.link || ''; $('[data-fr-note]').value = fe.note || '';
  $('[data-fr-group]').value = FR_GROUPS[fe.group] ? fe.group : '';
  $('#fr-name-err').hidden = $('#fr-group-err').hidden = true; $('[data-fr-name]').setAttribute('aria-invalid', 'false'); $('[data-fr-group]').setAttribute('aria-invalid', 'false');
}
function feRow(id, path, i) {
  const x = itemById(id);
  if (!x) return '';
  const pic = x.poster ? `<img class="thumb" src="${esc(made.get(x.id) || posterSrc(x, true))}" width="32" height="48" alt="" loading="lazy" data-letter="${esc(letter(x.title))}">` : `<span class="thumb ph" aria-hidden="true">${esc(letter(x.title))}</span>`;
  const meta = [KIND[x.kind], relYear(x), x.status === 'next' ? 'To watch' : x.status === 'watching' ? 'Watching now' : null].filter(Boolean).join(' · '), t = esc(x.title);
  return `<li class="fe-item" data-path="${path}" data-i="${i}">${pic}<span><span class="t">${t}</span><span class="sub">${esc(meta)}</span></span>`
    + `<span class="fe-acts"><button class="btn" type="button" data-a="it-up" aria-label="Move ${t} up">↑</button><button class="btn" type="button" data-a="it-down" aria-label="Move ${t} down">↓</button>`
    + `<button class="btn" type="button" data-a="it-del" aria-label="Take ${t} out of this franchise">Remove</button></span></li>`;
}
function feSec(s, path, depth, siblings) {
  const what = depth ? 'subsection' : 'section', label = esc(s.name || 'this ' + what);
  return `<div class="fe-sec${depth ? ' fe-sub' : ''}" data-path="${path}">`
    + `<div class="fe-head"><input class="fe-name" data-path="${path}" value="${esc(s.name || '')}" maxlength="80" autocomplete="off" aria-label="${depth ? 'Subsection' : 'Section'} name" placeholder="${!depth && siblings === 1 ? 'Section name (hidden while it is the only one)' : 'Name this ' + what}">`
    + `<span class="fe-acts"><button class="btn" type="button" data-a="sec-up" aria-label="Move ${label} up">↑</button><button class="btn" type="button" data-a="sec-down" aria-label="Move ${label} down">↓</button>`
    + (depth ? '' : '<button class="btn" type="button" data-a="sub-add">Add subsection</button>') + `<button class="btn" type="button" data-a="sec-del">Delete ${what}</button></span></div>`
    + `<ol class="fe-items">${(s.items || []).map((id, i) => feRow(id, path, i)).join('')}</ol>`
    + `<button class="btn fe-add" type="button" data-a="add">Add titles</button>`
    + (s.sections || []).map((c, i) => feSec(c, path + '.' + i, depth + 1, s.sections.length)).join('')
    + '</div>';
}
function renderSecs(focus) {
  const link = !!(fe.link || '').trim();
  frSecs.innerHTML = link ? '<p class="help">A link card holds no titles. Clear the link to give it sections.</p>' : (fe.sections || []).map((s, i) => feSec(s, String(i), 0, fe.sections.length)).join('');
  $('[data-fr-addsec]').hidden = link;
  $('[data-fr-notebox]').hidden = !link;
  $('[data-fr-del]').hidden = !!fe.isNew;
  if (focus) { const el = frSecs.querySelector(focus); if (el) el.focus(); }
}
function dirty() { feDirty = true; say(frStatus, 'Not saved yet.'); }
function pathOf(target) {
  let out = null;
  const walk = (secs, pre) => (secs || []).forEach((s, i) => { const p = pre ? pre + '.' + i : String(i); if (s === target) out = p; walk(s.sections, p); });
  walk(fe.sections, '');
  return out;
}
// Up and down follow the order on the site: past the top or bottom of a section, a title moves into the one before or after.
function moveItem(path, i, step) {
  const all = []; eachSec(fe.sections, s => { s.items = s.items || []; all.push(s); });
  const s = secAt(fe, path), j = i + step;
  if (j >= 0 && j < s.items.length) { [s.items[i], s.items[j]] = [s.items[j], s.items[i]]; return [path, j]; }
  const t = all[all.indexOf(s) + step];
  if (!t) return [path, i];
  const [id] = s.items.splice(i, 1);
  if (step < 0) { t.items.push(id); return [pathOf(t), t.items.length - 1]; }
  t.items.unshift(id); return [pathOf(t), 0];
}
function sibArr(path) { const p = path.split('.'), i = +p.pop(), parent = p.join('.'); return [parent ? secAt(fe, parent).sections : fe.sections, i, parent]; }
frSecs.addEventListener('input', e => { if (e.target.matches('.fe-name')) { secAt(fe, e.target.dataset.path).name = e.target.value; dirty(); } });
frSecs.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, row = b.closest('.fe-item'), path = (row || b.closest('.fe-sec')).dataset.path;
  if (a === 'it-up' || a === 'it-down') {
    const [p, i] = moveItem(path, +row.dataset.i, a === 'it-up' ? -1 : 1); dirty();
    renderSecs(`.fe-item[data-path="${p}"][data-i="${i}"] [data-a="${a}"]`);
  } else if (a === 'it-del') {
    secAt(fe, path).items.splice(+row.dataset.i, 1); dirty();
    renderSecs(`.fe-sec[data-path="${path}"] > .fe-add`);
  } else if (a === 'sec-up' || a === 'sec-down') {
    const [arr, i, parent] = sibArr(path), j = i + (a === 'sec-up' ? -1 : 1);
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]]; dirty();
    renderSecs(`.fe-sec[data-path="${parent ? parent + '.' + j : j}"] > .fe-head [data-a="${a}"]`);
  } else if (a === 'sub-add') {
    const s = secAt(fe, path); s.sections = s.sections || []; s.sections.push({ name: '', items: [] }); dirty();
    renderSecs(`.fe-sec[data-path="${path}.${s.sections.length - 1}"] .fe-name`);
  } else if (a === 'sec-del') {
    const s = secAt(fe, path), ids = []; eachSec([s], x => ids.push(...(x.items || [])));
    if (ids.length && await ask(`Delete ${s.name ? '"' + s.name + '"' : 'this section'}?`, `Its ${ids.length} title${ids.length > 1 ? 's leave' : ' leaves'} this franchise. The site shows a movie only in search until you put it in another one.`, [['del', 'Delete it', true], ['cancel', 'Keep it']]) !== 'del') return;
    const [arr, i] = sibArr(path); arr.splice(i, 1); dirty(); renderSecs();
    $('[data-fr-addsec]').focus();
  } else if (a === 'add') openPick(path);
});
$('[data-fr-name]').addEventListener('input', e => { fe.name = e.target.value; dirty(); if (fe.isNew) renderFrPick(); });
$('[data-fr-note]').addEventListener('input', e => { fe.note = e.target.value; dirty(); });
$('[data-fr-link]').addEventListener('input', e => { const had = !!(fe.link || '').trim(); fe.link = e.target.value; dirty(); if (had !== !!fe.link.trim()) renderSecs(); });
$('[data-fr-group]').innerHTML = '<option value="">Pick a group</option>' + Object.entries(FR_GROUPS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
$('[data-fr-group]').addEventListener('change', e => { fe.group = e.target.value; dirty(); });
$('[data-fr-addsec]').addEventListener('click', () => { fe.sections = fe.sections || []; fe.sections.push({ name: '', items: [] }); dirty(); renderSecs(`.fe-sec[data-path="${fe.sections.length - 1}"] .fe-name`); });
async function leaveFe() {
  if (!fe || !feDirty) return true;
  return await ask(`Discard the changes to "${fe.name.trim() || 'the new franchise'}"?`, 'They are not saved yet.', [['go', 'Discard changes', true], ['cancel', 'Keep editing']]) === 'go';
}
frPick.addEventListener('change', async () => {
  const id = frPick.value;
  if (!(await leaveFe())) { renderFrPick(); return; }
  if (id || !(fe && fe.isNew)) openFr(id);
});
$('[data-fr-new]').addEventListener('click', async () => {
  if (!(await leaveFe())) return;
  fe = { id: '', name: '', group: '', sections: [{ name: '', items: [] }], isNew: true, pos: (data.franchises || []).length, had: [] };
  feDirty = false; frEd.hidden = false; fillFeTop(); renderSecs(); renderFrPick(); say(frStatus, '');
  $('[data-fr-name]').focus();
});
$('[data-fr-reset]').addEventListener('click', () => { openFr(fe.isNew ? null : fe.id); say(frStatus, 'Changes undone.'); });
function cleanFr() {
  const name = (fe.name || '').trim(), link = (fe.link || '').trim();
  if (!name) return { err: 'Name the franchise first.', field: 'name' };
  if (!FR_GROUPS[fe.group]) return { err: 'Pick a group for it: the site lists franchises by group.', field: 'group' };
  const f = { id: fe.id, name, group: fe.group };
  if (link) {
    if (!/^https:\/\/[^\s"<>]+$/.test(link)) return { err: 'The link must be a full address that starts with https://.', field: 'link' };
    f.link = link;
    const note = (fe.note || '').trim(); if (note) f.note = note;
    return { f };
  }
  const count = s => (s.items || []).length + (s.sections || []).reduce((n, c) => n + count(c), 0);
  const tidy = secs => (secs || []).map(s => { const o = { name: (s.name || '').trim(), items: (s.items || []).filter(id => itemById(id)) }; const sub = tidy(s.sections); if (sub.length) o.sections = sub; return o; }).filter(count);
  f.sections = tidy(fe.sections);
  if (!frIds(f).length) return { err: 'Add at least one title, or give it a link.' };
  let unnamed = false;
  eachSec(f.sections, (s, d) => { if (!s.name && (d || f.sections.length > 1 || s.sections)) unnamed = true; });
  if (unnamed) return { err: 'Name every section and subsection that has titles. Empty ones are left out when you save.' };
  return { f };
}
$('[data-fr-save]').addEventListener('click', async () => {
  const r = cleanFr(), nameEl = $('[data-fr-name]'), btn = $('[data-fr-save]');
  nameEl.setAttribute('aria-invalid', String(r.field === 'name')); $('#fr-name-err').hidden = r.field !== 'name';
  $('[data-fr-group]').setAttribute('aria-invalid', String(r.field === 'group')); $('#fr-group-err').hidden = r.field !== 'group';
  if (r.err) { say(frStatus, r.err, 'bad'); if (r.field) $({ name: '[data-fr-name]', group: '[data-fr-group]', link: '[data-fr-link]' }[r.field]).focus(); return; }
  const f = r.f, wasNew = fe.isNew, pos = fe.pos, had = new Set(fe.had);
  let moved = [];
  if (wasNew) { const base = slug(f.name) || 'franchise'; let id = base, n = 2; while ((data.franchises || []).some(x => x.id === id)) id = `${base}-${n++}`; f.id = id; }
  btn.disabled = true; say(frStatus, 'Saving to GitHub...');
  try {
    const sha = await save(`${wasNew ? 'Add franchise' : 'Edit franchise'}: ${f.name}`, list => {
      list.franchises = list.franchises || [];
      const i = list.franchises.findIndex(x => x.id === f.id);
      if (wasNew && i !== -1) throw new Error('A franchise with this name was just added from somewhere else. Reload the page.');
      if (!wasNew && i === -1) throw new Error('This franchise was deleted from somewhere else. Reload the page.');
      const was = i === -1 ? null : list.franchises.splice(i, 1)[0];
      // One place per movie, as in the title form: a title added here leaves its old shelf. One that was here when this was opened,
      // and has since been put on another shelf, stays on that one.
      const ok = new Set(list.items.map(x => x.id)), elsewhere = new Set(list.franchises.flatMap(frIds)), mine = new Set(frIds(f));
      eachSec(f.sections, s => { s.items = s.items.filter(id => ok.has(id) && !(had.has(id) && elsewhere.has(id))); });
      // And one put on this shelf from somewhere else since then (the title form, another tab, a push) is kept: in its own section, else the first.
      if (was && f.sections) eachSec(was.sections, s => (s.items || []).filter(id => ok.has(id) && !had.has(id) && !mine.has(id)).forEach(id => {
        let to = f.sections[0]; eachSec(f.sections, x => { if (x.name === s.name) to = x; }); to.items.push(id);
      }));
      moved = frIds(f).filter(id => elsewhere.has(id));
      moved.forEach(id => dropFromFranchises(list, id));
      list.franchises.splice(Math.min(pos, list.franchises.length), 0, f);
      return [];
    });
    feDirty = false; openFr(f.id); renderRows(); fillFrSelect();
    say(frStatus, `Saved "${f.name}".${moved.length ? ` ${moved.length === 1 ? `"${itemById(moved[0]).title}"` : `${moved.length} titles`} moved here from ${moved.length === 1 ? 'its' : 'their'} old shelf.` : ''}${noShelf([...had])} binge.harver.in shows it in about a minute.`, 'good', API === 'https://api.github.com' ? commitUrl(sha) : '');
  } catch (err) { say(frStatus, err.status !== undefined ? explain(err) : err.message, 'bad'); }
  btn.disabled = false;
});
$('[data-fr-del]').addEventListener('click', async () => {
  const { id, name, had } = fe;
  if (await ask(`Delete the franchise "${name}"?`, 'Only the shelf goes, not its titles. But the site shows a movie only in search until you put it in another franchise. GitHub keeps the old version in the repository history.', [['del', 'Delete franchise', true], ['cancel', 'Keep it']]) !== 'del') return;
  say(frStatus, 'Deleting...');
  try {
    const sha = await save(`Delete franchise: ${name}`, list => { list.franchises = (list.franchises || []).filter(x => x.id !== id); return []; });
    feDirty = false; openFr(null); fillFrSelect(); frPick.focus();
    say(frStatus, `Deleted the franchise "${name}".${noShelf(had)}`, 'good', API === 'https://api.github.com' ? commitUrl(sha) : '');
  } catch (err) { say(frStatus, err.status !== undefined ? explain(err) : err.message, 'bad'); }
});

/* ---------- add titles to a franchise section ---------- */
const ptDlg = $('[data-pickt]'), ptRows = $('[data-pt-rows]'), ptQ = $('[data-pt-q]'), ptK = $('[data-pt-k]');
let ptPath = null, ptSel = new Set(), ptAt = new Map(); // ptAt: the other franchise each title is in now
function openPick(path) {
  ptPath = path; ptSel = new Set();
  ptAt = new Map((data.franchises || []).filter(f => f.id !== fe.id).flatMap(f => frIds(f).map(id => [id, `${FR_GROUPS[frGroup(f)]} › ${f.name}`])));
  const s = secAt(fe, path);
  $('[data-pt-h]').textContent = `Add titles to "${s.name || fe.name.trim() || 'the new franchise'}"`;
  ptQ.value = ''; ptK.value = ''; renderPick(); ptDlg.showModal(); ptQ.focus();
}
function ptCount() { const b = $('[data-pt-ok]'); b.textContent = ptSel.size ? `Add ${ptSel.size} title${ptSel.size > 1 ? 's' : ''}` : 'Add'; b.disabled = !ptSel.size; }
function renderPick() {
  const here = new Set(secAt(fe, ptPath).items || []), inFr = new Set(frIds(fe));
  const words = fold(ptQ.value).split(/\s+/).filter(Boolean), k = ptK.value;
  const list = data.items.filter(x => (!k || x.kind === k) && words.every(w => fold(x.title + ' ' + ((x.info && x.info.name) || '')).includes(w)))
    .sort((a, b) => sortKey(a.title).localeCompare(sortKey(b.title)));
  ptRows.innerHTML = list.map(x => {
    const on = here.has(x.id), note = on ? 'already here' : inFr.has(x.id) ? 'in another section, moves here' : ptAt.has(x.id) ? `in ${ptAt.get(x.id)}, moves here` : '';
    return `<li><label class="pt-row"><input type="checkbox" value="${esc(x.id)}"${on || ptSel.has(x.id) ? ' checked' : ''}${on ? ' disabled' : ''}><span><span class="t">${esc(x.title)}</span><span class="sub">${esc([KIND[x.kind], relYear(x), note].filter(Boolean).join(' · '))}</span></span></label></li>`;
  }).join('') || '<li class="state">Nothing matches.</li>';
  ptCount();
}
ptQ.addEventListener('input', renderPick);
ptK.addEventListener('change', renderPick);
ptRows.addEventListener('change', e => { const c = e.target; if (c.type !== 'checkbox') return; if (c.checked) ptSel.add(c.value); else ptSel.delete(c.value); ptCount(); });
$('[data-pt-no]').addEventListener('click', () => ptDlg.close());
ptDlg.addEventListener('click', e => { if (e.target === ptDlg) ptDlg.close(); });
$('[data-pt-ok]').addEventListener('click', () => {
  eachSec(fe.sections, s => { s.items = (s.items || []).filter(id => !ptSel.has(id)); }); // one place inside a franchise too
  secAt(fe, ptPath).items.push(...ptSel);
  ptDlg.close(); dirty(); renderSecs(`.fe-sec[data-path="${ptPath}"] > .fe-add`);
});

/* ---------- import: read another site's list here, tick, then one commit ---------- */
const IM = {
  json: { accept: '.json,application/json', name: 'a Binge Log file', how: 'A Binge Log JSON file: a backup, or the JSON export from any Binge Log page (Export, then JSON). Its franchises can come too.' },
  mal: { accept: '.xml,.gz', name: 'MyAnimeList', how: 'On MyAnimeList, open Export (myanimelist.net/panel.php?go=export), export the anime list, and pick the .xml.gz file it downloads as it is. AniList fills in posters and details.' },
  anilist: { name: 'AniList', how: 'Type the AniList username. The list must be public.' },
  letterboxd: { accept: '.zip,.csv', name: 'Letterboxd', how: 'On Letterboxd, open Settings, then Data, then Export your data, and pick the ZIP it downloads, or watched.csv, diary.csv or watchlist.csv from inside it. Watchlist films come in as To watch.' },
  imdb: { accept: '.csv', name: 'IMDb', how: 'On IMDb, open your ratings, your watchlist or a list, choose Export, and pick the CSV once it is ready. Rated titles come in as Watched, the rest as To watch.' },
  csv: { accept: '.csv,text/csv', name: 'a CSV file', how: 'Any CSV with a Title or Name column. It can also have Year, Type (anime, movie, series), Status (watched, watching, plan to watch), Started, Finished, IMDb ID, MAL ID and Note.' }
};
const ST = [['watched', 'Watched'], ['ongoing', 'Ongoing'], ['watching', 'Watching now'], ['next', 'To watch']];
const imStatus = $('[data-im-status]'), imStatus2 = $('[data-im-status2]'), imOut = $('[data-im-out]'), imFile = $('[data-im-file]');
let imCands = [], imFrs = [], imFrom = '';
const imSrc = () => ($('input[name=im-src]:checked') || {}).value || 'json';
function setImSrc() {
  const s = imSrc();
  $('[data-im-how]').textContent = IM[s].how;
  $('[data-im-userbox]').hidden = s !== 'anilist'; $('[data-im-filebox]').hidden = s === 'anilist';
  imFile.accept = IM[s].accept || ''; imFile.value = '';
  imOut.hidden = true; say(imStatus, '');
}
$$('input[name=im-src]').forEach(r => r.addEventListener('change', setImSrc));
// MyAnimeList's file has ids and names only: AniList adds the English title, format, year, genres and poster, 50 titles a request.
async function withAniList(cands) {
  const ids = [...new Set(cands.map(c => c.mal).filter(Boolean))], found = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    say(imStatus, `Getting posters and details from AniList (${Math.min(i + 50, ids.length)} of ${ids.length})...`);
    const r = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: `query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){${AL_FIELDS}}}}`, variables: { ids: ids.slice(i, i + 50) } }) }).catch(() => null);
    if (r && r.status === 429) throw new Error('AniList is busy (rate limit). Wait a minute and press Read the list again.');
    if (!r || !r.ok) break; // keep what MyAnimeList gave
    ((((await r.json()).data || {}).Page || {}).media || []).forEach(m => found.set(m.idMal, m));
  }
  return cands.map(c => {
    const m = found.get(c.mal); if (!m) return c;
    const name = m.title.english || m.title.romaji;
    return Object.assign({}, c, { title: name || c.title, kind: m.format === 'MOVIE' ? 'movie' : 'anime', anilist: m.id, posterUrl: (m.coverImage || {}).extraLarge || (m.coverImage || {}).large,
      info: { src: 'anilist', id: m.id, mal: m.idMal, name, format: m.format, eps: m.episodes, year: m.seasonYear || (m.startDate || {}).year, released: alDay(m), genres: m.genres || [] } });
  });
}
// Same id on AniList, MyAnimeList or IMDb, or the same name from the same years.
function matchOf(c) {
  const hit = data.items.find(x => x.info && ((c.anilist && x.info.src === 'anilist' && +x.info.id === +c.anilist) || (c.mal && +x.info.mal === +c.mal) || (c.imdb && x.info.src === 'imdb' && x.info.id === c.imdb)));
  if (hit) return hit;
  const names = [c.title, c.info && c.info.name].filter(Boolean).map(norm);
  return data.items.find(x => (names.includes(norm(x.title)) || (x.info && x.info.name && names.includes(norm(x.info.name)))) && !yearsDiffer(x, c)) || null;
}
// Only known fields, of the right type, leave an imported file.
function cleanInfo(i) {
  if (!i || typeof i !== 'object') return undefined;
  const str = v => typeof v === 'string' ? v.slice(0, 200) : undefined, num = v => v !== null && v !== '' && Number.isFinite(+v) ? +v : undefined;
  const o = { src: ['anilist', 'tvmaze', 'imdb', 'wikipedia', 'kitsu', 'mal'].includes(i.src) ? i.src : undefined, id: typeof i.id === 'number' ? i.id : str(i.id),
    mal: num(i.mal), name: str(i.name), format: str(i.format), eps: num(i.eps), year: num(i.year), net: str(i.net), tmdb: num(i.tmdb),
    released: /^\d{4}-\d{2}-\d{2}$/.test(i.released || '') ? i.released : undefined, releasedFrom: i.releasedFrom === 'wikipedia' ? 'wikipedia' : undefined,
    genres: Array.isArray(i.genres) ? i.genres.filter(g => typeof g === 'string').slice(0, 8) : undefined,
    page: typeof i.page === 'string' && /^https:\/\/en\.wikipedia\.org\/wiki\//.test(i.page) ? i.page : undefined };
  return o.src ? JSON.parse(JSON.stringify(o)) : undefined;
}
const fam = k => k === 'film' ? 'f' : k === 'web' ? 'w' : 'a';
function imRow(c, i) {
  const pic = c.posterUrl ? `<img class="thumb" src="${esc(c.posterUrl)}" width="32" height="48" alt="" loading="lazy" data-letter="${esc(letter(c.title))}">` : `<span class="thumb ph" aria-hidden="true">${esc(letter(c.title))}</span>`;
  const meta = [KIND[c.kind], relYear(c), c.to ? 'finished ' + c.to : c.from ? 'started ' + c.from : ''].filter(Boolean).join(' · '), t = esc(c.title);
  if (c.match) return `<li class="im-row">${pic}<span><span class="t">${t}</span><span class="sub">${esc(meta)}. On Binge Log as ${esc(describe(c.match))}</span></span></li>`;
  return `<li class="im-row"><label class="im-main"><input type="checkbox" data-i="${i}"${c.tick ? ' checked' : ''}>${pic}<span><span class="t">${t}</span><span class="sub">${esc(meta)}</span></span></label>`
    + `<span class="im-sel"><select data-i="${i}" data-k="status" aria-label="Status for ${t}">${ST.map(([v, l]) => `<option value="${v}"${c.status === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`
    + (c.kind === 'web' ? `<select data-i="${i}" data-k="group" aria-label="Series group for ${t}">${Object.entries(GROUPS).map(([v, l]) => `<option value="${v}"${c.group === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>` : '') + '</span></li>';
}
function imCount() { const n = imCands.filter(c => !c.match && c.tick).length, b = $('[data-im-add]'); b.textContent = n ? `Add ${n} title${n > 1 ? 's' : ''}` : 'Add ticked titles'; b.disabled = !n; }
function showImport(cands, frs) {
  const dropped = cands.filter(c => c.status === 'dropped').length, seen = new Set();
  imCands = cands.filter(c => {
    if (c.status === 'dropped' || !c.title || !KIND[c.kind]) return false;
    const k = norm(c.title) + '|' + (relYear(c) || '') + '|' + fam(c.kind);
    if (seen.has(k)) return false; seen.add(k); return true;
  });
  imCands.forEach(c => {
    if (!ST.some(([v]) => v === c.status)) c.status = 'watched';
    c.match = matchOf(c); c.tick = !c.match; c.read = c.status;
    if (c.kind === 'web' && !GROUPS[c.group]) c.group = 'hollywood';
  });
  imFrs = Array.isArray(frs) ? frs : [];
  const fresh = imCands.filter(c => !c.match).length, dups = imCands.length - fresh;
  $('[data-im-count]').textContent = fresh ? `${fresh} new title${fresh > 1 ? 's' : ''} to add` : 'Nothing new to add';
  $('[data-im-rows]').innerHTML = imCands.map((c, i) => c.match ? '' : imRow(c, i)).join('');
  $('[data-im-dupebox]').hidden = !dups;
  $('[data-im-dupesum]').textContent = `Already on Binge Log (${dups})`;
  $('[data-im-dupes]').innerHTML = imCands.map((c, i) => c.match ? imRow(c, i) : '').join('');
  $('[data-im-frbox]').hidden = !imFrs.length;
  $('[data-im-frtext]').textContent = `Also add its ${imFrs.length} franchise${imFrs.length > 1 ? 's' : ''}, with the titles that end up on Binge Log (a name you already use is skipped, and a movie already in a franchise stays there)`;
  $('[data-im-setall]').value = '';
  imOut.hidden = false; imCount();
  const inFr = new Set(imFrs.flatMap(f => (f && f.sections ? frIds(f) : []))), loose = imCands.filter(c => !c.match && c.kind === 'film' && !inFr.has(c.id)).length;
  say(imStatus, `Read ${cands.length} title${cands.length === 1 ? '' : 's'} from ${imFrom}` + (dropped ? `. ${dropped} dropped title${dropped > 1 ? 's were' : ' was'} left out: Binge Log has no dropped list.` : '.')
    + (loose ? ` ${loose} new ${loose > 1 ? 'movies are' : 'movie is'} in no franchise: the site shows ${loose > 1 ? 'them' : 'it'} only in search until you put ${loose > 1 ? 'them' : 'it'} in one.` : ''), 'good');
}
$('[data-im-read]').addEventListener('click', async () => {
  const s = imSrc(), file = imFile.files[0], user = $('[data-im-user]').value.trim(), btn = $('[data-im-read]');
  if (s === 'anilist' ? !user : !file) { say(imStatus, s === 'anilist' ? 'Type the AniList username first.' : 'Choose the file first.', 'bad'); (s === 'anilist' ? $('[data-im-user]') : imFile).focus(); return; }
  if (file && s !== 'anilist' && file.size > 40e6) { say(imStatus, 'That file is too big to be a list export.', 'bad'); return; }
  btn.disabled = true; imOut.hidden = true; say(imStatus, 'Reading...'); say(imStatus2, '');
  imFrom = s === 'anilist' ? `AniList (${user})` : IM[s].name;
  try {
    let cands, frs = [];
    if (s === 'json') ({ cands, franchises: frs } = readBingeJSON(await file.text()));
    else if (s === 'mal') cands = await withAniList(readMAL(/\.gz$/i.test(file.name) ? await gunzip(file) : await file.text()));
    else if (s === 'anilist') cands = await readAniList(user);
    else if (s === 'letterboxd') cands = await readLetterboxd(file);
    else if (s === 'imdb') cands = readIMDb(await file.text());
    else cands = readCSV(await file.text());
    if (!cands.length) throw new Error('No titles found there.');
    showImport(cands, frs);
  } catch (e) { say(imStatus, e.message || 'That did not work.', 'bad'); }
  btn.disabled = false;
});
$('[data-im-rows]').addEventListener('change', e => {
  const el = e.target, c = imCands[+el.dataset.i]; if (!c) return;
  if (el.type === 'checkbox') c.tick = el.checked;
  else if (el.dataset.k === 'status') c.status = el.value;
  else if (el.dataset.k === 'group') c.group = el.value;
  imCount();
});
function tickAll(on) { imCands.forEach(c => { if (!c.match) c.tick = on; }); $$('[data-im-rows] input[type=checkbox]').forEach(b => { b.checked = on; }); imCount(); }
$('[data-im-all]').addEventListener('click', () => tickAll(true));
$('[data-im-none]').addEventListener('click', () => tickAll(false));
$('[data-im-setall]').addEventListener('change', e => {
  imCands.forEach(c => { if (!c.match) c.status = e.target.value || c.read; });
  $$('[data-im-rows] select[data-k=status]').forEach(s => { s.value = imCands[+s.dataset.i].status; });
});
$('[data-im-add]').addEventListener('click', async () => {
  const pick = imCands.filter(c => !c.match && c.tick); if (!pick.length) return;
  const btn = $('[data-im-add]'), taken = new Set(), idMap = new Map();
  const day = v => typeof v === 'string' && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(v) ? v : '';
  imCands.forEach(c => { if (c.id && c.match) idMap.set(c.id, c.match.id); });
  const items = pick.map(c => {
    const own = typeof c.id === 'string' && /^[a-z0-9-]{1,90}$/.test(c.id) && !data.items.some(x => x.id === c.id) && !taken.has(c.id);
    const id = own ? c.id : newId(c.kind, c.status, c.title, taken);
    if (own) taken.add(id);
    if (c.id) idMap.set(c.id, id);
    const it = { id, title: String(c.title).slice(0, 200), kind: c.kind, status: c.status };
    if (it.kind === 'web') it.group = c.group;
    if (it.status !== 'next' && day(c.from)) it.from = day(c.from);
    if ((it.status === 'watched' || it.status === 'ongoing') && day(c.to)) it.to = day(c.to);
    if (c.note) it.note = String(c.note).slice(0, 120);
    it.info = cleanInfo(c.info) || (it.kind === 'film' ? cleanInfo({ src: 'imdb', id: c.imdb, name: it.title, year: c.year }) : c.mal ? cleanInfo({ src: 'mal', mal: c.mal, name: it.title }) : undefined);
    if (!it.info) delete it.info;
    if (typeof c.posterUrl === 'string' && /^https:\/\//.test(c.posterUrl)) it.posterUrl = c.posterUrl;
    return it;
  });
  const frs = !$('[data-im-frbox]').hidden && $('[data-im-fr]').checked ? imFrs : [];
  btn.disabled = true; say(imStatus2, 'Saving to GitHub...');
  try {
    let addedFr = 0;
    const sha = await save(`Import: ${items.length} title${items.length > 1 ? 's' : ''} from ${imFrom}`, list => {
      const have = new Set(list.items.map(x => x.id));
      items.forEach(it => { if (!have.has(it.id)) list.items.push(it); });
      addedFr = 0;
      if (frs.length) {
        list.franchises = list.franchises || [];
        const ok = new Set(list.items.map(x => x.id)), placed = new Set(list.franchises.flatMap(frIds)); // one place per movie: a title that has a shelf keeps it
        const map = secs => (Array.isArray(secs) ? secs : []).map(s => {
          const o = { name: String((s && s.name) || '').slice(0, 80), items: ((s && Array.isArray(s.items)) ? s.items : []).map(id => idMap.get(id)).filter(id => id && ok.has(id) && !placed.has(id) && placed.add(id)) };
          const sub = map(s && s.sections); if (sub.length) o.sections = sub; return o;
        }).filter(s => s.items.length || s.sections);
        frs.forEach(f => {
          if (!f || typeof f.name !== 'string' || !f.name.trim() || list.franchises.some(x => fold(x.name) === fold(f.name))) return;
          const base = slug(f.id || f.name) || 'franchise'; let id = base, n = 2;
          while (list.franchises.some(x => x.id === id)) id = `${base}-${n++}`;
          const nf = { id, name: f.name.trim().slice(0, 80) };
          if (FR_GROUPS[f.group]) nf.group = f.group;
          if (f.link) { if (typeof f.link !== 'string' || !/^https:\/\/[^\s"<>]+$/.test(f.link)) return; nf.link = f.link; if (typeof f.note === 'string' && f.note) nf.note = f.note.slice(0, 160); }
          else { nf.sections = map(f.sections); if (!frIds(nf).length) return; }
          list.franchises.push(nf); addedFr++;
        });
      }
      return [];
    });
    imOut.hidden = true; imFile.value = ''; say(imStatus2, ''); refreshAll();
    say(imStatus, `Added ${items.length} title${items.length > 1 ? 's' : ''}${addedFr ? ` and ${addedFr} franchise${addedFr > 1 ? 's' : ''}` : ''}. binge.harver.in shows them in about a minute; GitHub adds the posters a few minutes after that.`, 'good', API === 'https://api.github.com' ? commitUrl(sha) : '');
  } catch (err) { say(imStatus2, err.status !== undefined ? explain(err) : err.message, 'bad'); }
  btn.disabled = false;
});

/* ---------- go ---------- */
if (token) start(); else showConnect();
