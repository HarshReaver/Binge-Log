# Binge Log

Harsh Verma's watch list at **[binge.harver.in](https://binge.harver.in)**: the movies he has seen, on the Movies tab that opens the site (grouped Hollywood, Animated, Indian, Marvel, DC and Asian, as franchises plus a Standalone shelf for single movies in Hollywood, Animated, Indian and Asian; every movie sits in exactly one of them), TV and web series (the Series tab), the anime series he has watched (most with dates since 2021), anime movies, and what he plans to watch next. Visitors can search, sort, filter by genre, switch between a list and a poster wall (where a franchise is a tile of its own posters that opens), open any title for details, share a link to it, let the site pick something from the to-watch list, export everything, a tab, or franchises and single titles ticked from a list for Letterboxd, MyAnimeList, Simkl or a spreadsheet, and suggest a title.

Plain HTML, CSS and JavaScript on GitHub Pages. No framework, no build step.

## Adding titles

Open [binge.harver.in/admin/](https://binge.harver.in/admin/) and connect once per device with a fine-grained GitHub token:

1. github.com, Settings, Developer settings, Personal access tokens, Fine-grained tokens, Generate new token.
2. Name it "Binge Log admin", pick the longest expiry, and under Repository access choose Only select repositories, then this repository.
3. Under Repository permissions set Contents to Read and write. Nothing else.
4. Paste it on the admin page. It stays in that browser and is sent only to api.github.com.

The admin page then adds, edits, marks as watched and deletes titles. It finds the poster on AniList (anime), TVmaze (TV and web) or Wikipedia (movies, with the release day from the article's infobox, and the IMDb id and genres from Wikidata), makes two WebP sizes in the browser, and commits them with `data/list.json` in one commit. Pages shows the change about a minute later. Without a token that can write here, nobody can change anything. It reads the list itself from raw.githubusercontent.com at the latest commit, without the token: from Harsh's connection the API took 9 to 10 seconds to send it, the file server under half a second (20 Dec 2026).

The same page's Movies part (named Franchises until 20 Dec 2026) edits franchises (name, group, sections, subsections, any titles from any tab; the site shows each list in release order; or a link card to another site). A movie needs a franchise, since the site shows movies only inside one; the title form lists the Standalone shelves first, then each group once with its franchises under it. It also imports lists from a Binge Log JSON file, MyAnimeList, AniList, Letterboxd, IMDb or any CSV. Imports are read in the browser and shown as a ticked list; nothing is saved until Add.

## Files

| Path | What it is |
| --- | --- |
| `index.html`, `assets/app.js` | The list. `assets/shared.js` holds date formatting, labels and the generated title-card poster used by both pages. |
| `assets/exporters.js`, `assets/importers.js` | Export files made in the visitor's browser, and the admin page's readers for other sites' exports. |
| `admin/`, `assets/admin.js` | The admin page (not linked from the site, `noindex`). |
| `data/list.json` | Every title: `title`, `kind` (anime, movie for anime films, film, web), `status` (watched, ongoing, watching, next), `from` and `to` dates (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`), `note`, `group` for series, `series` for an anime movie (two or more of one series share a section in Anime movies; titles and sections run by `info.released`, AniList's release day, except that Doraemon and Shinchan keep list order, his Indian order; or A to Z), `mark` for titles Harsh coloured green in his original list, `poster` file name, `posterFrom` when the poster came from somewhere other than the details, and `info` (AniList, TVmaze, IMDb or MyAnimeList id, year (with `yearFrom` naming its source when the details' own source had none), release date (with `releasedFrom` naming its source when it was corrected by hand from Wikipedia), TMDB id, format, episodes, genres). A film whose `info.released` is still ahead stays off the site until that day. Then `franchises`: each has an `id`, a `name`, a `group` (indian, marvel, dc, animated, asian, hollywood) and `sections` (a `name`, `items` as title ids, optional `sections` inside), or a `link` and `note` instead of sections. |
| `posters/`, `posters/t/` | Posters, 320 x 480 and 96 x 144 WebP. |
| `tools/fetch_posters.py` | Bulk poster finder for titles without one; `tools/poster_overrides.json` pins the right match. Movies get the IMDb poster, the release day from their Wikipedia article (from Wikidata when it has none), and the TMDB id and genres from Wikidata. With `--ci` it is what GitHub runs after each save; it has no schedule. |
| `.github/workflows/posters.yml` | After every change to the list: posters for new titles (the one the admin page could not download, or one found by exact name on AniList, TVmaze, then IMDb), committed by github-actions. |
| `tools/mock_github.py` | A local stand-in for the GitHub API, to test the admin page without touching this repository. |
| `DESIGN.md` | Design direction and the reason for each decision. |

## Run it locally

```
python -m http.server 8770 --directory .
```

Test the admin page against the mock instead of GitHub (it writes to a scratch copy of the site):

```
python tools/mock_github.py --root <copy of the site> --port 8771
python -m http.server 8772 --directory <copy of the site>
```

Then open `http://localhost:8772/admin/?api=http://127.0.0.1:8771` and connect with the token `test-token`. The `?api=` switch works on localhost only.

## Credits

Posters and details: [AniList](https://anilist.co), [TVmaze](https://www.tvmaze.com) (TVmaze data is CC BY-SA), [IMDb](https://www.imdb.com), [Wikidata](https://www.wikidata.org) (CC0) and Wikipedia; some posters from [TMDB](https://www.themoviedb.org) and [TheTVDB](https://www.thetvdb.com). Titles and posters belong to their owners. Not affiliated with any studio, publisher or streaming service.
