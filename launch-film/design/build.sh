#!/bin/bash
set -euo pipefail
mkdir -p review public
clang -fobjc-arc -O3 -framework Metal -framework Foundation design/render.m -o review/geometry
plate(){
  review/geometry 1920 1080 "$2" "$3" 12 | ffmpeg -y -v error -f rawvideo -pix_fmt rgba -s 1920x1080 -framerate 30 -i - -vf "scale=out_color_matrix=bt709,format=yuv420p" -c:v libx264 -preset fast -crf 12 -color_primaries bt709 -color_trc bt709 -colorspace bt709 -g 15 -movflags +faststart "public/$1.mp4"
}
if [ "$#" -gt 0 ]; then
  for f in "$@"; do
    review/geometry 960 540 "$f" 1 4 | ffmpeg -y -v error -f rawvideo -pix_fmt rgba -s 960x540 -i - -frames:v 1 review/view"$f".png
  done
else
  plate cards 0 165
  plate emblem 180 120
  plate allocation 300 75
fi
