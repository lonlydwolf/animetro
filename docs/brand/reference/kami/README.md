# Kami (design B, round one)

Reference only. It isn't in the app.

**The idea.** Kami means both "paper" and "spirit". Kodama is folded from a single train ticket, white outside and sakura inside. Everything around her is paper too: the ticket stands up in three panels, and a watch order is one long folded strip.

**What is strong about it**

- The loading picture explains itself: ticket, fold, ears, cat.
- The ticket really stands up. The cover panel's top corners fold into her ears, and the back of the sheet is the show's colour.
- The watch order as an accordion: a panel for each stop, white side out once it's ridden.
- Of all the designs it stays closest to the first brief, with sakura, white coat, rope and bell.

Paper Lantern grew out of the first three points, so shipping both only makes sense if they stay clearly different.

**What it needs before it could ship**

1. The round 3 standard: pass card, year card, a stamp on the ticket and stub with a version for a missing date, and all seven rides checked again.
2. A pass in WebKit. The ticket and cards were only ever checked in Chromium, and they use canvas `filter`, which the shipped packs avoid.
3. Three more poses. "Departure" points with a stiff, straight arm, the same pose the owner retired from Signal, and "Fresh from the fold" sits very still.
4. Japanese titles. The title font is Stick (OFL). It has Japanese, but it's thin and angular, so test it at 22 px or use Zen Kaku Gothic New 900 like the shipped packs.
5. Its files in the pack layout described in `docs/brand.md`: WebP poses, `pack.css`, a macOS icon, favicons.
6. A second look at pink. The page never needs it, but the icon and link preview are mostly pink.

**Files.** `svg/` holds the drawings. `fold` and `beckon` contain a few letters set in DotGothic16, so turn those into outlines before use. `tokens.json` and `livery.css` hold the matching livery, called Sakura in round one. `png/` shows four poses, the icon, ticket, watch-order card, link preview and album. The ticket and card code isn't included; the pictures are the reference.

**Hidden hints it carried.** `KDA-` serials, K.D.A. on her paper ticket, 子 beside it, and the paw print on her bell.
