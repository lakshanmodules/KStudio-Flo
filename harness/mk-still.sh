#!/bin/bash
set -e
cd /tmp/work/ks-media
ffmpeg -hide_banner -loglevel error -y -loop 1 -i fixtures/sample-frame.jpg \
  -f lavfi -i "sine=frequency=440:duration=5" \
  -filter_complex "[0:v]fps=30,scale=1200:675,crop=960:540:x='120+30*sin(7*t)':y='67+20*sin(11*t)',setsar=1[v]" \
  -map "[v]" -map 1:a -t 5 -c:v libx264 -crf 16 -c:a aac -shortest fixtures/still-shake.mp4
node harness/measure.mjs fixtures/still-shake.mp4 480
ffmpeg -hide_banner -loglevel error -y -i fixtures/still-shake.mp4 -vf deshake=rx=32:ry=32:edge=mirror -c:v libx264 -crf 18 -c:a copy out/deshake-still.mp4
node harness/measure.mjs out/deshake-still.mp4 480
