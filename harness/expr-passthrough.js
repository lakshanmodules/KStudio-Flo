// The "prove it" test for lossless: take the decoded source frames untouched (no
// crop, no correction), put them through each output path, decode what came back
// and compare pixel by pixel. PNG must be identical; the H.264 path must not be,
// and saying so is the point.
(async () => {
  const { readClipInfo, forEachFrame } = await import('/src/core/decode.js');
  const { makeCanvas } = await import('/src/core/media.js');
  const { Muxer, ArrayBufferTarget } = await import('/vendor/mp4-muxer.mjs');

  const clip = await readClipInfo('/fixtures/still-shake.mp4');
  const W = clip.width;
  const H = clip.height;
  const LIMIT = 10;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });

  const srcPixels = [];
  await forEachFrame(clip, (frame, i) => {
    if (i >= LIMIT) return;
    ctx.drawImage(frame, 0, 0);
    srcPixels.push(new Uint8ClampedArray(ctx.getImageData(0, 0, W, H).data));
  });

  const compare = (a, b) => {
    let max = 0;
    let differing = 0;
    for (let k = 0; k < a.length; k += 4) {
      let d = 0;
      for (let c = 0; c < 3; c++) {
        const v = Math.abs(a[k + c] - b[k + c]);
        if (v > d) d = v;
      }
      if (d > 0) differing++;
      if (d > max) max = d;
    }
    return { maxChannelDiff: max, differingPixels: differing };
  };

  // PNG round trip
  let pngIdentical = 0;
  let pngMax = 0;
  let pngBytes = 0;
  for (let i = 0; i < srcPixels.length; i++) {
    ctx.putImageData(new ImageData(srcPixels[i], W, H), 0, 0);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    pngBytes += blob.size;
    const bmp = await createImageBitmap(blob);
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const back = ctx.getImageData(0, 0, W, H).data;
    const c = compare(srcPixels[i], back);
    if (c.maxChannelDiff === 0) pngIdentical++;
    if (c.maxChannelDiff > pngMax) pngMax = c.maxChannelDiff;
  }

  // H.264 / VP9 round trip at the bitrate the compact mode uses
  const videoTests = [];
  for (const cand of [
    { name: 'h264-12M', codec: 'avc1.42001F', container: 'avc', bitrate: 12000000 },
    { name: 'vp9-12M', codec: 'vp09.00.10.08', container: 'vp9', bitrate: 12000000 },
  ]) {
    const cfg = { codec: cand.codec, width: W, height: H, bitrate: cand.bitrate, framerate: 30 };
    const sup = await VideoEncoder.isConfigSupported(cfg).catch(() => ({ supported: false }));
    if (!sup.supported) { videoTests.push({ name: cand.name, supported: false }); continue; }
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: { codec: cand.container, width: W, height: H, frameRate: 30 },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });
    const enc = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: () => {},
    });
    enc.configure(cfg);
    const dt = 1e6 / 30;
    for (let i = 0; i < srcPixels.length; i++) {
      ctx.putImageData(new ImageData(srcPixels[i], W, H), 0, 0);
      const vf = new VideoFrame(canvas, { timestamp: Math.round(i * dt), duration: Math.round(dt) });
      enc.encode(vf, { keyFrame: i === 0 });
      vf.close();
      while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 0));
    }
    await enc.flush();
    enc.close();
    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    const url = URL.createObjectURL(blob);
    const outClip = await readClipInfo(url);
    let identical = 0;
    let max = 0;
    let idx = 0;
    await forEachFrame(outClip, (frame) => {
      ctx.drawImage(frame, 0, 0);
      const back = ctx.getImageData(0, 0, W, H).data;
      const c = compare(srcPixels[idx], back);
      if (c.maxChannelDiff === 0) identical++;
      if (c.maxChannelDiff > max) max = c.maxChannelDiff;
      idx++;
    });
    videoTests.push({
      name: cand.name, supported: true, frames: idx, identicalFrames: identical,
      maxChannelDiff: max, bytes: blob.size,
    });
    URL.revokeObjectURL(url);
  }

  return {
    result: {
      clip: { w: W, h: H, framesCompared: srcPixels.length },
      png: {
        identicalFrames: pngIdentical,
        maxChannelDiff: pngMax,
        bytesPerFrame: Math.round(pngBytes / Math.max(1, srcPixels.length)),
      },
      video: videoTests,
    },
  };
})();
