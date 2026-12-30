# Contributing

Thanks for wanting to help. This page has the workflow and the code's rules; [docs/development.md](docs/development.md) has the project layout and every command.

## Setup

You need Node 20 (from 20.19), 22 (from 22.13), or 24 or later. For the Mac app, Xcode or the Command Line Tools (`xcode-select --install`).

```sh
git clone https://github.com/lonlydwolf/animetro.git
cd animetro
npm ci             # dev tools only (TypeScript, ESLint); the app itself has no runtime dependencies
npm start          # compiles src/ into web/js/ and serves web/ at http://localhost:5180, to this computer only
```

In the browser, keep `npm run watch` running so every save recompiles. Mac app: `./macos/dev.sh` compiles and watches `src/`, then runs the app against the files in `web/`, so edits only need ⌘R in the app. Right-click › Inspect Element opens Safari's Web Inspector (only under `dev.sh`; release builds leave it off).

## Filing an issue

Check the [open issues](https://github.com/lonlydwolf/animetro/issues) first, then pick a form on GitHub. From the command line or an API the forms don't show, so use the same headings yourself: the files in `.github/ISSUE_TEMPLATE/` list them.

- **One problem for each issue**, with a title that says what goes wrong and where: "Explore: Clear filters does nothing".
- **A bug people can see gets a picture**, cropped to the part that's wrong, with an outline around it if it's easy to miss. When a step should change the page, show it before and after that step. Leave the picture out when it says nothing the words don't.
- **Say how you know.** "Made it happen in WebKit" and "found it by reading the code" are both fine, but they aren't the same.
- **Issues are public.** No tokens, client IDs or home folder paths. Take pictures with the tests' made-up accounts where you can, and hide a real username otherwise. `gh issue create --attach` and `gh issue edit --attach` upload them in a recent GitHub CLI.
- Security problems don't go in an issue: see [SECURITY.md](SECURITY.md).

A bug you find while working on something else, and don't fix there, gets an issue of its own.

## Before you open a pull request

```sh
npm run typecheck
npm run test:setup    # once: the pinned test browsers, into .playwright/ here (about 550 MB)
npm run test:review   # lint, unit, browser, picture and (on a Mac) Mac app tests
```

None of these asks a real service anything, opens a window or touches your accounts; [AGENTS.md](AGENTS.md) explains how, and lists the smaller commands (`npm run test:fast` takes seconds). CI runs the same checks, plus a secret scan, and opens the packaged Mac app on GitHub's Mac with its network closed (`npm run test:startup`, which refuses to run here).

CI leaves some of this out to save time. On a pull request WebKit runs only some of the browser tests, and a change to documents alone skips the browser, picture and Mac app tests.

To see for yourself, after a change to how the Mac app starts: `./macos/build.sh && ./macos/selftest.sh` opens the built app on your screen and asks the real AniList and GitHub. Releases run it.

- A bug fix comes with a test that fails without it. A new request, or a new field in one, needs an answer in `tests/support/services/`: until it has one, every test that sends it fails and names what is missing.
- A number in front of a word goes through `count()` or `plural()` (`frontend/shell/labels.ts`), so that one is "1 episode". `tests/plurals.test.mjs` finds the ones that don't, and `tests/contrast.test.mjs` finds text too pale for the background its own rule gives it, in any livery.
- A picture that changed on purpose: `npm run test:visual -- --update`, look at each one, and commit it with the change that caused it.
- A change people can see is shown in the pull request, before and after, as [Pictures in a pull request](#pictures-in-a-pull-request) describes.

- Keep the stack plain: HTML and CSS in `web/`, scripts in TypeScript in `src/`, compiled by `tsc` one file to one ES module in `web/js/`. No framework and no bundler. A runtime dependency needs a strong reason.
- Let the types do their job. AniList's data is typed in `src/backend/integrations/anilist/types.ts`, and `gql<T>()` takes the shape a query asks for. No `any`. A non-null `!` or a cast needs a comment saying why it holds. An element a page can't work without is `$()` (it throws if it's missing), one that may be absent is `$maybe()`.
- Logic without DOM or network access lives in its own module (`backend/library/odds.ts`, `backend/watch-order/order.ts`, `backend/map/lines.ts`, `backend/discovery/picks.ts`, `backend/history/year.ts`, `backend/profile/rider-tier.ts`, …) and gets a test in `tests/`. Code that only names a show or escapes text imports `backend/integrations/anilist/media.ts` or `frontend/shell/escape.ts`, which load without `gql.ts` and the login. The tests import the compiled modules from `web/js/` (`npm test` builds first).
- A feature's screen lives in `src/frontend/<feature>/` (what it shows and does) and its data and rules in `src/backend/<feature>/`. A screen asks its backend feature for data instead of calling AniList itself, and imports a backend feature only through its `index.ts`. It passes the 18+ setting as a reader (`{ adult: prefs.adult }`, not its answer), and the feature reads it when it filters an answer, not when it asks: 18+ can be switched off in another tab in between. What AniList leaves out itself (`isAdult` in the query, as in Explore's results) follows the setting at the moment of asking. Backend modules never import anything from `frontend/`, and their pure rules are tested in plain Node, without `tests/setup.mjs` (see `tests/backend/`). ESLint enforces the imports.
- What every page shares lives in `frontend/shell/`, one small module per job (`dom.ts`, `escape.ts`, `labels.ts`, `cards.ts`, `messages.ts`, …): import the one you need, and keep a helper only one feature uses beside that feature.
- Every request to AniList goes through `gql()` in `backend/integrations/anilist/gql.ts`, which handles the cache, the rate limit and your token. `backend/account` says who is riding. The two build on each other in one direction only (`login.ts`, `session.ts`, `gql.ts`, `identity.ts`), and `tests/structure.test.mjs` fails on an import circle anywhere in `src/`.
- Every change to the status or progress of a list entry goes through `backend/library`: a screen builds the change with its rules (`nextEpisode()`, `watchedUpTo()`, `markCompleted()`, `chooseStatus()`) and saves it with `saveChecked()` or `addToPlanning()`. Those write only if AniList still has the entry the screen showed when you clicked, and only as the account that clicked. AniList's save takes no condition, so an update from elsewhere that lands between that check and the save can still be overwritten. `tests/list-writes.test.mjs` fails if anything else calls `saveEntries()` or writes a status or progress itself. Rapid rating's scores are saved by `backend/library/rating.ts` (`saveScore()`) without that check, one after another in the background, but also only as the account that gave them: it checks who is signed in again after every wait and right before each score is sent. `tests/list-writes.test.mjs` also fails if a `SaveMediaListEntry` appears anywhere else; the one exception is `saveEntries()`'s mutation in `backend/library/save-entries.ts`, the transport behind `saveChecked()`. Both write each change down before it goes out (`backend/library/unconfirmed.ts`), so one whose answer never comes can be found out about later, by a fresh read as the same account, never by sending it again; a new read of your list that is fresh and checks `Viewer` can settle them with `changes.observe()` (its `auto` says nobody asked for that read, so what it finds may need the notice). A screen shows them with `pendingChanges()` or `openChanges()` and `watchPending()`, finds out with `checkList()` or `checkUnconfirmed()` (both only read), and, where it shows what became of one, calls `toldHere()` (`frontend/library/notice.ts`) so the notice on every page doesn't say it again; a page still drawing passes it a function that answers once it's drawn.
- What differs between a browser and the Mac app is a platform action in `src/platform/` (`saveImage()`, `matchWindowLook()`, …), implemented per host in `platform/browser/` and `platform/macos/`. Pages use the action, never a host's folder, and only `src/platform/macos/bridge.ts` sends the Mac app messages (`window.webkit.messageHandlers`); `macos/Animetro.swift` checks each one. ESLint enforces both across `src/`.
- Never commit API keys, client secrets or tokens. Client IDs stay out too, with one exception: the Mac app's AniList client ID (`56211` in `src/backend/account/login.ts`), which the owner registered for the redirect `animetro://auth`. It's public by design: Animetro uses AniList's implicit grant, which has no client secret, so none is ever used or committed. Everyone else (the web version, other clients) pastes their own ID, which stays in their browser.

## Pictures in a pull request

A reviewer should see what changed at a glance, without building the app or comparing two whole pages. Leave pictures out when there's nothing to see (tests, CI, a refactoring).

- **Show the change, not the page.** Crop to the parts that changed, with enough around them to tell where they are: a line's stats, service picker and stops, say, without the page's header and footer.
- **One picture for each pair**: before on the left, after on the right (or stacked, before on top, if that reads better), under a strip that says which view and width it is. Label the halves **Before** and **After**, each with the commit it was taken from. Take both under the same conditions: page, account, data, window width and theme, so the change is the only difference.
- **Mark what changed** with an outline drawn on the picture afterwards, never through the app's CSS. When more than one thing changes, give each its own colour and a small name tag, in both halves, and a key to the colours in the strip, so each can be followed from before to after.
- **Say what to look for** in one line of text above each picture: "Express at 1280 px: the film version leaves the Express and the finale special joins it."
- **Every view the change reaches**: one picture for each page, tab, service or state it alters (the Express and the Rapid, if it changes both), not only the first. Wide and narrow when it touches the layout.
- **When it's about what goes where** (data, order, wording), add a short table or list to the text as well, so the pull request reads without the pictures.
- A video, about 10 seconds at most, only when movement or a series of steps is the point.
- **Made-up accounts only.** The repository is public, so use the tests' accounts and data, never a real one. Attach the files to the pull request (drop them into its text on GitHub, or `gh pr create --attach` in a recent GitHub CLI) instead of committing them.

`npm run pr:compare` makes one, offline, with the tests' accounts and data. It builds the commit your branch started from and your checkout as it is, each in a folder of its own, and puts the pair in `build/pr-compare/`:

```sh
npm run pr:compare -- --page 'line.html?id=lantern' --mark 'Service picker=.tiers' --mark 'Stats=#summary' --width 1280 --width 390
npm run pr:compare -- --page pass.html --do 'await page.click("#card")' --crop .share-dialog
```

Each `--mark` is something that changed, by a name and a CSS selector; `--crop` shows more than what is around the marks, and has to have each of them in it; `--do` is a line of test code that gets the page to where the change shows; `--help` has the rest. Look at each picture at full size before you attach it.

## Commits

One change per commit, with a [Conventional Commits](https://www.conventionalcommits.org/) subject (`feat:`, `fix:`, `docs:`, `test:`, `ci:`, `refactor:`, `build:`, `chore:`) and a body that says what changed and why.

## Releases

The version is `package.json`'s: `macos/build.sh` puts it into the Mac app, so `macos/Info.plist` has none to keep up to date. For 1.4.0:

1. In `CHANGELOG.md`, move what's under Unreleased to a section `## [1.4.0] - 2026-12-31` (with the day's date), and add its link at the end of the file.
2. `npm version 1.4.0 --no-git-tag-version` sets `package.json` and `package-lock.json` together, and writes the version the About page shows (`src/frontend/shell/version.ts`).
3. `node macos/release.mjs v1.4.0` prints the notes the release will have, or says what's still wrong. (With `page` before the tag, it adds the install steps that go below them.)
4. Commit, get it onto `main`, wait for CI there, and [rehearse the release](#rehearse-it).
5. Tag that commit: `git tag v1.4.0 && git push origin v1.4.0`.

The release workflow runs CI again and checks the tag the same way: one that isn't `v` and three numbers, doesn't match `package.json`, or has no notes in `CHANGELOG.md` is refused before the release is built. Then it builds the Mac app, opens it against the real AniList, packs it as a `.dmg` and a `.zip` with a `.sha256` for each, checks them, and publishes them with those notes. The app is signed ad hoc and not notarized. The Homebrew cask downloads the `.dmg` and its daily update reads the `.dmg.sha256`, so their names and layout stay as they are.

### Rehearse it

`npm run build:mac && ./macos/package.sh` makes the same files here, in `build/release/`, and checks them: the version, both chips, the signature, the link to Applications and the checksums. It opens no window. `./macos/package.sh check <folder>` checks files you already have, against `package.json`'s version.

On GitHub, a dry run does everything a release does, except publishing: **Actions › Release › Run workflow**, or

```sh
gh workflow run release.yml --ref main                     # with the self-test against the real AniList
gh workflow run release.yml --ref main -f selftest=false   # without it, say when AniList is down
```

There's no tag yet, so it checks the version `package.json` has at that moment, with that version's notes: before the bump that is the last release again, after it the next one. Look at the run's summary, which has the checksums and the text of the release, and download **release-files** (kept for 7 days) to try the `.dmg`. A dry run can't publish: the job that does only runs for a pushed `v*` tag, and only that job may write to the repository.

Start it when `main`'s CI has finished. The two share one queue, in which GitHub keeps a single waiting run and cancels the one before it.
