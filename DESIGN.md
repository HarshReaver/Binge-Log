# Binge Log: design direction

Site: binge.harver.in. Harsh's watch list: anime series (dated since 2021), anime movies, web series, and a to-watch queue. Imported from his Word doc "original anime watchlist" on 1 Dec 2026; he adds titles from the admin page (`/admin/`).

## Design Read
Reading this as: a personal media log that friends open on their phones to see what Harsh has watched and to suggest something, in a native media-library style with real posters, dial ENERGY 2 / RHYTHM 2 / MOTION 2.

## Owner direction (Harsh, 1 Dec 2026)
- From the three looks in `Documents\About Harsh\Experiment Options\Watchlist_Look`, he picked A (Diary) "but a better list", with posters, and "interactive with lots of things". No chart (B rejected), no A to Z index (C).
- Name: Binge Log, at binge.harver.in.
- A series sits in the year he started it (Steins;Gate 0 counts in 2022, though he finished it in January 2023).
- Standing preferences: dark by default with a light switch, a font real apps use, colour where it helps, nothing that looks AI-made, long lists open and close, plain helpful copy for things made for other people.
- Adding titles: a private admin page that saves to the repo through the GitHub API, with a token kept only in his browser.

## Dials
- ENERGY 2: the posters bring the colour and the energy; the interface around them stays quiet so the artwork leads.
- RHYTHM 2: every tab uses the same row, but each tab is shaped by its content: Anime series is a dated diary by year, Web series is grouped by origin, To watch adds the random pick.
- MOTION 2: posters fade in as they load, rows and poster cards react to the pointer, dialogs rise in, and "Pick one for me" shuffles through posters for about a second before it settles. Reduced motion turns all of it off.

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
- Detail dialog: the large poster, his dates and how many days they cover, his note, format, episodes, year and genres from AniList or TVmaze, links out, Previous and Next to walk the list, and Copy link to share a title.
- Sticky tabs (his request, 3 Dec 2026): the section tabs stay at the top while the list scrolls, like the top bar on Marvel Timelines; picking a tab far down the page opens that list at its start.
- Search covers every tab at once and "/" jumps to it. Sort and genre filter work inside a tab.
- One bright moment: "Pick one for me" on To watch.
- Feedback: the "Help improve Binge Log" strip with Suggest a title first, because friends recommending anime is the most likely message.
- Surfaces: flat, 1 px lines between rows, no shadows (Harsh reads offset shadows as vibe-coded); the only depth is the dim behind an open dialog.
- Radius: 8 px on posters, inputs and dialogs, 6 px on rows and buttons. No pills.
- Icons: only the theme switch and the List / Posters switch, drawn as inline SVG next to text labels. No icon library.
- Social links (Harsh, 2 Dec 2026: every site of his carries them, as Marvel Timelines does): a row of round 44 px icon links in the footer for the GitHub source, LinkedIn, Instagram and email. The email address is assembled in app.js and page.js.
- Missing poster: a tile with the title's first letter in the row's place, so rows never jump.
- States: loading line, error with Try again, empty search, empty To watch, image errors fall back to the letter tile.
- Copy: plain, no persona. No em dashes, no hype words. Every count is computed from the list.

## Hard rules from Harsh's list
No purple gradient, no gradient text, no glow, no blobs, no emoji in navigation (the doc's emoji group headings were dropped), no label above the headline, no hype words, no stat banners, no tiny all-caps labels, no icon boxes, no bouncing, no fake reviews, no offset shadows, no themed gimmicks, no harver.in caption motif, not Inter.
