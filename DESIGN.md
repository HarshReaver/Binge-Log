# Binge Log: design direction

Site: binge.harver.in. Harsh's watch list: anime series (dated since 2021), anime movies, movies, web series, his own franchise shelves, and a to-watch queue. Imported from his Word doc "original anime watchlist" on 1 Dec 2026; Movies, Franchises, export and import added 19 Dec 2026. He adds titles from the admin page (`/admin/`).

## Design Read
Reading this as: a personal media log that friends open on their phones to see what Harsh has watched and to suggest something, in a native media-library style with real posters, dial ENERGY 2 / RHYTHM 2 / MOTION 2.

## Owner direction (Harsh, 1 Dec 2026)
- From the three looks in `Documents\About Harsh\Experiment Options\Watchlist_Look`, he picked A (Diary) "but a better list", with posters, and "interactive with lots of things". No chart (B rejected), no A to Z index (C).
- Name: Binge Log, at binge.harver.in.
- A series sits in the year he started it (Steins;Gate 0 counts in 2022, though he finished it in January 2023).
- Standing preferences: dark by default with a light switch, a font real apps use, colour where it helps, nothing that looks AI-made, long lists open and close, plain helpful copy for things made for other people.
- Adding titles: a private admin page that saves to the repo through the GitHub API, with a token kept only in his browser.

## Owner direction (Harsh, 18 and 19 Dec 2026)
- Still one person's site: no accounts, no AI chatbot, no uploads from strangers, no backend.
- Franchises are the feature to get right, and they are shelves, not courses: "this is not a website where you have to finish chapters in a course". No progress counts or bars; they look and work like the year lists.
- Franchises are free-form: he makes his own and puts titles "wherever and however" he wants. Nothing is a ready-made list to pick from and complete.
- 19 Dec, later: no Movies tab. Movies live only inside franchises; he does not log standalone films ("i watch movies almost every day"). Franchises sit in groups like the Web series page ("there should be a criteria"), A to Z inside each.
- Marvel is franchises here too (MCU, X-Men, Spider-Man, 2000s Marvel). marvel.harver.in keeps its own job, the timelines: "the purpose is different totally". The Marvel link card is gone.
- Same evening, after the push: franchises hold movies only, and a series stays on Web series ("the franchise shouldn't include web series that are already there in web series section. it becomes redundant"). Hollywood and Animated come first on Franchises and on Web series. The Franchises tab and each group show their movie totals ("total movies written beside franchises"). No films added before release and no daily job: he adds a film himself once it is out ("i will add it myself when it comes").
- Then: Spider-Man has flat sections (Raimi trilogy, The Amazing Spider-Man, Tom Holland (MCU), Venom, Spider-Verse trilogy), and Tom Holland's films sit there, not in the MCU ("there are already many subsections in there").
- Then: Animated has a Standalone shelf for single animated films ("add standalone section in animated"), in sections by studio (Disney, Pixar, DreamWorks, Other studios, Indian), release order inside. In list view a Standalone shelf sits side by side in columns ("put them side by side to not make the list too long"); the poster view already does. A Standalone shelf leads its group, above the franchises ("put the standalone section on top").
- Then: a franchise is one list in release order, with no sections inside ("dont put phases in mcu, because there are already too many", "having section under subsection makes it only bigger", "not having section in conjuring universe, since there are few and all part of one"). The Standalone shelf is one list too. Spider-Man kept its five continuity sections for one push, then went flat too ("i still see section in subsection in spider man section. put all of them under one flag"), with Morbius and Kraven the Hunter added. No franchise has sections now.
- Then: Hollywood has a Standalone shelf too, for single movies, starting with Nolan's six. He picked it over a Christopher Nolan shelf, so a director never needs a shelf of his own.
- Then (20 Dec 2026): the Franchises tab is called Movies, and Indian and Asian get Standalone shelves too, so every group but Marvel and DC has one ("I was thinking of just renaming main section from franchises to movies, and having hollywood animated indian and asian with standalone movies under each group name"). The shelves keep the name Standalone.
- Same day: a South Indian film he knows by its Hindi dub carries that name (Udaan, Jigar Kaleja, The Real Tevar; "I want the south indian movies in hindi dubbed names or I won't recognize them"), and a film's details name the title IMDb lists it under when it differs, as a series' details already did. A difference in punctuation alone is not shown, for series either (One-Punch Man, Your Name.).
- Same night ("Fix the credit"): a release day corrected by hand from Wikipedia, where Wikidata had it wrong, carries `releasedFrom: "wikipedia"`, and the details credit that day to Wikipedia; genres stay credited to Wikidata.
- Same night: Web series gets a Cartoons group after Animated ("i don't want animated and cartoons in one"): Ben 10 and the Marvel TV cartoons (Ultimate Spider-Man, Avengers Assemble, Hulk and the Agents of S.M.A.S.H., Iron Man: Armored Adventures). Animated keeps Arcane, Invincible, What If...?, Marvel Zombies, I Am Groot and Monsters at Work, by his call. The admin page builds its group list from GROUPS, so the two cannot drift.
- Same night: "order by year then by group", which he explained as release order with a series kept together ("ben 10, alien force, ultimate alien, then omniverse in order"): each Web series group runs oldest first, and a title that starts with another title of the group plus a colon, dash or space follows it. A Kids' TV group after Cartoons holds the live-action childhood shows (his pick). A year TVmaze lacks comes from Wikipedia and is credited (`yearFrom`). Anime movies of one series sit together in release order (Pokémon, Naruto, MHA, Hunter x Hunter, Evangelion, Demon Slayer); the Doraemon and Shin-chan films use Hungama's names in Indian release order. Baki and Baki Hanma are two entries ("count baki and baki as separate").
- Same night: "should we create sections in anime movies like pokemon, doraemon, naruto, and other movies", then "Build them". Anime movies opens By series: a series with two or more movies in the tab gets a section, the two-film rule a franchise needs for a shelf on Movies (kept when he asked whether shelves should need three, since a second Dune or Pushpa film is not standalone). The rest share Other movies on top, oldest first. A section keeps list order, so Doraemon and Shinchan stay in Indian release order; sections follow by their first movie's year. The series is a field (`series`, set in admin), since titles cannot carry it: Road to Ninja, The Last, Boruto, The End of Evangelion.
- Then: the page behind the list takes on the title you point at ("make the page of each section interactive. like there should be something in the background"); he picked poster art over a colour-only wash. On phones posters are smaller, four to a row on most phones ("the movies poster should be smaller for phones, so that few posters doesn't fill the entire page").
- Export is public and doubles as "copy Harsh's list". Import is admin only and runs in his browser.
- Nothing he has not confirmed goes on the site as watched.

## Dials
- ENERGY 2: the posters bring the colour and the energy; the interface around them stays quiet so the artwork leads.
- RHYTHM 2: every tab uses the same row, but each tab is shaped by its content: Anime series is a dated diary by year, Web series is grouped by origin, Franchises are grouped the same way, each one list in release order, To watch adds the random pick.
- MOTION 2: posters fade in as they load, rows and poster cards react to the pointer, dialogs rise in, and "Pick one for me" shuffles through posters for about a second before it settles. Behind the page, the poster of the title under the pointer (on phones, the one crossing the middle of the screen) shows blurred and dimmed and crossfades over 0.8 s; each section starts from its first title. Reduced motion turns all of it off, and the backdrop then stays on each section's first title.

## Decisions, one line each
- Typeface: the system UI stack (Segoe UI, San Francisco, Roboto): what native apps use, no download, clear at small sizes. Dates use tabular figures so they line up.
- Neutrals: near-black #131313 in dark, warm off-white #faf9f7 in light. Posters are the colour; neutrals stay out of their way.
- Accent: amber (#f2a33a dark, #9c5700 light) on the year numbers, the selected tab, focus rings and the one main button. Amber reads like a highlighter on a diary page and does not fight the blues and reds most posters use.
- Green dot: Harsh's own green from the doc (#00B050 there), only on the titles he coloured, with a key in that section.
- Identity motif: the date stub (day over month) at the start of every dated row. It is what makes the list a diary.
- Layout: one centred column (max 920 px), because a list reads best at one line length; tabs follow the doc's own sections.
- Rows: poster thumbnail, date stub, title with his note and genres, dates and how long it took on the right. On phones the dates move under the title.
- List or Posters: a switch, because posters are how people scan media apps; Posters is the default (his pick, 3 Dec 2026), and the choice is remembered on that device.
- Years open and close (his rule for long lists): the newest year starts open, Open all and Close all sit above.
- Ongoing (Harsh, 2 Dec 2026): a status of its own for series he has caught up on while more seasons or films are coming. They keep their place in the year lists with an amber "Ongoing" label (the same treatment as "Watching now"), and the Ongoing tab collects them, last watched first, so he never has to track release news himself.
- Detail dialog: the large poster, his dates and how many days they cover, his note, format, episodes, year and genres from AniList or TVmaze (for movies, the release day and genres from Wikidata, or the day from Wikipedia where it was corrected by hand, with IMDb and Letterboxd links), the franchises it sits in, links out, Previous and Next to walk the list, and Copy link to share a title. The source line names where the poster came from and where the details came from when they differ (`posterFrom`).
- Sticky tabs (his request, 3 Dec 2026): the section tabs stay at the top while the list scrolls, like the top bar on Marvel Timelines; picking a tab far down the page opens that list at its start.
- Search covers every tab at once and "/" jumps to it. Sort and genre filter work inside a tab.
- One bright moment: "Pick one for me" on To watch.
- Feedback: the "Help improve Binge Log" strip with Suggest a title first, because friends recommending anime is the most likely message.
- Surfaces: flat, 1 px lines between rows, no shadows (Harsh reads offset shadows as vibe-coded); the only depth is the dim behind an open dialog.
- Radius: 8 px on posters, inputs and dialogs, 6 px on rows and buttons. No pills.
- Icons: only the theme switch and the List / Posters switch, drawn as inline SVG next to text labels. No icon library.
- Social links (Harsh, 2 Dec 2026: every site of his carries them, as Marvel Timelines does): a row of round 44 px icon links in the footer for the GitHub source, LinkedIn, Instagram and email. The email address is assembled in app.js and page.js.
- Movies (kind `film`: live-action and non-anime animated films): no tab of their own since 19 Dec 2026; they show inside franchises and in search. Anime films stay in Anime movies. The admin page saves a new movie only with a franchise.
- Movies (the Franchises tab until 20 Dec 2026): groups as on Web series (Hollywood, Animated, Indian, Marvel, DC, Asian; empty ones hidden), the first open. Inside a group, one row per franchise, A to Z, that opens and closes like a year, with Posters and List. Inside that, one list in release order, with no sections (a franchise given more than one in admin would show each name as an h4). Watch order is his order; Release order sorts by date. The row says only how many movies it holds; a group heading gives its franchises and movies; the tab count is the movies.
- A title is stored once and a franchise points at its id. A movie sits in exactly one franchise and one section ("i don't want any movie to be repeated anywhere at all"); picking another place in the admin page moves it.
- A link franchise (a row that opens another site) still works, inside its group; none is in use.
- A To-watch title inside a franchise says "To watch" in both views, so a shelf never passes an unwatched title off as watched.
- Missing poster: a generated title card (his pick P1, 19 Dec 2026): the title in white on a colour taken from the title, kind and year above it, an amber rule at the foot. A poster file that fails to load falls back to the same card, so rows never jump.
- Export (public, 19 Dec 2026): everything, a tab, or franchises and single titles ticked from a list grouped like the tab (a franchise half-ticks when some of its titles are), as Letterboxd CSV (movies), MyAnimeList XML (anime; MyAnimeList, AniList, Kitsu and Simkl read it), Simkl CSV, a spreadsheet CSV or Binge Log JSON. Made in the visitor's browser; nothing is sent. A format that takes only watched titles leaves the rest out and says how many; if the chosen format holds nothing for that choice, it switches to one that does.
- Import (admin only, 19 Dec 2026): Binge Log JSON, MyAnimeList XML (the .xml.gz as downloaded), AniList by user name, Letterboxd ZIP or CSV, IMDb CSV, or any CSV with a title column. Read in the browser, shown as a ticked list with a status per row and Set all, titles already on the list shown apart, then one commit. Dropped titles are left out (there is no dropped list). IMDb's rating date is not used as a watch date: the day he rated a film is not the day he watched it.
- Adding a movie: suggestions from Wikipedia's film pages; the IMDb id, TMDB id, release date and genres come from Wikidata, best-ranked values only, so withdrawn release dates are skipped, and day-exact dates only: a year-only value had become "1 January" (Shrek and nine more, fixed 19 Dec 2026). GitHub fetches the IMDb poster after the save.
- States: loading line, error with Try again, empty search, empty To watch, image errors fall back to the letter tile.
- Copy: plain, no persona. No em dashes, no hype words. Every count is computed from the list.

## Hard rules from Harsh's list
No purple gradient, no gradient text, no glow, no blobs, no emoji in navigation (the doc's emoji group headings were dropped), no label above the headline, no hype words, no stat banners, no tiny all-caps labels, no icon boxes, no bouncing, no fake reviews, no offset shadows, no themed gimmicks, no harver.in caption motif, not Inter. No progress counts, bars or "x of y watched" on franchises.

## Formats, checked 19 Dec 2026
- Letterboxd import CSV: https://letterboxd.com/about/importing-data/ ; its export ZIP (watched, diary, watchlist): https://docs.movary.org/features/letterboxd
- Simkl import CSV: https://docs.simkl.org/how-to-use-simkl/advanced-usage/import-export-data/importing-to-simkl/other-import-method
- MyAnimeList XML: https://hackage-origin.haskell.org/package/myanimelist-export and https://help.myanimelist.net/hc/en-us/articles/14184467292825-Importing-your-anime-list-from-AniMixPlay
- IMDb CSV export: https://docs.simkl.org/how-to-use-simkl/advanced-usage/import-export-data/importing-to-simkl/faq-troubleshooting/how-to-export-imdb-watchlists-ratings-and-customs-lists and https://www.thecouchcritic.com/guides/imdb-import
- AniList: its public GraphQL API at https://graphql.anilist.co (MediaListCollection by user name).
