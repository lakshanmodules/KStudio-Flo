#!/bin/bash
# Range experiments for the FFV1 master. Does forcing a range tag change the
# samples, and does the tag we write match the source?
set -u
cd /tmp/work/ks-media
SRC=fixtures/still-shake.mp4
echo "=== source"
ffprobe -v error -show_entries stream=pix_fmt,color_range -of default=nw=1 "$SRC" | tr '\n' ' '
echo
run() {
  local label="$1"; shift
  ffmpeg -hide_banner -loglevel error -y -i "$SRC" -c:v ffv1 -level 3 -g 1 -slices 4 -slicecrc 1 "$@" out/ffv1-test.mkv
  local tags psnr
  tags=$(ffprobe -v error -show_entries stream=pix_fmt,color_range -of default=nw=1 out/ffv1-test.mkv | tr '\n' ' ')
  psnr=$(ffmpeg -hide_banner -i out/ffv1-test.mkv -i "$SRC" -lavfi '[0:v][1:v]psnr' -f null - 2>&1 | grep -o 'average:[^ ]*')
  printf '%-28s %-30s %s\n' "$label" "$tags" "$psnr"
}
run "no range flag"
run "range pc" -color_range pc
run "range tv" -color_range tv
run "range tv + explicit conv" -color_range tv -vf scale=in_range=pc:out_range=tv
echo
echo "=== frame counts"
ffprobe -v error -count_frames -show_entries stream=nb_read_frames -of default=nw=1 "$SRC"
