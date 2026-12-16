# Reliability audit: account changes, late answers, lost writes (Phase 2A)

Base: `f084ec3d` (main after Phase 1). Scope: account changes before and during list edits and reads, late answers,
partial or interrupted sync and how to recover, writes whose fate is unknown, browser resends, and issue #11 (Shared
carriage and a private friend). Only tests and this record were added; no app code changed.

**How to read the evidence.** Every test here is offline. AniList and Simkl are the fixtures (`tests/support/`) or a
stand-in `fetch`, so a test shows what *the app* does with an answer the test made up, never what AniList does. Known
bugs are written with `knownBug()`: the suite stays green, `summary.json` lists them, and each test fails once its bug is
fixed. The transport observation in A6 is not a test and is not run by any suite.

Severity: **high** = a write to the wrong account or lost list data; **medium** = a wrong sign-out or a wrong state the
rider can't easily see; **low** = misleading text or stale display, with writes still safe; **info** = no defect found.

## Findings

| | Severity | What | Status |
|---|---|---|---|
| A1 | medium | A late "Invalid token" for account A, answered after B signed in in another tab, signs B out | reproduced, known bug |
| A2 | medium (if AniList answers 401) | #11: any 401 error, including one about a friend's list, signs the rider out | app behaviour reproduced; AniList's answer unknown |
| A3 | low | Rapid rating: a score whose answer was lost is shown as not saved and put back in line | reproduced, known bug |
| A4 | low | Home, the show page and My pass: a +1 or status change whose answer was lost shows only the raw error | reproduced (Home); writes safe |
| A5 | low | A read answered after a save puts the pre-save answer back in the cache for up to 5 minutes | reproduced, known bug |
| A6 | low | Chromium silently resends a POST when a reused connection closes before any reply byte | observed outside the suite |
| A7 | info | An HTTP 401 without GraphQL errors fails as "empty response" and doesn't sign you out | pinned |
| A8 | info | A Simkl backup that stops partway sends nothing more and offers Check | pinned |

### A1: a late login error signs out the account that signed in since (medium)

- **Reproduction:** in `tests/backend/integrations/anilist/login-errors.test.mjs`, "a late 'Invalid token' for A…". A
  request leaves with A's login. Another tab signs in as B before this tab's `storage` event arrives. The answer then
  says A's login is invalid, and the stored login (B's) is cleared.
- **Cause:** `gql.ts:79-82` calls `logout()` on any 401 or `invalid token` error. It doesn't check that the request
  carried a login, or that the login is still the one it carried. `logout()` clears shared `localStorage`, so every tab
  is signed out.
- **Reach:** only in a browser with two tabs, when the answer is handled before the `storage` event. `session.ts:30`
  usually reloads the tab first. The Mac app has one window (`macos/Animetro.swift:180`). Nothing is written to the
  wrong account and no list data is lost.
- **Smallest remedy:** in `gql()`, keep the token put in the request's header (`gql.ts:63`, read before the
  rate-limit wait at `gql.ts:65`). When the answer is handled (`gql.ts:79-80`), log out only if the request carried a
  token **and** that token is still `token()`. Equality alone isn't enough: a username-only rider sends no token and
  has none stored (`null === null`), so a 401 would still clear the saved username (`session.ts:43-44`). That is one
  condition in the shared `gql.ts`. Tradeoff: if B's login is really expired too, that is found on B's next request
  instead.

### A2: issue #11, a friend's private list (medium if AniList answers 401; otherwise none)

- **App behaviour (reproduced):** Shared carriage asks for the friend's list with your login, because `User` and
  `MediaListCollection` both make the query personal (`lists.ts:10`, `lists.ts:19-22`). If that answer carries a 401 error, `gql()` signs you out and the page reloads
  logged out, instead of saying the list can't be read.
  - Node: `login-errors.test.mjs`, "a 401 error about a friend's list (simulated…)".
  - Browser: `tests/e2e/carriage.spec.mjs`, "a 401 about a friend's list (simulated) signs you out", in Chromium and
    WebKit.
  - A username-only rider would lose the saved username the same way (`session.ts:43`). This is from reading the code,
    not tested.
- **Control (reproduced):** with the fixtures' answer, the map says "…'s list is private" and you stay signed in. The
  fixtures answer `Private User` (404) next to the user, `anilist.mjs:102` (`carriage.spec.mjs`, first test). Your own
  expired login still signs you out, as it should (`services.spec.mjs:15`; `login-errors.test.mjs`, "control").
- **Unknown:** which answer AniList gives for a private user's `MediaListCollection` asked with a login. The fixture's
  404 is our reading, not a recording. `test:live` can't answer it: it carries no login and refuses questions about
  people. It needs a person with a login and a known private account. No account was probed for this audit.
- **Remedies, for the owner to choose:**
  1. Leave it until AniList's answer is known. No change; the risk stays if AniList uses 401.
  2. An option on `gql()` that reports an auth error instead of logging out, used by `findRider` and by the friend's
     `mapList` call (`mymap.ts:88`; your own list goes through the same function, `mymap.ts:45`). It's small, but each
     caller must remember it.
  3. On a 401 for a request that doesn't ask for `Viewer`, ask `Viewer{id}` fresh before logging out. This doesn't
     cover A1 by itself: A1's late error comes from a `Viewer` request, which this leaves out. The confirming request
     can also be answered after the login changed, because it may wait for rate-limit room (`gql.ts:65`). So it is
     only safe together with A1's guard on every request, `Viewer` included, checked when the answer is handled,
     after any wait. A username-only rider's confirming request carries no token, so it needs A1's "carried a
     token" condition too. Cost: one more request on every 401 that isn't about `Viewer`, friends' lists included.

  Recommended: A1's guard now, plus 3 or 2 once the product owner decides. A1's guard and options 2 and 3 change the
  shared `gql.ts`; option 1 changes nothing. The decision belongs to the owner.

### A3: Rapid rating says "not saved" for a score that may be saved (low)

- **Reproduction:** in `tests/e2e/rate.spec.mjs`, "a score AniList saved but whose answer was lost…". AniList stores
  the score and the page shows "Couldn't save … AniList returned an empty response." Then it puts the show back in line.
- **Cause:** `rating.ts:56-58` and `rate.ts:154-166` treat every error that isn't a 429 as a failure. After an account
  change, `paintStopped()` (`rate.ts:119`) lists such a score under **Not saved**.
- **Effect:** the claim can be false. Rating the show again sets the score to the newly pressed value with no check
  first (`rating.ts:54`). It overwrites whatever is there, including a score changed in another tab, app or device
  since the first write. It sends no status or progress, and nothing is written to another account.
- **Remedy:** report it the way + Planning does since Phase 1 (sent, unconfirmed), and leave the show rated. The
  wording and the queue's behaviour are the product owner's call.

### A4: Home, the show page and My pass: an unconfirmed change shows only the raw error (low)

- **Reproduction:** in `tests/e2e/home.spec.mjs`, "+1 whose answer is lost…". AniList saves episode 5, and the page
  says "AniList returned an empty response." and keeps showing episode 4. The next +1 checks first, finds episode 5,
  says "changed somewhere else", and logs nothing. One save, never resent.
- **Cause:** `notSaved()` (`plan.ts:26`) ignores `r.unconfirmed`. It is used by `home.ts:224`, `anime.ts:245` and
  `pass.ts:216`; only Home was tested.
- **Remedy:** say "may have been saved" and offer Check list, as the line page does.

### A5: a late read re-caches what a save just changed (low)

- **Reproduction:** in `login-errors.test.mjs`, "a read that left before a save…". A list read is in flight, a save
  clears the cache, and then the read's older answer is stored as new.
- **Also from reading the code:** a save with no usable answer (lost, unreadable, or every result null with errors)
  doesn't clear the cache. A partly confirmed save does (`gql.ts:83-87`).
- **Effect:** stale progress on screen for up to 5 minutes in that tab (the cache is per tab, `cache.ts:3-4`).
  - A fresh Check list doesn't change that. Its question also asks for `Viewer` (`checked-save.ts:30`), so its answer
    is stored under its own key, and it evicts or refreshes no other cached read (`gql.ts:54`, `gql.ts:87`).
  - After a lost save, a page or a reload can show the old state again until those 5 minutes end, even after Check
    list has shown the new value.
  - Every status or progress save checks the list fresh first (`checked-save.ts:125`, `fresh: true`), so no stale
    status or progress write follows. Scores aren't checked, but Rapid rating reads its list fresh (`rating.ts:24`).
- **Remedy:** a counter that every mutation attempt bumps (success or not). A read caches its answer only if the
  counter is unchanged since it left. This touches `gql.ts` and `cache.ts`. It stops late reads from being cached; it
  doesn't evict what was cached before a lost save.

### A6: the browser resends, the app doesn't (low)

- **App (pinned):** `login-errors.test.mjs`, "a save whose connection fails…". `gql()` sends a save once whether the
  connection fails, the answer is cut off after the headers, or AniList answers 500. The only resend in the app is
  `saveScore()` after a 429, which by design means nothing was saved (`rating.ts:47-59`). `saveChecked()` reports the
  first two cases as `unconfirmed` (`checked-save.ts:146-154`). `world.lose()` cuts answers after the headers on purpose
  (`guard.mjs:86-88`), so the stable tests never meet a browser resend.
- **Browser (observed, not a test):** a loopback server and the pinned headless browsers, three runs each, run once on
  this machine on 2026-12-16. A `fetch` POST after a warm-up GET:

  | Server does | Chromium 160 | WebKit 27.2 (Playwright) |
  |---|---|---|
  | closes a **reused** keep-alive connection before any byte | **received twice**; the page sees only the second answer, 200 | received once; rejected |
  | closes a **fresh** connection before any byte | once; rejected | once; rejected |
  | sends the headers and part of the body, then closes | once; the body fails to read | once; the body fails to read |

  This matches Phase 1's two mock writes. The page can't tell that it happened.
- **Why it's low today:** every AniList write is absolute (`status`, `progress`, `score` set to a value), so the
  replay repeats the same values once the connection has closed. If nothing changed in between, the result is the
  same. An edit made elsewhere in between is overwritten for the fields sent, and the replay skips the app's fresh
  check. For example, a replayed + Planning could move a show completed elsewhere back to Planning. The delay between
  the copies wasn't measured.
- **Unknown:**
  - whether AniList records a second list activity for it;
  - what Simkl's `/sync/history` does with a repeat;
  - how often real connections hit this case;
  - whether WKWebView in the Mac app behaves like Playwright's WebKit.
- **Remedy:** none in the transport. Keep every write absolute, never relative such as "+1 on whatever AniList has";
  this could become a sentence in CONTRIBUTING. To repeat the observation: a Node `http` server on `127.0.0.1` closes the
  socket of a POST that arrives on a reused connection, and you count the POSTs it receives. The browser is launched
  with `PLAYWRIGHT_BROWSERS_PATH=.playwright`. Keep this out of the test suites: it bypasses the guard, and its result
  depends on the browser's connection reuse.

### A7: an HTTP 401 with no GraphQL errors (info)

`login-errors.test.mjs` pins this. Only `errors[]` is read (`gql.ts:79`), so a bare 401 fails as "AniList returned an
empty response." and you stay signed in. If AniList ever answered an expired login like that, the rider would see that
message on every page instead of being asked to log in again. The fixtures model expiry as 400 "Invalid token".
Unknown which one AniList sends today.

### A8: Simkl backup, partial and interrupted (info)

`tests/e2e/simkl.spec.mjs` pins the last two tests:

- A write Simkl fails stops the backup. What came before is kept, nothing after is sent, the failed write isn't resent,
  and Check is offered.
- A write Simkl took whose answer was cut off counts as sent.

The fixture's library doesn't take writes in, so a second Check isn't shown to plan only what is left; `plan.ts` builds
from Simkl's library, so it should.

One product question, not a defect: the Simkl login isn't tied to an AniList account (`sync/settings.ts`). After
switching AniList accounts, a backup sends the new account's list to the same Simkl account. The preview shows what will
go first.

## Ruled out

| Ruled out | Evidence |
|---|---|
| **A status, progress or score saved to the wrong account**, by a checked save or Rapid rating | `saveChecked()` checks the account after every wait, and last right before the save, with nothing awaited between that and `gql()` reading the token (`checked-save.ts:120-143`, `gql.ts:61-63`); `saveScore()` likewise (`rating.ts:47-55`). Covered by `save-checked.test.mjs`, `acceptance.test.mjs:66`, `rating.test.mjs`, `plan.test.mjs` (races 3), `home.spec.mjs` "another account signing in mid-save", and `rate.spec.mjs`. A save already in flight carries the old login, so it lands on the account that made it. |
| **A late answer for A served to B from the cache** | The cache key includes the login (`gql.ts:54`); `login-errors.test.mjs`. |
| **A save resent by the app** after a dropped connection, a lost answer or an error | `login-errors.test.mjs`; `line.spec.mjs:11`; `home.spec.mjs` "+1 whose answer is lost". |
| **Data loss on AniList from an interrupted Simkl backup** | Simkl only takes writes (`sync/simkl.ts`); AniList is never written (`simkl.spec.mjs`). |

## Still unknown

- AniList's answer for a private user's list asked with a login (A2).
- Whether AniList ever answers an expired login with a bare HTTP 401 (A7).
- How often Chromium's resend happens against AniList, its side effects, and WKWebView's behaviour (A6).

## Test notes

- `tests/support/known-bug.mjs` gives plain Node tests `knownBug(t, why, check)`. Their known bugs now reach
  `summary.json` too.
- `home.spec.mjs` "another account signing in mid-save" matches on `r.personal`, which the match object doesn't have
  (`world.mjs:67`), so it holds every Viewer lookup. That is harmless there, but not what it says.
