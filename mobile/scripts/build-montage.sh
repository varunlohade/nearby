#!/usr/bin/env bash
# Rebuilds the homepage montage from Mixkit clips (see public/media/CREDITS.md).
# Usage: scripts/build-montage.sh <clip-dir>   (clips named <mixkit-id>.mp4, 720p)
# Writes public/media/montage-portrait.mp4, montage-landscape.mp4 and posters.
set -euo pipefail
src=${1:?clip dir}
out="$(cd "$(dirname "$0")/.." && pwd)/public/media"
mkdir -p "$out"

# id:start-second. Order tells the story: meet -> party -> concert -> trek ->
# book club -> family dinner -> campfire -> toast -> sunset run.
# Keep in sync with src/home/montage.ts (CUTS).
cuts=(4709:2 46874:3 14088:6 46067:4 45770:1 23381:20 45977:2 42754:2 42778:0 14084:3 23582:2)
len=2.6   # seconds on screen per clip, including the fade
fade=0.5

build() { # $1 name, $2 crop filter, $3 scale
  local inputs=() filters="" i=0
  for c in "${cuts[@]}"; do
    inputs+=(-ss "${c#*:}" -t "$len" -i "$src/${c%%:*}.mp4")
    filters+="[$i:v]$2,scale=$3,setsar=1,fps=30,format=yuv420p,settb=AVTB[v$i];"
    i=$((i+1))
  done
  local last="v0" offset
  for ((j=1; j<i; j++)); do
    offset=$(echo "$j*($len-$fade)" | bc -l)
    filters+="[$last][v$j]xfade=transition=fade:duration=$fade:offset=$offset[x$j];"
    last="x$j"
  done
  # Fade the end back into the first clip's look so the loop seam is soft.
  ffmpeg -v error -y "${inputs[@]}" -filter_complex "${filters%;}" -map "[$last]" -pix_fmt yuv420p -an \
    -c:v libx264 -profile:v main -preset slow -crf 30 -movflags +faststart "$out/$1.mp4"
  ffmpeg -v error -y -ss 0.8 -i "$out/$1.mp4" -frames:v 1 -q:v 4 "$out/$1.jpg"
}

build montage-portrait "crop=ih*9/16:ih" 540:960
build montage-landscape "crop=iw:ih" 1280:720
ls -la "$out"
