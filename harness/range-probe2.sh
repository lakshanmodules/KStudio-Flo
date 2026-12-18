#!/bin/bash
# Can FFV1 keep a full-range source bit-exact? Try to avoid the yuvj420p ->
# yuv420p swscale conversion entirely, and report the tag plus the PSNR.
set -u
cd /tmp/work/ks-media
SRC=fixtures/still-shake.mp4
run() {
  local label="$1"; shift
  if ! ffmpeg -hide_banner -loglevel error -y -i "$SRC" -c:v ffv1 -level 3 -g 1 -slices 4 -slicecrc 1 "$@" out/ffv1-test.mkv 2>/tmp/err.txt; then
    printf '%-30s FAILED: %s\n' "$label" "$(head -1 /tmp/err.txt)"
    return
  fi
  local tags psnr
  tags=$(ffprobe -v error -show_entries stream=pix_fmt,color_range -of default=nw=1 out/ffv1-test.mkv | tr '\n' ' ')
  psnr=$(ffmpeg -hide_banner -i out/ffv1-test.mkv -i "$SRC" -lavfi '[0:v][1:v]psnr' -f null - 2>&1 | grep -o 'average:[0-9a-z.]*' | tail -1)
  printf '%-30s %-32s %s\n' "$label" "$tags" "$psnr"
}
run "pix_fmt yuvj420p" -pix_fmt yuvj420p
run "vf format=yuvj420p" -vf format=yuvj420p
run "pix_fmt yuv420p + range pc" -pix_fmt yuv420p -color_range pc
run "no flags (baseline)" 
echo
echo "=== what a limited-range source does (control)"
ffmpeg -hide_banner -loglevel error -y -i "$SRC" -vf scale=in_range=pc:out_range=tv -c:v libx264 -crf 12 -pix_fmt yuv420p -color_range tv fixtures/control-tv.mp4
ffmpeg -hide_banner -loglevel error -y -i fixtures/control-tv.mp4 -c:v ffv1 -level 3 -g 1 -slices 4 -slicecrc 1 out/ffv1-control.mkv
ffprobe -v error -show_entries stream=pix_fmt,color_range -of default=nw=1 fixtures/control-tv.mp4 | tr '\n' ' '; echo " <- control source"
ffmpeg -hide_banner -i out/ffv1-control.mkv -i fixtures/control-tv.mp4 -lavfi '[0:v][1:v]psnr' -f null - 2>&1 | grep -o 'average:[0-9a-z.]*' | tail -1
