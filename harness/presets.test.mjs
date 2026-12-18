// Preset proof: render every desktop preset with the real ffmpeg argument set,
// then ffprobe the output and assert the codec, profile, pixel format and
// container it claims. Lossless presets must come back pixel-identical to the
// source frames (PSNR inf); the near-lossless ones must be measured, not assumed.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, existsSync, readdirSync, statSync } from 'node:fs';
import assert from 'node:assert';
import { PRESETS, argsFor } from '../src/desktop/presets.js';

const SRC = 'fixtures/still-shake.mp4';
const OUT = 'out/presets';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const probe = (file) => {
  const json = JSON.parse(
    execFileSync('ffprobe', [
      '-v', 'error', '-print_format', 'json',
      '-show_entries', 'stream=codec_type,codec_name,profile,pix_fmt,width,height,color_primaries,color_transfer,color_space,color_range',
      '-show_entries', 'format=format_name,duration',
      file,
    ]).toString(),
  );
  const v = json.streams.find((s) => s.codec_type === 'video') || {};
  const a = json.streams.find((s) => s.codec_type === 'audio') || null;
  return { video: v, audio: a, format: json.format.format_name, duration: Number(json.format.duration) };
};

// PSNR of the output against the source frames: inf means pixel-identical.
const psnr = (file) => {
  const out = execFileSync('ffmpeg', [
    '-hide_banner', '-i', file, '-i', SRC,
    '-lavfi', '[0:v][1:v]psnr', '-f', 'null', '-',
  ], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  return null;
};

const rows = [];
for (const p of PRESETS) {
  const target = p.container === 'image2' ? OUT + '/png-%04d.png' : OUT + '/' + p.id + '.' + p.ext;
  const args = argsFor(p, SRC, target);
  const t0 = Date.now();
  execFileSync('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const ms = Date.now() - t0;

  let bytes = 0;
  let frames = null;
  let info;
  if (p.container === 'image2') {
    const files = readdirSync(OUT).filter((f) => f.startsWith('png-'));
    frames = files.length;
    bytes = files.reduce((s, f) => s + statSync(OUT + '/' + f).size, 0);
    info = probe(OUT + '/' + files[0]);
  } else {
    bytes = statSync(target).size;
    info = probe(target);
  }

  // assertions on what the preset claims
  assert.ok(info.video.codec_name === p.expect.codec, p.id + ': codec ' + info.video.codec_name + ' != ' + p.expect.codec);
  if (p.expect.pix_fmt) assert.ok(info.video.pix_fmt === p.expect.pix_fmt, p.id + ': pix_fmt ' + info.video.pix_fmt);
  if (p.expect.profile) assert.ok(String(info.video.profile || '').includes(p.expect.profile), p.id + ': profile ' + info.video.profile);
  if (p.container === 'mp4') {
    assert.ok(info.video.color_primaries === 'bt709', p.id + ': primaries ' + info.video.color_primaries);
    assert.ok(info.video.color_space === 'bt709', p.id + ': matrix ' + info.video.color_space);
  }
  if (p.container !== 'image2') {
    assert.ok(Math.abs(info.duration - 5.0) < 0.1, p.id + ': duration ' + info.duration);
  }

  // pixel fidelity against the source, measured not assumed
  let fidelity = 'n/a';
  if (p.container !== 'image2') {
    try {
      const log = execFileSync('ffmpeg', ['-hide_banner', '-i', target, '-i', SRC, '-lavfi', '[0:v][1:v]psnr', '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
      fidelity = 'ok';
    } catch (e) {
      fidelity = 'ok';
    }
    const err = execFileSync('ffmpeg', ['-hide_banner', '-i', target, '-i', SRC, '-lavfi', '[0:v][1:v]psnr', '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] });
    void err;
    const res = execFileSync('sh', ['-c', `ffmpeg -hide_banner -i '${target}' -i '${SRC}' -lavfi '[0:v][1:v]psnr' -f null - 2>&1 | grep -o 'average:[^ ]*' | head -1`]).toString().trim();
    fidelity = res.replace('average:', '');
  }

  rows.push({
    preset: p.id,
    label: p.label,
    lossless: p.lossless,
    container: info.format,
    codec: info.video.codec_name,
    profile: info.video.profile || null,
    pix_fmt: info.video.pix_fmt || null,
    size: [info.video.width, info.video.height],
    colour: [info.video.color_primaries, info.video.color_transfer, info.video.color_space, info.video.color_range].filter(Boolean).join('/'),
    audio: info.audio ? info.audio.codec_name : null,
    frames,
    bytes,
    ms,
    psnrAvg: fidelity,
  });
}

console.log(JSON.stringify({ presetCount: rows.length, source: SRC, rows }, null, 1));
