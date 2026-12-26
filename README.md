<p align="center">
  <a href="https://github.com/lonlydwolf/animetro/releases/latest"><img src="web/packs/shadow-play/link-preview.png" width="840" alt="Animetro. Anime watch orders as train lines. Kodama, a black cat in a conductor's cap, beside a small train at dusk."></a>
</p>

<p align="center">
  <a href="https://github.com/lonlydwolf/animetro/releases/latest"><img src="https://img.shields.io/github/v/release/lonlydwolf/animetro?style=flat-square&label=release&color=ff3d8b" alt="Latest release"></a>
  <a href="https://github.com/lonlydwolf/animetro/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/lonlydwolf/animetro/ci.yml?branch=main&style=flat-square&label=CI" alt="CI status"></a>
  <a href="#install"><img src="https://img.shields.io/badge/macOS-13%2B-1c1230?style=flat-square&logo=apple&logoColor=white" alt="macOS 13 or later"></a>
  <a href="https://github.com/lonlydwolf/homebrew-tap"><img src="https://img.shields.io/badge/Homebrew-cask-fbb040?style=flat-square&logo=homebrew&logoColor=white" alt="Homebrew cask"></a>
  <a href="docs/development.md"><img src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript, strict"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/lonlydwolf/animetro?style=flat-square&color=22c7c7" alt="MIT license"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#features">Features</a> ·
  <a href="docs/guide.md">Guide</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="docs/development.md">Development</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

**Anime watch orders as train lines.** Type a series and Animetro lays out its whole franchise (seasons, movies, OVAs and recaps) as a train line in watch order, with live data from [AniList](https://anilist.co). Connect your list and it shows where you are, what's next and how long the ride will take. It's a macOS app and a plain web app, from the same files.

<p align="center">
  <img src="docs/images/tour.webp" width="840" alt="A short tour: Home with the next episode to watch, a watch order switching between its Express and Local services, My map growing from 2019 to now, the ticket stub album and the departures board.">
</p>
<p align="center"><sub>The shows and the rider in these pictures are made up.</sub></p>

## Features

### Know what to watch next

- **Watch orders** in release or story order. Take the **Express** for the main story, the **Rapid** to add the extras most fans watch, or the **Local** for every stop. Spin-offs and remakes branch off as lines of their own.
- **A travel plan**: total ride time, and the date you'll arrive at your number of episodes a day.
- **Next departure** on Home picks up where you left off, and **Got some time?** fills anything from 30 minutes to a 7-hour flight.
- **Departures**, an LED-style board of this week's episodes with live countdowns, in your local time.

### See where you've been

- **My map** draws everything you've watched as a metro network. **Rewind** plays back how it grew, and **Ride with a friend** lays their map over yours.
- **Ticket stubs** for every show you've completed, and **Year on the rails**, your year in review.
- **My pass**, with your stats, a rider rank and 37 station stamps to collect.
- Lines, tickets, passes and years can all be saved as **share cards**.

### Find something new

- **For you** suggests shows from what you've finished and how you scored it.
- **Explore** filters by genre, tag, season, score and more. The **Gacha** pulls something at random and rewards hidden gems.
- **Name that opening** quizzes you on the openings of shows you've watched.

### Make it yours

- **Kodama**, Animetro's cat, comes in four looks.
- More than 20 liveries, each in dark and light.

The [guide](docs/guide.md) goes through every page.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/images/watch-order-light.webp">
    <img src="docs/images/watch-order-dark.webp" width="760" alt="The watch order of a made-up series, Paper Lantern Express: five stops on a line, with an earlier version and a spin-off branching off, the rider's place marked You are here, and a planner beside it.">
  </picture>
</p>

## Install

### macOS

With [Homebrew](https://brew.sh):

```sh
brew install --cask lonlydwolf/tap/animetro
```

Or download the `.dmg` from the [latest release](https://github.com/lonlydwolf/animetro/releases/latest), open it and drag **Animetro** onto **Applications**. It runs on Apple Silicon and Intel Macs with macOS 13 or later.

> [!NOTE]
> Animetro isn't notarized by Apple, so macOS stops each new version the first time you open it. To allow it:
>
> - **macOS 15 or later**: open Animetro, click **Done**, then go to System Settings › Privacy & Security, scroll down and click **Open Anyway**.
> - **macOS 13 or 14**: right-click Animetro in Applications › **Open** › **Open**.
>
> In Terminal, `xattr -dr com.apple.quarantine /Applications/Animetro.app` does the same.

<details>
<summary><b>Update or uninstall</b></summary>

```sh
brew upgrade --cask animetro           # new versions reach Homebrew within a day of a release
brew uninstall --cask --zap animetro   # removes the app and its data
```

If you installed it from the `.dmg`, replace the app in Applications to update it. To remove it, delete the app, and `~/Library/WebKit/local.animetro` for its data.

</details>

### In a browser

You need [Node](https://nodejs.org) 20 or later and Python 3:

```sh
git clone https://github.com/lonlydwolf/animetro.git
cd animetro
npm ci       # developer tools only; the app has no runtime dependencies
npm start    # http://localhost:5180
```

## Connect AniList

Watch orders, Explore and Departures work without an account. For the rest, open **My pass** and choose one:

- **Username**: type any public AniList username. Animetro can read that list, not change it.
- **Log in**: to update your list from Animetro. In the Mac app, it's one click. In a browser you [create an AniList client ID](docs/guide.md#connecting-anilist) once.

## Privacy

Animetro has no server, no analytics and no account of its own. It talks straight to AniList and the few services that fill in the rest, and keeps your login and settings on your device. [SECURITY.md](SECURITY.md) lists everything it stores, and how to report a problem privately.

## Contributing

Bug reports, ideas and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md); [docs/development.md](docs/development.md) has the project layout and commands.

## Credits

Created and maintained by [lonlydwolf](https://github.com/lonlydwolf).

Animetro is made possible by the following services:

- **[AniList](https://anilist.co)** — Anime metadata
- **[Kitsu](https://kitsu.app)** — Episode titles and images
- **[AnimeThemes](https://animethemes.moe)** — Theme music (non-commercial use)
- **[EverythingMoe](https://everythingmoe.com)** — Streaming directory and logos

*Animetro is an independent fan project and is not affiliated with any of these services.*

## License

[MIT](LICENSE)
