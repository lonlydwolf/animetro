# Kodama's drawing sources

The code and SVGs her pictures are made from, kept so that they can still be edited. The app doesn't use anything here.

- `svg/<pack>/` holds every pose and share-card cat, and the originals of the icons, header marks and wordmarks. `svg/shadow-play/preview.svg` is the link preview.
- `kit/` holds the code that draws them. [kit/README.md](kit/README.md) says which file draws which pack.

## Changing a drawing

You need Node, `zsh`, [resvg](https://github.com/linebender/resvg) and `cwebp`. In this folder:

```sh
node kit/art.mjs signal    # draws the poses and cats in svg/signal/ again
zsh kit/pack.sh signal     # makes packs/signal/*.webp from them
```

Copy the WebP files you changed to `web/packs/signal/`, and leave `packs/` and `.work/` out of the commit. Only the numbers in generated ids change when a drawing is made again on its own. The picture stays the same.

Her ticket has a few letters on it. To draw `pose-ticket`, download the fonts listed in [kit/README.md](kit/README.md) from Google Fonts into `docs/brand/fonts/`, and leave them out of the commit too. Without them those letters go missing or come out in another font.

For an icon, header mark or wordmark, edit its SVG in `svg/<pack>/`, not the finished copy in `web/packs/<pack>/`. `kit/assets.mjs` and then `kit/outline.py` turn it into the files a pack needs.

## What doesn't run here

The rest of the kit was written for the folder the designs were made in. It expects files that aren't in the repository: earlier rounds, sample covers and the first version of the card code. That goes for `app`, `board`, `cards`, `diff`, `measure`, `reference`, `sheets` and `webp.sh`. They're kept to show how it was done. The card code the app uses is in `src/frontend/brand/cards/`.
