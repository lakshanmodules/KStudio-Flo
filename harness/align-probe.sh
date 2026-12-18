#!/bin/bash
# Is the PSNR comparison itself misaligned? Compare a file against itself, then
# against the same content with frame-index alignment instead of PTS alignment.
set -u
cd /tmp/work/ks-media
SRC=fixtures/still-shake.mp4
ffmpeg -hide_banner -loglevel error -y -i "$SRC" -c:v ffv1 -level 3 -g 1 -slices 4 -slicecrc 1 out/ffv1-x.mkv
echo "1) ffv1 against itself (must be inf):"
ffmpeg -hide_banner -i out/ffv1-x.mkv -i out/ffv1-x.mkv -lavfi '[0:v][1:v]psnr' -f null - 2>&1 | grep -o 'average:[0-9a-z.]*' | tail -1
echo "2) ffv1 against source, PTS aligned (as before):"
ffmpeg -hide_banner -i out/ffv1-x.mkv -i "$SRC" -lavfi '[0:v][1:v]psnr' -f null - 2>&1 | grep -o 'average:[0-9a-z.]*' | tail -1
echo "3) ffv1 against source, frame-index aligned:"
ffmpeg -hide_banner -i out/ffv1-x.mkv -i "$SRC" -lavfi '[0:v]setpts=N/TB[a];[1:v]setpts=N/TB[b];[a][b]psnr' -f null - 2>&1 | grep -o 'average:[0-9a-z.]*' | tail -1
echo "4) first PTS of each:"
for f in out/ffv1-x.mkv "$SRC"; do printf '%-24s ' "$f"; ffprobe -v error -select_streams v:0 -show_entries frame=pts_time -of csv=p=0 -read_intervals '%+#1' "$f" | head -1; done
echo "5) frame counts:"
for f in out/ffv1-x.mkv "$SRC"; do printf '%-24s ' "$f"; ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames -of csv=p=0 "$f"; done
