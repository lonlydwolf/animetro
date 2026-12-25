# Drawing kit

The source of everything in `packs/` and `renders/`. The app doesn't need it.

Run from the folder above this one. It uses the Animetro repo's own Playwright, plus `resvg`, `cwebp`, ImageMagick and `uvx`.

Icons, header marks and wordmarks start from `svg/<id>/`: `icon.svg`, `icon-16.svg`, `icon-32.svg`, `header-*.svg` and `wordmark-*.svg`, plus Shadow Play's `preview.svg` for the link preview and `icon-macos-16.svg` and `icon-macos-32.svg` for the Mac app. Edit those, not the copies in `packs/`.

Put these full fonts in `../fonts/`, from Google Fonts. Without them the letters on her ticket go missing or change font.

| File | Used for |
|---|---|
| `DotGothic16.ttf` | K.D.A. on her ticket in Shadow Play, Night Network and Paper Lantern |
| `DelaGothicOne.ttf` | Signal's ticket and Mac icon |
| `ZenKakuGothicNew-Black.ttf` | 子 on her ticket in Shadow Play and Paper Lantern |
| `ZenMaruGothic-Black.ttf` | 子 on her ticket in Night Network |
| `ZenKakuGothicNew-Bold.ttf` | The tagline on the link preview |

`node kit/board.mjs` also uses `ZenKakuGothicNew-Medium.ttf`, and only the board needs it. `kit/reference.mjs` needs the earlier rounds' folders, but its results are already in `reference/`.

| Command | What it makes |
|---|---|
| `node kit/art.mjs [pack or drawing]` | Every pose and share-card cat as SVG, in `svg/` |
| `zsh kit/pack.sh [pack]` | Those as WebP, in `packs/` |
| `node kit/assets.mjs`, then `uvx --with fonttools python kit/outline.py` | Icons, headers, wordmarks, livery files. The second step turns letters into shapes |
| `node kit/cards.mjs shadow-play,signal [ticket+year] [chromium, webkit or both]` | Tickets and cards, in `renders/` |
| `node kit/app.mjs shadow-play [album+empty] [chromium or webkit]` | The packs inside the real app's pages, offline. Also reports any stamp that touches text |
| `zsh kit/webp.sh [clean]` | The renders as WebP, and the small pictures on the board. `clean` deletes the PNGs and the scratch folder |
| `node kit/diff.mjs [pack] [cards]` | Compares the two engines |
| `node kit/measure.mjs` | Where each card puts its words, read from the drawing code |
| `node kit/reference.mjs` | `reference/` |
| `node kit/board.mjs`, then `node kit/sheets.mjs` | `index.html` and the overview pictures |

Drawings: `bcd.mjs` is Shadow Play, `signal.mjs` and `c.mjs` are Signal, `d.mjs` is Night Network, `bd.mjs` is Paper Lantern. `ink.mjs` and `ink2.mjs` hold the shared pens and splines.
