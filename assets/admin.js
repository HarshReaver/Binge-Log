// Clickjacking guard: the admin page holds a GitHub token, so it refuses to run inside another site's frame.
if (window.top !== window.self) { document.documentElement.textContent = ''; throw new Error('Binge Log admin cannot run inside a frame.'); }
// Binge Log admin: add, edit and delete titles by committing data/list.json (and posters)
// to HarshReaver/Binge-Log through the GitHub API. The token lives only in this browser.
import { KIND, GROUPS, STATUS, FORMATS, when, esc, sortKey, slug, letter, posterSrc } from './shared.js?v=4';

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
async function readList(ref) {
  const j = await gh(`${R}/contents/${LIST}?ref=${encodeURIComponent(ref || BRANCH)}`);
  const b64 = j.content || (await gh(`${R}/git/blobs/${j.sha}`)).content; // the contents API leaves files over 1 MB empty
  return JSON.parse(b64ToText(b64));
}
// One commit with the new list plus any poster files. mutate(list) edits the fresh list and may return
// more paths to delete. If another save moved the branch meanwhile, start again from the new version.
async function save(message, mutate, files = []) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    const head = (await gh(`${R}/git/ref/heads/${BRANCH}`)).object.sha;
    const base = await gh(`${R}/git/commits/${head}`);
    const fresh = await readList(head);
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
const AL_FIELDS = 'id idMal format episodes seasonYear startDate{year} genres synonyms title{romaji english} coverImage{extraLarge large medium}';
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
    info: { src: 'anilist', id: m.id, mal: m.idMal, name: m.title.english || m.title.romaji, format: m.format, eps: m.episodes, year: m.seasonYear || (m.startDate || {}).year, genres: m.genres || [] }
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
    const me = await gh('/user');
    await gh(R);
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
    if (!who) who = (await gh('/user')).login;
    data = await readList();
  } catch (err) { if (err.status === 401) { dropToken(); token = ''; } showConnect(explain(err)); return; }
  loading.hidden = true; app.hidden = false;
  $('[data-who]').innerHTML = `Connected to <b>${OWNER}/${REPO}</b> as <b>${esc(who)}</b>${API !== 'https://api.github.com' ? ' (local test server)' : ''}.`;
  resetForm(); renderRows();
}

/* ---------- the form ---------- */
const F = form.elements;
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
  $('[data-datebox]').hidden = status === 'next';
  $('[data-tobox]').hidden = status !== 'watched' && status !== 'ongoing'; // ongoing: the day you caught up
  $('[data-source]').value = kind === 'web' ? 'tvmaze' : 'anilist';
}
$$('input[name=kind], input[name=status]', form).forEach(r => r.addEventListener('change', syncForm));
function resetForm() {
  editing = null; cands = []; picked = null; form.reset();
  dupeNote.hidden = true; closeSugg();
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
  $('[data-poster-help]').textContent = note || (cands.length ? 'Pick the right one. Its poster, year, format and genres are saved with the title.' : 'No matches here. Keep "Find it for me" and GitHub searches AniList, TVmaze and IMDb after you save.');
  $('[data-posterbox]').hidden = false;
  const file = $('[data-file]', box);
  file.addEventListener('change', () => { if (file.files[0]) box.querySelector('input[value=file]').checked = true; });
}
async function find() {
  const q = F.title.value.trim();
  if (!q) { F.title.setAttribute('aria-invalid', 'true'); $('#f-title-err').hidden = false; F.title.focus(); return; }
  const btn = $('[data-find]'); btn.disabled = true; btn.textContent = 'Searching...';
  try { cands = $('[data-source]').value === 'tvmaze' ? await searchTVmaze(q) : await searchAniList(q, F.kind.value); renderCands(); }
  catch (e) { cands = []; renderCands(e.message || 'The search did not work. Check the connection and try again.'); }
  btn.disabled = false; btn.textContent = 'Find poster';
}
$('[data-find]').addEventListener('click', find);
$('[data-source]').addEventListener('change', () => { if (!$('[data-posterbox]').hidden) find(); });

/* ---------- already on the site? (any name, any list) ---------- */
// "Your Name." and "your name" are the same; so are titles that share an AniList, TVmaze or IMDb id.
const norm = s => fold(s).replace(/^the\s+/, '').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
function dupesOf(title, cand, exceptId) {
  if (!data) return [];
  const names = new Set([title].concat((cand && cand.names) || []).map(norm).filter(Boolean));
  return data.items.filter(x => x.id !== exceptId && (
    (cand && cand.info && x.info && x.info.src === cand.info.src && String(x.info.id) === String(cand.info.id))
    || names.has(norm(x.title)) || (x.info && x.info.name && names.has(norm(x.info.name)))));
}
function listName(x) {
  if (x.status === 'next') return 'To watch';
  if (x.status === 'watching') return 'Watching now';
  if (x.status === 'ongoing') return 'Ongoing';
  return { anime: 'Anime series', movie: 'Anime movies', web: 'Web series' }[x.kind] + (when(x) ? ', ' + when(x) : '');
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
    + encodeURIComponent(q) + '&prop=description%7Cpageimages&piprop=thumbnail&pithumbsize=480');
  if (!r.ok) throw new Error('Wikipedia search failed (' + r.status + ').');
  const pages = Object.values(((await r.json()).query || {}).pages || {}).sort((a, b) => a.index - b.index);
  return pages.filter(p => /\b(series|show|sitcom|anime|film|drama)\b/i.test(p.description || '') && !/\bseason\b/i.test(p.title)).map(p => {
    const label = p.title.replace(/\s*\([^()]*\b(series|film|show|TV)\b[^()]*\)$/i, '');
    return {
      label, wiki: true, sub: (p.description || '') + ' (Wikipedia)', thumb: p.thumbnail && p.thumbnail.source, image: p.thumbnail && p.thumbnail.source, names: [label],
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
  picked = c;
  F.title.value = c.label;
  updateDupeNote();
  F.title.focus();
  if (c.kitsu) { // prefer AniList's entry for the same show: genres, and links to AniList and MyAnimeList
    renderCands('Finding the best poster...', null, [c]);
    searchAniList(c.names[1] || c.label, kind, 8).then(al => {
      const names = new Set(c.names.map(norm));
      const same = al.find(m => m.names.some(n => names.has(norm(n))));
      if (same) { picked = same; cands = [same, c].concat(al.filter(m => m !== same)); } else cands = [c].concat(al);
      renderCands(); updateDupeNote();
    }, () => { cands = [c].concat(others); renderCands(); });
    return;
  }
  if (c.wiki) { // Wikipedia knows the name; TVmaze usually has the poster
    renderCands('Finding the poster...', null, [c]);
    searchTVmaze(c.label).then(tv => {
      const same = tv.find(m => norm(m.label) === norm(c.label));
      if (same) { picked = same; cands = [same].concat(tv.filter(m => m !== same), c.image ? [c] : []); renderCands(); }
      else { cands = tv.concat(c.image ? [c] : []); renderCands('No exact poster match. Keep "Find it for me" and GitHub also checks IMDb, or pick one.', 'auto'); }
      updateDupeNote();
    }, () => { cands = c.image ? [c] : []; renderCands(null, 'auto'); });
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
function newId(kind, status, title) {
  const base = (status === 'next' ? 'next-' : '') + kind + '-' + (slug(title) || 'title');
  let id = base, n = 2;
  while (data.items.some(x => x.id === id)) id = `${base}-${n++}`;
  return id;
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
  if (from) it.from = from;
  if (to) it.to = to;
  const note = F.note.value.trim(); if (note) it.note = note;
  if (was && was.mark) it.mark = was.mark;

  saveBtn.disabled = true;
  let files = [], later = false;
  try {
    if (pick === 'keep') { it.poster = was.poster; if (was.info) it.info = was.info; }
    else if (chosen) {
      say(fstatus, 'Making the poster...');
      it.info = chosen.info;
      try { const p = await makePoster(it.id, [chosen.image, chosen.thumb]); it.poster = p.name; files = p.files; }
      catch (err) { it.posterUrl = chosen.image || chosen.thumb; later = true; } // GitHub downloads it instead
    } else if (pick === 'auto') {
      if (was && was.info) it.info = was.info;
      later = true; // GitHub looks it up after the save (tools/fetch_posters.py --ci)
    } else if (pick === 'none') {
      it.noPoster = true;
      if (was && was.info) it.info = was.info;
    } else if (pick === 'file') {
      const f = $('[data-file]').files[0];
      if (!f) throw new Error('Choose an image file first, or pick another option.');
      say(fstatus, 'Making the poster...');
      const p = await makePoster(it.id, f); it.poster = p.name; files = p.files;
      if (was && was.info) it.info = was.info;
    }
    say(fstatus, 'Saving to GitHub...');
    const verb = was ? (was.status !== 'watched' && status === 'watched' ? 'Mark watched' : was.status !== 'ongoing' && status === 'ongoing' ? 'Mark ongoing' : was.status === 'next' && status === 'watching' ? 'Start watching' : 'Edit') : 'Add';
    const sha = await save(`${verb}: ${title}`, list => {
      const i = list.items.findIndex(x => x.id === it.id);
      if (!was) { if (i !== -1) throw new Error('A title with this id was just added from somewhere else. Reload the page.'); list.items.push(it); return []; }
      if (i === -1) throw new Error('This title was deleted from somewhere else. Reload the page.');
      const old = list.items[i]; list.items[i] = it;
      return old.poster && old.poster !== it.poster ? posterPaths(old.poster) : [];
    }, files);
    resetForm(); renderRows();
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
  const meta = [it.status === 'next' ? 'To watch' : it.status === 'watching' ? 'Watching now' : it.status === 'ongoing' ? 'Ongoing' : null, KIND[it.kind], it.kind === 'web' ? GROUPS[it.group] : null, when(it) || null, it.note || null,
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
    if (['anime', 'movie', 'web'].includes(f) && (it.kind !== f || it.status === 'next')) return false;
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
  F.title.value = v.title; F.note.value = v.note || '';
  putDate(F.fromPrec, F.from, v.from || ''); putDate(F.toPrec, F.to, v.to || '');
  $('[data-form-h]').textContent = 'Edit "' + it.title + '"';
  saveBtn.textContent = 'Save changes'; $('[data-cancel-edit]').hidden = false;
  cands = []; renderCands(it.poster ? 'Keep the poster, or search again with Find poster to change it.' : 'This title has no poster. Use Find poster to look for one.');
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
    $('[data-cf-text]').textContent = 'It disappears from binge.harver.in, poster included. GitHub keeps the old version in the repository history if you need it back.';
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
      return posterPaths(old.poster);
    });
    if (editing && editing.id === it.id) resetForm();
    renderRows();
    lq.focus({ preventScroll: true }); // its row (and the button that was focused) is gone
    say(lstatus, `Deleted "${it.title}". The site updates in about a minute.`, 'good', API === 'https://api.github.com' ? commitUrl(sha) : '');
  } catch (err) { say(lstatus, err.status !== undefined ? explain(err) : err.message, 'bad'); }
});

/* ---------- go ---------- */
if (token) start(); else showConnect();
