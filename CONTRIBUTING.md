# Contributing

Thanks for wanting to help. A few things worth knowing first.

**This project was written entirely by AI** (Claude Opus 5.5) at the repository owner's direction. Contributions from people are welcome; just know the code hasn't had a human review, so a careful eye is valuable.

## Setup

You need Node 20 or later. For the Mac app, Xcode or the Command Line Tools (`xcode-select --install`).

```sh
git clone https://github.com/lonlydwolf/animetro.git
cd animetro
npm ci             # dev tools only (TypeScript, ESLint); the app itself has no runtime dependencies
npm start          # compiles src/ into web/js/ and serves web/ at http://localhost:5180, to this computer only
```

In the browser, keep `npm run watch` running so every save recompiles. Mac app: `./macos/dev.sh` compiles and watches `src/`, then runs the app against the files in `web/`, so edits only need ⌘R in the app. Right-click › Inspect Element opens Safari's Web Inspector (only under `dev.sh`; release builds leave it off).

## Before you open a pull request

```sh
npm run typecheck
npm run lint
npm test
./macos/test.sh                           # only if you touched the Mac app: Swift unit tests, no internet needed
./macos/build.sh && ./macos/selftest.sh   # ...and launch the built app (needs the network: it asks AniList)
```

CI runs the same checks, plus a secret scan.

- Keep the stack plain: HTML and CSS in `web/`, scripts in TypeScript in `src/`, compiled by `tsc` one file to one ES module in `web/js/`. No framework and no bundler. A runtime dependency needs a strong reason.
- Let the types do their job. AniList's data is typed in `src/anilist.ts`, and `gql<T>()` takes the shape a query asks for. No `any`. A non-null `!` or a cast needs a comment saying why it holds. An element a page can't work without is `$()` (it throws if it's missing), one that may be absent is `$maybe()`.
- Logic without DOM or network access lives in its own module (`backend/library/odds.ts`, `backend/watch-order/order.ts`, `backend/map/lines.ts`, `backend/discovery/picks.ts`, `backend/history/year.ts`, `backend/profile/rider-tier.ts`, …) and gets a test in `tests/`. Code that only names a show or escapes text imports `title.ts` or `frontend/shell/escape.ts`, which load without `api.ts` and its login start-up. The tests import the compiled modules from `web/js/` (`npm test` builds first).
- Features are moving into `src/frontend/<feature>/` (what a screen shows and does) and `src/backend/<feature>/` (its data and rules), one at a time: My pass first (`frontend/profile/`, `backend/profile/`), then Home, the anime page and Rapid rating (`frontend/home/`, `frontend/anime/`, `frontend/rating/`, reading through `backend/library/` and `backend/anime/`), then the watch-order line (`frontend/watch-order/`, `backend/watch-order/`), My map (`frontend/map/`, `backend/map/`), For you, Search, Explore and the gacha (`frontend/discovery/`, `backend/discovery/`), History and Ticket stubs (`frontend/history/`, `backend/history/`), the departures board, episode lists, recaps, Opening jingles and the quiz (`frontend/episodes/`, `frontend/jingles/`, `backend/episodes/`, `backend/jingles/`), and Backup sync (`frontend/sync/`, `backend/sync/`). What every page shares lives in `frontend/shell/`, one small module per job (`dom.ts`, `escape.ts`, `labels.ts`, `cards.ts`, `messages.ts`, …): import the one you need, and keep a helper only one feature uses beside that feature. A moved screen asks its backend feature for data instead of calling `gql()` itself, and imports a backend feature only through its `index.ts`; backend modules never import anything from `frontend/`, and their pure rules are tested in plain Node, without `tests/setup.mjs` (see `tests/backend/`). ESLint enforces this for code that has moved.
- Every change to the status or progress of a list entry goes through `backend/library`: a screen builds the change with its rules (`nextEpisode()`, `watchedUpTo()`, `markCompleted()`, `chooseStatus()`) and saves it with `saveChecked()` or `addToPlanning()`. Those write only if AniList still has the entry the screen showed when you clicked, and only as the account that clicked. AniList's save takes no condition, so an update from elsewhere that lands between that check and the save can still be overwritten. `tests/list-writes.test.mjs` fails if anything else calls `saveEntries()` or writes a status or progress itself. Rapid rating's scores are saved by `backend/library/rating.ts` (`saveScore()`) without that check, one after another in the background. `tests/list-writes.test.mjs` also fails if a `SaveMediaListEntry` appears anywhere else; the one exception is `saveEntries()`'s mutation in `api.ts`, the transport behind `saveChecked()`.
- What differs between a browser and the Mac app is a platform action in `src/platform/` (`saveImage()`, `matchWindowLook()`, …), implemented per host in `platform/browser/` and `platform/macos/`. Pages use the action, never a host's folder, and only `src/platform/macos/bridge.ts` sends the Mac app messages (`window.webkit.messageHandlers`); `macos/Animetro.swift` checks each one. ESLint enforces both across `src/`.
- Never commit API keys, client secrets or tokens. Client IDs stay out too, with one exception: the Mac app's AniList client ID (`56211` in `src/api.ts`), which the owner registered for the redirect `animetro://auth`. It's public by design: Animetro uses AniList's implicit grant, which has no client secret, so none is ever used or committed. Everyone else (the web version, other clients) pastes their own ID, which stays in their browser.

## Commits

One change per commit, with a [Conventional Commits](https://www.conventionalcommits.org/) subject (`feat:`, `fix:`, `docs:`, `test:`, `ci:`, `refactor:`, `build:`, `chore:`) and a body that says what changed and why.

## Releases

Add the version's notes to `CHANGELOG.md`, update `version` in `package.json`, then tag: `git tag v1.2.0 && git push origin v1.2.0`. The release workflow runs CI, builds the Mac app and publishes it with that CHANGELOG section as the notes.
