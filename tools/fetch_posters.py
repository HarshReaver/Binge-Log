"""Find posters and details for titles in data/list.json that have none yet.

Anime series and movies are matched on AniList, web series on TVmaze (Wikipedia
as a last resort), films on IMDb (by the IMDb id the admin page saved, else by
exact title and year), with the release day, TMDB id and genres from Wikidata.
Each poster is saved twice as WebP: posters/<id>.webp
(320 x 480) and posters/t/<id>.webp (96 x 144). The admin page does the same
in the browser for titles added later, so this script is only needed for bulk
work or to redo a wrong match.

Wrong match? Put the right one in tools/poster_overrides.json, for example
  "anime-baki-and-baki-hanma": {"search": "Baki"}
  "web-cat": {"tvmaze": 61839}
  "anime-lucky-man": {"anilist": 4567}
  "web-ekaki": {"none": true}
then run:  python tools/fetch_posters.py --only anime-baki-and-baki-hanma

Needs Python 3.9+ and Pillow (pip install pillow).
"""
import argparse, io, json, os, re, sys, time, unicodedata, urllib.parse, urllib.request
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIST = os.path.join(ROOT, 'data', 'list.json')
OVR = os.path.join(ROOT, 'tools', 'poster_overrides.json')
UA = {'User-Agent': 'BingeLog-poster-tool/1.0', 'Accept': 'application/json'}
FIELDS = 'id idMal format episodes seasonYear startDate{year} genres title{romaji english} synonyms coverImage{extraLarge large}'


CACHE = os.path.join(ROOT, 'tools', '.match_cache.json')  # git-ignored; makes re-runs cheap


def http(url, data=None, headers=None, tries=6):
    h = dict(UA, **(headers or {}))
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers=h)
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code == 429 and i < tries - 1:
                wait = int(e.headers.get('Retry-After') or 60)
                print(f'  rate limited, waiting {wait}s', file=sys.stderr)
                time.sleep(wait + 1)
                continue
            raise
        except urllib.error.URLError as e:  # dropped connection: back off and retry
            if i == tries - 1:
                raise
            print(f'  connection error ({e.reason}), retrying', file=sys.stderr)
            time.sleep(10 * (i + 1))
    return None


def norm(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '', s)


def anilist_search(text, cache):
    """Up to 6 AniList candidates for a search text. AniList allows about 30 requests a minute
    and counts every aliased search, so this runs one search per request, 2.1 s apart."""
    if text in cache:
        return cache[text]
    q = 'query($s: String) { Page(perPage: 6) { media(search: $s, type: ANIME, sort: [SEARCH_MATCH]) { ' + FIELDS + ' } } }'
    raw = http('https://graphql.anilist.co', json.dumps({'query': q, 'variables': {'s': text}}).encode(), {'Content-Type': 'application/json'})
    cache[text] = json.loads(raw)['data']['Page']['media'] or []
    time.sleep(2.1)
    return cache[text]


def anilist_by_id(mid):
    q = 'query($id: Int) { Media(id: $id, type: ANIME) { ' + FIELDS + ' } }'
    raw = http('https://graphql.anilist.co', json.dumps({'query': q, 'variables': {'id': mid}}).encode(), {'Content-Type': 'application/json'})
    return json.loads(raw)['data']['Media']


def anilist_by_mal(mal):
    """The AniList entry for a MyAnimeList id (titles imported from a MyAnimeList file)."""
    q = 'query($id: Int) { Media(idMal: $id, type: ANIME) { ' + FIELDS + ' } }'
    raw = http('https://graphql.anilist.co', json.dumps({'query': q, 'variables': {'id': int(mal)}}).encode(), {'Content-Type': 'application/json'})
    return (json.loads(raw).get('data') or {}).get('Media') if raw else None


def pick_anime(cands, title, kind):
    if not cands:
        return None
    want = {'movie': ('MOVIE',), 'anime': ('TV', 'TV_SHORT', 'ONA')}[kind]
    t = norm(title)
    names = lambda m: [norm(m['title'].get('english')), norm(m['title'].get('romaji'))] + [norm(x) for x in (m.get('synonyms') or [])]
    for m in cands:  # exact title and the right format
        if m.get('format') in want and t in names(m):
            return m
    for m in cands:  # right format
        if m.get('format') in want:
            return m
    return cands[0]


def anime_info(m):
    return {'src': 'anilist', 'id': m['id'], 'mal': m.get('idMal'), 'name': m['title'].get('english') or m['title'].get('romaji'),
            'format': m.get('format'), 'eps': m.get('episodes'), 'year': m.get('seasonYear') or (m.get('startDate') or {}).get('year'),
            'genres': m.get('genres') or []}, (m.get('coverImage') or {}).get('extraLarge') or (m.get('coverImage') or {}).get('large')


def tvmaze(title, group, show_id=None):
    if show_id:
        s = json.loads(http(f'https://api.tvmaze.com/shows/{show_id}'))
    else:
        raw = http('https://api.tvmaze.com/search/shows?q=' + urllib.parse.quote(title))
        res = json.loads(raw) if raw else []
        if not res:
            return None, None
        def country(sh):
            ch = sh.get('network') or sh.get('webChannel') or {}
            return ((ch.get('country') or {}).get('code'))
        t = norm(title)
        exact = [r['show'] for r in res if norm(r['show']['name']) == t]
        pool = exact or [r['show'] for r in res]
        if group == 'indian':
            pool = [sh for sh in pool if country(sh) == 'IN' or sh.get('language') == 'Hindi'] or pool
        s = pool[0]
    ch = s.get('network') or s.get('webChannel') or {}
    info = {'src': 'tvmaze', 'id': s['id'], 'name': s['name'], 'year': int(s['premiered'][:4]) if s.get('premiered') else None,
            'net': ch.get('name'), 'genres': s.get('genres') or []}
    img = (s.get('image') or {}).get('original') or (s.get('image') or {}).get('medium')
    return info, img


def wikipedia(title):
    raw = http('https://en.wikipedia.org/api/rest_v1/page/summary/' + urllib.parse.quote(title.replace(' ', '_')))
    if not raw:
        return None, None
    d = json.loads(raw)
    img = (d.get('originalimage') or d.get('thumbnail') or {}).get('source')
    return ({'src': 'wikipedia', 'name': d.get('title'), 'page': (d.get('content_urls') or {}).get('desktop', {}).get('page')}, img) if img else (None, None)


def save_poster(url, item_id):
    raw = http(url, headers={'Accept': 'image/*'})
    im = Image.open(io.BytesIO(raw)).convert('RGB')
    for size, sub, q in (((320, 480), '', 80), ((96, 144), 't', 72)):
        w, h = im.size
        tw, th = size
        scale = max(tw / w, th / h)
        r = im.resize((max(tw, round(w * scale)), max(th, round(h * scale))), Image.LANCZOS)
        left, top = (r.width - tw) // 2, (r.height - th) // 2
        r = r.crop((left, top, left + tw, top + th))
        r.save(os.path.join(ROOT, 'posters', sub, f'{item_id}.webp'), 'WEBP', quality=q, method=6)
    return f'{item_id}.webp'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', nargs='*', help='item ids to (re)do, even if they have a poster')
    ap.add_argument('--dry', action='store_true', help='match only, no downloads')
    ap.add_argument('--ci', action='store_true', help='what GitHub runs after each save (see .github/workflows/posters.yml)')
    ap.add_argument('--root', help='work on another copy of the site (for tests)')
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding='utf-8')
    if a.root:
        global ROOT, LIST, OVR, CACHE
        ROOT = os.path.abspath(a.root)
        LIST, OVR, CACHE = (os.path.join(ROOT, 'data', 'list.json'), os.path.join(ROOT, 'tools', 'poster_overrides.json'),
                            os.path.join(ROOT, 'tools', '.match_cache.json'))
    if a.ci:
        return ci_run()
    data = json.load(open(LIST, encoding='utf-8'))
    ovr = json.load(open(OVR, encoding='utf-8')) if os.path.exists(OVR) else {}
    todo = [it for it in data['items'] if (a.only and it['id'] in a.only) or (not a.only and not it.get('poster'))]
    print(f'{len(todo)} titles to match')

    found = {}
    # A title nobody's API lists: pin the poster's address and its IMDb id by hand, for example
    #   "web-ekaki": {"imdb": "tt36812904", "image": "https://m.media-amazon.com/...jpg", "name": "Ekaki", "year": 2025}
    for it in todo:
        o = ovr.get(it['id'], {})
        if o.get('image'):
            found[it['id']] = ({'src': 'imdb', 'id': o['imdb'], 'name': o.get('name') or it['title'], 'year': o.get('year')} if o.get('imdb') else {'src': 'upload'}, o['image'])
    elsewhere = lambda it: any(k in ovr.get(it['id'], {}) for k in ('tvmaze', 'wikipedia', 'image'))  # an anime listed on TVmaze, say
    anime = [it for it in todo if it['kind'] in ('anime', 'movie') and not ovr.get(it['id'], {}).get('none') and not elsewhere(it)]
    by_id = [it for it in anime if 'anilist' in ovr.get(it['id'], {})]
    searched = [it for it in anime if it not in by_id]
    cache = json.load(open(CACHE, encoding='utf-8')) if os.path.exists(CACHE) else {}
    for it in by_id:
        found[it['id']] = anime_info(anilist_by_id(ovr[it['id']]['anilist']))
        time.sleep(2.1)
    try:
        for n, it in enumerate(searched, 1):
            text = ovr.get(it['id'], {}).get('search') or it['title']
            m = pick_anime(anilist_search(text, cache), text, it['kind'])
            if m:
                found[it['id']] = anime_info(m)
            if n % 20 == 0:
                print(f'  {n}/{len(searched)} anime searched', file=sys.stderr)
    finally:
        with open(CACHE, 'w', encoding='utf-8') as fh:
            json.dump(cache, fh, ensure_ascii=False)
    for it in [x for x in todo if x['kind'] == 'film' and not elsewhere(x) and not ovr.get(x['id'], {}).get('none')]:
        info, img = film_find(it)
        if info and img:
            found[it['id']] = (info, img)
        time.sleep(0.3)
    for it in [x for x in todo if (x['kind'] == 'web' or elsewhere(x)) and not ovr.get(x['id'], {}).get('none')]:
        o = ovr.get(it['id'], {})
        if o.get('image'):
            continue  # pinned above
        if o.get('wikipedia'):
            info, img = wikipedia(o['wikipedia'])
        else:
            info, img = tvmaze(o.get('search') or it['title'], it.get('group'), o.get('tvmaze'))
            if not img:
                info, img = wikipedia(o.get('search') or it['title'])
        if info and img:
            found[it['id']] = (info, img)
        time.sleep(0.6)

    print(f"\n{'id':48} {'match':45} fmt   year eps")
    for it in todo:
        f = found.get(it['id'])
        if not f:
            print(f"{it['id']:48} -- no match --")
            continue
        info, img = f
        print(f"{it['id']:48} {str(info.get('name'))[:45]:45} {str(info.get('format') or info.get('net') or '')[:5]:5} {str(info.get('year') or ''):4} {str(info.get('eps') or '')}")
        if not a.dry and img:
            try:
                it['poster'] = save_poster(img, it['id'])
                it['info'] = film_info(it.get('info'), info) if it['kind'] == 'film' else info
            except Exception as e:
                print(f'  poster failed for {it["id"]}: {e}')
            time.sleep(0.15)
    if not a.dry:
        with open(LIST, 'w', encoding='utf-8') as fh:
            json.dump(data, fh, ensure_ascii=False, indent=1)
            fh.write('\n')
        print('\nlist.json updated')


def imdb_lookup(title, kind, year=None):
    """IMDb's search-box lookup (no official free API exists). Exact title matches only, and for a
    film the same year give or take one, since remakes share names (King Kong 1933, 1976, 2005)."""
    raw = http('https://v3.sg.media-imdb.com/suggestion/x/' + urllib.parse.quote(title.lower()) + '.json')
    want = {'movie': ('movie', 'tvMovie', 'video'), 'film': ('movie', 'tvMovie', 'video'), 'anime': ('tvSeries', 'tvMiniSeries'),
            'web': ('tvSeries', 'tvMiniSeries', 'tvSpecial')}[kind]
    for x in (json.loads(raw).get('d', []) if raw else []):
        if x.get('qid') in want and (x.get('i') or {}).get('imageUrl') and norm(x.get('l')) == norm(title) \
                and not (year and x.get('y') and abs(int(x['y']) - int(year)) > 1):
            return {'src': 'imdb', 'id': x['id'], 'name': x['l'], 'year': x.get('y')}, x['i']['imageUrl']
    return None, None


def imdb_by_id(tt):
    """IMDb's search box also takes an id: tt0360717 gives exactly that title."""
    raw = http('https://v3.sg.media-imdb.com/suggestion/t/' + tt + '.json')
    for x in (json.loads(raw).get('d', []) if raw else []):
        if x.get('id') == tt and (x.get('i') or {}).get('imageUrl'):
            return {'src': 'imdb', 'id': tt, 'name': x['l'], 'year': x.get('y')}, x['i']['imageUrl']
    return None, None


def film_find(it):
    """A film: IMDb by the id the admin page saved, else by exact title and year."""
    info = it.get('info') or {}
    if info.get('src') == 'imdb' and re.fullmatch(r'tt\d+', str(info.get('id') or '')):
        return imdb_by_id(info['id'])
    return imdb_lookup(it['title'], 'film', info.get('year'))


GENRE_RULES = [('superhero', 'Superhero'), ('science fiction', 'Sci-Fi'), ('horror', 'Horror'), ('slasher', 'Horror'), ('splatter', 'Horror'),
               ('thriller', 'Thriller'), ('spy', 'Spy'), ('action', 'Action'), ('martial arts', 'Martial Arts'), ('adventure', 'Adventure'),
               ('fantasy', 'Fantasy'), ('animat', 'Animation'), ('comedy', 'Comedy'), ('crime', 'Crime'), ('heist', 'Crime'), ('drama', 'Drama'),
               ('children', 'Family'), ('family', 'Family'), ('musical', 'Music'), ('mystery', 'Mystery'), ('monster', 'Monster'), ('kaiju', 'Monster'),
               ('romanc', 'Romance'), ('romantic', 'Romance'), ('war film', 'War')]
GENRE_ORDER = ['Animation', 'Superhero', 'Action', 'Adventure', 'Horror', 'Sci-Fi', 'Fantasy', 'Comedy', 'Family', 'Thriller', 'Spy', 'Crime',
               'Mystery', 'Monster', 'Martial Arts', 'Drama', 'Music', 'Romance', 'War']


def film_facts(tt):
    """First release day, TMDB id (for the Letterboxd link) and genres from Wikidata, for an IMDb id."""
    # Best-ranked release dates (as wdt: gives them), day-exact only: a year-only value comes back as 1 January
    # (19 Dec 2026: Shrek and nine more showed "Released 1 Jan"). With none, the film keeps just its year.
    q = ('SELECT (GROUP_CONCAT(DISTINCT STR(?d); separator="|") AS ?released) (SAMPLE(?t) AS ?tmdb) (GROUP_CONCAT(DISTINCT ?gl; separator="|") AS ?genres) WHERE { ?item wdt:P345 "%s" . '
         'OPTIONAL { ?item p:P577 ?st . ?st a wikibase:BestRank ; psv:P577 ?tv . ?tv wikibase:timeValue ?d ; wikibase:timePrecision ?pr . FILTER(?pr >= 11) } '
         'OPTIONAL { ?item wdt:P4947 ?t } OPTIONAL { ?item wdt:P136 ?g . ?g rdfs:label ?gl . FILTER(LANG(?gl) = "en") } }' % tt)
    raw = http('https://query.wikidata.org/sparql', urllib.parse.urlencode({'query': q, 'format': 'json'}).encode(),
               {'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/sparql-results+json'})
    rows = json.loads(raw)['results']['bindings'] if raw else []
    b, out = (rows[0] if rows else {}), {}
    days = sorted({x[:10] for x in (b.get('released') or {}).get('value', '').split('|') if x})
    # A day-exact 1 January next to another day in the same year is a year typed as a day (Ne Zha 2: 2025-01-01 beside 2025-01-29).
    if len(days) > 1 and days[0].endswith('-01-01') and any(d[:4] == days[0][:4] for d in days[1:]):
        days = days[1:]
    if days:
        out['released'] = days[0]
    if (b.get('tmdb') or {}).get('value', '').isdigit():
        out['tmdb'] = int(b['tmdb']['value'])
    labels = [l for l in (b.get('genres') or {}).get('value', '').lower().split('|') if l]
    g = {name for word, name in GENRE_RULES for l in labels if word in l}
    if g:
        out['genres'] = [x for x in GENRE_ORDER if x in g][:4]
    return out


def film_info(old, new):
    """Keep what the admin page saved for a film, and add what IMDb and Wikidata know."""
    out = dict(old or {})
    out.update({k: v for k, v in (new or {}).items() if v})
    if out.get('src') == 'imdb' and re.fullmatch(r'tt\d+', str(out.get('id') or '')) and not out.get('released'):
        try:
            out.update(film_facts(out['id']))
        except Exception as e:  # Wikidata busy: the film keeps its year
            print(f'  Wikidata failed for {out["id"]}: {e}')
    return out


def ci_find(it):
    """A new title with no poster: AniList (anime), then TVmaze, then IMDb; films go straight to IMDb.
    Only exact names count, because nobody checks these matches by hand."""
    title, kind, info = it['title'], it['kind'], it.get('info') or {}
    if kind == 'film':
        return film_find(it)
    if kind in ('anime', 'movie') and info.get('src') == 'mal' and info.get('mal'):
        m = anilist_by_mal(info['mal'])  # imported from MyAnimeList: its id is exact
        if m:
            return anime_info(m)
    if kind in ('anime', 'movie'):
        want = ('MOVIE',) if kind == 'movie' else ('TV', 'TV_SHORT', 'ONA')
        for m in anilist_search(title, {}):
            names = [m['title'].get('english'), m['title'].get('romaji')] + (m.get('synonyms') or [])
            if m.get('format') in want and norm(title) in {norm(n) for n in names if n}:
                return anime_info(m)
    if kind != 'movie':
        raw = http('https://api.tvmaze.com/search/shows?q=' + urllib.parse.quote(title))
        for r in (json.loads(raw) if raw else []):
            if norm(r['show']['name']) == norm(title) and r['show'].get('image'):
                return tvmaze(None, None, r['show']['id'])
    return imdb_lookup(title, kind)


def ci_run():
    """Give every title saved from the admin page a poster: the image the page could not download
    (posterUrl), or one found by name. Titles marked noPoster, or already tried, are left alone."""
    import datetime
    data = json.load(open(LIST, encoding='utf-8'))
    changed = 0
    for it in data['items']:
        if it.get('poster') and not it.get('posterUrl'):
            continue
        if it.get('noPoster') or (it.get('posterTried') and not it.get('posterUrl')):
            continue
        tries = []
        if it.get('posterUrl'):
            tries.append((it.get('info'), it['posterUrl']))
        try:
            tries.append(ci_find(it))
        except Exception as e:  # a search site is down: try again on the next save
            print(f'search failed for {it["title"]}: {e}')
        done = False
        for info, img in tries:
            if not img:
                continue
            try:
                it['poster'] = save_poster(img, it['id'])
                if it['kind'] == 'film':
                    it['info'] = film_info(it.get('info'), info)
                elif info:
                    it['info'] = info
                done = True
                break
            except Exception as e:
                print(f'download failed for {it["title"]}: {e}')
        it.pop('posterUrl', None)
        if done:
            it.pop('posterTried', None)
            print(f'poster added: {it["title"]}')
        else:
            it['posterTried'] = datetime.date.today().isoformat()
            print(f'no poster found: {it["title"]} (shows its first letter; pick one in the admin page)')
        changed += 1
    changed += refresh_upcoming(data, datetime.date.today().isoformat())
    if changed:
        with open(LIST, 'w', encoding='utf-8', newline='\n') as fh:
            json.dump(data, fh, ensure_ascii=False, indent=1)
            fh.write('\n')
    print(f'{changed} titles updated')


def refresh_upcoming(data, today):
    """A film not out yet stays off the site until its release day (upcoming() in assets/shared.js), then shows up by
    itself. Studios move those days, so ask Wikidata again every day (the schedule in .github/workflows/posters.yml)."""
    n = 0
    for it in data['items']:
        info = it.get('info') or {}
        if it['kind'] != 'film' or str(info.get('released') or '') <= today or not re.fullmatch(r'tt\d+', str(info.get('id') or '')):
            continue
        try:
            new = film_facts(info['id']).get('released')
        except Exception as e:  # Wikidata busy: tomorrow's run tries again
            print(f'date check failed for {it["title"]}: {e}')
            continue
        if new and new != info['released']:
            print(f'release day of {it["title"]} moved: {info["released"]} -> {new}')
            info['released'] = new
            n += 1
    return n


if __name__ == '__main__':
    main()
