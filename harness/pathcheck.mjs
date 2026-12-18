// Offline check of the path stage: does the correction track the shake that was
// injected into the fixture? Prints the measured delta, the correction, and the
// known ground truth for the same frames.
import { execFileSync } from 'node:child_process';
import { estimateTranslation, halfSize } from '../src/core/motion.js';
import { toPath, smoothPath, buildCorrections } from '../src/core/path.js';

const file = process.argv[2] || 'fixtures/shaky-audio.mp4';
const AW = 480;
const meta = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0',
  '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).toString().trim().split(',');
const W = Number(meta[0]);
const H = Number(meta[1]);
const AH = Math.max(2, Math.round((AW * H) / W / 2) * 2);
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf',
  `scale=${AW}:${AH},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
const frameSize = AW * AH;
const frames = [];
for (let off = 0; off + frameSize <= raw.length; off += frameSize) {
  const d = new Float32Array(frameSize);
  for (let i = 0; i < frameSize; i++) d[i] = raw[off + i];
  frames.push(halfSize({ w: AW, h: AH, d }));
}
const k = W / AW;
const deltas = [];
for (let i = 1; i < frames.length; i++) {
  const m = estimateTranslation(frames[i - 1], frames[i], { range: 24, step: 4 });
  deltas.push({ dx: m.dx * k, dy: m.dy * k });
}
const path = toPath(deltas);
const sigma = Number(process.argv[3] || 7.5);
const smooth = smoothPath(path, sigma);
const { corr, usedX, usedY } = buildCorrections(path, smooth, 76, 43);
// ground truth: x = 80+30*sin(7t) cropped from 800 then scaled to 960 (k=1.2)
const truth = (i) => {
  const t = i / 30;
  return { x: 30 * Math.sin(7 * t) * 1.2, y: 20 * Math.sin(11 * t) * 1.2 };
};
const rows = [];
for (let i = 0; i < 12; i++) {
  const g = truth(i);
  rows.push({
    i,
    corrX: +corr[i].dx.toFixed(2),
    truthX: +g.x.toFixed(2),
    corrY: +corr[i].dy.toFixed(2),
    truthY: +g.y.toFixed(2),
  });
}
// how much of the ground-truth shake does the correction cancel, in amplitude?
let sx = 0, sy = 0, n = 0;
for (let i = 0; i < corr.length; i++) {
  const g = truth(i);
  sx += corr[i].dx * -g.x;
  sy += corr[i].dy * -g.y;
  n++;
}
let gx = 0, gy = 0;
for (let i = 0; i < corr.length; i++) {
  const g = truth(i);
  gx += g.x * g.x;
  gy += g.y * g.y;
}
console.log(JSON.stringify({
  frames: corr.length, sigma, usedX: +usedX.toFixed(2), usedY: +usedY.toFixed(2),
  gainX: +(sx / gx).toFixed(3), gainY: +(sy / gy).toFixed(3),
  first12: rows,
}, null, 1));
