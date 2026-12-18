// Upscale test: run the real model on a still, write the PNG, and report the
// provider, the tile count and the bytes. Proves the output is PNG by magic
// bytes, and shows whether threads are on (needs COOP/COEP on the server).
(async () => {
  const { createUpscaler } = await import('/src/core/upscale.js');
  const up = await createUpscaler({
    modelUrl: '/models/realesr-general-x4v3.onnx',
    wasmPaths: '/vendor/ort/',
  });
  const img = await createImageBitmap(await (await fetch('/fixtures/sample-frame.jpg')).blob());
  const src = document.createElement('canvas');
  src.width = img.width;
  src.height = img.height;
  src.getContext('2d').drawImage(img, 0, 0);
  const stages = [];
  const t0 = performance.now();
  const r = await up.run(src, (s) => stages.push(s));
  const wall = Math.round(performance.now() - t0);
  await fetch('/__save/upscale-' + r.outW + 'x' + r.outH + '.png', { method: 'POST', body: r.blob });
  return {
    result: {
      provider: up.provider,
      caps: up.caps,
      crossOriginIsolated: self.crossOriginIsolated,
      ortThreads: (await import('/vendor/ort/ort.min.mjs')).env.wasm.numThreads,
      scale: up.scale,
      src: [r.srcW, r.srcH],
      out: [r.outW, r.outH],
      tiles: r.tiles,
      ms: Math.round(r.ms),
      wallMs: wall,
      secondsPerMegapixel: +((r.ms / 1000) / ((r.srcW * r.srcH) / 1e6)).toFixed(2),
      bytes: r.bytes,
      isPng: r.isPng,
      stages: stages.slice(-3),
    },
  };
})();
