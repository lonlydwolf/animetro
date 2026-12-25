# Stamp Rally (design BC, round two)

Reference only. It isn't in the app.

**The idea.** Many Japanese stations keep a rubber stamp by the gate, and people collect them in a folding book. Kodama is one of those stamps come to life: carved in planes like folded paper and printed in two inks, blue on one half and pink on the other. It mixes Kami's paper with Signal's split face and stamp.

**What is strong about it**

- It fits the app's habit. You already get something for each show you finish, and a stamp book is exactly that.
- The watch order fills up. Ridden stops are stamped, the ones ahead are dotted circles.
- It has the most natural cat of the three archived designs, with seven poses. "Ink on every foot" and "Curled into the stamp" could be used as they are.
- It's the brightest pack on a dark page.

**What it needs before it could ship**

1. The round 3 standard: pass card, year card, and Japanese titles checked on every card. The ticket already copes with a missing date.
2. A pass in WebKit. It was only checked in Chromium.
3. Lighter art. The carving is thousands of lines, so ship the poses as WebP and never as SVG. Round two measured about 560 KB for the pack.
4. A decision about its title font. RocknRoll One (OFL) is 2.7 MB with all its Japanese. The shipped packs bundle Latin only and use Zen Kaku Gothic New 900 for Japanese.
5. Something of its own beside the shipped packs, which now all have a stamp. Here the stamp is the whole design, so make it bigger and let riders collect them.
6. Care with the subject. This is a station stamp, which is secular. Keep it away from the brush-written seals people collect at shrines and temples, and never copy a real station's stamp.

**Files.** `svg/` holds the drawings. `fold` and `teeth` contain a few letters set in DotGothic16, so turn those into outlines before use. `tokens.json` and `livery.css` hold the matching livery. `png/` shows seven poses, the icon, ticket, watch-order card, link preview and album. The ticket and card code isn't included; the pictures are the reference.

**Hidden hints it carried.** `KDA-` serials, K.D.A. and 子 on the ticket in her teeth, and the paw print on her cap badge.
