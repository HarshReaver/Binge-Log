# Binge Log

Harsh Verma's watch list at **[binge.harver.in](https://binge.harver.in)**: the anime series he has watched (most with dates since 2021), anime movies, web series, and what he plans to watch next. Visitors can search, sort, filter by genre, switch between a list and a poster wall, open any title for details, share a link to it, let the site pick something from the to-watch list, and suggest a title.

Plain HTML, CSS and JavaScript on GitHub Pages. No framework, no build step.

## Adding titles

Open [binge.harver.in/admin/](https://binge.harver.in/admin/) and connect once per device with a fine-grained GitHub token:

1. github.com, Settings, Developer settings, Personal access tokens, Fine-grained tokens, Generate new token.
2. Name it "Binge Log admin", pick the longest expiry, and under Repository access choose Only select repositories, then this repository.
3. Under Repository permissions set Contents to Read and write. Nothing else.
4. Paste it on the admin page. It stays in that browser and is sent only to api.github.com.

The admin page then adds, edits, marks as watched and deletes titles. It finds the poster on AniList (anime) or TVmaze (TV and web), makes two WebP sizes in the browser, and commits them with `data/list.json` in one commit. Pages shows the change about a minute later. Without a token that can write here, nobody can change anything.

## Files

| Path | What it is |
| --- | --- |
| `index.html`, `assets/app.js` | The list. `assets/shared.js` holds date formatting and labels used by both pages. |
| `admin/`, `assets/admin.js` | The admin page (not linked from the site, `noindex`). |
| `data/list.json` | Every title: `title`, `kind` (anime, movie, web), `status` (watched, watching, next), `from` and `to` dates (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`), `note`, `group` for web series, `mark` for titles Harsh coloured green in his original list, `poster` file name, and `info` (AniList or TVmaze id, year, format, episodes, genres). |
| `posters/`, `posters/t/` | Posters, 320 x 480 and 96 x 144 WebP. |
| `tools/fetch_posters.py` | Bulk poster finder for titles without one; `tools/poster_overrides.json` pins the right match. With `--ci` it is what GitHub runs after each save. |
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

Posters and details: [AniList](https://anilist.co) and [TVmaze](https://www.tvmaze.com) (TVmaze data is CC BY-SA). Titles and posters belong to their owners. Not affiliated with any studio, publisher or streaming service.
