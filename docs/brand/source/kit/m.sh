#!/bin/zsh
# m.sh out cols width files… → a quick montage to look at
o=$1; c=$2; w=$3; shift 3; magick montage "$@" -resize ${w}x -geometry +5+5 -tile ${c}x -background '#777' -quality 88 $o
