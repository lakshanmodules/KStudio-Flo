// Is WebCodecs VP9 quantizer 0 actually lossless? Compare YUV planes, not RGB:
// RGB comparison is confounded by colour-metadata differences between the H.264
// source and the VP9 output. copyTo('I420') gives the decoder's own planes.
(async () => {
  const { readClipInfo, forEachFrame } = await import('/src/core/decode.js');
  const { Muxer, ArrayBufferTarget } = await import('/vendor/mp4-muxer.mjs');
  const src = '/fixtures/still-shake.mp4';
  const clip = await readClipInfo(src);
  const LIMIT = 12;

  const planes = async (frame) => {
    const size = frame.allocationSize();
    const buf = new Uint8Array(size);
    await frame.copyTo(buf);
    return buf;
  };


  const srcPlanes = [];
  await forEachFrame(clip, async (frame, i) => {
    if (i >= LIMIT) return;
    srcPlanes.push(await planes(frame));
  });

  const out = [];
  for (const cand of [
    { name: 'vp9-q0', codec: 'vp09.00.10.08', container: 'vp9' },
    { name: 'av1-q0', codec: 'av01.0.04M.08', container: 'av1' },
  ]) {
    const cfg = { codec: cand.codec, width: clip.width, height: clip.height, framerate: 30 };
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: { codec: cand.container, width: clip.width, height: clip.height, frameRate: 30 },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });
    const enc = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: () => {},
    });
    enc.configure(cfg);
    const dt = 1e6 / 30;
    await forEachFrame(clip, async (frame, i) => {
      if (i >= LIMIT) return;
      const vf = new VideoFrame(frame, { timestamp: Math.round(i * dt), duration: Math.round(dt) });
      enc.encode(vf, { keyFrame: i % 12 === 0, quantizer: 0 });
      vf.close();
      while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 0));
    });
    await enc.flush();
    enc.close();
    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    const url = URL.createObjectURL(blob);
    const outClip = await readClipInfo(url);
    let identical = 0;
    let compared = 0;
    let maxDiff = 0;
    let diffBytes = 0;
    await forEachFrame(outClip, async (frame, i) => {
      if (i >= srcPlanes.length) return;
      const p = await planes(frame);
      const a = srcPlanes[i];
      compared++;
      let same = a.length === p.length;
      for (let k = 0; k < Math.min(a.length, p.length); k++) {
        const d = Math.abs(a[k] - p[k]);
        if (d) { diffBytes++; if (d > maxDiff) maxDiff = d; same = false; }
      }
      if (same) identical++;
    });
    out.push({
      name: cand.name, framesCompared: compared, yuvIdenticalFrames: identical,
      maxYuvDiff: maxDiff, diffBytes, bytes: blob.size,
    });
    URL.revokeObjectURL(url);
  }
  return { probe: { limit: LIMIT, ySize: clip.width * clip.height, results: out } };
})();
