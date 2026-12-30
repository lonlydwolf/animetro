# Developing Animetro

How to run it from source, where things are and how it's built. [CONTRIBUTING.md](../CONTRIBUTING.md) has the workflow and the code's rules, and [AGENTS.md](../AGENTS.md) explains the tests.

## Run it from source

### In a browser

```sh
cd animetro
npm ci       # dev tools only (TypeScript, ESLint); the app has no runtime dependencies
npm start    # compiles src/ into web/js/, then serves web/ at http://localhost:5180
```

Open http://localhost:5180. The app's scripts are written in TypeScript (`src/`) and compiled one file to one plain ES module in `web/js/`, with no bundler. Once built, `web/` is static files and any static file server works (`python3 -m http.server 5180 --bind 127.0.0.1 --directory web`), but it has to be a server, because ES modules won't load from `file://`.

### As a Mac app

Build it yourself (needs Xcode or the Command Line Tools, `xcode-select --install`, and Node 20 from 20.19, 22 from 22.13, or 24 or later):

```sh
cd animetro
npm ci                       # TypeScript, which compiles the app's scripts
./macos/build.sh             # -> build/Animetro.app
./macos/build.sh --install   # also copies it to /Applications
```

### While you work

- Browser: run `npm run watch` (recompiles `src/` on every save) next to the server above, and reload.
- Mac app: `./macos/dev.sh` compiles and watches `src/`, then runs the app against the files in `web/`, so an edit only needs **⌘R** in the app. Right-click › **Inspect Element** opens Safari's Web Inspector. Only changes to `macos/Animetro.swift` need a rebuild (the script does it for you).

Run the checks (with the same Node versions, after `npm ci`):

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
                frontend/rating/rate.ts Rapid rating, frontend/watch-order/line.ts the watch-order line
                and words.ts what it says,
                frontend/map/mymap.ts My map and frontend/map/draw.ts its SVG, frontend/discovery/ For you,
                Search, Explore and the gacha, frontend/history/ History and Ticket stubs,
                frontend/episodes/ the departures board and the recap panel, frontend/jingles/quiz.ts the
                quiz, frontend/about/about.ts the About page,
                frontend/library/plan.ts says what a list save did,
                frontend/sharing/share.ts gathers what a share card says and shows its dialog, and png-worker.ts
                makes its PNG in a worker, so a busy page doesn't hold it up;
                frontend/updates/ the Mac app's update badge and dialog;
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
                backend/library: the lists Home and the anime page read, every status and progress write to
                your AniList list, checked first, what each list action saves, Rapid rating's buttons and
                scores, and your chance of finishing a show; backend/updates: whether a newer Mac app is out;
                backend/account: who is riding, logging in and out;
                backend/integrations/anilist: every request to AniList (gql.ts), its rate limit, the short
                cache, AniList's data as types, and what describes a show)
  platform/     what differs between a browser and the Mac app, as actions a page asks for (save-image.ts,
                window.ts, latest-release.ts), what the device keeps (storage.ts) and which host this is (host.ts), with each host's way in browser/ and macos/ (macos/bridge.ts alone messages the app)
web/            the app: one HTML page per screen, css/, img/, fonts/, packs/ (Kodama's looks,
                see docs/brand.md), and js/ (src/ compiled by `npm run build`; not in git)
tools/          fonts.mjs bundles the fonts; version.mjs writes the version for the About page (`npm version` runs it);
                pr-compare.mjs makes before and after pictures for a pull request, and measure.mjs (with
                measure.visits.mjs) counts what the pages ask AniList for before and after a change
docs/           guide.md (every page and setting), development.md (this page), brand.md (Kodama, her packs and
                how the brand is used), images/ (the README's pictures) and audits/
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
| `npm run pr:compare -- --page index.html --mark "Head=header"` | A before and after picture of a page for a pull request, offline |
| `node tools/measure.mjs` | What the pages ask AniList for and how long they take to show it, before and after your change, offline. The times compare two versions; they aren't AniList's |
| `npm run test:review` | `test:fast`, `test:e2e`, `test:visual` and `test:mac`, one after the other |
| `npm run test:doctor` | Check that this computer is ready for them |
| `npm run test:live -- --service anilist --budget 5` | The only test command that uses the network: a few fixed read-only questions, counted |
| `npm run -s mac:driver` | Drive the Mac app's pages step by step, as JSON lines, without a window |
| `npm run build:mac` | Build `build/Animetro.app` |
| `npm run dev:mac` | Run the Mac app against `web/` (edit, then ⌘R) |
| `./macos/test.sh` | Unit-test the Mac app's Swift code (no internet needed) |
| `./macos/selftest.sh` | Launch the built app and check it loads, stores settings, reaches AniList, draws a share-card picture, and that **Log in with AniList** heads for AniList with Animetro's client (it stops there; nothing is logged in) |

## How the Mac app works

`macos/Animetro.swift` is one Swift file: a window with a WebKit view that loads the same HTML, CSS and JavaScript from inside the app through an `animetro://` address, so there is no server and no port. AniList sends logins to `animetro://auth`, which the window catches. Animetro's own AniList client (ID 56211) is registered with that address, so logging in in the app is one click. Links to other sites open in your browser. The app keeps its own login and settings, separate from your browser.

## Releases

Every push to `main` and every pull request runs [CI](../.github/workflows/ci.yml): lint, unit and browser tests, a gitleaks secret scan over the whole history, and a macOS job that tests the Mac app's code and packages it, all without asking AniList or any other service. A last job compares a few pages with their approved pictures, for information only. A change to documents alone skips the browser, Mac and picture jobs. On a pull request WebKit runs only the specs listed in `tests/support/ci-plan.mjs`; `main` and releases run them all. Pushing a tag like `v1.2.0` runs the [release workflow](../.github/workflows/release.yml): the full CI first, then it builds the universal app with that version, opens it once to check that it starts and reaches AniList, packs it as a `.dmg` and a `.zip`, checks both, and publishes a GitHub release with them, their SHA-256 checksums and that version's CHANGELOG section as the notes. The same workflow started by hand is a dry run: it does all of that except publishing, and keeps the files with the run ([how](../CONTRIBUTING.md#rehearse-it)).

## Brand

Kodama, her looks, the icons and the share cards are described in [docs/brand.md](brand.md). The fonts (Dela Gothic One, Zen Kaku Gothic New, DotGothic16, Zen Antique and Zen Maru Gothic, all SIL Open Font License 1.1) are part of the app, with their licences; `npm run fonts` rebuilds `web/fonts/`.
