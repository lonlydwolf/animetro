# Animetro

[![CI](https://github.com/lonlydwolf/animetro/actions/workflows/ci.yml/badge.svg)](https://github.com/lonlydwolf/animetro/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/lonlydwolf/animetro)](https://github.com/lonlydwolf/animetro/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**Anime watch orders as train lines.**

Type an anime name in English and get its whole franchise (seasons, movies, OVAs, recaps) laid out as a train line in watch order, with live data from the [AniList API](https://docs.anilist.co). A macOS app and a plain web app, from the same files.

> [!IMPORTANT]
> **This project was created entirely by AI.** Every line of code, the design, the tests, the build scripts, the release workflow and this README were written by Claude (Anthropic's Claude Opus 5.5), in a conversation where the repository owner asked for features, tested the app and made the decisions. No human wrote the code. Treat it accordingly: it works and is tested, but it has not had a human code review.

## Run it

### macOS app

With [Homebrew](https://brew.sh):

```sh
brew install --cask lonlydwolf/tap/animetro
```

`brew upgrade --cask animetro` picks up new releases (the [tap](https://github.com/lonlydwolf/homebrew-tap) updates itself within a day of each one), and `brew uninstall --cask --zap animetro` removes the app and its data.

Or download `Animetro-<version>-macOS.dmg` from the [latest release](https://github.com/lonlydwolf/animetro/releases/latest), open it and drag **Animetro** onto **Applications**. Then eject the image and open Animetro from Applications. (The `.zip` there holds the same app, and releases up to 1.3.0 have only that.) It runs on Apple Silicon and Intel Macs with macOS 13 or later.

The app isn't notarized by Apple (that needs a paid developer account), so macOS stops each new version the first time you open it. To allow it:

- **macOS 15 or later**: open Animetro, click **Done**, then go to System Settings › Privacy & Security, scroll down and click **Open Anyway**.
- **macOS 13 or 14**: right-click Animetro in Applications › **Open** › **Open**.

In Terminal, `xattr -dr com.apple.quarantine /Applications/Animetro.app` does the same.

Build it yourself (needs Xcode or the Command Line Tools, `xcode-select --install`, and Node 20 or later):

```sh
cd animetro
npm ci                       # TypeScript, which compiles the app's scripts
./macos/build.sh             # -> build/Animetro.app
./macos/build.sh --install   # also copies it to /Applications
```

### In a browser

```sh
cd animetro
npm ci       # dev tools only (TypeScript, ESLint); the app has no runtime dependencies
npm start    # compiles src/ into web/js/, then serves web/ at http://localhost:5180
```

Open http://localhost:5180. The app's scripts are written in TypeScript (`src/`) and compiled one file to one plain ES module in `web/js/`, with no bundler. Once built, `web/` is static files and any static file server works (`python3 -m http.server 5180 --bind 127.0.0.1 --directory web`), but it has to be a server, because ES modules won't load from `file://`.

### Developing

- Browser: run `npm run watch` (recompiles `src/` on every save) next to the server above, and reload.
- Mac app: `./macos/dev.sh` compiles and watches `src/`, then runs the app against the files in `web/`, so an edit only needs **⌘R** in the app. Right-click › **Inspect Element** opens Safari's Web Inspector. Only changes to `macos/Animetro.swift` need a rebuild (the script does it for you).

Run the checks (Node 20 or later, after `npm ci`):

```sh
npm run typecheck   # TypeScript, strict
npm test            # compiles, then runs the unit tests against web/js/
npm run lint
npm run test:setup  # once: the pinned test browsers, into .playwright/ here
npm run test:review # lint, unit, browser, picture and Mac app tests, all offline
```

## Project layout

```
src/            the app's scripts, in TypeScript: screens, the data and rules behind them, and what differs between
                hosts, in three folders:
  frontend/     screens by feature: what a page shows and does (frontend/home/home.ts is Home,
                frontend/anime/anime.ts the anime page, frontend/profile/pass.ts My pass,
                frontend/rating/rate.ts Rapid rating, frontend/watch-order/line.ts the watch-order line,
                frontend/map/mymap.ts My map and frontend/map/draw.ts its SVG, frontend/discovery/ For you,
                Search, Explore and the gacha, frontend/history/ History and Ticket stubs,
                frontend/episodes/ the departures board and the recap panel, frontend/jingles/quiz.ts the
                quiz, frontend/sync/sync.ts Backup sync, frontend/about/about.ts the About page,
                frontend/library/plan.ts says what a list save did,
                frontend/sharing/share.ts gathers what a share card says and shows its dialog;
                frontend/brand/ Kodama's packs: which one is on (kodama.ts), and each one's share cards
                (cards/); frontend/shell/ what every page
                shares: the header and its search box, liveries, boot.ts (first paint), the 18+ switch, poster
                cards, messages, chimes, the version, and the small DOM, escaping and wording helpers)
  backend/      data and rules by feature, each with an index.ts holding the operations screens may use
                (backend/profile: getProfile(), the rider rank; backend/discovery: For you's picks and taste
                match, what's on, Explore's filters and results, the gacha's pulls, and the ticket classes;
                backend/anime: a show's details, streaming links and sites, and trailer; backend/watch-order:
                suggesting and finding a series, crawling its franchise into a line, its orders and train
                services; backend/map: your list as franchise lines, Map Rewind, Shared carriage and the lists My map reads; backend/history: the
                timeline, streaks, Year on the rails, ticket stubs and the activity they're read from;
                backend/episodes: episode lists with Kitsu's titles, what fits your time, recaps and what airs
                when; backend/jingles: themes from AnimeThemes, the Opening jingles setting and the quiz;
                backend/sync: backup sync's switch (paused), the Simkl login, what a backup would change, and sending it one write a second;
                backend/library: the lists Home and the anime page read, every status and progress write to
                your AniList list, checked first, what each list action saves, Rapid rating's buttons and
                scores, and your chance of finishing a show; backend/account: who is riding, logging in and out;
                backend/integrations/anilist: every request to AniList (gql.ts), its rate limit, the short
                cache, AniList's data as types, and what describes a show)
  platform/     what differs between a browser and the Mac app, as actions a page asks for (save-image.ts,
                window.ts), what the device keeps (storage.ts) and which host this is (host.ts), with each host's way in browser/ and macos/ (macos/bridge.ts alone messages the app)
web/            the app: one HTML page per screen, css/, img/, fonts/, packs/ (Kodama's looks,
                see docs/brand.md), and js/ (src/ compiled by `npm run build`; not in git)
tools/          fonts.mjs bundles the fonts; version.mjs writes the version for the About page (`npm version` runs it)
docs/           brand.md (Kodama, her packs and how the brand is used) and audits/
macos/          the Mac app: Animetro.swift, Info.plist, icon, build.sh, package.sh (a release's files),
                release.mjs, dev.sh, selftest.sh, test.sh and its Swift unit tests in tests/, and driver/ (a windowless test host, never part of the app)
tests/          node:test unit tests in the same folders as src/, plus checks across the whole app (imports, pages, list writes);
                e2e/ browser tests, mac/ Mac app tests, support/ the offline services they all use (see AGENTS.md)
.github/        CI, release workflow, Dependabot, issue and pull request templates
```

| Command | What it does |
|---|---|
| `npm ci` | Install the dev tools (TypeScript, ESLint). Needed before the `npm run`/`npm start`/`npm test` commands and `./macos/build.sh` |
| `npm run build` | Compile `src/` into a fresh `web/js/` |
| `npm run watch` | Recompile `src/` into `web/js/` on every save (keeps what is already there) |
| `npm run typecheck` | Type-check `src/` without writing anything |
| `npm start` | Build, then serve `web/` at http://localhost:5180 (this computer only) |
| `npm test` | Build, then run the unit tests |
| `npm run lint` | ESLint, with type information for `src/` |
| `npm run test:setup` | Download the pinned test browsers into `.playwright/` (about 550 MB, once) |
| `npm run test:fast` | Lint and unit tests, in a copy of their own |
| `npm run test:e2e` | Every page and the main features in headless Chromium and WebKit, against fixtures |
| `npm run test:mac` | The Mac app's own code and its packaged contents, without opening a window |
| `npm run test:startup` | Open the packaged Mac app with its network closed and check that it starts. Only runs on GitHub's Mac, in CI |
| `npm run test:visual` | Compare a few pages with their approved pictures |
| `npm run test:review` | `test:fast`, `test:e2e`, `test:visual` and `test:mac`, one after the other |
| `npm run test:simkl` | The tests the commands above leave out: Simkl backup sync switched on, which it isn't in the app ([why](AGENTS.md#backup-syncs-tests)) |
| `npm run test:all` | `test:review`, then `test:simkl`: every test, each once |
| `npm run test:doctor` | Check that this computer is ready for them |
| `npm run test:live -- --service anilist --budget 5` | The only test command that uses the network: a few fixed read-only questions, counted |
| `npm run -s mac:driver` | Drive the Mac app's pages step by step, as JSON lines, without a window |
| `npm run build:mac` | Build `build/Animetro.app` |
| `npm run dev:mac` | Run the Mac app against `web/` (edit, then ⌘R) |
| `./macos/test.sh` | Unit-test the Mac app's Swift code (no internet needed) |
| `./macos/selftest.sh` | Launch the built app and check it loads, stores settings, reaches AniList, draws a share-card picture, and that **Log in with AniList** heads for AniList with Animetro's client (it stops there; nothing is logged in) |

See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow, [SECURITY.md](SECURITY.md) for reporting problems and what's stored, and [CHANGELOG.md](CHANGELOG.md) for what changed.

## What's inside

| Page | What it does |
|---|---|
| **Home** (`index.html`) | Your platform: everything you're watching, split into **Ready to watch** (episodes left, "Last episode!", minutes to go) and **Waiting at the platform** (caught up, live countdown to the next episode), with +1 buttons. If AniList never confirms a +1, its card says so and offers **Check list**, which only reads your list. **Got some time?** fills 30 minutes to a 7-hour flight from your Watching and Planning lists, finishing shows first. |
| **Discover** (`search.html`) | Search by English or Japanese title, browse mood "lines" (Heartbreak, Cozy, Hype…), see trending shows and the next episodes airing. |
| **History** (`history.html`) | Your watch history from AniList's activity feed: episodes and time watched this week, your daily streak, a 6-month ride calendar (brighter squares = more logged), and a day-by-day timeline you can filter (episodes, completions, plans and drops). Older entries load as you scroll. **Year on the rails** reviews a whole year when you ask for it (this year, last year, or any earlier year with activity): episodes and time ridden, your busiest line, your longest streak (in your own time zone), the studio districts you rode for the first time, the shows you completed, the busiest month, and your first and last ride. It reads that year's entire activity feed, 50 updates a request, so the numbers are exact; a busy year takes a minute or two under AniList's rate limit, with a progress bar while it loads. The year stays in the page's memory only. **Share poster** saves it as an image. |
| **My map** (`map.html`) | Your personal metro map: every franchise you've touched is a line, every season, movie and OVA a station, filled in as you ride them (with the next unwatched stop included). Lines are grouped into studio districts; single-entry franchises sit under One-stop lines. **Rewind** slides the map back to any year (or plays it forward with ▶) to watch your network grow, from your list's finish dates, using start dates where AniList has no finish date. The same **Express / Rapid / Local** toggle as the line map hides the extras most people skip, and the ridden and end-to-end counts follow it. **Ride with a friend** (`map.html?with=<username>`) lays a friend's public AniList map over yours: lines you've both ridden come first, each station shows whether you, they or both of you rode it (a ring, a square or a transfer pill), a **Shared lines** filter shows only those, and their lines you've never been on are listed below. A **compatibility** score from 0 to 100 adds how much your lists overlap and how closely you score the shows you've both scored (on a 100-point scale, with an allowance for star and face formats), shows how it got there, and says so when there's too little in common to judge. **Ride together** lists the shows on both your Planning lists, out now first, then by AniList score. Rewind is off while a friend rides along, and nothing about them is stored. |
| **Line map** (`line.html`) | Watch order for a franchise. **Share card** saves the line as an image. A line you've ridden to its end says **Journey complete**. Switch between release order and story order (prequels first). Three services: **Express** (main story only), **Rapid** (the default: main story plus the extras most fans watch) and **Local** (every stop, with skippable ones labelled). AniList has no "canon" flag, so skippable stops are read from the crowd: a side story, movie or special on only a few % as many AniList lists as the main show (two totals compared: AniList doesn't say who has both), recaps, chibi shorts, and extras of 15 minutes or less. An extra rides the Rapid from 15% as many lists as the main show. A movie AniList links as a sequel leaves the main story when AniList also lists it as a summary (a recap), when it is a later film version of a series on the line, or when it is on hardly any lists, which the label says as just that. A TV special on the main story that is on as many lists as a Rapid extra, as a finale AniList files as a special is, rides as main story. Without a count to compare (AniList has none for the movie or the main show), a movie stays on the main story and an extra stays on Local, labelled as having no counts to judge by. Anything out for less than 6 months isn't judged yet. Spin-offs and other versions (remakes, earlier adaptations) branch off the track at **junctions**, right after the stop they connect to, each linking to its own line. Filler episodes inside a series aren't detected. A planner works out the total ride time and the date you'll finish at N episodes a day; while a show is still airing, it gives the date you'll be caught up with the episodes out so far instead, and how many are still to air (assuming one a week). Stops that aren't out yet are shown, but not counted. Where AniList leaves out a length (24 minutes is assumed, 100 for a movie), the stop says so and the ride time reads "about"; where it leaves out an episode count, or a franchise is too big to map past 120 stops, the totals and the date read "at least" and "no earlier than", with no percentage ridden. When your AniList is connected, it marks what you've watched, shows "You are here", and can add every unwatched entry that's out to Planning in one click. |
| **Anime** (`anime.html`) | Details, a "vibe check" from tag strength (spoiler tags hidden), score spread, rankings, cast with voice actors, trailer, recommendations, and list controls (status, +1 episode; **Check list** instead while AniList hasn't confirmed your last change). **Will you finish it?** estimates your chance of finishing the show from your own history (shows you left untouched for 3+ months count as quietly dropped), with the reasons. **Where to watch** lists official streams from AniList, then the free sites [everythingmoe.com](https://everythingmoe.com/) ranks highest (hentai sites for 18+ titles). Most links search that site for the show; the rest open the site and copy the title for you to paste. The site list lives in `src/backend/anime/streams.ts`. These sites change domains often, so update it from everythingmoe when links stop working. An **Episodes** tab lists every episode with its English and Japanese title, air date, length and a summary behind a click, as a plain **List** or as **Icons** with each episode's picture. It marks what you've watched and your next episode, counts down to upcoming ones, links to Crunchyroll when AniList has the link, and **Watched up to here** sets your progress in one click. Long shows come in ranges of 100, opening on the one with your next episode. Titles and pictures come from [Kitsu](https://kitsu.app) (free, no key); the episode count and air times from AniList. **Themes** plays the show's openings and endings (song, artists, episodes), audio only, from [AnimeThemes](https://animethemes.moe), once you switch on [Opening jingles](#opening-jingles-off-by-default). |
| **Explore** (`explore.html`) | Filter by genres, tags, format, season, year, minimum score, and **ticket class**: Everyone, Teen, Mature, or 18+ only. AniList has no official age rating, so Everyone and Teen are estimated from genres and tags. **New to me** hides anything you've watched, are watching or dropped. Filters live in the URL, so a search can be shared as a link. |
| **For you** (`foryou.html`) | Suggestions from your watched list: **Next stops** (sequels to shows you finished but never started), **Your taste line** and **Hidden gems** (shows matching the tags you score highest, with a match %), what fans of your favourites loved, and your Planning list sorted by how well each show fits you. |
| **Rate** (`rate.html`) | **Rapid rating**: every show you've finished but never scored, one at a time, most recent first. Press a number (or tap a button) and the next show pulls in; the score saves to AniList in the background and the show leaves the queue. The buttons follow your AniList score format (10 points, 100 points in tens, 5 stars or 3 faces). **S** skips one for now, **U** or ⌘Z undoes the last score, and clicking a cover in **Next stops** rates that one first. A score AniList refuses puts the show back with a message. One it never confirms is listed under the line, not counted as rated: **Check list** finds out, and **Rate again** is there if it wasn't saved. If you sign out or another account signs in (in another tab) while scores are still waiting, they aren't sent to anyone: the page stops and lists the ones that weren't saved. Needs an AniList login. |
| **Departures** (`departures.html`) | An LED-style board of this week's episodes with live countdowns, in your local time. |
| **Gacha** (`gacha.html`) | A capsule machine that pulls random anime. Rarity rewards hidden gems: **SSR** means a high score but low popularity. Can pull only shows that are new to you. |
| **Name that opening** (`quiz.html`) | A quiz from your own list: ten stops, each a 15-second clip of an opening from a show you've started or finished (not Planning). Pick the show from four (or press 1 to 4); the reveal shows its cover and the song, which keeps playing. The round is a metro line of green and red stations, and the end is a ticket with your score and a rank from the rider-rank tiers. Sibling seasons never share a round. Needs AniList (a username is enough) and [Opening jingles](#opening-jingles-off-by-default) on. Linked from the Gacha and an anime page's Themes panel. |
| **Welcome back** (on anime pages) | Coming back to a show, a panel shows where you stopped and how long ago, your last two stops with pictures and summaries (opened one at a time, from Kitsu), the main cast, and the next stop's title only. Paused shows get it automatically; shows you're watching get a **Need a recap?** button, or the panel automatically after you switch **Recaps on** on the home page. Home also lists shows **Paused at the platform** with a link back to each one's recap. |
| **Ticket stubs** (`tickets.html`) | Every show you've completed (or are rewatching) as a ticket stub, grouped by the year you finished it, newest first; shows with no finish date on AniList get their own **Arrival date not logged** group. Each stub has the show as a line in its cover color, origin to terminus (episode 1 to the last, or opening to end credits for a movie), the dates you boarded and arrived, ride time (episodes × episode length), your score in your own AniList format (10 or 100 points, 5 stars or 3 faces), a 再 stamp for rewatches, and a stub number (KDA-0012): your nth completed show, counting 18+ shows too so the numbers don't change when 18+ is switched. **Share** saves any stub as an image. Linked from My pass and History. |
| **My pass** (`pass.html`) | Your stats as a transit card with your AniList profile banner behind it (**Share my pass** saves it as an image), an "anime personality", a **rider rank** (ride points earn train tiers from Platform Ticket to Galaxy Express, with a progress bar to the next one; hover a tier for what it means and how far off it is), 37 **station stamps** to collect (milestones, formats, eras, genres, the people behind your shows and how you ride; uncollected ones show how close you are, collected ones say how you earned them on hover), a random pick from your Planning list, and +1 buttons for shows you're watching. **Pending changes** appears while AniList hasn't confirmed some of your list changes: what each was, and **Check list** or **Check all** to find out what became of them, which sends nothing. **Choose your Kodama** picks the look she wears in the header, the pictures around the app, your ticket stubs and your share cards: Shadow Play, Signal, Night Network or Paper Lantern. **Livery** repaints the whole app: Last Train (the original), one to match each of Kodama's four looks, ten anime liveries (Evangelion Unit-01, Spirited Away, Your Name, Akira, Cowboy Bebop, Demon Slayer, Jujutsu Kaisen, One Piece, Sailor Moon, Frieren), Catppuccin Mocha, Macchiato and Frappé, and Dracula, Nord, Tokyo Night, Gruvbox, Rosé Pine and Solarized. Each has a dark and a light mode (Latte, Alucard, Dawn and Tokyo Day where the original has one), switched with the ☀/☾ button at the top of every page; until you press it, the mode follows your system. Every livery's text and buttons are checked for readable contrast in the tests. The Mac app's window and title bar follow along. Liveries live in `css/style.css` as `[data-theme]` blocks and are listed in `src/frontend/shell/themes.ts`. |

### Departure chimes

Logging an episode plays a short two-note chime; finishing a show plays a little departure melody (an original tune, synthesised in the browser). A right answer in Name that opening plays the chime too. Turn them off with **Chimes on/off** on the home page.

### Opening jingles (off by default)

Anime pages can play a show's opening and ending themes, and the Name that opening quiz plays clips of your shows' openings. The themes and the music come from [AnimeThemes](https://animethemes.moe), a free, fan-run archive (no key needed; it allows 90 requests a minute). The **Turn on opening jingles** button is in an anime page's Themes panel and on the quiz page. While it's off, Animetro sends nothing to AnimeThemes and loads nothing from it. Once it's on, opening an anime page asks AnimeThemes for that show's themes, and pressing play streams the music from its servers (about 4 MB a theme). The quiz looks up only the shows a game needs, starting as soon as its page opens so the first round is ready when you press Depart. Audio only: where a browser can't play AnimeThemes' Ogg audio, Animetro plays the sound of the theme's WebM video instead, without showing the picture. Safari and the Mac app can't tell how long an Ogg file is, so there a playing theme shows only the time played so far, with no seek bar, and quiz clips come from an opening's first 30 seconds.

### Backup sync (paused)

Backup sync to Simkl is paused: Animetro doesn't offer it, can't be set up for it, and sends Simkl nothing (no login, no reading your Simkl library, no renewing a login, no writes), so the route to Bingers through Simkl's backup is paused with it. Nothing on AniList or Simkl changes because of the pause.

If you set it up before, your Simkl client ID and login stay in this browser until you choose to remove them: My pass shows **Backup sync · Paused** (signed in to AniList or not), which leads to `sync.html` and **Forget Simkl in this browser**. That removes the switch, the client ID and the login here, and sends nothing to Simkl, so a login stays valid at Simkl until it runs out. Animetro never removes them by itself.

When it was available, backup sync copied your AniList list to Simkl when you pressed a button, as a backup next to MAL-Sync, and showed what would change before sending anything. It never changed AniList and never removed anything from Simkl. The code and its tests (`npm run test:simkl`) are kept for when it comes back; it's one switch in `src/backend/sync/switch.ts`, with no setting to turn it on. Every test has to pass with it on first (`npm run test:all`, see [AGENTS.md](AGENTS.md#backup-syncs-tests)).

### 18+ titles

Hentai and other titles AniList marks as adult are hidden everywhere by default. The **18+** button in the header turns them on (you confirm you're 18 or older). Once it's on, you get the **18+ only** ticket and the **Hentai** genre in Explore and Gacha, adult tags, a **Last train** line on the home page, and 18+ results in search and watch-order maps. Covers of 18+ titles stay blurred until you hover over them; you can switch that off in the same dialog.

### Ride points

| Points for | How many |
|---|---|
| Time watched | 1 per 20 minutes |
| Each completed title | 20 |
| Each genre with 3+ titles | 25 |
| Each station stamp (37 to collect) | 75 |

Tiers: Platform Ticket 0, Local 300, Rapid 1,500, Express 4,000, Limited Express 8,000, Shinkansen 15,000, Maglev 30,000, Galaxy Express 60,000.

## Connecting AniList

There are two ways to connect, both on the **My pass** page:

- **Username (read only):** type any public AniList username. No setup needed.
- **Log in (can edit your lists):**
  - **Mac app:** click **Log in with AniList** and approve Animetro on AniList's page. Nothing to set up: the app uses Animetro's own AniList client.
  - **Browser:** AniList needs a client ID from you once.
    1. Go to https://anilist.co/settings/developer → *Create new client*.
    2. Set the redirect URL to `http://localhost:5180/pass.html` (match the port you serve on).
    3. Paste the client ID on the My pass page and log in.

## What's stored

Everything is fetched live from AniList (and, on an anime's Episodes tab, episode titles and pictures from Kitsu; with Opening jingles on, themes and their music from AnimeThemes, which is never contacted while it's off). The browser keeps only your login token or username and client ID, your 18+ and blur settings, your livery and light/dark mode, whether recaps are on, whether Opening jingles is on, whether you view episodes as a list or icons, if you turned on backup sync before it was paused, your Simkl client ID and login, and, for up to 7 days, any list change AniList never confirmed (`localStorage`), plus, for the current tab only (`sessionStorage`), a copy of your profile and AniList answers from the last 5 minutes, so going back and forth between pages doesn't re-ask AniList. Closing the tab clears that. **Disconnect** on My pass signs you out of AniList and forgets that account's unconfirmed changes (it asks first if there are any; a login that expires keeps them for the same account); **Forget Simkl in this browser** (on the Backup sync page, while it's paused) forgets the Simkl connection and client ID. Your AniList client ID and the 18+, blur and chime settings stay until you clear the site's data in your browser. The Mac app keeps its data in `~/Library/WebKit/local.animetro`, which deleting the app does not remove; to reset it, quit the app and delete that folder.

AniList currently allows 30 requests a minute. Animetro batches queries, reuses answers from the last 5 minutes, and reads AniList's "requests left" counter: when it gets low, it pauses until the minute resets instead of getting refused. If you ever see "Pausing…", that's why.

## How the Mac app works

`macos/Animetro.swift` is one Swift file: a window with a WebKit view that loads the same HTML, CSS and JavaScript from inside the app through an `animetro://` address, so there is no server and no port. AniList sends logins to `animetro://auth`, which the window catches. Animetro's own AniList client (ID 56211) is registered with that address, so logging in in the app is one click. Links to other sites open in your browser. The app keeps its own login and settings, separate from your browser.

## Releases

Every push to `main` and every pull request runs [CI](.github/workflows/ci.yml): lint, unit and browser tests, the tests of the paused Simkl backup (a pull request that can't affect them skips these), a gitleaks secret scan over the whole history, and a macOS job that tests the Mac app's code and packages it, all without asking AniList or any other service. A last job compares a few pages with their approved pictures, for information only. Pushing a tag like `v1.2.0` runs the [release workflow](.github/workflows/release.yml): the full CI first, then it builds the universal app with that version, opens it once to check that it starts and reaches AniList, packs it as a `.dmg` and a `.zip`, checks both, and publishes a GitHub release with them, their SHA-256 checksums and that version's CHANGELOG section as the notes. The same workflow started by hand is a dry run: it does all of that except publishing, and keeps the files with the run ([how](CONTRIBUTING.md#rehearse-it)).

## Brand

Kodama, her looks, the icons and the share cards are described in [docs/brand.md](docs/brand.md). The fonts (Dela Gothic One, Zen Kaku Gothic New, DotGothic16, Zen Antique and Zen Maru Gothic, all SIL Open Font License 1.1) are part of the app, with their licences; `npm run fonts` rebuilds `web/fonts/`.

Stationmaster: Ko D. Ama

## License

[MIT](LICENSE). Anime data comes from AniList and Simkl under their API terms, and theme music from AnimeThemes (non-commercial use); the streaming-site list and logos come from everythingmoe.com.
