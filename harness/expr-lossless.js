// Lossless check: decode a clip, re-encode each frame unchanged (no canvas, no
// crop, no scale), mux it, decode the result and compare frame by frame.
// Tries the codec configurations Chrome may support for lossless video.
(async () => {
  const { readClipInfo, forEachFrame } = await import('/src/core/decode.js');
  const { Muxer, ArrayBufferTarget } = await import('/vendor/mp4-muxer.mjs');

  const src = '/fixtures/still-shake.mp4';
  const clip = await readClipInfo(src);
  const LIMIT = Number(new URLSearchParams(location.search).get('frames') || 30);

  // hash every frame of the source, and keep frame 0 for a pixel diff
  const canvas = document.createElement('canvas');
  canvas.width = clip.width;
  canvas.height = clip.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const hashOf = (data) => {
    let h = 2166136261;
    for (let i = 0; i < data.length; i += 4) {
      h ^= data[i]; h = Math.imul(h, 16777619);
      h ^= data[i + 1]; h = Math.imul(h, 16777619);
      h ^= data[i + 2]; h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };

  const inHashes = [];
  let frame0 = null;
  await forEachFrame(clip, (frame, i) => {
    if (i >= LIMIT) return;
    ctx.drawImage(frame, 0, 0);
    const d = ctx.getImageData(0, 0, clip.width, clip.height).data;
    inHashes.push(hashOf(d));
    if (i === 0) frame0 = new Uint8ClampedArray(d);
  });

  const candidates = [
    { name: 'vp9-q0-perframe', codec: 'vp09.00.10.08', container: 'vp9', cfg: {}, encOpts: { quantizer: 0 } },
    { name: 'av1-q0-perframe', codec: 'av01.0.04M.08', container: 'av1', cfg: {}, encOpts: { quantizer: 0 } },
    { name: 'vp9-q0-cfgmode', codec: 'vp09.00.10.08', container: 'vp9', cfg: { bitrateMode: 'quantizer', quantizer: 0 } },
  ];

  const results = [];
  for (const cand of candidates) {
    const cfg = {
      codec: cand.codec, width: clip.width, height: clip.height,
      framerate: clip.fps || 30, ...cand.cfg,
    };
    let supported = false;
    try {
      const s = await VideoEncoder.isConfigSupported(cfg);
      supported = !!s.supported;
    } catch (e) {
      results.push({ name: cand.name, supported: false, error: e.name + ': ' + e.message });
      continue;
    }
    if (!supported) {
      results.push({ name: cand.name, supported: false });
      continue;
    }
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: { codec: cand.container, width: clip.width, height: clip.height, frameRate: clip.fps || 30 },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });
    const enc = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (e) => { throw e; },
    });
    enc.configure(cfg);
    const dt = 1e6 / (clip.fps || 30);
    let encoded = 0;
    await forEachFrame(clip, async (frame, i) => {
      if (i >= LIMIT) return;
      const vf = new VideoFrame(frame, {
        timestamp: Math.round(i * dt),
        duration: Math.round(dt),
        visibleRect: { x: 0, y: 0, width: clip.width, height: clip.height },
      });
      enc.encode(vf, { keyFrame: i % 30 === 0, ...(cand.encOpts || {}) });
      vf.close();
      encoded++;
      while (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 0));
    });
    await enc.flush();
    enc.close();
    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    const url = URL.createObjectURL(blob);

    // decode what was written and compare
    const outClip = await readClipInfo(url);
    const outHashes = [];
    let outFrame0 = null;
    await forEachFrame(outClip, (frame, i) => {
      ctx.drawImage(frame, 0, 0);
      const d = ctx.getImageData(0, 0, clip.width, clip.height).data;
      outHashes.push(hashOf(d));
      if (i === 0) outFrame0 = new Uint8ClampedArray(d);
    });
    let identical = 0;
    const n = Math.min(inHashes.length, outHashes.length);
    for (let i = 0; i < n; i++) if (inHashes[i] === outHashes[i]) identical++;
    let maxDiff = 0;
    let diffPixels = 0;
    if (frame0 && outFrame0) {
      for (let i = 0; i < frame0.length; i += 4) {
        const d = Math.max(
          Math.abs(frame0[i] - outFrame0[i]),
          Math.abs(frame0[i + 1] - outFrame0[i + 1]),
          Math.abs(frame0[i + 2] - outFrame0[i + 2]),
        );
        if (d > 0) diffPixels++;
        if (d > maxDiff) maxDiff = d;
      }
    }
    results.push({
      name: cand.name,
      supported: true,
      framesEncoded: encoded,
      framesDecoded: outHashes.length,
      identicalFrames: identical,
      frame0MaxChannelDiff: maxDiff,
      frame0DiffPixels: diffPixels,
      bytes: blob.size,
      bytesPerFrame: Math.round(blob.size / Math.max(1, encoded)),
      outCodec: outClip.codec,
    });
    URL.revokeObjectURL(url);
  }

  // PNG cost for the same frames, for the size comparison
  ctx.drawImage(await createImageBitmap(await (await fetch('/fixtures/sample-frame.jpg')).blob()), 0, 0, clip.width, clip.height);
  const pngBlob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  return {
    probe: {
      limit: LIMIT,
      sourceBytes: clip.buffer.byteLength,
      pngOneFrameBytes: pngBlob.size,
      png150FramesBytes: pngBlob.size * 150,
      results,
    },
  };
})();
