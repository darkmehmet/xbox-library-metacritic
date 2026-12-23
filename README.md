<p align="center"><img src="docs/logo.svg" width="112" alt="Xbox Library logo"></p>

<h1 align="center">Xbox Library</h1>

<p align="center">
  <b>Your whole Xbox library, with Metacritic user scores, HowLongToBeat lengths, your own playtime, and a stats page about the kind of player you are.</b><br>
  A Chrome extension that runs entirely in your browser. No server, no account, no API key.
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-2fd16b?logo=googlechrome&logoColor=white">
  <img alt="No build required" src="https://img.shields.io/badge/build-optional-2fd16b">
  <img alt="Languages" src="https://img.shields.io/badge/languages-EN%20%7C%20TR%20%7C%20简体中文-2fd16b">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2fd16b">
</p>

<p align="center">
  <a href="https://github.com/darkmehmet/xbox-library-metacritic/releases/latest"><img alt="Download the latest release" src="https://img.shields.io/badge/Download-Latest%20release-22b45a?style=for-the-badge&logo=googlechrome&logoColor=white" height="40"></a>
</p>

<p align="center"><sub><a href="#installation">How to install</a> · <a href="https://github.com/darkmehmet/xbox-library-metacritic/releases">Release notes</a></sub></p>

<p align="center"><b>English</b> · <a href="README.tr.md">Türkçe</a> · <a href="README.zh-CN.md">简体中文</a></p>

![Overview](docs/screenshots/overview.png)

<sub>Screenshots show a real library of 464 games. Cover art is replaced by coloured placeholders here; in the app you see the real Xbox covers.</sub>

## Why?

The Xbox app tells you what you own, but not which games are worth your evening. Some questions it can't answer:
- Which of the 300 games in my backlog are actually good?
- What can I finish in a weekend?
- Do I play what critics love, or what players love?
- How many years would it take me to clear my backlog?

This extension combines the Xbox data you already have (your library, playtime and achievements) with Metacritic and HowLongToBeat, and lets you answer all of that in a few clicks.

## Features

### 📚 Your library, scored and timed
- **Every game you own** on the Microsoft Store, even the ones you never launched.
- **Game Pass and free-to-play games** you've played. Demos, betas and add-ons are filtered out, and duplicate editions are merged.
- For each game:
  - **Metacritic user score**, number of ratings, Metascore, release year and genre;
  - **HowLongToBeat** main story, main + extras and completionist times;
  - **your Xbox playtime**, last session, achievement progress and Gamerscore.
- **Sort** by any of them, plus your own rating and purchase date.
- **Filter** by device, ownership, genre, score (6+ … 9+), number of ratings and length (10+ … 100+ hours, or at most N hours).
- Tabs for **Played**, **Not played** and a **Play later** list. You decide what counts as "played" (for example 2 hours or 1% of achievements), and manual marks always win.

![List view](docs/screenshots/list.png)

### 🔎 Game details
Click any game to open its details:
- its scores, with a bar comparing **your playtime with HowLongToBeat**;
- achievements, purchase and last-played dates;
- similar games in your library;
- your own **1–10 rating** and a private **note**.

<p align="center"><img src="docs/screenshots/details.png" width="85%" alt="Details panel"></p>

### 🏠 A home screen that nudges you to play
- A **game of the day** from your unplayed, well-rated games, with the reason it was picked ("It's been waiting in your library for 7 years").
- A **monthly goal** with a progress ring and confetti when you hit it.
- **Did you know?** facts about your library.
- **On this day**: games you bought on this date in earlier years.
- **What should I play?** spins like a slot machine and suggests a well-rated game from all your unplayed games, or only from your play-later list. Games on that list come up a bit more often. You can set the mood: something short, a long adventure, a hidden gem or a classic.

<p align="center"><img src="docs/screenshots/pick.png" width="85%" alt="What should I play?"></p>

### 📊 Stats: what kind of player are you?
A whole page of analysis built from your own data:

| | |
|---|---|
| **Player type and level.** 13 archetypes (*Hoarding Dragon*, *Completionist*, *Cult Hunter*, *Critic's Friend*…) | **Report card** with grades for taste, finishing, backlog discipline, variety and patience |
| ![Stats](docs/screenshots/stats.png) | ![Report card](docs/screenshots/stats-report-card.png) |
| **Players vs critics.** Every game on one chart, plus the titles where they disagree most | **Your ratings vs the crowd.** How generous or harsh you are, and where your taste differs |
| ![Players vs critics](docs/screenshots/stats-players-vs-critics.png) | ![Your ratings](docs/screenshots/stats-your-ratings.png) |
| **14 library awards.** *Life consumer*, *Guilty pleasure*, *Everyone loves it but you*, *Hidden gem*… | **Relationships.** Spearman correlations between score, length, release year, popularity and your playtime, explained in plain words |
| ![Awards](docs/screenshots/stats-awards.png) | ![Relationships](docs/screenshots/stats-relationships.png) |
| **Backlog calculator.** "At 2 h a day you'll finish in…" | **Your next game.** Done in a weekend, long winter projects, treasures on your shelf |
| ![Backlog calculator](docs/screenshots/stats-backlog.png) | ![Picks](docs/screenshots/stats-picks.png) |

The page also has:
- fun facts and a library funnel;
- score distribution, and played vs waiting games side by side;
- where your hours went, and you vs HowLongToBeat;
- achievements and Gamerscore;
- eras and shopping history (with the oldest unopened purchase, *the fossil*);
- the last 24 months, genres, purchases vs Game Pass, devices and series.

### ✨ And more
- **English, Turkish and Simplified Chinese**, switchable at any time. Xbox game titles and covers follow the selected language when available. Search by the original title or any cached translation.
- Opens in its own app-like window. On Windows, a script creates a desktop / Start menu shortcut.
- **Backup and restore** your marks, ratings and notes to a JSON file. Your Xbox token is never included.
- CSV export.
- Hide games you don't care about, with undo.
- Keyboard shortcuts: <kbd>/</kbd> search, <kbd>R</kbd> what to play, <kbd>S</kbd> stats, <kbd>Esc</kbd> close.

<p align="center"><img src="docs/screenshots/grid.png" width="85%" alt="Grid view"></p>

## Installation

The extension isn't on the Chrome Web Store, so you load it unpacked:

1. Open the **[latest release](https://github.com/darkmehmet/xbox-library-metacritic/releases/latest)**, download `xbox-library-metacritic-<version>.zip` under **Assets** (or **Source code (zip)** if there is no packaged ZIP) and extract it into a dedicated folder.
2. Open `chrome://extensions` in Chrome (Edge, Brave and other Chromium browsers work too) and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`. For a packaged ZIP, this is the extracted folder. For source code, look in `src/` or, for older releases, the repository root.
4. Click the extension's toolbar icon. The app opens in English. Choose **EN / TR / 中文** at the top or change the language in Settings. Your choice is saved.

**Updating:** keep the same installation folder and press ⟳ on the extension card in `chrome://extensions`. Changing the path of an unpacked extension can change its ID. If you previously loaded the repository root, use **⋯ → Download backup** before updating, load `src/`, then use **Restore from backup** and reconnect to Xbox. Keep the old extension until you have checked your data.

## Connecting your Xbox account

1. Press **Connect with Xbox**. A `play.xbox.com` tab opens.
2. Sign in with your Microsoft account if you aren't already.
3. The extension notices the session, closes the tab and loads your library. Scores and lengths then fill in in the background.

The first run takes a while for a big library. Metacritic is quick, but HowLongToBeat is queried about once a second to respect its rate limit. After that, everything comes from the local cache: scores refresh every 14 days and lengths every 30 days.

Don't want to connect an account? Use **Paste a list** and type game titles, one per line. Pasted titles stay as entered.

The first time you switch languages, Xbox titles and covers load in the background. If your session has expired, use **Refresh from Xbox** for games from your play history. Missing translations fall back to the original title or cover. Scores, playtime, notes and matches are shared across languages.

**Desktop shortcut (Windows):** in a source checkout, double-click `scripts/Create-Desktop-Shortcut.bat`. It looks for the Chrome profile using `src/` and creates an *Xbox Library* shortcut. If you loaded a different folder, enter the extension ID from `chrome://extensions` when prompted.

## How it works

| Data | Source |
|---|---|
| Games you've played, achievements, last played | `titlehub.xboxlive.com` (your Xbox Live session) |
| Playtime | `userstats.xboxlive.com` |
| Games you own, titles, covers | `collections.mp.microsoft.com`, `displaycatalog.mp.microsoft.com` |
| User score, Metascore, genres, release date | `backend.metacritic.com` |
| Lengths | `howlongtobeat.com` |

- `content.js` runs on `play.xbox.com` / `www.xbox.com`. It reads the Xbox Live token that the site already keeps in its own storage and saves it to the extension's local storage.
- `rules/headers.json` (declarativeNetRequest) sets the `Origin` / `Referer` headers these endpoints expect.
- Metacritic lookups run five at a time. HowLongToBeat requests go through one spaced-out queue that pauses automatically when the site says "too many requests".
- Title matching across the three services is fuzzy:
  - edition and platform suffixes are stripped;
  - sequel numbers must agree;
  - release years break ties;
  - uncertain matches are marked **≈**, and you can fix any match by pasting the right Metacritic URL.

### Privacy
- Everything (your library, scores, marks, ratings, notes and the Xbox token) stays in `chrome.storage.local` in your browser.
- Requests go only to the Microsoft, Metacritic and HowLongToBeat endpoints above. There are no analytics, no telemetry and no third-party servers.
- **⋯ → Reset all data** wipes everything.

### Permissions
| Permission | Why |
|---|---|
| `storage`, `unlimitedStorage` | Local cache for libraries with hundreds of games |
| `declarativeNetRequest` | The request headers mentioned above |
| Host permissions | Only the domains in the table above |
| Content script on `xbox.com` | To read your own session token after you sign in |

## FAQ

**Is it safe to use my Xbox session like this?**
The extension only reads your own data, with the same requests the Xbox website makes when you're signed in. The token never leaves your browser. Still, this is an unofficial tool: read the code (it's small and runs directly from source) and use it at your own risk.

**Why is a game matched to the wrong Metacritic page?**
Store titles are sometimes generic ("Call of Duty®") or carry edition names. Use **⋯ → Fix the Metacritic match** and paste the right URL. The fix is remembered.

**Why don't some games have playtime?**
Xbox doesn't record playtime for every title (especially older or PC ones). Achievements still count towards "played".

**Can I use it on Edge or Brave?**
Yes, any Chromium browser that supports Manifest V3 extensions.

## Limitations and disclaimer

This is an **unofficial** project. It isn't affiliated with or endorsed by Microsoft, Xbox, Metacritic or HowLongToBeat, and all trademarks belong to their owners.

None of these services offers a public API for this data. The extension reads the same endpoints their websites use, so any of them can change without notice and break part of the app. It's meant for personal use: please respect the sites' terms and don't lower the request spacing.

## Development

Load `src/` directly for development. To package the extension, run `npm run build` with Node 18 or newer. No `npm install` is needed. Packaging uses the system `tar.exe` on Windows or `zip` on macOS and Linux.

The command checks the extension resources and creates `dist/xbox-library-metacritic-<version>/` for **Load unpacked** and a matching `.zip` for distribution, with `manifest.json` at the archive root. The version comes from `manifest.json`. Rebuilding replaces only that version's folder and ZIP.

```
src/                  unpacked extension (manifest.json, app.html, background.js, content.js)
  app/                main.js entry point, pages, controls and dialogs
  styles/             page styles, shared controls and responsive overrides
  core/               storage, state, HTTP and localization
  api/                Xbox, Metacritic and HowLongToBeat requests and parsers
  services/           game library, matching, sync, translations, backup and CSV export
  rules/              network request headers
  _locales/           extension metadata and UI translations for en, tr, zh_CN
  icons/              extension icons
scripts/              packaging and Windows shortcut tools
tests/                Node tests by module
```

Run the tests with Node 18 or newer:

```
npm test        # or: node --test
```

**Releases:** GitHub Actions runs `npm test` and `npm run build` on branch pushes and pull requests. To publish, update `version` in both `src/manifest.json` and `package.json`, commit the changes, then tag that commit and push the tag (for example, `git tag v3.5.1` and `git push origin v3.5.1`). The tag must be `vX.Y.Z` and match both versions. Once the checks pass, GitHub creates a release with generated notes and the installable ZIP.

**Translations:** edit the same key in each `src/_locales/*/ui.json`. HTML uses `data-i18n`, `data-i18n-title` and `data-i18n-placeholder`; reserve `data-i18n-html` for bundled markup. Dynamic text uses `L("key", value, ...)`; `{0}`, `{1}`, etc. refer to the supplied values and can be reordered. Missing keys fall back to English.

Issues and pull requests are welcome. Please include a screenshot for UI changes and keep the extension dependency-free.

## License

[MIT](LICENSE). See also the disclaimer above.
