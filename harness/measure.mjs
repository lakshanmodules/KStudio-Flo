// Measure jitter in a video file with the same estimator the page uses.
// Decodes with ffmpeg to raw gray at a fixed analysis width, then estimates
// frame-to-frame translation in Node. Prints RMS and peak in source pixels.
import { execFileSync } from 'node:child_process';
import { estimateTranslation, halfSize } from '../src/core/motion.js';

const file = process.argv[2];
const AW = Number(process.argv[3] || 480);
const meta = execFileSync('ffprobe', [
  '-v', 'error', '-select_streams', 'v:0',
  '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file,
]).toString().trim().split(',');
const W = Number(meta[0]);
const H = Number(meta[1]);
const AH = Math.max(2, Math.round((AW * H) / W / 2) * 2);
const raw = execFileSync(
  'ffmpeg',
  ['-v', 'error', '-i', file, '-vf', `scale=${AW}:${AH},format=gray`, '-f', 'rawvideo', '-'],
  { maxBuffer: 1 << 30 },
);
const frameSize = AW * AH;
const frames = [];
for (let off = 0; off + frameSize <= raw.length; off += frameSize) {
  const d = new Float32Array(frameSize);
  for (let i = 0; i < frameSize; i++) d[i] = raw[off + i];
  frames.push(halfSize({ w: AW, h: AH, d }));
}
const k = W / AW;
const per = [];
for (let i = 1; i < frames.length; i++) {
  const m = estimateTranslation(frames[i - 1], frames[i], { range: 24, step: 4 });
  per.push({ mag: Math.hypot(m.dx * k, m.dy * k), dx: m.dx * k, dy: m.dy * k, conf: m.conf });
}
const mags = per.map((p) => p.mag);
const rms = Math.sqrt(mags.reduce((s, v) => s + v * v, 0) / Math.max(1, mags.length));
const peak = mags.reduce((a, b) => Math.max(a, b), 0);
console.log(JSON.stringify({
  file,
  frames: frames.length,
  size: W + 'x' + H,
  rmsPx: +rms.toFixed(3),
  peakPx: +peak.toFixed(2),
  meanConf: +(per.reduce((s, p) => s + p.conf, 0) / Math.max(1, per.length)).toFixed(3),
  first8: per.slice(0, 8).map((p) => [+p.dx.toFixed(2), +p.dy.toFixed(2)]),
}));
