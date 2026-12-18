// Probe: does seeking a <video> in this browser actually change what drawImage
// and createImageBitmap see? Returns a checksum per sampled frame, three ways.
(async () => {
  const { loadVideo, seekTo, makeCanvas } = await import('/src/core/media.js');
  const v = await loadVideo('/fixtures/walk-steps.mp4');
  const c = makeCanvas(240, 135);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const sum = (d) => {
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
    return s;
  };
  const out = [];
  for (const t of [0, 0.5, 1.0, 1.5, 2.0, 2.5]) {
    await seekTo(v, t);
    const t1 = v.currentTime;
    ctx.drawImage(v, 0, 0, 240, 135);
    const a = sum(ctx.getImageData(0, 0, 240, 135).data);
    let b = null;
    try {
      const bmp = await createImageBitmap(v);
      ctx.drawImage(bmp, 0, 0, 240, 135);
      b = sum(ctx.getImageData(0, 0, 240, 135).data);
      bmp.close();
    } catch (e) {
      b = 'err:' + e.message;
    }
    const rvfc = await new Promise((res) => {
      const done = () => res(true);
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(done);
      else res('unsupported');
      setTimeout(() => res('timeout'), 500);
    });
    ctx.drawImage(v, 0, 0, 240, 135);
    const d = sum(ctx.getImageData(0, 0, 240, 135).data);
    out.push({ t, currentTime: +t1.toFixed(3), drawImage: a, bitmap: b, afterRvfc: d, rvfc });
  }
  return { probe: out, readyState: v.readyState, vfc: !!v.requestVideoFrameCallback };
})();
