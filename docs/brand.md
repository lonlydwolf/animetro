# Animetro's brand

**Anime watch orders as train lines.**

That tagline, word for word, is how Animetro describes itself: on the About page, the share cards, the link preview, the
web app manifest and the README.

## Kodama

Kodama is Animetro's cat: she wears a conductor's cap, a rope and a small bell. She comes in **packs**, each its own look
for her, the header, the ticket stubs and the share cards. **Shadow Play** is the first pack and the one everybody starts
with. A rider picks another under **Choose your Kodama** on My pass.

| Pack | The idea |
|---|---|
| **Shadow Play** | A shadow puppet cut from black card, with a pink lamp behind her on one side and a green one on the other |
| **Signal** | She is a signal: her black half has a red eye for stop, her white half a green one for go. Manga ink and torn slashes |
| **Night Network** | Her outline is a lit line at night, and her stops are lamps |
| **Paper Lantern** | Folded paper with a lamp inside. Her body has one fold for each stop |

Signal's visual style is inspired by Persona 5 (Atlus). Animetro is a fan project and isn't affiliated with or endorsed by
Atlus or SEGA. This credit stays here: it doesn't go on app screens, tickets or cards. Don't use Persona's logo, lettering,
screen layouts, artwork or names in the art.

- She is only ever called **Kodama**, and "she".
- She never speaks: no speech bubbles and no first-person copy.
- She never covers or replaces content. Her picture is decoration beside real text that says the same, so it has `alt=""`,
  and a page makes sense if it doesn't load.
- **She never appears on an error, account or sign-in screen.** That is My pass while signed out, every "Connect
  AniList" prompt, Backup sync, a private list, AniList failing or unreachable, a series that can't be found. There the
  header keeps only the name: a page calls `textOnly()` (`src/frontend/brand/kodama.ts`) as it becomes one of those, and
  every `fail()` does.
- The drawings have a few small details for people who look closely. The app, the changelog and the release notes never
  explain them.

## Where she appears

| Where | Picture | Width | How |
|---|---|---|---|
| A page loading | `pose-loading.webp` | 400 px, or what the pack says | In place of the train in `.loading`. `data-wait` on that element says who sees her: `anyone` (a line, a show), a `rider` (a page that asks anybody else to connect), or a `login` (Rapid rating, which needs one). Anybody else sees the train, because a sign-in screen comes next. `boot.ts` puts her there as the page is read, so nothing jumps |
| An empty album or list: Ticket stubs, My map, History, For you, and Home when all your lists are empty | `pose-empty.webp` | 400 px | Under the message, in the same `.empty`. A filter that matches nothing has no picture |
| **Journey complete**, after the last stop of a line ridden to its end | `pose-complete.webp` | 320 px | `.kodama-done` in `line.html`, with **Share card** |
| The header | `header-*.svg`, `wordmark-*.svg` | 36 px and the name | Below 900 px only the mark; on a text-only screen only the name |
| Ticket stubs | the stamp (`mark.svg`), and `cat-line.webp` on the newest one | | `pack.css` |
| Share cards | `cat-line.webp`, `cat-year.webp`, `mark.svg` | | the pack's card code |
| About | `icon-macos.svg` | 200 px | |
| **Choose your Kodama** on My pass, signed in only | every pack's `icon-macos.svg` | 176 px | `brand/picker.ts` |

Small loaders inside a page (an episode list, the next quiz question) keep the train. `tests/e2e/kodama.spec.mjs` checks
every placement and every screen she must not be on.

## A pack

A pack is three things:

1. **Its folder, `web/packs/<id>/`.** The same file names in every pack; `tests/frontend/brand/packs.test.mjs` lists them.
   `pack.css` is everything the pack changes on a page, with every rule under `[data-kodama="<id>"]`. What all packs share
   is in `web/packs/shared.css`.
2. **Its share cards, `src/frontend/brand/cards/<id>.ts`.** Five functions, the same in every pack (`PackCards` in
   `cards/types.ts`): `ticket`, `line`, `pass`, `year`, and `stamp`, the mark a finished show gets. Shared drawing code is in
   `cards/common.ts`.
3. **Its entry in `PACKS`** (`src/frontend/brand/packs.ts`), with the few words it is described with in the picker. The first
   one is the default.

To add one, add those three, and its matching livery: a `[data-theme="<id>"]` block, dark and light, beside the other
liveries in `web/css/style.css`, and an entry with the same id in the **Kodama** group in `shell/themes.ts`. A livery is
only ever the rider's own choice. **Last Train stays the default**, and no pack switches it.

Only the pack in use is loaded. `boot.ts` reads the choice (`animetro.kodama`, nothing for the default) and writes
`<html data-kodama>` and the pack's stylesheet before the page paints. `setPack()` changes it on an open page: styles,
tab icon, header and pictures follow by themselves, and a page that drew something else for the old pack listens for the
`kodama` event. Four things to know in `pack.css`:

- A `url()` in a custom property is looked for beside the stylesheet that *uses* it. So each `pack.css` sets the
  `mask-image` of `.stub-mark::after` itself; in `shared.css` it would ask for `/packs/mark.svg`.
- Give `.kodama-loading` the picture's `aspect-ratio`, so what is under it doesn't jump when it arrives.
- An album can hold hundreds of stubs, so those far off screen aren't drawn, and what sticks out of a stub is cut off 80 px
  above and below it and 48 px beside it. That room is part of `.stub`'s own box (not the newest one's), so place a
  pseudo-element from there.
- Keep a stub cheap to draw. One or two plain `drop-shadow`s on `.stub` are fine; four made Safari stutter, and so did a
  `mask` on every stub's paper. Shadow Play draws its shadows as `box-shadow` and a small picture behind the ears
  (`stub-ears.svg`), and only the newest stub has the filter. Measure a new pack with a long album.

A pack changes how a ticket or a card looks, never what it says: the same words, the same numbers, the same serial.

## Choosing one

**Choose your Kodama** (`src/frontend/brand/picker.ts`) is above the liveries on My pass. A choice counts at once and is kept
in this browser. It never changes the livery: the matching one has a button of its own. The two examples under the choices
are drawn by the pack in use, from shows that don't exist, once they are about to be seen. Their cover is
`web/packs/example-cover.svg`.

## Share cards

1200 × 675, saved at twice that, drawn on a canvas in the pack's look with the show's or the rider's own color. They
don't follow the livery.

- Canvas 2D only, with no `filter` and no `letterSpacing`: older WebKit has neither, and the Mac app runs on it.
- `fonts()` loads the fonts for the very letters a card draws, before anything is measured.
- A picture that doesn't load is left out, never an error.
- A line is complete only when every stop is ridden to its end. Until then the card says 99% at most, however the numbers
  round.
- Up to 8 stops are all named. A longer line names its first and last stops and yours.
- **Three long names.** When those three would touch, all of them get the same smaller size and at most three lines, the
  first stays at the left end and the last at the right end, and yours goes as near its stop as it can, 16 px from the
  others at least. Night Network has yours under the line and the ends above it. When they fit, nothing changes.
- A stop drops the name of its series, and one that isn't out says **Coming soon**. On a longer line, where most names
  aren't written, its mark is a dashed ring too (`soonRing()`).
- Stub numbers read `KDA-0214`. The number is the rider's nth completed show and never changes with the pack.

## Icons

The tab's three icons (`favicon.svg`, `-16.png`, `-32.png`) follow the pack. What is installed or shared is always Shadow
Play's: the Mac app's icon, the home screen icons (`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`; the art
reaches the edges, so the manifest says `any`, not maskable) and `link-preview.png`, which pages give by its GitHub
address.

At 16 and 32 px the icons are drawings of their own; don't shrink the big one. To rebuild `macos/Animetro.icns`:

```sh
from=web/packs/shadow-play set=build/Animetro.iconset
mkdir -p "$set"
cp "$from/icon-macos-16.png" "$set/icon_16x16.png"
cp "$from/icon-macos-32.png" "$set/icon_16x16@2x.png"
cp "$from/icon-macos-32.png" "$set/icon_32x32.png"
sips -z 64 64 "$from/icon-macos-1024.png" --out "$set/icon_32x32@2x.png"
for pt in 128 256 512
do
  sips -z $pt $pt "$from/icon-macos-1024.png" --out "$set/icon_${pt}x$pt.png"
  sips -z $((pt * 2)) $((pt * 2)) "$from/icon-macos-1024.png" --out "$set/icon_${pt}x$pt@2x.png"
done
iconutil -c icns "$set" -o macos/Animetro.icns
```

## Tier chips

Express, Rapid and Local, wherever you pick one (the line page, My map), in their line colors: `#9b7cb6`, `#00a7db` and
`#00a650` (`--hanzomon`, `--tozai` and `--chiyoda` in `style.css`). 14 px bold body type and a 2 px border in the color,
fully rounded. Not chosen: tunnel behind it, ink for the text. Chosen: filled with the color, a check, and `#08102a` for
the text. They are one group of radio buttons (the arrow keys move the choice), each 44 px tall, with a focus ring of
their own. They look the same in every pack and livery.

## Type

| Family | Role |
|---|---|
| Dela Gothic One | headings |
| Zen Kaku Gothic New | body 500, labels 700, and at 900 the Japanese in a pack's titles |
| DotGothic16 | the LED board: serials, points, the version |
| a pack's own title font (`title.woff`) | its stubs and cards. Shadow Play's is Zen Antique, Latin letters only |

All are under the SIL Open Font License 1.1 and part of the app: no page asks a font service for anything. The first
three are in `web/fonts/`, each with its `OFL.txt`; a pack's is in its folder with `title-OFL.txt`. `npm run fonts`
(`tools/fonts.mjs`) copies the three from the pinned `@fontsource` packages. Every Latin subset is there. All of the
Japanese is there at the weights that write titles (Dela Gothic One, and Zen Kaku Gothic New at 900); at the others only
what Animetro itself writes. A page fetches only the subsets with letters it shows. `tests/structure.test.mjs` fails when
a new character needs `npm run fonts`.

## The drawings

`docs/brand/source/` has the SVGs of all four packs and the code that draws them, with how to change one.
`docs/brand/reference/` has three more designs that were made and aren't in the app: **Kami**, **Stamp Rally** and **One
Stroke**. Their notes say what a finished pack of each would still need.

## Never, in any pack

- Copy or trace a real railway: no logos, train liveries, line letters, station names or sign layouts.
- Make her look like Tama of Kishi Station or the cats after her: no calico coat, and no similar name.
- Use a torii, a shrine building, a person praying or a red bib. The rope and the bell are hers, and the only shrine
  reference.
- Turn her into another character.
- Trace a picture, or use an AI picture as final art.
