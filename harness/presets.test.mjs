// Preset proof for KStudio Flo. Every preset is rendered with the exact ffmpeg
// argument set the desktop runtime runs, then:
//   1. ffprobed and asserted against the codec, profile, pixel format, container
//      and duration it claims;
//   2. frame-count checked against the source;
//   3. compared to the source with PSNR, aligned by frame index, and the result
//      ASSERTED: a lossless preset must be 'inf' (pixel identical), a lossy one
//      must clear its floor. Nothing prints a number without checking it.
//
// Alignment note, learned the hard way: comparing by PTS reads about 26 dB on an
// identical file, because the source's B-frames reorder against the preset's
// presentation order and the psnr filter then pairs the wrong frames. The
// comparison therefore pins both inputs with setpts=N/TB before psnr. A PSNR
// line that cannot be parsed is a failure, not a pass.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, readdirSync, statSync } from 'node:fs';
import assert from 'node:assert';
import { PRESETS, argsFor } from '../src/desktop/presets.js';

const SRC = 'fixtures/still-shake.mp4';
const OUT = 'out/presets';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts }).toString();

const probe = (file) => {
  const json = JSON.parse(run('ffprobe', [
    '-v', 'error', '-print_format', 'json', '-count_frames',
    '-show_entries', 'stream=codec_type,codec_name,profile,pix_fmt,width,height,color_primaries,color_transfer,color_space,color_range,nb_read_frames',
    '-show_entries', 'format=format_name,duration',
    file,
  ]));
  const v = json.streams.find((s) => s.codec_type === 'video') || {};
  const a = json.streams.find((s) => s.codec_type === 'audio') || null;
  return { video: v, audio: a, format: json.format.format_name, duration: Number(json.format.duration) };
};

// PSNR with both inputs pinned to frame index, so pairing is deterministic.
const psnrOf = (inputA, inputB) => {
  const res = spawnSync('ffmpeg', ['-hide_banner', '-i', inputA, '-i', inputB,
    '-lavfi', '[0:v]setpts=N/TB[a];[1:v]setpts=N/TB[b];[a][b]psnr', '-f', 'null', '-'],
  { encoding: 'utf8' });
  const out = String(res.stderr || '') + String(res.stdout || '');
  const m = /average:([0-9a-z.]+)/.exec(out);
  if (!m) throw new Error('PSNR could not be measured for ' + inputA);
  return m[1];
};

// Reference RGB extraction of the source with the same converter, so the PNG
// sequence is compared in the space it is written in. PNG is lossless in RGB;
// the YUV to RGB step is a documented conversion, not a compression loss.
const REF = OUT + '/ref-%04d.png';
run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', SRC, '-vf', 'format=rgb24', REF]);

const srcFrames = Number(JSON.parse(run('ffprobe', [
  '-v', 'error', '-print_format', 'json', '-count_frames', '-select_streams', 'v:0',
  '-show_entries', 'stream=nb_read_frames', SRC,
])).streams[0].nb_read_frames);

// Lossy floors, in dB, against the source. A delivery encode that cannot clear
// these is not a delivery encode worth shipping.
const LOSSY_FLOOR = { 'h264-delivery': 42, 'hevc-delivery': 42, 'prores-4444': 50, 'prores-422hq': 50, 'dnxhr-hqx': 50 };

const rows = [];
for (const p of PRESETS) {
  const target = p.container === 'image2' ? OUT + '/png-%04d.png' : OUT + '/' + p.id + '.' + p.ext;
  const t0 = Date.now();
  run('ffmpeg', argsFor(p, SRC, target));
  const ms = Date.now() - t0;

  let bytes = 0;
  let info;
  let frames;
  if (p.container === 'image2') {
    const files = readdirSync(OUT).filter((f) => f.startsWith('png-')).sort();
    frames = files.length;
    bytes = files.reduce((s, f) => s + statSync(OUT + '/' + f).size, 0);
    info = probe(OUT + '/' + files[0]);
  } else {
    bytes = statSync(target).size;
    info = probe(target);
    frames = Number(info.video.nb_read_frames || 0);
  }

  // 1. what the preset claims
  assert.ok(info.video.codec_name === p.expect.codec, p.id + ': codec ' + info.video.codec_name + ' != ' + p.expect.codec);
  if (p.expect.pix_fmt) assert.ok(info.video.pix_fmt === p.expect.pix_fmt, p.id + ': pix_fmt ' + info.video.pix_fmt);
  if (p.expect.profile) assert.ok(String(info.video.profile || '').includes(p.expect.profile), p.id + ': profile ' + info.video.profile);
  if (p.container !== 'image2') {
    assert.ok(Math.abs(info.duration - 5.0) < 0.1, p.id + ': duration ' + info.duration);
  }
  if (p.container === 'mp4') {
    assert.ok(info.video.color_primaries === 'bt709', p.id + ': primaries ' + info.video.color_primaries);
    assert.ok(info.video.color_space === 'bt709', p.id + ': matrix ' + info.video.color_space);
  }

  // 2. frame count must match the source: a master that silently drops frames is not a master
  assert.ok(frames === srcFrames, p.id + ': frames ' + frames + ' != source ' + srcFrames);

  // 3. fidelity, asserted
  const psnr = p.container === 'image2' ? psnrOf(OUT + '/png-%04d.png', REF) : psnrOf(target, SRC);
  if (p.lossless) {
    assert.ok(psnr === 'inf', p.id + ': declared lossless but PSNR is ' + psnr + ' dB, not identical');
  } else {
    const floor = LOSSY_FLOOR[p.id];
    assert.ok(floor, p.id + ': lossy preset has no floor defined');
    const value = Number(psnr);
    assert.ok(Number.isFinite(value), p.id + ': PSNR not a number (' + psnr + ')');
    assert.ok(value >= floor, p.id + ': PSNR ' + value + ' dB below the ' + floor + ' dB floor');
  }

  rows.push({
    preset: p.id,
    label: p.label,
    lossless: p.lossless,
    codec: info.video.codec_name,
    profile: info.video.profile || null,
    pix_fmt: info.video.pix_fmt || null,
    container: info.format,
    range: info.video.color_range || null,
    frames,
    bytes,
    ms,
    psnrAvg: psnr,
    asserted: p.lossless ? 'identical' : '>= ' + LOSSY_FLOOR[p.id] + ' dB',
  });
}

console.log(JSON.stringify({ product: 'KStudio Flo', presetCount: rows.length, sourceFrames: srcFrames, source: SRC, rows }, null, 1));
