# One Stroke (design CD, round two)

Reference only. It isn't in the app.

**The idea.** The pen goes down at the first stop and doesn't come up until the last one. Somewhere along the way the line turns into Kodama. By day it's ink on bright paint, and by night the same line is lit. It mixes Signal's brush with Night Network's line.

**What is strong about it**

- The closest link between the cat and the app: the route is the cat.
- One set of drawings with a day and a night version. Names ending in `N` are the night ones.
- The watch-order card. Her tail is the part you've ridden, and she runs at the end of it.
- It uses Dela Gothic One (OFL), a font the app already loads.

**What it needs before it could ship**

1. The round 3 standard: pass card, year card, and Japanese titles checked on every card. The ticket already copes with a missing date.
2. A pass in WebKit. It was only checked in Chromium. Its lit lines use canvas shadows, so compare those first.
3. A reason to exist beside Night Network. Both have a dark card with a lit route, so this one should lean on the day version, the lime paint and the brush.
4. A rule for lime. It's loud, so in the app it stays in small places: the stamp, the cap and the glow.
5. Its night poses as WebP, because they use blur. The day poses can stay SVG.

**Files.** `svg/` holds the drawings. `route`, `routeOnce`, `ring` and `sweep` are pieces of the ticket and card. `tokens.json` and `livery.css` hold the matching livery. `png/` shows six day poses, one night pose, the icon, ticket, watch-order card, link preview and album. The ticket and card code isn't included; the pictures are the reference.

**Hidden hints it carried.** `KDA-` serials, a tiny K.D.A. on the ticket, and the paw print on her cap badge. This one has no 子.
