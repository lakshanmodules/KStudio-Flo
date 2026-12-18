// The browser stabiliser. Two output tracks, matching the industry shape:
//   delivery: H.264 in MP4, audio carried through unchanged (no audio encoder).
//   master:   PNG frame sequence in a ZIP plus the source audio as an untouched
//             ADTS file. No browser encoder can write FFV1 or ProRes, so this is
//             the browser's lossless master and the page says so.
// mode: 'both' (default) | 'delivery' | 'master'.
// Frames come from WebCodecs straight off the source file: no resize, no
// intermediate re-encode before the work starts, and the source is never written.

import { Muxer, ArrayBufferTarget } from '../../vendor/mp4-muxer.mjs';
import { makeCanvas, drawCorrected } from './media.js';
import { lumaFromCanvas, halfSize, estimateTranslation } from './motion.js';
import { toPath, smoothPath, buildCorrections } from './path.js';
import { readClipInfo, forEachFrame } from './decode.js';
import { audioInfo, encodedAudioChunks, adtsStream, audioPayloadHash } from './audio.js';
import { makeZip } from './zip.js';

const DEFAULTS = {
  mode: 'both',
  analysisWidth: 480,
  smoothingFrames: 15,
  maxCropPct: 8,
  bitrate: 12000000,
  onStage: () => {},
};

async function analyse(clip, opts) {
  const aw = Math.min(opts.analysisWidth, clip.width);
  const ah = Math.max(2, Math.round((aw * clip.height) / clip.width / 2) * 2);
  const canvas = makeCanvas(aw, ah);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const grays = [];
  const t0 = performance.now();
  await forEachFrame(clip, (frame, i) => {
    ctx.drawImage(frame, 0, 0, aw, ah);
    grays.push(halfSize(lumaFromCanvas(ctx, aw, ah)));
    if (i % 15 === 0) opts.onStage('analysis ' + (i + 1) + '/' + clip.frames);
  });
  const k = clip.width / aw;
  const deltas = [];
  let confSum = 0;
  for (let i = 1; i < grays.length; i++) {
    const m = estimateTranslation(grays[i - 1], grays[i], { range: 24, step: 4 });
    deltas.push({ dx: m.dx * k, dy: m.dy * k, conf: m.conf });
    confSum += m.conf;
  }
  return { deltas, ms: performance.now() - t0, meanConf: deltas.length ? confSum / deltas.length : 0 };
}

async function pickVideoCodec(width, height, fps, bitrate) {
  for (const codec of ['avc1.42001F', 'vp09.00.10.08']) {
    const cfg = { codec, width, height, bitrate, framerate: fps, latencyMode: 'quality' };
    try {
      const s = await VideoEncoder.isConfigSupported(cfg);
      if (s.supported) return { cfg, codec, container: codec.startsWith('avc') ? 'avc' : 'vp9' };
    } catch {}
  }
  throw new Error('no supported browser video encoder for this size');
}

function jitterOf(grays, scale) {
  const per = [];
  for (let i = 1; i < grays.length; i++) {
    const m = estimateTranslation(grays[i - 1], grays[i], { range: 24, step: 4 });
    per.push(Math.hypot(m.dx * scale, m.dy * scale));
  }
  const rms = Math.sqrt(per.reduce((s, x) => s + x * x, 0) / Math.max(1, per.length));
  return { rms, peak: per.reduce((a, b) => Math.max(a, b), 0), frames: grays.length };
}

async function measureBlob(blob, analysisWidth) {
  const url = URL.createObjectURL(blob);
  const clip = await readClipInfo(url);
  const aw = Math.min(analysisWidth, clip.width);
  const ah = Math.max(2, Math.round((aw * clip.height) / clip.width / 2) * 2);
  const canvas = makeCanvas(aw, ah);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const grays = [];
  await forEachFrame(clip, (frame) => {
    ctx.drawImage(frame, 0, 0, aw, ah);
    grays.push(halfSize(lumaFromCanvas(ctx, aw, ah)));
  });
  URL.revokeObjectURL(url);
  const j = jitterOf(grays, clip.width / aw);
  return { frames: clip.frames, duration: clip.duration, fps: clip.fps, width: clip.width, height: clip.height, ...j };
}

async function measurePngs(files, outW, outH, fps, analysisWidth) {
  const aw = Math.min(analysisWidth, outW);
  const ah = Math.max(2, Math.round((aw * outH) / outW / 2) * 2);
  const canvas = makeCanvas(aw, ah);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const grays = [];
  for (const f of files) {
    if (!f.name.endsWith('.png')) continue;
    const bmp = await createImageBitmap(f.blob);
    ctx.drawImage(bmp, 0, 0, aw, ah);
    bmp.close();
    grays.push(halfSize(lumaFromCanvas(ctx, aw, ah)));
  }
  const j = jitterOf(grays, outW / aw);
  return { frames: grays.length, duration: grays.length / fps, fps, width: outW, height: outH, ...j };
}

export async function stabilise(src, userOpts = {}) {
  const opts = { ...DEFAULTS, ...userOpts };
  const stage = opts.onStage;
  const t0 = performance.now();

  stage('reading the clip');
  const clip = await readClipInfo(src);
  const fps = clip.fps || 30;
  const w = clip.width;
  const h = clip.height;

  stage('analysing');
  const a = await analyse(clip, opts);

  stage('solving the path');
  const path = toPath(a.deltas);
  const smooth = smoothPath(path, opts.smoothingFrames);
  const maxCropX = Math.floor((w * opts.maxCropPct) / 100);
  const maxCropY = Math.floor((h * opts.maxCropPct) / 100);
  const { corr, usedX, usedY, clipped } = buildCorrections(path, smooth, maxCropX, maxCropY);
  const cropX = Math.min(maxCropX, Math.ceil(usedX) + 2);
  const cropY = Math.min(maxCropY, Math.ceil(usedY) + 2);
  const outW = w - 2 * cropX;
  const outH = h - 2 * cropY;
  const canvas = makeCanvas(outW, outH);
  const ctx = canvas.getContext('2d', { alpha: false });

  const inAudio = audioInfo(clip);
  const inAudioHash = audioPayloadHash(clip);
  const wantDelivery = opts.mode === 'compact' || opts.mode === 'delivery' || opts.mode === 'both';
  const wantMaster = opts.mode === 'lossless' || opts.mode === 'master' || opts.mode === 'both';

  let target = null;
  let muxer = null;
  let encoder = null;
  let container = null;
  if (wantDelivery) {
    const picked = await pickVideoCodec(outW, outH, fps, opts.bitrate);
    container = picked.container;
    target = new ArrayBufferTarget();
    muxer = new Muxer({
      target,
      video: { codec: container, width: outW, height: outH, frameRate: fps },
      audio: inAudio.hasAudio
        ? { codec: 'aac', sampleRate: inAudio.sampleRate, numberOfChannels: inAudio.channels }
        : undefined,
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });
    if (inAudio.hasAudio) {
      let first = true;
      for (const chunk of encodedAudioChunks(clip)) {
        const meta = first && clip.audio.asc
          ? { decoderConfig: { codec: 'mp4a.40.2', description: clip.audio.asc } }
          : undefined;
        muxer.addAudioChunk(chunk, meta);
        first = false;
      }
    }
    encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (e) => console.warn('video encoder', e),
    });
    encoder.configure(picked.cfg);
  }

  stage(wantMaster ? 'rendering master and delivery' : 'rendering delivery');
  const renderStart = performance.now();
  const files = [];
  const dt = 1e6 / fps;
  let written = 0;
  await forEachFrame(clip, async (frame, i) => {
    const c = corr[Math.min(i, corr.length - 1)];
    drawCorrected(ctx, frame, { outW, outH, cropX, cropY, dx: c.dx, dy: c.dy, zoom: 1 });
    if (encoder) {
      const vf = new VideoFrame(canvas, { timestamp: Math.round(i * dt), duration: Math.round(dt) });
      encoder.encode(vf, { keyFrame: i % 60 === 0 });
      vf.close();
    }
    if (wantMaster) {
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      files.push({ name: 'frames/frame_' + String(i + 1).padStart(5, '0') + '.png', blob });
    }
    written++;
    if (i % 15 === 0) stage('frames ' + written + '/' + clip.frames);
    if (encoder) while (encoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 0));
  });

  const outputs = [];
  let deliveryBytes = null;
  if (encoder) {
    await encoder.flush();
    encoder.close();
    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    deliveryBytes = blob.size;
    outputs.push({ name: 'delivery.mp4', track: 'delivery', blob });
  }
  let masterBytes = null;
  if (wantMaster) {
    const adts = adtsStream(clip);
    if (adts) files.push({ name: 'audio.aac', blob: new Blob([adts], { type: 'audio/aac' }) });
    files.push({
      name: 'manifest.json',
      blob: new Blob([JSON.stringify({
        source: { width: w, height: h, fps: +fps.toFixed(3), frames: clip.frames, codec: clip.codec },
        output: { width: outW, height: outH, crop: { x: cropX, y: cropY }, fps: +fps.toFixed(3) },
        master: {
          video: 'PNG sequence, one file per frame, lossless. A browser cannot write FFV1 or ProRes; the desktop build writes the FFV1 master.',
          audio: inAudio.hasAudio
            ? { file: 'audio.aac', codec: inAudio.codec, note: 'source encoded samples wrapped in ADTS, not re-encoded', payloadHash: inAudioHash }
            : { file: null, note: 'source has no audio track' },
        },
        delivery: deliveryBytes
          ? { file: 'delivery.mp4', codec: container, note: 'lossy, for sharing', bytes: deliveryBytes }
          : null,
        params: { smoothingFrames: opts.smoothingFrames, maxCropPct: opts.maxCropPct, analysisWidth: opts.analysisWidth },
        built: new Date().toISOString(),
      }, null, 2)], { type: 'application/json' }),
    });
    const zip = await makeZip(files);
    masterBytes = zip.size;
    outputs.push({ name: 'master-lossless.zip', track: 'master', blob: zip, files: files.length });
  }
  const renderMs = performance.now() - renderStart;

  stage('measuring the written file');
  const out = outputs.some((o) => o.name === 'delivery.mp4')
    ? await measureBlob(outputs.find((o) => o.name === 'delivery.mp4').blob, opts.analysisWidth)
    : await measurePngs(files, outW, outH, fps, opts.analysisWidth);

  const mags = a.deltas.map((d) => Math.hypot(d.dx, d.dy));
  const inRms = Math.sqrt(mags.reduce((s, v) => s + v * v, 0) / Math.max(1, mags.length));

  return {
    blob: outputs[0].blob,
    name: outputs[0].name,
    files: outputs,
    metrics: {
      mode: opts.mode,
      srcW: w, srcH: h, outW, outH, fps: +fps.toFixed(3),
      srcFrames: clip.frames, outFrames: out.frames,
      outDuration: +out.duration.toFixed(3), outFps: +out.fps.toFixed(3),
      jitterInRms: +inRms.toFixed(3), jitterOutRms: +out.rms.toFixed(3),
      reductionPct: inRms > 0 ? +((1 - out.rms / inRms) * 100).toFixed(1) : 0,
      peakOut: +out.peak.toFixed(2), meanConf: +a.meanConf.toFixed(3),
      cropPx: { x: cropX, y: cropY }, clipped,
      audio: { ...inAudio, payload: inAudioHash },
      tracks: outputs.map((o) => ({ name: o.name, track: o.track, bytes: o.blob.size })),
      deliveryBytes, masterBytes,
      analysisMs: Math.round(a.ms), renderMs: Math.round(renderMs),
      totalMs: Math.round(performance.now() - t0),
    },
  };
}
