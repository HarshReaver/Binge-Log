// Shared by the public page (app.js) and the admin page (admin.js).
export const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const KIND = { anime: 'Anime series', movie: 'Anime movie', web: 'Web series' };
export const GROUPS = { indian: 'Indian', mcu: 'Marvel (MCU)', animated: 'Animated', asian: 'Asian originals', hollywood: 'Other Hollywood' };
export const STATUS = { watched: 'Watched', ongoing: 'Ongoing', watching: 'Watching now', next: 'To watch' };
export const FORMATS = { TV: 'TV series', TV_SHORT: 'TV shorts', MOVIE: 'Movie', SPECIAL: 'Special', OVA: 'OVA', ONA: 'Web anime', MUSIC: 'Music video' };

// Dates are "2023", "2023-05" or "2023-05-16" (as precise as Harsh's list is).
export function parts(s) { const a = String(s).split('-').map(Number); return { y: a[0], m: a[1] || 0, d: a[2] || 0 }; }
export function fmt(p, withYear = true) {
  let s = '';
  if (p.d) s += p.d + ' ';
  if (p.m) s += M[p.m - 1];
  if (withYear) s += (p.m ? ' ' : '') + p.y;
  return s.trim();
}
export function when(it) {
  if (it.from && it.to) {
    const a = parts(it.from), b = parts(it.to);
    if (!a.m && !b.m) return a.y === b.y ? String(a.y) : a.y + '–' + b.y;
    if (a.y === b.y && a.m) {
      if (a.m === b.m && a.d && b.d) return a.d + '–' + b.d + ' ' + M[a.m - 1] + ' ' + a.y;
      return fmt(a, false) + ' – ' + fmt(b);
    }
    return fmt(a) + ' – ' + fmt(b);
  }
  if (it.from) return (it.status === 'watching' ? 'Since ' : '') + fmt(parts(it.from));
  if (it.to) return 'Finished ' + fmt(parts(it.to));
  return '';
}
export function keyDate(it) { return it.from || it.to || ''; }
export function yearOf(it) { const k = keyDate(it); return k ? +k.slice(0, 4) : 0; }
// Days from start to finish, counting both ends; only when both dates have a day.
export function days(it) {
  if (!it.from || !it.to) return null;
  const a = parts(it.from), b = parts(it.to);
  if (!a.d || !b.d) return null;
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 864e5) + 1;
}
export function fmtDays(n) {
  if (n == null) return '';
  if (n < 60) return n + (n === 1 ? ' day' : ' days');
  if (n < 730) return Math.round(n / 30.44) + ' months';
  return (n / 365.25).toFixed(1).replace(/\.0$/, '') + ' years';
}
// Harsh's own note wins when it already says how long it took ("60 days").
export function span(it) { return /\bdays?\b/i.test(it.note || '') ? '' : fmtDays(days(it)); }
export function episodes(it) {
  if (it.kind === 'movie') return 1;
  const m = /(\d+)\s*episodes?/i.exec(it.note || '');
  if (m) return +m[1];
  return (it.info && it.info.eps) || null;
}
export function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
export function sortKey(t) { return String(t).replace(/^(the|a|an)\s+/i, '').toLowerCase(); }
export function letter(t) { const c = sortKey(t).normalize('NFKD').replace(/[^a-z0-9]/g, '').charAt(0).toUpperCase(); return c || '?'; }
export function slug(s) { return String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
export function posterSrc(it, small) { return it.poster ? '/posters/' + (small ? 't/' : '') + it.poster : ''; }
export function infoLinks(info) {
  if (!info) return [];
  if (info.src === 'anilist') {
    const l = [['AniList', 'https://anilist.co/anime/' + info.id]];
    if (info.mal) l.push(['MyAnimeList', 'https://myanimelist.net/anime/' + info.mal]);
    return l;
  }
  if (info.src === 'tvmaze') return [['TVmaze', 'https://www.tvmaze.com/shows/' + info.id]];
  if (info.src === 'imdb') return [['IMDb', 'https://www.imdb.com/title/' + info.id + '/']];
  if (info.src === 'kitsu') return [['Kitsu', 'https://kitsu.app/anime/' + info.id]];
  if (info.src === 'wikipedia' && info.page) return [['Wikipedia', info.page]];
  return [];
}
export const SOURCE_NAME = { anilist: 'AniList', tvmaze: 'TVmaze', wikipedia: 'Wikipedia', imdb: 'IMDb', kitsu: 'Kitsu' };
// Harsh's green in the original doc (1 Dec 2026): shows from his childhood, watched an episode here and there.
export const MARK_TIP = 'A childhood show';
export const MARK_KEY = 'Green: childhood shows, mostly watched an episode here and there rather than start to finish.';
