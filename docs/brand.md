# Animetro's brand

**Anime watch orders as train lines.**

That tagline, word for word, is how Animetro describes itself: on the About page, the share cards, the link preview, the
web app manifest and the README.

## Kodama

Kodama is Animetro's stationmaster: a white guardian cat in a navy and pink conductor's cap, with a thin twisted
shimenawa rope and a small gold suzu bell at her neck. In the beckoning pose her left paw (on the viewer's right) curls
over the top edge of a paper ticket, the *edge tuck*. Her uniform is a conductor's.

In the app she is only ever called **Kodama**. The rest of this section is the explanation, and it lives here only: the
app never explains it in a tooltip, a label, alt text or anywhere else.

- **The name.** The README credits her as `Stationmaster: Ko D. Ama`. The three parts follow the owner's *X D. Y*
  naming pattern. **Ko: koneko, kitten.** The credit is a private joke.
- **a lonlydwolf line.** The header's source has a comment beside the logo, `// Ko D. Ama · a lonlydwolf line`, which
  is never rendered.
- **The ticket.** In the large beckoning and sunset drawings, the ticket under her paw has hand-drawn `K.D.A.` and `子`
  (*ko*, child, as in koneko).
- **The serials.** Ticket stubs are numbered `KDA-0012`: the `KDA-` prefix, then the stub's own number, unchanged.
- **The bell.** A tiny wolf paw print is on the gold bell in the large drawings.

The small pictures (anything under 384 px) leave the ticket lettering and the paw print out, as supplied.

## Credits

Kodama and the brand: design by GPT-6.3 Astra, approved by @lonlydwolf. (Not shown in the app: the About page keeps to
Kodama, the name, the tagline and the version.)

## Where she appears

Only in these places, each at the size she was drawn for, from the supplied 1x and 2x pictures, and always beside real
text that says the same, so her picture has `alt=""`. She never speaks: no speech bubbles and no first-person copy.

| Where | Pose | Size (CSS px) | With |
|---|---|---|---|
| A line loading (`line.html`) | beckon | 144 | **Finding your line…**, a status said once |
| An empty list, after AniList answered that it is empty: Home, My map, Ticket stubs | nap | 256 | **No journeys yet** / **No ticket stubs yet**, a line, **Discover anime →** |
| Home, after you complete a show: **Journey complete** | point | 200 | the show, its episodes and ride time, **Share ticket** |
| My pass, beside the rider summary | beckon | 144 | your anime personality |
| About (`about.html`) | beckon | 256 | Animetro, the tagline, the version |
| Journey cards: a shared ticket stub or watch order | point | 540 in the 1200 × 675 card | the card itself |

**Never on an error, account or sign-in screen**, including what those screens show while they load and their empty
messages: My pass while signed out, the Connect AniList prompts on Home, My map, Ticket stubs, History, For you, the
quiz and Rapid rating, Backup sync, a private list, AniList unreachable or failing, a series that can't be found. There
the brand is the header's text-only home link, without the cab mark (`textOnly()` in `src/frontend/shell/brand.ts`;
every `fail()` calls it). A line that is loading shows her, and she is gone the moment it turns out to be an error.
`tests/e2e/kodama.spec.mjs` checks every placement and every one of those screens.

Below the smallest sizes (beckon 112, point 160, nap 192), leave her out. Keep 12 px clear between her and any text or
control. Never mirror, stretch, crop, filter, add a sticker border to, or recolor her, not even per livery.

`src/frontend/shell/kodama.ts` writes her `<img>` (`kodama()`) and the empty state (`emptyState()`).

## The files

The approved masters, used as supplied, in `web/img/brand/`:

| File | Used for |
|---|---|
| `kodama-beckon.svg`, `kodama-point.svg`, `kodama-nap.svg` | masters (1024), for any new size |
| `kodama-beckon-144.png`, `-256.png` (and `@2x`) | the line loader and My pass; About |
| `kodama-nap-256.png` (and `@2x`) | empty lists |
| `kodama-point-200.png` (and `@2x`) | Journey complete |
| `kodama-point-540.png` (and `@2x`, the 1080 px drawing the 2x card canvas uses) | journey cards |
| `mark-32.svg` | the header (32 px, 10 px from the name) and the cards' cab |
| `mark-16.svg` | the pixel-drawn 16 px master of the tab icon |
| `mark-mono.svg` | one-color uses at 24 px or more (it alone may take `currentColor`, inline) |
| `favicon-16.png`, `favicon-32.png` | tab icons, both declared with their sizes (no scalable favicon) |
| `apple-touch-icon.png` | 180 px, full bleed, no radius added |
| `icon-192.png`, `icon-512.png` | the web app manifest, purpose `any` (the art reaches the edges, so not maskable) |
| `icon.svg` | the sunset icon's master (also `macos/icon.svg`) |
| `og-1200x630.png` | the link preview, from its absolute GitHub address, with its size and alt text: "Animetro. Anime watch orders as train lines. Kodama at sunset beside a pink and cream train." |

The Mac app's icon is `macos/Animetro.icns`, built from `macos/icon-1024.png` (already padded and shadowed for macOS: add
no mask, padding or shadow). To rebuild it, in a scratch folder with a copy of `icon-1024.png` as `png/macos-1024.png`:

```sh
set -eu
mkdir -p Animetro.iconset
for pt in 16 32 128 256 512
do
  sips -z "$pt" "$pt" png/macos-1024.png --out "Animetro.iconset/icon_${pt}x${pt}.png" >/dev/null
  px=$((pt * 2))
  sips -z "$px" "$px" png/macos-1024.png --out "Animetro.iconset/icon_${pt}x${pt}@2x.png" >/dev/null
done
iconutil -c icns Animetro.iconset -o Animetro.icns
```

then copy `Animetro.icns` to `macos/`.

## Colors

| | |
|---|---|
| Brand sakura pink | `#ff86ae` |
| Accent on the fixed share card and the link preview | `#ff94b5` |
| Tier chips: Express, Rapid, Local | `#9b7cb6`, `#00a7db`, `#00a650` (`--hanzomon`, `--tozai` and `--chiyoda` in `style.css`) |
| Text on a chosen tier chip | `#08102a` |

Kodama and the train keep their own colors everywhere; the liveries never touch them.

### Sakura livery

Kodama's livery, in the Animetro group of the picker on My pass, beside **Last Train, which stays the default**. Its
seven tokens, in `web/css/style.css`:

| Token | Dark | Light |
|---|---|---|
| `--night` | `#211628` | `#fff6f6` |
| `--tunnel` | `#342337` | `#f9e6ea` |
| `--rail` | `#5d3d59` | `#dfb9cb` |
| `--ink` | `#fff4f6` | `#301c35` |
| `--dim` | `#d4afc5` | `#78516b` |
| `--platform` | `#ff96bb` | `#ae245c` |
| `--led` | `#ffc578` | `#954209` |

Use ink for text on rail (dim, platform and LED fall below 4.5:1 there), and night for labels on a filled platform
button.

### Tier chips

Express, Rapid and Local, wherever you pick one (the line page, My map): 14 px bold body type, 12 px across, a 2 px
border in the tier's color, fully rounded. Unchosen: tunnel background, ink label. Chosen: the tier's color, a leading
check and `#08102a` text. The written tier always shows. One radio group (the arrow keys move the choice), each chip 44
px tall, with an ink focus ring of its own.

## Type

| Family | Role |
|---|---|
| Dela Gothic One | display 400: the wordmark and titles |
| Zen Kaku Gothic New | body 500, labels 700 (Animetro uses no heavier weight, so 900 isn't bundled) |
| DotGothic16 | LED 400: serials, journey status, the version |

All three are SIL Open Font License 1.1 and bundled in `web/fonts/`, each with its `OFL.txt`. `npm run fonts`
(`tools/fonts.mjs`) copies them from the pinned `@fontsource` packages: every Latin subset, and of the Japanese subsets
only those holding a character Animetro's own pages, styles and scripts write. The browser fetches a subset only when a
page shows one of its characters; a title in Japanese beyond them uses the system's Japanese font (`--display` and
`--body` name it). `tests/structure.test.mjs` fails when a new character needs `npm run fonts`. Share cards ask
`document.fonts.load()` for the very text they draw before measuring it.

## Journey cards

A ticket stub and a watch order share as the same 1200 × 675 card (2400 × 1350 saved), in Animetro's colors or, if the
rider picks **My livery**, in the livery they have on at that moment:

| Paint | Animetro | My livery |
|---|---|---|
| Background | `#131833` | `--night` |
| Title, wordmark, rider, tagline | `#eef1fa` | `--ink` |
| Facts | `#9aa3c7` | `--dim` |
| Serial, status, rule, route | `#ff94b5` | `--platform` |
| Dashed rule, unridden route | `#2d3768` | `--rail` |

Top: the cab (54 px) and **Animetro**, and on the right the serial (`KDA-0012   /   乗車券` on a stub, **WATCH ORDER** on
a line) under a 4 px rule. Then the status (**✓ JOURNEY COMPLETE** only when every stop is ridden; a line with everything out ridden and a stop still to
air is **CAUGHT UP**; otherwise how much is ridden, never 100% before the end),
the title in two lines at most, the facts (on a second line when they need one, broken between facts, and then the route
moves down to make room), and the route: a ring for each stop, ridden in the accent, to come in the rail, not out yet
dashed, with where the rider is (or the last stop of a finished journey) filled inside a double ring. A line of more than
12 stops draws 12, in proportion, keeping where the rider is; its facts keep the full count. Kodama points from the right. Along the foot, under a dashed rule: the
rider (cut short before the tagline is) and the tagline. `src/frontend/sharing/share.ts` draws them (`journeyCard()`).
The pass and the year poster keep their own layouts, with the cab, the name and the tagline at the foot.

## Cultural rules

- Kodama is her own character. No calico patches, no stationmaster's cap, nothing that resembles Tama of Kishi Station or
  her successors, and no name containing theirs.
- The train is an invented sakura-pink and cream two-car commuter train. No real railway's marks or liveries, and only
  invented station names.
- Her shimenawa rope and suzu bell are the only shrine elements, and only on Kodama: no torii, red bib or worship scenes.
- No features borrowed from other characters.
