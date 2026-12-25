#!/bin/zsh
# pack.sh [id…] : svg/<id>/*.svg → packs/<id>/*.webp, four at a time
typeset -A SZ; SZ=(cat-line-shadow-play 860 cat-line-night-network 2000 cat-line-signal 700 cat-year-signal 960 cat-pass-signal 560 ink-ticket-signal 1290 ink-line-signal 1290 cat-year-night-network 2000 cat-line-paper-lantern 2352 cat-pass-paper-lantern 200 cat-pass-night-network 420 cat-year-paper-lantern 460 cat-year-shadow-play 620)
one() { local f=$1 id=${1:h:t} n=${1:t:r} w; w=${SZ[$n-$id]:-960}; [[ -n $W2 && -n ${W2} ]] && true; local o=packs/$id/$n.webp; [[ $o -nt $f ]] && return; mkdir -p packs/$id; local t=.work/p_$id-$n.png; resvg -w $w --use-fonts-dir ../fonts $f $t && cwebp -quiet -q ${Q:-86} -alpha_q 92 -m 6 -sharp_yuv $t -o $o; rm -f $t }
mkdir -p .work; i=0; for f in svg/${^@:-*}/{pose,cat,ink}-*.svg(N); do one $f & (( ++i % 4 == 0 )) && wait; done; wait
