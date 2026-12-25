#!/bin/zsh
# zsh kit/webp.sh → renders/**/*.png as WebP next to them, plus the small pictures the board needs. Four at a time. `zsh kit/webp.sh clean` also deletes the PNGs and the scratch folder
setopt null_glob; mkdir -p board/img .work; i=0
for f in renders/*/*/*.png; do [[ ${f:r}.webp -nt $f ]] || { cwebp -quiet -q 88 -m 4 -sharp_yuv $f -o ${f:r}.webp & (( ++i % 4 == 0 )) && wait; }; done; wait
stub() { magick $1 -crop 880x478+90+$2 +repage -fill "#131833" -draw "rectangle 0,0 220,${4:-42}" .work/st-$3.png && cwebp -quiet -q 90 .work/st-$3.png -o board/img/stub-$3.webp; }
for p in shadow-play signal night-network paper-lantern; do stub renders/$p/webkit/app-album.png 130 $p $([[ $p == paper-lantern ]] && echo 24) & done; wait
[[ -d ../round2/png ]] && { stub ../round2/png/bcd/app-album.png 832 before-shadow-play 42 & stub ../round2/png/bd/app-album.png 806 before-paper-lantern 58 & stub ../png/d/app-album.png 820 before-night-network 42 & stub ../png/c/app-album.png 812 before-signal 58 & wait
  for a in "../round2/png/bcd/ticket-main shadow-play" "../round2/png/bd/ticket-main paper-lantern" "../png/d/ticket-main night-network" "../png/c/ticket-main signal"; do cwebp -quiet -q 88 -resize 1200 0 ${a% *}.png -o board/img/ticket-before-${a#* }.webp & done; wait
  for n in point beckon nap teeth roof; do cwebp -quiet -q 86 -resize 720 0 ../png/c/pose-$n.png -o board/img/before-$n.webp & done; wait; cwebp -quiet -q 86 -resize 600 0 packs/shadow-play/link-preview.png -o board/img/preview.webp; }
for p in kami stamp-rally one-stroke; do cwebp -quiet -q 86 reference/$p/png/ticket.png -o board/img/ref-$p.webp & done; wait
[[ $1 == clean ]] && { rm -f renders/*/*/*.png; rm -rf .work; }; true
