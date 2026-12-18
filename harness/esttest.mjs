// Unit check on the estimator: shift a real frame by a known amount and see what
// the estimator reports. Pure Node, no browser.
import { execFileSync } from 'node:child_process';
import { estimateTranslation, halfSize } from '../src/core/motion.js';

const AW = 480;
const AH = 270;
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', 'fixtures/walk-steps.mp4',
  '-vf', `scale=${AW}:${AH},format=gray`, '-frames:v', '2', '-f', 'rawvideo', '-'],
  { maxBuffer: 1 << 28 });
const frameSize = AW * AH;
const d = new Float32Array(frameSize);
for (let i = 0; i < frameSize; i++) d[i] = raw[i];
const base = halfSize({ w: AW, h: AH, d });

function shift(src, sx, sy) {
  const out = new Float32Array(src.d.length);
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const sxp = x + sx;
      const syp = y + sy;
      if (sxp < 0 || syp < 0 || sxp >= src.w || syp >= src.h) out[y * src.w + x] = 0;
      else out[y * src.w + x] = src.d[syp * src.w + sxp];
    }
  }
  return { w: src.w, h: src.h, d: out };
}

const rows = [];
for (const [sx, sy] of [[2, 0], [5, -3], [9, 7], [-6, -8], [1, 1]]) {
  const m = estimateTranslation(base, shift(base, sx, sy), { range: 24, step: 4 });
  rows.push({ truth: [sx, sy], got: [+m.dx.toFixed(2), +m.dy.toFixed(2)], conf: +m.conf.toFixed(3) });
}
console.log(JSON.stringify({ size: `${base.w}x${base.h}`, rows }, null, 1));
