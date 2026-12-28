# Working on Animetro

For coding agents, and anyone who wants to change or review Animetro without it taking over their computer. [CONTRIBUTING.md](CONTRIBUTING.md) has the code's own rules; this is how to check your work.

Nothing below opens a window, takes the focus, makes a sound, uses the clipboard, reads anyone's account or sends a request to a real service, except `test:live`, which says so and counts.

## Set up

```sh
npm ci
npm run test:setup    # the pinned Chromium and WebKit, into .playwright/ here (about 550 MB, once per checkout)
npm run test:doctor   # is everything there? what to do if not
```

After that, no test needs the network. Needs Node 20 (from 20.19), 22 (from 22.13), or 24 or later, and `openssl`; the Mac tests need macOS 14 and the Command Line Tools.

## Check your work

| Command | What it checks | About |
|---|---|---|
| `npm run test:fast` | Lint, and all plain Node tests | 10 s |
| `npm run test:e2e` | Every page and the main features, in headless Chromium and WebKit | 3 min |
| `npm run test:mac` | The Mac app's Swift code around a real web view, what `macos/build.sh` packages, and the `.dmg` and `.zip` of a release | 2 min |
| `npm run test:visual` | Twelve pictures of pages whose layout breaks easily | 10 s |
| `npm run test:review` | All of these. One that can't run here is listed as skipped, with the reason | 5 min |
| `npm run test:simkl` | Only what the others leave out: Simkl backup sync as it is when it's on. See ["Backup sync's tests"](#backup-syncs-tests) | 20 s |
| `npm run test:all` | `test:review`, then `test:simkl`: every test there is, each once | 5 min |

One check isn't among them because it opens the app: `npm run test:startup`, which runs on GitHub's Mac and refuses to start anywhere else. See ["The packaged app, opened"](#the-packaged-app-opened).

Narrow a run down while you work: `npm run test:fast -- tests/backend/sync/plan.test.mjs`, `npm run test:e2e -- home.spec.mjs --project=webkit`, `npm run test:e2e -- rate.spec.mjs:13`, `npm run test:mac -- app.spec.mjs --test-name-pattern="share card"`.

`npm start` and `npm test` (the unit tests of `test:fast`) write to `web/js/`, so run one at a time; the `test:*` commands don't share it.

**Every run is its own.** It copies the app's sources as they are at that moment, builds the copy in a temporary folder, uses ports of its own, and removes it all when it ends, is interrupted or times out. (The browser and Mac tests themselves are read from the checkout, so don't edit those while they run.) Two agents can test the same checkout at once; a run that sees another one uses one browser at a time instead of two. It sees every run of yours on this computer, from any checkout and with any `TMPDIR`: they are all in `/tmp/animetro-tests-<your user's number>/`. What a killed run left behind is cleared by the next: its folder, and the processes that were written down, still have its `ANIMETRO_TEST_RUN` in their environment, or were started by one of those. So never start a detached process with an emptied environment: nothing could tell whose it is.

**What a run leaves** is in `build/test-results/<run>/` (ignored, the last 12 are kept):

- `summary.json`: passed, failed and *skipped* checks, known bugs, requests by service (`mocked`, `blocked`, `live`), and for each failure the command that runs just that again and its files
- `<step>.log`, and for a failed browser test its screenshot, `network.json`, `console.json` and a `trace.zip` (`npx playwright show-trace <file>` opens a window, so leave that to a person; the folder has the page as text in `error-context.md`)
- for a failed picture: expected, actual and the difference

**Evidence.** When you report work, give the command, the `summary.json` verdict and the counts, and name what was skipped. Say which kind of check it was: a fixture saying yes is not AniList saying yes, and the driver is not the app on a screen (see "What isn't covered").

## Backup sync's tests

Backup sync to Simkl is paused by one switch, `src/backend/sync/switch.ts`. Its tests are in two suites ([tests/support/suites.mjs](tests/support/suites.mjs)):

- **Everyday** (`npm test`, `test:fast`, `test:e2e`, `test:review`): that the pause holds. No login, renewal, read or write reaches Simkl, what is stored is only removed when you ask, and AniList stays signed in (`paused.test.mjs`, `simkl-paused.spec.mjs`). Besides, any browser or Mac app test whose page asks Simkl for anything fails, whatever it is about.
- **Dormant** (`test:simkl`, and with the rest in `test:all`): backup sync switched on in the tests' own copy, against the made-up Simkl. What a backup would send, the login and its renewal, one write a second, rate limits, and a backup that stops partway.

Run `test:simkl` when you change backup sync or something it uses. A dormant file you name runs in the ordinary commands too: `npm run test:fast -- tests/backend/sync/simkl.test.mjs`, `npm run test:e2e -- simkl.spec.mjs:42`. A new test that switches backup sync on goes in the `DORMANT` list in `suites.mjs`; `tests/harness/suites.test.mjs` fails if it isn't there.

In CI, the dormant tests have a job of their own. Only a pull request can skip it, and only if every file it changes is known not to matter to backup sync. `main` and releases always run it.

**Before backup sync is switched back on**, `npm run test:all` has to pass with it on. In the same change: set the switch, empty `DORMANT` so that these tests run every time again, take out the swap (`tests/support/backup-sync*.mjs` and what uses it), and replace the tests of the pause. `suites.test.mjs` fails while the switch is on and tests are still dormant.

First find out whether writes can reach Simkl less than a second apart. The app spaces them by when it sends them, and a delayed first write can close the gap: with only the first one stalled for 150 ms, the guard logged two writes 952 to 959 ms apart, though the app had sent them at least 1099 ms apart. That is a risk, not proof of what Simkl would see, since the guard logs a request only once it has read its body and has the answer. So test delayed writes, a delayed first one among them, with the time each was sent and the time it was received recorded separately, and fix any spacing that turns out too short.

## No real requests

The tests' browsers, and the Mac driver, have one way out: the *guard* ([tests/support/guard.mjs](tests/support/guard.mjs)), a server on this machine that is their proxy. It answers as AniList, Simkl, Kitsu, AnimeThemes, the picture and sound servers and YouTube from [tests/support/](tests/support/), and refuses everything else. It contains no code that opens a connection, so a missing fixture can't become a real request. A test whose page was refused anything fails, whatever else it checked, even if the page swallowed the error. The tests' own Node code, Playwright's included, runs with sockets and name lookups closed ([no-network.mjs](tests/support/no-network.mjs)); trying one fails the run too.

`blocked … missing fixture` means your change asks for something new. Add it to the fixture, not around it:

- AniList: the field in [anilist.graphql](tests/support/services/anilist.graphql) (only if AniList really has it), its answer in [anilist.mjs](tests/support/services/anilist.mjs)
- AnimeThemes: the same, in [animethemes.graphql](tests/support/services/animethemes.graphql) and [animethemes.mjs](tests/support/services/animethemes.mjs)
- another service: its file in [tests/support/services/](tests/support/services/); a new host also goes in [hosts.mjs](tests/support/hosts.mjs) and the pages' Content-Security-Policy, which a test compares

**Data is invented.** The shows and accounts are in [catalog.mjs](tests/support/catalog.mjs): `guest`, `rider` (can write), `other` (a second one), `reader` (a username, read only), `empty`, `large`, `private`. Never put a real profile, token or client ID in a fixture. It is always 12 May 2026, 10:00 UTC.

**Things going wrong** are a call on the test's `world` ([world.mjs](tests/support/world.mjs)): `offline('anilist')`, `rateLimit('anilist', { seconds: 2 })`, `fail('simkl', { status: 500, match })`, `expired.add(token)`, `hold('anilist', { match })`, which keeps an answer back until you `release()` it, and `lose('anilist', { match })`, which lets the service do its part (a save is saved) and then cuts its answer off halfway, so the page can't read it. Use `hold` for races; never sleep and hope. `world.writes` has every save that went through.

**Secrets are hidden** in everything a run writes: its output, reports, logs and recordings ([redact.mjs](tests/support/redact.mjs)). `[redacted]` in a failure stands for whatever followed a name like `token`, `client_id` or `code`, and it hides too much rather than too little. Playwright's own files for a failed test (trace, pictures, the page as text) hold the made-up logins as they are; a real one has no way in.

**A bug you find but shouldn't fix** goes in as `knownBug(why, check)`: the suite stays green, the summary lists it, and it fails once the bug is gone (browser tests: from [fixtures.mjs](tests/e2e/fixtures.mjs); plain Node tests: `knownBug(t, why, check)` from [known-bug.mjs](tests/support/known-bug.mjs)).

### Asking the real services

```sh
npm run test:live -- --service anilist --budget 5
```

Only when a person asked for it, or a fixture's shape is in doubt. It sends a few fixed, public, read-only questions ([probes.mjs](tests/live/probes.mjs)); the first checks that AniList still has every field the fixtures use. The budget (at most 20) counts every request, redirects and retries too. All agents on the computer share one queue, a pause between requests, 60 an hour per service, and any break the service asked for. If the record of earlier requests is damaged it sends nothing and says which file to look at. It parses each query and refuses writes and anything the fixtures' schemas don't show to be about shows rather than people, has no way to carry a login, only talks to listed hosts, and refuses to run in CI. Simkl isn't offered: everything it answers is somebody's.

`--record <folder>` keeps the answers as fixtures, cleaned of secrets ([recordings.mjs](tests/support/recordings.mjs)); `importAnswer()` does the same for JSON you already have. Only questions known to be public are kept: AniList and AnimeThemes fields about shows, and Kitsu's mappings and episode lists. A test uses them only if it says `world.recordings = load(folder)`. Read one before you commit it.

## The Mac app without its window

`npm run test:mac` builds [macos/driver](macos/driver/main.swift): the app's real `App` and `Files` classes around a real WKWebView, with no window, Dock icon or saved data. Opening a link, showing a Save dialog, coloring the title bar and asking before you leave become events a test can read. To look around yourself:

```sh
npm run -s mac:driver <<'END'
{"do":"open","page":"pass.html","as":"guest"}
{"do":"click","selector":"a","text":"Log in with AniList"}
{"do":"wait","selector":".ic-who","text":"test_rider"}
{"do":"snapshot","name":"logged-in"}
{"do":"quit"}
END
```

One JSON object a line in, one out: `{"ok":true,"result":…,"events":[…]}` or `{"ok":false,"error":…}`. `{"do":"help"}` lists the steps. Keep stdin open to go on step by step. `open` waits until the page has its data, not just until it loaded. The last line is the verdict: if a step failed, or the page was refused something or threw an error, `ok` is false and the exit code is 1.

Clicks and typing are events made inside the page. A step that needs a real window (menu shortcuts, Tab, choosing a file, dragging) fails and says so. Don't work around that with AppleScript, screen capture or by opening the app.

**Never run `macos/selftest.sh`, `macos/dev.sh` or Animetro.app to check your work.** They open on the person's screen and use the real AniList. The release workflow runs the self-test. `macos/package.sh` is fine: it packs the built app as a release does and checks the files. It mounts its `.dmg` for a moment, where neither Finder nor the desktop shows it.

## The packaged app, opened

Three checks look at the Mac app, and each sees something the others can't:

| | Where | Opens the app | Network |
|---|---|---|---|
| `npm run test:mac` | Anywhere with macOS, and CI | No: its code in the driver, and the package's contents, on its own and in a release's files | The guard, with fixtures |
| `npm run test:startup` | Only GitHub's Mac, in the Mac job of every CI run | Yes: the program people get, its window and its own files | Closed. Everything is refused |
| `macos/selftest.sh` | Only the release workflow (in a dry run, unless it's unticked), or a person who wants it | Yes | The real AniList |

`test:startup` ([startup.mjs](tests/mac/startup.mjs)) starts the packaged program with `ANIMETRO_SELFTEST=offline:<port>`. Before there is a page, the app points the page's requests and its own at that port of the same computer, where they are refused and written down. It loads home logged out, prints one line about it and quits; it takes no commands. The check fails if the app crashes, hangs or prints anything else, if home or the window isn't there, or if it asked for a server that starting up doesn't need. A peer connection or a link to the browser wouldn't come by that port, so the app stops those itself and reports them, which fails the check too. It also fails if the requests that are always made didn't arrive, because then they went somewhere else. A start-up that should ask for something new needs it in the list in that file.

Don't try to get around the refusal to check your work here. Push, and read the Mac job; `tests/harness/startup.test.mjs` tries the check itself on stand-ins.

## Pictures

`npm run test:visual` compares twelve pages with `tests/e2e/baselines/<platform>/`: narrow and wide, dark and light, in the pinned Chromium, with fixed fonts, data, clock and language. A picture may differ in 0.05% of its pixels.

When one differs, look at `expected`, `actual` and `diff` in the results first. Only if the change is meant: `npm run test:visual -- --update`, look at every changed file, commit it with the change that caused it, and say so. Nothing updates them by itself, and CI can't.

Systems draw text differently, so each has its own pictures and only macOS has any so far. Elsewhere `test:visual` fails and `test:review` lists it as skipped. In CI the comparison is for information: the runner's macOS may differ from the one they were made on.

## What isn't covered

- **The app on a screen**: its window, title bar, menus and their shortcuts, the real Save dialog, full screen, zoom, restarting after a crash. CI's `test:startup` only shows that the packaged program starts, with a window and home in it; the rest needs a person.
- **Real input and drawing in the driver**: without a window WebKit pauses animation frames (a timer stands in) and scroll-into-view loading, calls the page hidden, and won't load sound. Infinite scrolling and the jingles are tested in the browsers instead. The driver also uses this computer's time zone. It always starts in dark mode, whatever the Mac is set to.
- **Sound**: the files are silence, and nothing is played aloud. A browser without Ogg Opus (the WebM fallback) is only unit-tested.
- **The services themselves**: the fixtures are our reading of them. `test:live` compares some of it.
- **One gap in the wall**: WebKit, in the browser tests and the Mac driver, may open a bare connection (no request, nothing sent but the start of TLS) to a server on *this* machine if a page asks to `preconnect` to it. It can't leave the machine, and no Animetro page does it.

## Version control

Small commits, one concern each, as CONTRIBUTING.md describes. Run `npm run test:fast` before each and `npm run test:review` before you hand over. Don't commit anything from `build/` or `.playwright/`.
