// Binge Log exports, made in the visitor's browser: nothing is sent anywhere. Each format follows the
// importing site's own documentation, checked on 19 Dec 2026 (DESIGN.md lists the sources):
// Letterboxd's import CSV, Simkl's import CSV, and the MyAnimeList XML layout that MyAnimeList exports
// and that MyAnimeList, AniList, Kitsu and Simkl import.
import { KIND, STATUS } from './shared.js?v=7';

const cell = v => { const s = v == null ? '' : String(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
// Letterboxd and Simkl read plain UTF-8; only the spreadsheet copy starts with a byte-order mark, so Excel shows accents right.
const csv = (rows, bom) => (bom ? '\ufeff' : '') + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
const cdata = s => '<![CDATA[' + String(s == null ? '' : s).replace(/]]>/g, ']]]]><![CDATA[>') + ']]>';
const day = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : '';
const yearOf = it => { const i = it.info || {}; return i.year || (i.released ? +i.released.slice(0, 4) : ''); };
const seen = it => it.status === 'watched' || it.status === 'ongoing';
const nameFor = it => (it.kind === 'movie' && it.info && it.info.name) || it.title; // anime movies: the official English title matches better
const imdbOf = it => { const i = it.info || {}; return i.src === 'imdb' ? i.id : (i.imdb || ''); };
const ALL = ['anime', 'movie', 'film', 'web'];

export const FORMATS = {
  mal: { label: 'MyAnimeList XML', ext: 'xml', type: 'application/xml', kinds: ['anime', 'movie'],
    where: 'Anime series and anime movies. Import it on MyAnimeList (Import list), AniList (Settings, Import), Kitsu or Simkl.' },
  letterboxd: { label: 'Letterboxd CSV', ext: 'csv', type: 'text/csv', kinds: ['film', 'movie'],
    where: 'Movies and anime movies. Import it at letterboxd.com/import, into a Letterboxd list, or into your watchlist.' },
  simkl: { label: 'Simkl CSV', ext: 'csv', type: 'text/csv', kinds: ALL,
    where: 'Anime, movies and series in one file. Import it at simkl.com/apps/import/csv.' },
  sheet: { label: 'Spreadsheet CSV', ext: 'csv', type: 'text/csv', kinds: ALL,
    where: 'Every detail, for Excel or Google Sheets.' },
  json: { label: 'Binge Log JSON', ext: 'json', type: 'application/json', kinds: ALL,
    where: 'The full data, franchises included. The Binge Log admin page can import it.' }
};

// fmt: a FORMATS key. items: the titles in scope, in the order wanted. opt.plan: write every title as
// "plan to watch" (to fill the visitor's own watchlist). opt.franchises and opt.frNames: for JSON and the spreadsheet.
export function build(fmt, items, opt = {}) {
  const f = FORMATS[fmt], plan = !!opt.plan, left = [];
  let list = items.filter(it => f.kinds.includes(it.kind));
  // Say what the format cannot hold, now that one franchise can mix movies and series (the MCU)
  const off = {}, word = { anime: 'anime series', movie: 'anime movie', film: 'movie', web: 'web series' };
  items.forEach(it => { if (!f.kinds.includes(it.kind)) off[it.kind] = (off[it.kind] || 0) + 1; });
  const offs = Object.entries(off).map(([k, n]) => `${n} ${word[k]}${n > 1 && /movie$/.test(word[k]) ? 's' : ''}`);
  if (offs.length) left.push(`${offs.join(', ')}, which ${f.label} does not take`);
  if (fmt === 'mal') {
    const no = list.filter(it => !(it.info && it.info.mal)).length;
    if (no) left.push(`${no} ${no === 1 ? 'anime has' : 'anime have'} no MyAnimeList id`);
    list = list.filter(it => it.info && it.info.mal);
  }
  if (fmt === 'letterboxd' && !plan) { // Letterboxd marks every film it imports to a profile as watched
    const un = list.filter(it => !seen(it)).length;
    if (un) left.push(`${un} not watched yet (pick "plan to watch" to include ${un === 1 ? 'it' : 'them'})`);
    list = list.filter(seen);
  }
  const text = { mal, letterboxd, simkl, sheet, json }[fmt](list, plan, opt);
  return { text, count: list.length, left, ext: f.ext, type: f.type };
}

const MAL_TYPE = { TV: 'TV', TV_SHORT: 'TV', MOVIE: 'Movie', SPECIAL: 'Special', OVA: 'OVA', ONA: 'ONA', MUSIC: 'Music' };
function mal(list, plan) {
  const st = list.map(it => plan || it.status === 'next' ? 'Plan to Watch' : it.status === 'watching' ? 'Watching' : 'Completed');
  const n = s => st.filter(x => x === s).length;
  const t = (k, v) => `    <${k}>${v}</${k}>`;
  const rows = list.map((it, k) => {
    const i = it.info, eps = i.eps || (it.kind === 'movie' ? 1 : 0), done = st[k] === 'Completed';
    return ['  <anime>', t('series_animedb_id', i.mal), t('series_title', cdata(it.title)), t('series_type', MAL_TYPE[i.format] || (it.kind === 'movie' ? 'Movie' : 'TV')),
      t('series_episodes', eps), t('my_id', 0), t('my_watched_episodes', done ? eps : 0),
      t('my_start_date', (!plan && day(it.from)) || '0000-00-00'), t('my_finish_date', (!plan && done && day(it.to)) || '0000-00-00'),
      t('my_rated', ''), t('my_score', 0), t('my_storage', ''), t('my_storage_value', '0.00'), t('my_status', st[k]), t('my_comments', cdata('')),
      t('my_times_watched', 0), t('my_rewatch_value', ''), t('my_priority', 'LOW'), t('my_tags', cdata('')), t('my_rewatching', 0), t('my_rewatching_ep', 0),
      t('my_discuss', 1), t('my_sns', 'default'), t('update_on_import', 1), '  </anime>'].join('\n');
  });
  return ['<?xml version="1.0" encoding="UTF-8" ?>', '<myanimelist>', '  <myinfo>', t('user_id', 0), t('user_name', 'BingeLog'), t('user_export_type', 1),
    t('user_total_anime', list.length), t('user_total_watching', n('Watching')), t('user_total_completed', n('Completed')), t('user_total_onhold', 0),
    t('user_total_dropped', 0), t('user_total_plantowatch', n('Plan to Watch')), '  </myinfo>'].concat(rows, ['</myanimelist>', '']).join('\n');
}

function letterboxd(list, plan) {
  const rows = [['Title', 'Year', 'imdbID', 'tmdbID'].concat(plan ? [] : ['WatchedDate'])];
  list.forEach(it => rows.push([nameFor(it), yearOf(it), imdbOf(it), (it.kind === 'film' && it.info && it.info.tmdb) || ''].concat(plan ? [] : [day(it.to)])));
  return csv(rows, false);
}

function simkl(list, plan) {
  const rows = [['Type', 'Title', 'Year', 'IMDB_ID', 'TMDB_ID', 'MAL_ID', 'Watchlist', 'WatchedDate']];
  list.forEach(it => {
    const i = it.info || {}, type = it.kind === 'film' ? 'movie' : it.kind === 'web' ? 'tv' : 'anime';
    const w = plan || it.status === 'next' ? 'plan to watch' : it.status === 'watching' || (it.status === 'ongoing' && it.kind === 'web') ? 'watching' : 'completed';
    const d = !plan && w === 'completed' && day(it.to) ? day(it.to).split('-').reverse().join('-') : ''; // Simkl wants DD-MM-YYYY
    rows.push([type, nameFor(it), yearOf(it), imdbOf(it), (it.kind === 'film' && i.tmdb) || '', i.mal || '', w, d]);
  });
  return csv(rows, false);
}

function sheet(list, plan, opt) {
  const rows = [['Title', 'Kind', 'Status', 'Started', 'Finished', 'Year', 'Released', 'Genres', 'Note', 'Franchise', 'AniList', 'MyAnimeList', 'IMDb', 'TMDB', 'TVmaze', 'Binge Log link']];
  list.forEach(it => {
    const i = it.info || {};
    rows.push([it.title, KIND[it.kind], plan ? 'To watch' : STATUS[it.status], plan ? '' : it.from || '', plan ? '' : it.to || '', yearOf(it), i.released || '', (i.genres || []).join(', '),
      it.note || '', ((opt.frNames && opt.frNames.get(it.id)) || []).join(', '), i.src === 'anilist' ? i.id : '', i.mal || '', imdbOf(it), (it.kind === 'film' && i.tmdb) || '',
      i.src === 'tvmaze' ? i.id : '', 'https://binge.harver.in/#t/' + encodeURIComponent(it.id)]);
  });
  return csv(rows, true);
}

// Franchises keep only the titles in the file; a link-only franchise (Marvel) comes along with "Everything".
function prune(f, ids, all) {
  const walk = secs => (secs || []).map(s => {
    const out = { name: s.name, items: (s.items || []).filter(id => ids.has(id)) };
    const sub = walk(s.sections);
    if (sub.length) out.sections = sub;
    return out.items.length || sub.length ? out : null;
  }).filter(Boolean);
  const sections = walk(f.sections);
  if (f.link) return all ? Object.assign({}, f) : null;
  return sections.length ? Object.assign({}, f, { sections }) : null;
}
function json(list, plan, opt) {
  const ids = new Set(list.map(it => it.id));
  const items = list.map(it => {
    const o = {};
    Object.keys(it).forEach(k => { if (k !== 'i' && k[0] !== '_') o[k] = it[k]; });
    if (plan) { o.status = 'next'; delete o.from; delete o.to; }
    return o;
  });
  const franchises = (opt.franchises || []).map(f => prune(f, ids, opt.all)).filter(Boolean);
  return JSON.stringify({ from: 'https://binge.harver.in', exported: new Date().toISOString().slice(0, 10), items, franchises }, null, 1) + '\n';
}

export function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.hidden = true;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
