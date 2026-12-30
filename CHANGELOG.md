# Changelog

All notable changes to Animetro. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- The Mac app says when a newer version is out: a small badge in the header opens what's new, with a link to the `.dmg` and the Homebrew command to copy. When a page opens, it asks GitHub at most once a day (again after an hour if that failed), without telling it anything about you, and **Check for updates** on About and My pass asks right away. It never downloads or replaces anything itself.

### Changed
- Watch orders load in fewer steps, which you notice most with a long series: twelve seasons in a row now take 7 questions to AniList for the line, not 12.
- Animetro remembers from page to page, and between tabs, how many requests AniList still allows, so it runs into AniList's limit less often. It waits until AniList takes requests again, never longer than about a minute at a time.
- After a break, Home shows your shows sooner: a new visit no longer waits for AniList to say who you are first. For that, Animetro keeps a copy of your profile in this browser, and asks for it again behind the page. It's deleted when you disconnect, when your login expires or when another account signs in, and isn't used after 30 days.

### Removed
- **Backup sync to Simkl**, paused since 1.4.0, is gone for good, with its page and its card on My pass. If you used it, Animetro removes the Simkl client ID and login it kept in this browser the next time you open it. Nothing is sent to Simkl and what's already there stays, so the login itself stays valid at Simkl until it runs out.

### Fixed
- Watch order: a show still airing past AniList's episode total now counts every episode that is out, in the episodes left, ride time, progress, **You are here** and the share card. Before, the line could say you were caught up with episodes still to see.
- Watch order: while a show goes on past the episodes AniList knows of, the line says when you'll be caught up, and that more is still to come, instead of when you "arrive".
- **+1** no longer marks a show Completed while it's still airing past AniList's episode total. On Home, My pass and the show's page, the episodes out after that total now count as ready and can be logged, and the show's page lists them.
- Marking a show Completed never lowers your progress any more, on Home or on the show's page. A progress above AniList's episode total used to be brought down to it, which could take back episodes of a show whose total is out of date.
- Every page loads again in a browser that is set to keep sites from saving anything. Before, each page stopped at its first text, without the navigation. Animetro then remembers nothing there, so you can't log in and settings aren't saved: some, such as the livery, still change the page you're on.
- **Pending changes**: a click on **Check list** or **Check all** is no longer lost when a show's name arrives during it.
- Share cards show about as soon as they're drawn. On a busy page in Chrome and other Chromium browsers, that could take up to 7 seconds more.
- Ticket stubs and their share cards count every episode you logged, also past AniList's episode total. The show's page, Departures, Discover, cards, Rapid rating and My pass's pick for tonight no longer print a total the show has aired past.
- Ticket stubs in the window no longer go blank for a moment after you change the look.

### Security
- Pages may no longer connect to Simkl: it's out of the Content-Security-Policy.

## [1.4.0] - 2026-12-27

### Added
- **Kodama**, a cat in a conductor's cap, in her first look, **Shadow Play**. She's in the header, on your ticket stubs and share cards, on a page while it loads and in a list with nothing on it yet. She isn't on error, account or sign-in screens.
- **Choose your Kodama** on My pass, once you're signed in: besides **Shadow Play** she comes in **Signal**, **Night Network** and **Paper Lantern**. Each changes the header, the pictures around the app, your ticket stubs and your share cards, at once and in this browser, and shows an example ticket and watch order. Your livery stays as it is, and a button switches to the one that matches. The app icon is always Shadow Play.
- **Journey complete**: a watch order you've ridden to its end says so under the last stop, with **Share card**.
- New app icon (the Mac app's too), tab icons, home screen icons, a web app manifest, a theme color that follows your livery, and a picture for links to Animetro.
- Four **Kodama** liveries on My pass, in dark and light, one to match each look: **Shadow Play**, **Signal**, **Night Network** and **Paper Lantern**. Last Train is still the default.
- An **About** page with the version, linked from the foot of My pass.
- My pass has a **Pending changes** section while AniList hasn't confirmed some of your list changes: each with its show, what you set, what it was before and when, for status, episodes, **+ Planning** and scores. **Check list** on one, or **Check all**, reads your list once (50 shows to a request) and says what became of each: saved, not saved, or something else on AniList now, with both values. Checking sends nothing, and a check that gets no answer leaves the change as it was. If the page notices that another tab in this browser changed or checked the show at the same moment, it holds back the save, or the undo of an unconfirmed score, and offers **Check list** again. It can't notice changes from other devices. The section follows other tabs, and goes away when nothing is left. The names of shows the page doesn't already have are looked up together, once, without your login; if that fails, the row links to the show by its number. Shown only to the account that made the changes.
- When Animetro finds out by itself that a change wasn't saved, or that AniList has something else (from its one automatic check, or from your list when Home or Rapid rating loads it), and the page you're on doesn't show that, a small notice says so, with both values, **Review show** and **Dismiss**. Only the tab you're using shows it. It asks AniList nothing, changes nothing, isn't stored, and is gone when you leave the page or your login changes. A change that was saved after all is not announced.
- Watch order: **N stops skipped** on Express and Rapid now opens a list of the stops that service leaves out, each with a short reason that says what kind of stop it is and how many lists it's on, never what happens in it. **+ Add** puts one back on this route while you stay on the same service, as many as you like: the line marks it **Added back**, with **Remove**, and the stops, episodes, ride time, progress, arrival, share card and **Add N unwatched to Planning** all count it. **Back to plain Express** (or Rapid) takes them all off again. The stops you add go in the page's address (`add=`), so **Copy link to this line**, a reload and Back keep them, and a friend who opens the link sees the same route. Another order keeps them, and another service keeps those it still skips. A recap you add counts like any other stop. Opening the list and adding or removing stops sends AniList no question (only an added stop's cover picture loads), saves nothing to your list and changes no setting.
- Home suggests a **Next departure** above Ready to watch: of the shows you're watching with an episode out that you haven't seen, the one you watched most recently, with its episode, how long it is (when AniList knows) and **Last episode** when it is. **Episode details** and **Watch order** only open those pages; **Mark watched** is Home's **+1**, with its usual confirmation and **Check list**. The time chips moved beside it: pick a time and it suggests the most recent show whose next episode fits, or says plainly that none does, while the full plan for that time stays further down. Visitors, and riders with nothing out to watch, see Home as before.
- The Mac app also comes as a `.dmg`: open it and drag **Animetro** onto **Applications**. The `.zip` is still there, with the same app.

### Changed
- Ticket stubs and all four share cards (ticket stub, watch order, pass, year poster) are redrawn. They say the same as before, and stub numbers keep their number but read **KDA-0012**. A watch order names every stop up to 8 of them, and past that its first and last stops and where you are. It says 100% only when every stop is ridden to its end.
- The tagline is **Anime watch orders as train lines.**
- Express, Rapid and Local are chips in their line colors, on the line page and My map. The arrow keys move between them, and each is 44 px tall.
- The fonts are part of the app: no page asks Google Fonts for anything any more, and headings and cards look the same with no network.
- My map says so when your list has nothing on it yet, instead of that no lines match the filter.
- Watch order: the line counts what there is to ride. On the Local a recap counts like any other stop: in the stops, episodes, ride time, what's left, progress, arrival, **You are here**, **Add N unwatched to Planning** and the share card. A stop that isn't out yet still shows as **Under construction** with its own **+ Planning**, but counts for nothing and isn't in Add all; the stop count says how many are coming (**+1 coming**). A show still airing with a known length counts in full and says how many episodes are out (**7 of 12 out**), and the arrival says when, at your pace, you'll have seen everything out so far, and how many episodes are still to air, assuming one a week. Rewatching still counts as ridden.
- Watch order and Home say when a total is a guess or a floor. A stop AniList gives no length for says **length unknown, assumed 24 min** (100 for a movie), the ride time and share ridden read **about**, and a note under the totals says how many lengths are estimated. A stop with no episode count says **episode count unknown**, and a huge franchise reads **120+ stops**: then the episodes, ride time and episodes left read **at least**, the arrival **no earlier than**, and progress shows what you've ridden of at least how much, with no percentage. A line with nothing out yet says **no ride time yet** instead of 0%, one stop is **1 stop**, and the share card says it the same way. Home's **Got some time?** plan marks a pick whose length is a guess **about 48m** and says how many lengths it estimated. The guesses and the totals themselves are as before.
- Watch order: Express, Rapid and Local sort films and specials better, on the line and on My map. An extra rides the Rapid from 15% as many lists as the main show, not 25%. A film AniList chains as a sequel but also lists as a summary is a recap, and one it lists as another version of a series on the line, made after it, rides only the Local as a film version. On the line, a TV special on the main story that clears the Rapid's 15% is main story and rides Express, as a finale AniList files as a special does. A main-story film on few lists says just that (**Few lists vs main show: 7%**), no longer that it's a compilation, which a count can't tell.
- A **+1**, **Mark completed** or status change whose answer was lost no longer shows AniList's raw error and leaves the button as if nothing had happened. Home, My pass and the show's page now say it may or may not be saved and offer **Check list** in place of the buttons, also after a reload, until a fresh look at your list finds out. One AniList refuses says so, and why, and can be tried again; on the Gacha a refused **+ Planning** stays **+ Planning**.
- Rapid rating no longer counts a score AniList never confirmed as rated. It is listed under the line, and in the count as **to confirm**, while you go on rating: **Check list** finds out about all of them at once. A saved one counts as rated, one that wasn't saved waits for **Rate again** (it never goes back in line by itself), and another score given since is left alone. The end of the line no longer says every show has a score while one isn't known to be saved. **Undo** works as before.
- Backup sync to Simkl is paused. My pass no longer offers it, the Backup sync page can't set it up, and Animetro sends Simkl nothing: no login, no reading your library, no renewing a login and no writes, so the route to Bingers through Simkl's backup is paused too. If you set it up before, your Simkl client ID and login stay in this browser until you remove them: My pass shows **Backup sync · Paused**, signed in to AniList or not, and the Backup sync page has **Forget Simkl in this browser**, which works with only a client ID and sends nothing. Nothing is removed for you. The feature's code is kept behind one internal switch, off, with no setting to turn it on.
- The app's scripts are now TypeScript (`src/`), compiled one file to one ES module into `web/js/` with `npm run build`. There's still no bundler and no runtime dependency, but running from a clone now needs `npm ci` first (`npm start`, `npm test` and `./macos/build.sh` build for you). AniList's data has types, `tsc` runs in strict mode, and ESLint checks the TypeScript with type information, all in CI. The app behaves as before.
- Watch order: what the line page says about a line (its stops in the chosen order and service, the ones left out, junctions, "You are here", episodes, ride time, progress, arrival, the share card's stations and what Add all to Planning would add) is now worked out in one place, `buildItinerary()` in `backend/watch-order`, with its own plain Node tests. The page, the share card and Add all draw from that one result, so they can't disagree. Nothing on screen changes, and Add all still checks your list again before it saves.
- The README is a short introduction with a tour of the app. Every page and setting is now in `docs/guide.md`, and the project layout and commands are in `docs/development.md`.
- The install steps say how to open the Mac app the first time on macOS 15 and later, where right-click › Open no longer works for an app that isn't notarized.

### Fixed
- On a phone, a line's transfer and branch rows keep their names readable: the status tag goes under the name instead of over it, and a title that is one long word breaks instead of widening the page. My map fits a 320 px window, with the Rewind slider's **Now** in place. A title or username that is one long word stays on the share cards (watch order, pass, ticket stub and year poster), broken or cut short with an ellipsis, instead of running off the card or into the next column.
- My map now puts a finale special and a chibi extra on the same service as the line page does. It asks AniList for each show's tags, so a TV special on the main story that clears the Rapid's 15% rides Express, and a chibi comedy short rides only the Local, whatever its count. Still one request for your list, with a somewhat larger answer.
- Home: completing a show from the keyboard no longer leaves focus on nothing: it goes to the next card in Ready to watch, else the one before, else the next section's heading. Ready to watch says **about 3h 12m** and **Length unknown, assumed 24 min an episode** where AniList has no length, and its summary says **about** and how many lengths it estimated. A count of one reads in the singular across the app (**1 episode**, **1 show waiting**, **1 title**, **1 departure**, **1 line**), no longer "1 episodes".
- Watch order: the line page no longer scrolls sideways on a 320 px phone. On the Rapid and the Local, long reason tags ("Inferred compilation; lists vs main show: 4%") now wrap at narrow widths instead of running off the screen, and a stop's title that is one long word breaks instead of widening the page.
- Home and For you no longer scroll sideways in a narrow window when your username is long. The name in the heading is set smaller, so that it fits on one line in full; one in wide capitals can take two.
- A show title, studio or username that is one long word no longer runs off a narrow window or gets cut off: the show page's title, a line's name, the quiz's answer, My pass's pick for tonight, My map's studio and friend headings, History's rows and For you's reasons now wrap it onto the next line.
- Watch order: a story movie is no longer taken off Express and Rapid as a "probable compilation" when AniList has no list count for it or for the main show; only a measured count (0 included) can move it to Local. An extra without a count stays on Local and says "list count unknown" instead of "fewer than 1%". The reasons now compare totals ("lists vs main show: 8%", and 150% when an extra is on more lists, no longer capped at 100%) instead of claiming a share of the main show's fans, and a probable compilation is labelled as inferred.
- A list status AniList leaves out now shows as nothing, not as "undefined", on cards, the line page and the show page.
- Data AniList leaves incomplete (a related show, a tag statistic, a page of your list) is skipped instead of stopping the show page, For you or the watch-order line with an error.
- A Simkl login that answers without a usable code or token now says so, instead of carrying on with a broken login.
- A +1, Mark completed or status change is no longer saved when AniList answers the check before it with an entry an error left incomplete. It used to read a missing episode count as 0, so a page that had not caught up could write over newer progress; now it says your list couldn't be checked.
- On My pass, a +1 that AniList confirmed without echoing the entry no longer leaves the card unsure of its status, which made the next +1 report "changed somewhere else" and log nothing.
- Rapid rating: scores still waiting to be sent when another account signed in (in another tab) were saved to that account, if you chose to stay on the page. Each score is now only sent as the account that gave it, checked again after every wait (its turn, AniList's rate limit) and right before it goes out. If you sign out or someone else signs in, the scores not sent yet are dropped, and the page stops and lists which ones weren't saved.
- **+ Planning** (on the watch-order line and the Gacha) no longer says "didn't go through; try again" when AniList's answer was lost after it may already have saved the show. It now says the show may or may not have been added, and the stop offers **Check list** instead of **+ Planning**: one fresh look at your list, as the same account, that sends nothing. If that look fails or another account has signed in, the show stays unconfirmed. Shows AniList confirmed are told apart from ones already in Planning and ones already on your list with another status.
- Watch order: a search link (`line.html?q=…&order=story&stops=local`) keeps its order and service when the address becomes the series' `?id=`, so a reload or **Copy link to this line** gets the line on screen instead of release order on the Rapid. An order or service the page doesn't know is now drawn, pressed and written in the address as the default (release order, the Rapid); an unknown order used to leave neither order button pressed. Old `stops=all` links still open on the Local, and a link without a view still gets none added.
- Mac app: **Log in with AniList** works again after you disconnect. While you're still signed in at AniList, it approves at once, and My pass never read the login it sent back, so the button seemed to do nothing.
- An answer that arrives late can no longer sign out the wrong account. AniList refusing a login (a 401 or "Invalid token") now signs you out only if that request carried a login and the same login is still the signed-in one when the answer arrives, after any wait for AniList's rate limit. A refusal for an account you have since left (another tab signed in as someone else, or you switched to a username or disconnected) leaves the account or username saved now alone, and a refusal of a question sent without a login (a username-only rider's, or a public lookup) never clears the saved username. Your own login expiring still signs you out as before.
- After a save, a page no longer shows your list as it was before the save for up to 5 minutes. A save whose answer was lost, couldn't be read or reported errors (a **+ Planning** that then needs **Check list**, for example) now also drops what this tab had kept about your list, so the next page or reload reads it again. An answer about your list that was asked before or during a save is still shown where it was asked, but isn't kept. Lookups that don't depend on your list, like show pages and watch orders, stay cached, and saving sends nothing extra. The cache is per tab: a save made in another tab, the Mac app or on AniList's site doesn't clear it, so this tab can still show what it read before that save until its 5 minutes end. Status, progress and **+ Planning** saves aren't affected by that: each one checks your list fresh first.
- A list change whose answer never came (a status, episode, **+ Planning** or score that AniList may or may not have saved) is no longer known only to the page that sent it. It is written down in this browser before it goes out, for the AniList account it went out as, and crossed off as soon as AniList answers. One left unconfirmed is found out about by the next fresh look at your list as that account (the check before a save, **Check list**, Rapid rating's list), or else by one automatic, read-only check of its own, ever, from one tab: one request, not sent again even if AniList turns it away as too busy. A save still on its way in another tab is never taken for unanswered, however long it takes, unless that tab is closed. Nothing is ever sent again for it. It is kept only for that account (logging in again as it finds it; another account never sees it), with your user ID, the show and the values but no token, and is forgotten once settled (a late answer in another tab can't bring it back), after 7 days, or on **Disconnect**, which asks first, also about saves still on their way, and does nothing if another account signed in meanwhile. A save AniList refuses outright (a 4xx) is now told apart from one it may have saved.
- Rapid rating: a score whose answer was lost, or that failed with a 5xx, is no longer reported as "Couldn't save" and put back in line, though AniList may have it. It isn't sent again, rating goes on, and **Undo** (even one pressed while the score was still on its way) asks AniList what it has first: it undoes only a score AniList really has, puts the show back without sending anything if AniList never got it, and leaves a score given elsewhere as it is, out of reach of another Undo. If another account signs in, such scores are listed apart from the ones not saved.
- Shared carriage: if AniList refuses to look up your friend or to read their list (a 401 or "Invalid token"), the map now says it couldn't load it and offers Retry, and you stay signed in; it used to sign you out (or forget your username) and reload. A list AniList calls private is still shown as private. Whether AniList ever answers a friend's list this way is unknown (issue #11): the tests simulate it. Nothing extra is sent to check your own login; your next request about yourself finds out if it has really expired.
- My pass can no longer be nudged sideways on a small phone, and the tooltip of a collected station stamp at the edge of the grid is no longer cut off by the side of the window.
- Home's **Got some time?** plan no longer makes the page scroll sideways in a narrow window when a show's title is one long word: the title wraps.
- Watch order: a line that can't be loaded shows the error on its own, without an empty track and buttons that had no line to work on.
- Watch order: the line page no longer says **100% of the line ridden** and "You have ridden the whole line" while another episode is scheduled or a stop isn't out yet. It stays at 99%, as the share card does, and says you're caught up.
- Explore: **Clear filters** now works. It puts every filter back, tags and the ones a link chose included, and reloads the results.
- The show page says "1 user", not "1 users", for a show on one person's list.
- Placeholder text, such as "Find a series…" in the header, is readable in every livery, dark and light. It was too pale, most of all in light mode in Safari and the Mac app.

## [1.3.0] - 2026-11-17

### Added
- Ticket stubs (`tickets.html`): every show you've completed becomes a ticket stub in an album, grouped by the year you finished it. A stub shows the show as a line in its cover color, episode 1 to its last (opening to end credits for a movie), the dates you boarded and arrived, ride time, your score in your own AniList score format, a stamp for rewatches, and its number: your nth completed show. Shows without a finish date get their own group. **Share** saves a stub as an image. Linked from My pass and History; nothing new is stored.
- Year on the rails (on History): a year in review, loaded when you ask, from that year's entire AniList activity feed so the numbers are exact. Episodes and time ridden, your busiest line, your longest streak, the studio districts you rode for the first time, shows completed, the busiest month as a line of twelve month stations, and your first and last ride. Pick this year, last year or any earlier year you have activity in; a progress bar shows how far back it has read, and switching years mid-load keeps them apart. A batch of completions logged in one go (an import or a sync) is pointed out. **Share poster** saves the year as an image. Nothing new is stored.
- Shared carriage on My map: enter a friend's AniList username (**Ride with a friend**, or `map.html?with=<username>`) to lay their map over yours. Lines you've both ridden come first and each station shows who rode it; a **Shared lines** filter and a list of where they ride without you come with it. A compatibility score (0 to 100) from how much your lists overlap and how closely your scores agree, with its breakdown, or a note when there's too little in common to judge. **Ride together** shows what's on both your Planning lists. The friend lives only in the address; nothing is stored.
- Opening jingles (off by default): an anime page's **Themes** panel lists the show's openings and endings from [AnimeThemes](https://animethemes.moe) (song, artists, episodes) and plays them, one at a time, audio only. Where a browser can't play AnimeThemes' Ogg files, it plays the sound of the WebM video instead. While it's off, Animetro sends nothing to AnimeThemes and loads nothing from it; the setting is one new local key, `animetro.jingles`.
- Name that opening (`quiz.html`): ten 15-second clips of openings from shows you've started or finished, four shows to choose from each time, then the show and the song. Scored on a metro line, with a rank at the end. Needs AniList (a username is enough) and Opening jingles on. Linked from the Gacha and the Themes panel.
- The Content-Security-Policy allows AnimeThemes' GraphQL API (`connect-src`) and its audio and video servers (`media-src`).

## [1.2.0] - 2026-11-14

### Added
- Mac app: one-click login. **Log in with AniList** on My pass uses Animetro's own AniList client, so there's no client ID to create or paste. The web version still uses a client ID of your own. The Mac self-test checks that the button heads for AniList with that client.
- Mac app: a View menu with Zoom In (⌘+), Zoom Out (⌘−) and Actual Size (⌘0). The zoom level is remembered.
- Mac app: if WebKit's page process crashes, the page reloads itself instead of staying blank (Home after a second crash, then a Try Again / Quit sheet).
- Home refreshes itself when you come back after a minute or more, or when a countdown reaches zero, so a new episode shows up without a reload.
- `./macos/test.sh`: unit tests for the Mac app's picture route, run in CI. The Mac self-test now fails unless every check it reports passes, including reaching AniList and drawing a share-card picture.

### Changed
- Show pages load faster: the show, your list entry, Kitsu's episodes and AniList's streaming episodes are fetched side by side, and the Kitsu lookup happens once per show.
- Saving a list change keeps cached public answers (watch-order lines, show pages), so the next page doesn't fetch them again.
- AniList rate limits cause one pause, as long as AniList asks for, instead of two stacked ones. The pause notice no longer names a fixed limit.
- Between 900 and 1380 pixels wide, the header moves its links to a second row instead of squeezing the search box and pushing My pass off screen. Long usernames are shortened with an ellipsis.
- `npm start` only serves to this computer (127.0.0.1).

### Security
- Every page has a Content-Security-Policy: scripts only from Animetro itself (no inline scripts, no eval), connections only to AniList, Kitsu and Simkl, pictures only from AniList's, Kitsu's, Crunchyroll's and YouTube's image servers.
- Ranking descriptions on show pages are escaped, and YouTube trailer IDs are checked before they go into a link.
- Your profile in each tab is tied to the login it was fetched for. If another tab logs out or switches account, the tab reloads, and nothing is saved under an account the page wasn't showing.
- Mac app: only Animetro's own page can send messages to the app (not AniList's login page or any frame), and every message is checked.
- Mac app: links open outside the app only if they're https, http or mailto. AniList loads inside the app only over https.
- Mac app: the share-card picture route serves only raster images (no SVG), up to 25 MiB, and stops the download as soon as it's over.
- Mac app: the Web Inspector is only on when running from `./macos/dev.sh`.

### Fixed
- Offline or with AniList down, pages say AniList couldn't be reached instead of looking logged out. An unknown username says so and links to My pass to change it.
- List changes are checked against AniList at the moment you click. + Planning (watch-order lines, gacha), +1 (Home, My pass) and status changes on a show's page no longer undo what you did elsewhere since the page loaded, such as lowering your progress or moving a Completed show back to Planning. Each change is sent once, one at a time.
- Gacha shows a pulled show's list status instead of always offering + Planning.
- If your list can't be read, show and watch-order pages go read-only and say so, instead of offering to add shows that may already be on it.
- Home: an airing show with no schedule or episode count on AniList no longer counts as fully watched, the last +1 can't be sent twice, and keyboard focus stays on +1 after saving.
- My pass: each show's +1 waits for the previous one, and the card shows the progress AniList saved.
- History: if an older page fails to load, Load older can try again and your timeline stays.
- Explore: a failed Load more keeps your results and asks for the same page again; answers for old filters are dropped.
- Search: Enter searches what you typed, never a suggestion left over from your previous text.
- Departures: switching days quickly can't show an earlier day's trains under the new day.
- Backup sync: Check works again after a preview with nothing to send, a Simkl rate limit or brief error no longer disconnects you, cancelling a Simkl login stops it, and two tabs take turns writing to Simkl.
- Watch-order lines stop at exactly 120 stops, and the empty-state note names the Local toggle.
- Map Rewind counts shows with no start or finish date, using when you last updated them.
- No sideways scrolling on narrow phones on My pass, Gacha, Backup sync and Rapid rating (mostly in Safari and the Mac app), and the "New to me" toggles stay hidden when they should be.

## [1.1.0] - 2026-11-07

### Added
- Rapid rating (Rate in the menu): score every show you've finished but never rated, one keypress each. Shows leave the queue as soon as they're rated; skip, undo, and buttons that follow your AniList score format.

### Fixed
- Share cards in the Mac app have their pictures again (the banner, cover and avatar). AniList's image server refuses the app's `animetro://` origin, so the app now fetches card pictures itself.

## [1.0.1] - 2026-11-07

### Changed
- Stamps are worth 75 ride points each (was 150), so the bigger set doesn't push everyone up a tier.
- My map's single-entry section is now called One-stop lines, so it isn't confused with the Local service.
- The repository is reorganised: the web app lives in `web/`, the Mac app in `macos/`, tests in `tests/`.
- Tests run on Node's built-in test runner, one file per module, plus structure checks for pages, imports and links.

### Added
- Map Rewind: slide My map back to any year, or play it forward, to watch your network grow.
- Junction Box: spin-offs and other versions branch off the watch-order line at the stop they connect to, instead of sitting in a sidebar list.
- Welcome Back Carriage: a recap when you return to a show (where you stopped, the last two episodes' summaries, who's who, the next stop). Automatic for paused shows; opt in from the home page for shows you're watching. Home lists paused shows.
- Hovering or tapping a rider tier shows a short description and how many points it is away.
- 21 more station stamps (37 in all), from ten thousand episodes to donghua, music videos and a favourite voice actor. Uncollected stamps show your progress; hovering or tapping a collected one shows how you earned it.
- Your pass card (and its share image) shows your AniList profile banner, faded toward your profile color.
- Liveries (themes): 20 of them, anime, Catppuccin and editor classics, each with a dark and a light mode. Pick one on My pass; switch light and dark from the button at the top of any page (it follows your system until you do). The Mac app's window matches.
- An Episodes tab on each anime page: every episode's title, Japanese title, air date, length, summary and picture (from Kitsu), as a List or as Icons, with watched, next up and upcoming marks, Crunchyroll links, and Watched up to here to set your progress.
- My map has the Express / Rapid / Local toggle from the line map; its counts follow the chosen service, and it's kept in the address.
- Install and update with Homebrew: `brew install --cask lonlydwolf/tap/animetro`.
- ESLint, a gitleaks secret scan, Dependabot, and a smoke test that launches the built Mac app in CI.
- Releases are only built after the full CI passes.
- CONTRIBUTING, SECURITY, issue and pull request templates, `.editorconfig`.

### Security
- Values from AniList are escaped and validated before they go into the page (only plain https addresses and hex colors; genre names, profile colors and share-card file names included), closing script-injection paths that could read stored logins.
- AniList logins are only accepted if the app started them (OAuth `state`), so a crafted link can't swap in another account.
- CI scans the whole git history for secrets, not just the commits in each push.

### Fixed
- Home: a +1 clicked while the page redraws can't log the same episode twice, and the Recaps and Chimes toggles stay visible when every show is waiting for new episodes.
- Episodes tab: on an airing show with no schedule on AniList, only episodes with a past air date can be marked watched.
- Need a recap? from the Episodes tab switches to Overview and shows the recap.
- Map Rewind starts at your earliest start date, and announced sequels without a year stay under construction in every year.
- Junctions follow the order on screen when the stop they leave from is hidden.
- Episodes tab: episodes that haven't aired (including every episode of an unreleased show) can't be marked watched, so they can't complete a show early; the same limit applies to +1.
- Episodes tab: quick clicks save one at a time, so older progress can't overwrite newer progress, and a slow range load can't replace the range you picked.
- Episodes tab: after watching exactly 100 of 100 episodes the tab opens on 1-100 instead of an empty page.
- Mac app: the logo no longer runs into the window's close, minimize and full-screen buttons, and the window title no longer draws over the header.
- The next tier's name on My pass is readable in light mode.
- Share cards no longer leave out avatars and banners that the page had already shown.
- Status tags, summaries, map stations and page banners no longer use colors that only worked on the dark background.
- Saving several list entries at once no longer reports success when only some were saved.
- Catching up with an airing show no longer marks it Completed; only reaching the known final episode does.
- A title without a cover no longer breaks its page, and shows a proper blank image.
- Tonight's ride no longer calls your Planning list empty when a random page held only hidden 18+ titles.
- 18+ titles on your own lists stay hidden on Home, My pass and My map while 18+ is off.
- Gacha counts its pool exactly, so every matching show can be pulled.
- Clearing the search box no longer brings back stale suggestions.
- The Mac app smoke test fails when the page didn't actually load.
- The README and SECURITY.md now say exactly what Disconnect clears and how to reset the Mac app's data.

## [1.0.0] - 2026-11-06

### Added
- macOS app: a native window around the web app with no server, universal (Apple Silicon and Intel), with a dev mode (`macos/dev.sh`), Web Inspector, and a native Save dialog for share cards.
- Release workflow that builds and publishes the app when a version tag is pushed.
- The web app knows when it runs inside the Mac app: AniList login through `animetro://auth`, shareable AniList links, trailers that open YouTube.
- MIT license and a notice that the project was created entirely by AI.

## [0.5.0] - 2026-11-06

### Added
- Home page with what you're watching, episodes left, countdowns and "Got some time?".
- My map: every franchise you've touched as a metro line, grouped by studio.
- Watch history with a streak, a 6-month calendar and a daily timeline.
- "Will you finish it?" estimates on details pages.
- Express, Rapid and Local services that label the extras most fans skip.
- Share cards for line maps and My pass, and departure chimes.

## [0.4.0] - 2026-11-06

### Added
- Opt-in, one-way backup sync from AniList to Simkl, with a preview before sending.

## [0.3.0] - 2026-11-06

### Added
- Where to watch: official streams plus the free sites everythingmoe.com ranks highest, with logos and search links.

## [0.2.0] - 2026-11-06

### Added
- 18+ mode, the New to me filter, the For you page, rider ranks and station stamps.
- Rate-limit pacing and a 5-minute per-tab cache for AniList requests.

## [0.1.0] - 2026-11-06

### Added
- First version: franchise watch orders as train lines, search, details, Explore, Departures, Gacha and My pass.

[Unreleased]: https://github.com/lonlydwolf/animetro/compare/v1.4.0...HEAD
[1.4.0]: https://github.com/lonlydwolf/animetro/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/lonlydwolf/animetro/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/lonlydwolf/animetro/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/lonlydwolf/animetro/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/lonlydwolf/animetro/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/lonlydwolf/animetro/compare/v0.5.0...v1.0.0
[0.5.0]: https://github.com/lonlydwolf/animetro/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/lonlydwolf/animetro/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/lonlydwolf/animetro/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/lonlydwolf/animetro/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/lonlydwolf/animetro/releases/tag/v0.1.0
