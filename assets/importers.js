// Binge Log admin: read other sites' exports in the browser. Each reader returns candidates
// { title, kind, status, year?, from?, to?, note?, mal?, anilist?, imdb?, info?, posterUrl?, id? }
// that the admin page matches against the list and shows for ticking. Formats as checked on
// 19 Dec 2026: MyAnimeList XML (the fields Kitsu's importer reads), AniList's public GraphQL API,
// Letterboxd's export ZIP (watched.csv, diary.csv, watchlist.csv), IMDb's CSV exports (read by header name).

/* ---------- plain readers ---------- */
export function parseCSV(text) {
  text = String(text).replace(/^\ufeff/, '');
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"' && cell === '') q = true; // a quote opens a field only at its start
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
// Rows as objects keyed by lower-case header; the header is the first row that has one of the wanted names.
function table(text, wanted) {
  const rows = parseCSV(text);
  const h = rows.findIndex(r => r.some(x => wanted.includes(x.trim().toLowerCase())));
  if (h === -1) return [];
  const keys = rows[h].map(x => x.trim().toLowerCase());
  return rows.slice(h + 1).map(r => Object.fromEntries(keys.map((k, i) => [k, (r[i] || '').trim()])));
}
const inflate = (bytes, fmt) => new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(fmt))).arrayBuffer();
export async function gunzip(file) { return new TextDecoder().decode(await inflate(await file.arrayBuffer(), 'gzip')); }
// The few ZIP features export files use: stored or deflated entries, sizes from the central directory.
export async function unzip(buf, want) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf), out = new Map();
  let e = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('That file is not a ZIP archive.');
  let p = dv.getUint32(e + 16, true);
  for (let n = dv.getUint16(e + 10, true); n > 0; n--) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (!want(name) || usize > 30e6) continue; // export CSVs are small; refuse anything huge
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    const data = u8.slice(start, start + csize);
    if (method !== 0 && method !== 8) continue;
    out.set(name, new TextDecoder().decode(method === 0 ? data : await inflate(data, 'deflate-raw')));
  }
  return out;
}
const day = (y, m, d) => y ? [y, m && String(m).padStart(2, '0'), m && d && String(d).padStart(2, '0')].filter(Boolean).join('-') : '';
const isoDay = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m && m[1] !== '0000' ? (m[2] === '00' ? m[1] : m[3] === '00' ? m[1] + '-' + m[2] : m[0]) : ''; };

/* ---------- Binge Log JSON (a backup, or an export from the public page) ---------- */
export function readBingeJSON(text) {
  let d;
  try { d = JSON.parse(text); } catch (e) { throw new Error('That file is not JSON.'); }
  const items = Array.isArray(d) ? d : d.items;
  if (!Array.isArray(items) || !items.every(x => x && x.title && x.kind)) throw new Error('That JSON is not a Binge Log list (it needs items with a title and a kind).');
  return {
    cands: items.map(x => ({ id: x.id, title: x.title, kind: x.kind, status: x.status || 'watched', from: x.from, to: x.to, note: x.note, group: x.group, mark: x.mark,
      info: x.info, posterUrl: x.posterUrl, year: x.info && (x.info.year || +(x.info.released || '').slice(0, 4)) || null,
      mal: x.info && x.info.mal, imdb: x.info && x.info.src === 'imdb' ? x.info.id : null, anilist: x.info && x.info.src === 'anilist' ? x.info.id : null })),
    franchises: Array.isArray(d.franchises) ? d.franchises : []
  };
}

/* ---------- MyAnimeList XML (animelist_*.xml or .xml.gz) ---------- */
const MAL_KIND = t => /movie/i.test(t || '') ? 'movie' : 'anime';
function malStatus(v) {
  const s = String(v || '').replace(/[\s-]+/g, '').toLowerCase();
  if (/ing$/.test(s) || s === '1') return 'watching';
  if (/^plan/.test(s) || s === '6') return 'next';
  if (s === 'onhold' || s === '3') return 'watching';
  if (s === 'dropped' || s === '4') return 'dropped';
  return 'watched';
}
export function readMAL(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror') || !doc.querySelector('myanimelist')) throw new Error('That file is not a MyAnimeList XML export.');
  const v = (n, k) => { const el = n.querySelector(k); return el ? el.textContent.trim() : ''; };
  return [...doc.querySelectorAll('anime')].map(n => {
    const status = malStatus(v(n, 'my_status')), eps = +v(n, 'series_episodes') || null;
    return { title: v(n, 'series_title'), kind: MAL_KIND(v(n, 'series_type')), status, mal: +v(n, 'series_animedb_id'),
      from: isoDay(v(n, 'my_start_date')), to: status === 'watched' ? isoDay(v(n, 'my_finish_date')) : '',
      info: { src: 'mal', mal: +v(n, 'series_animedb_id'), name: v(n, 'series_title'), eps } };
  }).filter(c => c.title && c.mal);
}

/* ---------- AniList, by username (public lists only) ---------- */
const AL_STATUS = { CURRENT: 'watching', REPEATING: 'watched', COMPLETED: 'watched', PAUSED: 'watching', PLANNING: 'next', DROPPED: 'dropped' };
export async function readAniList(user) {
  const query = 'query($u:String){MediaListCollection(userName:$u,type:ANIME){lists{entries{status startedAt{year month day} completedAt{year month day} '
    + 'media{id idMal format episodes seasonYear startDate{year month day} genres title{romaji english} coverImage{extraLarge large}}}}}}';
  const r = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables: { u: user } }) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 429) throw new Error('AniList is busy (rate limit). Wait a minute and try again.');
  if (!r.ok || !j.data) throw new Error(r.status === 404 ? `AniList has no public list for "${user}". Check the name, and that the list is not private.` : 'AniList did not answer (' + r.status + ').');
  const seen = new Set(), out = [];
  (j.data.MediaListCollection.lists || []).forEach(l => (l.entries || []).forEach(e => {
    const m = e.media; if (!m || seen.has(m.id)) return; seen.add(m.id);
    const status = AL_STATUS[e.status] || 'watched', a = e.startedAt || {}, b = e.completedAt || {};
    out.push({ title: m.title.english || m.title.romaji, kind: m.format === 'MOVIE' ? 'movie' : 'anime', status, anilist: m.id, mal: m.idMal,
      from: day(a.year, a.month, a.day), to: status === 'watched' ? day(b.year, b.month, b.day) : '',
      posterUrl: (m.coverImage || {}).extraLarge || (m.coverImage || {}).large,
      info: { src: 'anilist', id: m.id, mal: m.idMal, name: m.title.english || m.title.romaji, format: m.format, eps: m.episodes, year: m.seasonYear || (m.startDate || {}).year,
        // A movie's release day: the site sorts Anime movies by it (a series keeps only its year)
        released: m.format === 'MOVIE' && (m.startDate || {}).month ? day(m.startDate.year, m.startDate.month, m.startDate.day) : undefined, genres: m.genres || [] } });
  }));
  return out;
}

/* ---------- Letterboxd export (the ZIP, or one of its CSV files) ---------- */
export async function readLetterboxd(file) {
  let files;
  if (/\.zip$/i.test(file.name)) {
    files = await unzip(await file.arrayBuffer(), n => /(^|\/)(watched|diary|watchlist)\.csv$/i.test(n));
    if (!files.size) throw new Error('No watched.csv, diary.csv or watchlist.csv in that ZIP. Is it the export from letterboxd.com/settings/data?');
  } else files = new Map([[file.name, await file.text()]]);
  const films = new Map(); // "name|year" -> candidate
  const key = r => (r.name || r.title || '') + '|' + (r.year || '');
  for (const [name, text] of files) {
    const rows = table(text, ['name', 'title']);
    const watchlist = /watchlist/i.test(name);
    rows.forEach(r => {
      const title = r.name || r.title; if (!title) return;
      const k = key(r), c = films.get(k) || { title, kind: 'film', status: watchlist ? 'next' : 'watched', year: +r.year || null };
      if (!watchlist) c.status = 'watched';
      const wd = isoDay(r['watched date'] || r.watcheddate || '');
      if (wd && (!c.to || wd > c.to)) c.to = wd; // the latest diary date
      if (r.imdbid) c.imdb = r.imdbid;
      films.set(k, c);
    });
  }
  return [...films.values()];
}

/* ---------- IMDb CSV exports (ratings, watchlist or a list) ---------- */
const IMDB_KIND = { movie: 'film', tvmovie: 'film', video: 'film', short: 'film', tvspecial: 'film', tvseries: 'web', tvminiseries: 'web' };
export function readIMDb(text) {
  const rows = table(text, ['const', 'tconst']);
  if (!rows.length) throw new Error('No "Const" column found. Use the CSV from IMDb\'s Exports page (ratings, watchlist or a list).');
  return rows.map(r => {
    const t = (r['title type'] || 'movie').replace(/\s+/g, '').toLowerCase(), kind = IMDB_KIND[t];
    if (!kind) return null; // episodes, games and the like
    const imdb = r.const || r.tconst, year = +r.year || null;
    return { title: r.title, kind, status: r['your rating'] ? 'watched' : 'next', imdb, year,
      info: { src: 'imdb', id: imdb, name: r.title, year } }; // no dates: the day a title was rated is not the day it was watched
  }).filter(c => c && c.title && /^tt\d+$/.test(c.imdb));
}

/* ---------- any other CSV: title plus whatever columns it has ---------- */
const KIND_WORDS = [[/anime.*(movie|film)/, 'movie'], [/anime/, 'anime'], [/tv|series|show|web/, 'web'], [/movie|film/, 'film']];
const STATUS_WORDS = [[/plan|to ?watch|watchlist|want/, 'next'], [/ongoing|caught/, 'ongoing'], [/watching|current|progress/, 'watching'], [/drop/, 'dropped'], [/./, 'watched']];
export function readCSV(text) {
  const rows = table(text, ['title', 'name']);
  if (!rows.length) throw new Error('No "Title" or "Name" column found in that CSV.');
  const pick = (r, ...names) => { for (const n of names) if (r[n]) return r[n]; return ''; };
  return rows.map(r => {
    const title = pick(r, 'title', 'name'), kw = pick(r, 'kind', 'type', 'what').toLowerCase(), sw = pick(r, 'status', 'watchlist', 'list').toLowerCase();
    const imdb = pick(r, 'imdb', 'imdbid', 'imdb_id', 'const'), mal = +pick(r, 'mal', 'mal_id', 'myanimelist') || null;
    return { title, kind: (KIND_WORDS.find(([re]) => re.test(kw)) || [0, mal ? 'anime' : 'film'])[1], status: sw ? STATUS_WORDS.find(([re]) => re.test(sw))[1] : 'watched',
      year: +pick(r, 'year') || null, from: isoDay(pick(r, 'started', 'from', 'start')), to: isoDay(pick(r, 'finished', 'to', 'watcheddate', 'watched date', 'date')),
      imdb: /^tt\d+$/.test(imdb) ? imdb : null, mal, note: pick(r, 'note', 'notes', 'memo') };
  }).filter(c => c.title);
}

/* ---------- a film's release day, from the infobox of its English Wikipedia article ---------- */
// New films take their day from Wikipedia (Harsh, 23 Dec 2026). Wikidata's first day was often a planned one (Bhool Chuk
// Maaf, a 2025 film, said 2023), a festival or another country's opening. tools/fetch_posters.py has the same rules.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthNo = s => { s = String(s).trim().toLowerCase(); return /^\d+$/.test(s) ? +s : MONTHS.indexOf(s.slice(0, 3)) + 1; };
// Places that are a festival or a premiere, not an opening: short all-capital names are festivals (TIFF, SXSW, BFI)
const notAnOpening = p => /fest|theat(?:re|er)|premi|cannes|venice|berlin|sundance|cinemacon|convention/i.test(p) || /^[A-Z]{3,6}$/.test(p);
const land = s => s.trim().toLowerCase().replace(/^(usa?|u\.s\.(a\.)?|north america)(?![a-z])/, 'united states').replace(/^(uk|u\.k\.)(?![a-z])/, 'united kingdom');
// The parts of the {{template|a|b}} that starts at i, split at its own bars only, and where it ends.
function wikiParts(t, i) {
  const out = []; let part = '', depth = 0;
  for (i += 2; i < t.length; i++) {
    const two = t.slice(i, i + 2);
    if (two === '}}' && !depth) break;
    if (two === '{{' || two === '[[' || two === '}}' || two === ']]') { depth = two === '{{' || two === '[[' ? depth + 1 : Math.max(0, depth - 1); part += two; i++; }
    else if (t[i] === '|' && !depth) { out.push(part); part = ''; }
    else part += t[i];
  }
  return [[...out, part], i + 2];
}
// Links and small templates ({{ubl|India|Nepal}}, {{nowrap|...}}) down to their words.
function wikiWords(s) {
  s = s.replace(/<br\s*\/?>/gi, ', ').replace(/\[\[(?:[^[\]|]*\|)?([^[\]|]*)\]\]/g, '$1');
  for (let k = 0; k < 4; k++) s = s.replace(/\{\{([^{}]*)\}\}/g, (_, x) => { const a = x.split('|'); return /^\s*(efn|refn|sfn|cn|citation)/i.test(a[0]) ? '' : a.slice(1).filter(y => !y.includes('=')).join(', '); });
  return s.replace(/<[^>]*>|'{2,}|&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}
// The day the film opened in its own country; else a day with no place; else the first that is not a festival or a premiere.
export function infoboxDay(text, year) {
  const t = text.replace(/<!--[\s\S]*?-->|<ref\b[^>]*\/>|<ref\b[\s\S]*?<\/ref>/gi, '');
  let raw = '', country = '';
  for (const m of t.matchAll(/\{\{\s*infobox/gi)) {
    const box = new Map();
    wikiParts(t, m.index)[0].slice(1).forEach(p => { const k = p.indexOf('='), n = p.slice(0, k).trim().toLowerCase(); if (k >= 0 && !box.has(n)) box.set(n, p.slice(k + 1)); });
    raw = ['released', 'release_date', 'first_aired'].map(k => box.get(k) || '').find(v => v.trim()) || '';
    if (raw) { country = box.get('country') || box.get('countries') || ''; break; }
  }
  let flat = '', at = 0;
  for (const m of raw.matchAll(/\{\{\s*(film|start|release) date/gi)) {
    if (m.index < at) continue;
    const [parts, end] = wikiParts(raw, m.index), a = parts.slice(1).filter(p => !/^\s*\w+\s*=/.test(p)).map(wikiWords);
    const step = m[1].toLowerCase() === 'film' ? 4 : Math.max(3, a.length); // {{Film date|year|month|day|place|year|...}}
    flat += raw.slice(at, m.index);
    for (let k = 0; k < a.length; k += step) {
      const [y, mo = '', d = '', place = ''] = a.slice(k, k + 4);
      flat += ` ${y}-${monthNo(mo)}-${d} ` + (step === 4 && place ? `(${place.replace(/[()]/g, ' ')}) ` : '');
    }
    at = end;
  }
  flat = wikiWords(flat + raw.slice(at))
    .replace(/\b(\d{1,2}) ([A-Za-z]{3,9}),? (\d{4})\b/g, (_, d, m, y) => `${y}-${monthNo(m)}-${d}`)
    .replace(/\b([A-Za-z]{3,9}) (\d{1,2}),? (\d{4})\b/g, (_, m, d, y) => `${y}-${monthNo(m)}-${d}`);
  const days = [...flat.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b(?:\s*\(([^()]*)\))?/g)].filter(m => +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31)
    .filter(m => !year || (+m[1] >= year - 1 && +m[1] <= +year + 2)) // further off is another film, or a re-release
    .map(m => ({ day: `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`, place: (m[4] || '').trim() }));
  const lands = wikiWords(country).split(/[,;•*/\n]|\band\b/).map(land).filter(Boolean);
  for (const want of [p => p && lands.some(l => land(p).startsWith(l)), p => !p, p => !notAnOpening(p), () => true]) {
    const hit = days.filter(x => want(x.place)).map(x => x.day).sort();
    if (hit.length) return hit[0];
  }
  return '';
}
async function wikiDay(title, year) {
  const url = 'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=revisions&rvprop=content&rvslots=main&rvsection=0&redirects=1&titles=' + encodeURIComponent(title);
  let r = await fetch(url);
  if (r.status === 429) { await new Promise(ok => setTimeout(ok, 3000)); r = await fetch(url); } // Wikipedia tells fast callers to wait: once is enough here
  const p = r.ok ? Object.values(((await r.json()).query || {}).pages || {})[0] : null;
  return p && p.revisions ? infoboxDay(p.revisions[0].slots.main['*'], year) : '';
}

/* ---------- films: Wikipedia finds them, Wikidata knows their ids and genres ---------- */
const RULES = [['superhero', 'Superhero'], ['science fiction', 'Sci-Fi'], ['horror', 'Horror'], ['slasher', 'Horror'], ['thriller', 'Thriller'], ['spy', 'Spy'],
  ['action', 'Action'], ['martial arts', 'Martial Arts'], ['adventure', 'Adventure'], ['fantasy', 'Fantasy'], ['animat', 'Animation'], ['comedy', 'Comedy'],
  ['crime', 'Crime'], ['heist', 'Crime'], ['drama', 'Drama'], ['children', 'Family'], ['family', 'Family'], ['musical', 'Music'], ['mystery', 'Mystery'],
  ['monster', 'Monster'], ['kaiju', 'Monster'], ['romanc', 'Romance'], ['romantic', 'Romance'], ['war film', 'War']];
const ORDER = ['Animation', 'Superhero', 'Action', 'Adventure', 'Horror', 'Sci-Fi', 'Fantasy', 'Comedy', 'Family', 'Thriller', 'Spy', 'Crime', 'Mystery', 'Monster', 'Martial Arts', 'Drama', 'Music', 'Romance', 'War'];
export function genresFrom(labels) {
  const g = new Set();
  labels.map(l => l.toLowerCase()).forEach(l => RULES.forEach(([w, name]) => { if (l.includes(w)) g.add(name); }));
  return ORDER.filter(x => g.has(x)).slice(0, 4);
}
export async function searchFilms(q, prefix) {
  const gen = prefix ? 'generator=prefixsearch&gpslimit=10&gpssearch=' + encodeURIComponent(q) : 'generator=search&gsrlimit=10&gsrsearch=' + encodeURIComponent(q + ' film');
  const r = await fetch('https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&' + gen + '&prop=description%7Cpageimages%7Cpageprops&piprop=thumbnail&pithumbsize=500&pilicense=any&ppprop=wikibase_item');
  if (!r.ok) throw new Error('Wikipedia search failed (' + r.status + ').');
  const pages = Object.values(((await r.json()).query || {}).pages || {}).sort((a, b) => a.index - b.index);
  const notFilm = /\b(soundtrack|album|song|single|score|novel|book|game|series|franchise|character)\b/i; // "2026 film" yes; "soundtrack album of the 2026 film" no
  return pages.filter(p => /\bfilm\b/i.test(p.description || '') && !notFilm.test(p.description) && p.thumbnail).map(p => {
    const label = p.title.replace(/\s*\((\d{4} )?(American |British |animated |live-action )*film\)$/i, ''), y = /\b(19|20)\d{2}\b/.exec(p.description || p.title);
    return { label, film: true, wd: (p.pageprops || {}).wikibase_item, sub: (p.description || '') + ' (Wikipedia)', thumb: p.thumbnail.source, image: p.thumbnail.source,
      names: [label], info: { src: 'wikipedia', name: p.title, page: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(p.title.replace(/ /g, '_')), year: y ? +y[0] : null } };
  });
}
// What a film picked in the admin page needs: IMDb and TMDB ids and genres from Wikidata, and the release day from Wikipedia,
// or from Wikidata when the article gives none. imdb is null when Wikidata has no IMDb id, or cannot be reached.
export async function filmFacts(qid, name, year) {
  const [f, day] = await Promise.all([qid ? wikidataFacts(qid, year).catch(() => null) : null, wikiDay(name, year).catch(() => '')]);
  return { imdb: null, tmdb: null, released: null, genres: [], ...f, ...(day ? { released: day, releasedFrom: 'wikipedia' } : {}) };
}
async function wikidataFacts(qid, year) {
  const api = 'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&ids=';
  const e = ((await (await fetch(api + qid + '&props=claims')).json()).entities || {})[qid];
  // Wikidata's best-ranked values only, as its SPARQL wdt: gives them: preferred if any, else normal. Deprecated
  // ones are old or wrong (Dune: Part Two still carries its abandoned October 2023 dates, marked deprecated).
  const claims = (e && e.claims) || {};
  const best = p => { const cs = (claims[p] || []).filter(c => c.rank !== 'deprecated'), pref = cs.filter(c => c.rank === 'preferred'); return pref.length ? pref : cs; };
  const vals = p => best(p).map(c => (c.mainsnak.datavalue || {}).value).filter(Boolean);
  const imdb = vals('P345').find(v => /^tt\d+$/.test(v));
  if (!imdb) return null;
  // Day-exact dates only: a year-only value reads as 1 January (19 Dec 2026: Shrek and nine more showed "Released 1 Jan").
  // With none, the film keeps just its year.
  let dates = [...new Set(vals('P577').filter(v => v.precision >= 11).map(v => String(v.time).slice(1, 11)))].sort();
  // A day-exact 1 January next to another day in the same year is a year typed as a day (Ne Zha 2: 2025-01-01 beside 2025-01-29).
  if (dates.length > 1 && dates[0].endsWith('-01-01') && dates.some(d => d !== dates[0] && d.startsWith(dates[0].slice(0, 4)))) dates = dates.slice(1);
  if (year) dates = dates.filter(d => +d.slice(0, 4) >= year); // a day before the film's own year is a planned one
  const gids = vals('P136').map(v => v.id).slice(0, 12);
  let labels = [];
  if (gids.length) {
    const g = (await (await fetch(api + gids.join('|') + '&props=labels&languages=en')).json()).entities || {};
    labels = Object.values(g).map(x => ((x.labels || {}).en || {}).value).filter(Boolean);
  }
  const tmdb = +vals('P4947')[0] || null;
  return { imdb, tmdb, released: dates[0] || null, genres: genresFrom(labels) };
}
