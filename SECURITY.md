# Security

## Reporting a problem

Please report security issues privately through GitHub: **Security › Report a vulnerability** on this repository. Don't open a public issue for them. You'll get a reply as soon as the owner sees it.

## What Animetro stores

Animetro has no server and no analytics. Everything is fetched live, straight from your browser or the Mac app: shows and your list from AniList, episode titles, summaries and pictures from Kitsu, and themes from AnimeThemes, if you turn Opening jingles on. Some episode pictures come from Crunchyroll, and trailers from YouTube.

Kitsu is asked when you open an anime page's Episodes tab or a recap is shown. It gets the show's AniList or MyAnimeList ID and which episodes to look up, never your login or username.

The Mac app also asks GitHub which release of Animetro is the latest: by itself when a page opens, at most once a day (again after an hour if that failed), and when you press **Check for updates**. The app asks, not the page, and sends no login, cookie or anything about you or your Mac beyond what any connection shows (your IP address). In a browser this never happens.

On your device only:
- your AniList login token or username, and in a browser the AniList client ID you entered (the Mac app uses Animetro's own)
- your AniList profile (ID, name, the addresses of your pictures and profile, profile color), when it was fetched, and a fingerprint of that and your login (not the token), so nobody else signed in here is shown it. A new visit starts with it and asks AniList for it again behind that. It's never what decides whether you can change your list: your login is. It's deleted when you disconnect, when your login expires or when another account signs in, and isn't used 30 days after it was fetched: the next time Animetro is opened, it's deleted
- your settings: 18+, blur, chimes, recaps, Opening jingles, livery, light or dark, episode view
- list changes AniList never confirmed (a status, episode, **+ Planning** or score whose answer was lost): for each, your AniList user ID, the show's ID, the values sent and the ones they replaced, and when. No token, name or answer. They're kept for the account that made them, never shown to or checked as another, and only so Animetro can look at your list once more to find out what happened; nothing is ever resent. Each is removed as soon as that's known, and after 7 days at the latest. Three kinds of mark, with your user ID and times only, keep other open tabs from undoing what one did: that a change's one automatic check was used, and that a check settled it (both kept until the change's 7 days are up), and when you disconnected (kept 7 days). What a check found out is told to the app's other open tabs in memory, to show it there, and isn't stored
- in the Mac app: when it may next look for a newer version, and the version and notes of one it found
- how many requests AniList last said it still allows, out of how many, and the times that go with it (when it said so, when it counts anew, and until when to wait after it turned one away), so the next page and other tabs keep to its limit too. Numbers and times only, nothing about who asked or what
- for the current tab only: AniList answers from the last 5 minutes, and which login it has asked for the profile of (a fingerprint of the token, or the username)

In a browser this is the site's local storage; the Mac app keeps it in `~/Library/WebKit/local.animetro` (quit the app and delete that folder to reset it). The Mac app also remembers its window colors and page zoom in its preferences.

**Disconnect** on My pass clears your login and your profile and, after asking if there are any, your list changes AniList never confirmed. A login that expires keeps those changes, for when the same account logs in again. AniList's request count stays, as it says nothing about you. Either way, only on this device: Animetro doesn't cancel the token with AniList, so it stays valid until it expires (AniList tokens last a year). To cancel it, revoke Animetro in AniList under **Settings › Apps**.

Nothing in this repository contains anyone's keys or tokens. The one ID it does contain is the Mac app's AniList client ID (56211), which is public by design: AniList's implicit-grant login, which Animetro uses, has no client secret, and none exists in this repository or the app. CI scans the whole git history for leaked secrets on every push to `main` and every pull request.

## How your login is protected

- Your AniList token is only sent to AniList, and only with requests about you (your lists, stats and saves). Public lookups go without it: the names of shows in My pass's **Pending changes** are one, so AniList is asked about those show IDs, 50 at most at a time, without being told whose they are.
- A login is only accepted if Animetro started it (OAuth `state`), so a crafted link can't sign you in as someone else.
- Logins use AniList's implicit grant (`response_type=token`), so no client secret is involved. In the Mac app AniList sends the token to `animetro://auth`, the address Animetro's client is registered with, which the app's window catches and hands straight to My pass; the token is then removed from the page's address.
- The kept copy of your profile is tied to the login it was fetched for. If another tab logs out or switches account, the tab reloads, and a change isn't saved under an account the page wasn't showing.
- Status and episode changes, + Planning and +1 are checked against AniList at the moment you click and saved only if the entry is still what the page showed, so a page left open can't undo changes made elsewhere. Each is sent once, never retried on its own.
- Values from AniList are escaped and validated before they go into the page.

## Content-Security-Policy

Every page carries the same policy (in a `<meta>` tag, checked by the tests):
- scripts only from Animetro itself: no inline scripts, no `eval`
- connections only to AniList, Kitsu and AnimeThemes' GraphQL API (asked only while Opening jingles is on, sending nothing but a show's AniList ID, and never with cookies)
- audio and video only from AnimeThemes' file servers (`a.animethemes.moe`, `v.animethemes.moe`), loaded on an anime page only when you press play, and on the quiz page for the clips of the game it is setting up
- pictures only from Animetro itself and AniList's, Kitsu's, Crunchyroll's and YouTube's image servers
- frames only for YouTube trailers; no plugins; forms only submit to Animetro

Inline `style` attributes are allowed, because the pages use them for per-show colors and sizes. A `<meta>` policy can't stop other sites from framing the page; a server hosting Animetro can add that as a header.

## Mac app

- Only Animetro's own page (the main frame at `animetro://app`) can send messages to the app. AniList's login page and frames can't, and every message's contents are checked.
- Links leave the app only if they're `https`, `http` or `mailto`; anything else is dropped. AniList loads inside the app only over https.
- Share cards get AniList pictures through the app's own picture route. It fetches only from AniList over https, passes on only raster images (PNG, JPEG, GIF, WebP, AVIF; never SVG), and stops any download over 25 MiB while it's still arriving.
- The Web Inspector is only available when the app runs from `./macos/dev.sh`, not in releases.
- Releases are signed ad hoc, not notarized. Each release has a SHA-256 checksum file for its `.dmg` and one for its `.zip`.

## Development

`npm start` serves `web/` only to your own computer (127.0.0.1), not to the network. Open it as http://localhost:5180, which also matches the AniList redirect URL in the [guide](docs/guide.md#connecting-anilist).
