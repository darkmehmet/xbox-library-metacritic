# Changelog

## 3.5.0
- **Simplified Chinese** joins English and Turkish, with a [Chinese installation and usage guide](README.zh-CN.md). Xbox titles and covers follow the selected language when available. Search by the original title or a cached translation.
- Metacritic genres, filters and CSV exports follow the interface language. Changing languages keeps your scores, notes and playtime.
- Closing game details returns keyboard focus to the original entry, or to the current view if the entry was replaced.
- **Installation:** download `xbox-library-metacritic-3.5.0.zip` from the release, extract it and load the folder containing `manifest.json`. For a source checkout, load `src/`. Back up your library before changing the installation path, since Chrome may assign a new extension ID.

## 3.4.0
- **What should I play?** no longer depends on the open tab. It suggests from **all your unplayed games** by default, or only from **your play-later list** with the new switch at the top. Games on the play-later list come up a bit more often. Before, opening it on the Play later tab (which the app remembers) meant it only ever suggested games from that list.
- Possibly wrong Metacritic matches (≈) come up less often in suggestions and the game of the day, show a warning in the picker, and are left out of the "Your next game" lists on the Stats page.
- **Unhide all** brings hidden games back at once instead of waiting for the next "Refresh from Xbox".
- Series names are cleaner: "Call of Duty" instead of "Call of", "Resident Evil" instead of "resident evil".
- Bars on the Stats page (hours, devices) now line up.
- Stat cards stay in one row on mid-sized windows instead of wrapping to 3 + 2.
- English text no longer says "1 games", and a fun fact on the home screen no longer starts with an unclear "In that time".

## 3.3.2
- The app and the extension are now simply called **Xbox Library** (Turkish: **Xbox Kütüphanem**) in the window title, the toolbar and `chrome://extensions`.

## 3.3.1
- Fix: the backlog calculator cut off the finish date ("September 20…"). It now shows a short date such as "Sep 2039" and never truncates.

## 3.3.0
- Fix: Metacritic sends a user score of 0 until a game has enough ratings, so 0 now shows as **tbd** instead of 0.0. Existing data is cleaned on start.
- Fix: placeholder release years from Metacritic (e.g. 2097, or next year for undated games) are ignored, and the real release date is used instead.
- Possibly wrong matches (≈) no longer win year- or length-based awards.
- Games without a cover get **coloured placeholders** with their initials.
- New screenshots, a social preview image and a rewritten README.

## 3.2.0
- **New icon**: a neon controller with a bar chart and a glowing star on a dark squircle, plus a dedicated 16 px version.
- Fix: games nobody has rated showed a user score or Metascore of **0** (for example Clue and Asphalt Legends), which skewed charts, awards and averages. They now count as "no score", and existing data is cleaned on start.
- **Suspicious match hint**: when a modern store game is matched to a very old Metacritic page (e.g. "Call of Duty®" → the 2003 original), the list and the details panel suggest fixing the match.
- Game of the day falls back to **"Worth a replay"** when you've played every well-rated game.
- Details panel: the played button shows the current state ("✓ Played"), and the rating row no longer overflows.
- Stats: achievement % is no longer named as the "best predictor" of playtime (it's a result of it), and the layout fills gaps when a section is skipped.

## 3.1.0
- **New logo**: a game controller holding a bar chart and a score star (toolbar icon, window icon and Windows shortcut icon).
- **Home strip** above the list:
  - a greeting that depends on the time of day;
  - **Game of the day**, a new pick every day, with the reason it was picked;
  - a **monthly goal** with a progress ring and confetti when you hit it;
  - **Did you know?** fun facts;
  - **On this day**, showing games you bought on this date in earlier years.
  - It can be collapsed.
- "What should I play?" spins like a **slot machine** before revealing the pick.
- Confetti and a toast when you mark a game as played.
- Keyboard shortcuts: **R** for what to play, **S** for stats, **/** for search.

## 3.0.0
- **English / Turkish** interface with a language switch (English by default).
- **Game details panel**: scores, your playtime against HowLongToBeat, achievements, dates, similar games, your own 1–10 rating and a private note.
- Stats: new **"Your ratings vs the crowd"** section and a "Your number one" award; every game name opens its details.
- **Genre filter**, sort by your rating and by purchase date, and a "Clear filters" button.
- "What should I play?" **moods**: short, long adventure, hidden gem, classic.
- **Backup / restore** to JSON (the Xbox token is never included).
- "Remove" became **Hide**: hidden games stay out of Xbox refreshes, with undo and "show all again".
- Fix: Metacritic genres and release dates are now saved (existing entries are refreshed once).
- Fix: closing the Xbox tab during sign-in no longer leaves the app waiting for four minutes.
- CSV export follows the language (English: comma and decimal point).
- Unit tests for `lib.js`, an English README, MIT license.

## 2.5.0
- The Stats tab: player type, report card, fun facts, funnel, backlog calculator, players vs critics, awards, correlations and more.
- Achievement counts and Gamerscore are read from Xbox.

## 2.4.0
- User score filter (6+ / 7+ / 8+ / 9+).

## 2.3.0
- Opens in its own window that remembers its size; Windows desktop shortcut script.

## 2.2.0
- Minimum length filter (main + extras: 10+ … 100+ hours).

## Earlier
- Reads the library straight from the xbox.com session (no third-party service), includes games you own but never launched, HowLongToBeat lengths with a rate-limited queue, release years, your Xbox playtime, played / not played marks, a play-later list, grid view, "What should I play?" and caching.
