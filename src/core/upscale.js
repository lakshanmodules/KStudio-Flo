// Image upscale: Real-ESRGAN x4v3 through ONNX Runtime Web. Tiled so a large
// photo does not need the whole 4x tensor in memory at once, PNG out only, and
// the written file's magic bytes are asserted before it is offered.

import * as ort from '../../vendor/ort/ort.min.mjs';

const TILE = 512;
const PAD = 8;

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export async function detectProviders() {
  const out = { webgpu: false, webgpuReason: null, threads: 1, simd: true };
  try {
    if (navigator.gpu) {
      const adapter = await navigator.gpu.requestAdapter();
      out.webgpu = !!adapter;
      if (!adapter) out.webgpuReason = 'no adapter: the browser reports no usable GPU';
    } else {
      out.webgpuReason = 'navigator.gpu is absent';
    }
  } catch (e) {
    out.webgpuReason = e.message;
  }
  out.threads = navigator.hardwareConcurrency || 1;
  return out;
}

export async function createUpscaler(opts = {}) {
  const modelUrl = opts.modelUrl || './models/realesr-general-x4v3.onnx';
  const wasmPaths = opts.wasmPaths || './vendor/ort/';
  ort.env.wasm.wasmPaths = wasmPaths;
  ort.env.wasm.numThreads = opts.threads ?? (navigator.hardwareConcurrency || 1);
  ort.env.wasm.simd = true;
  ort.env.logLevel = 'error';

  const caps = await detectProviders();
  const order = caps.webgpu ? ['webgpu', 'wasm'] : ['wasm'];
  let session;
  let provider;
  let fallbackReason = null;
  for (const p of order) {
    try {
      session = await ort.InferenceSession.create(modelUrl, {
        executionProviders: [p],
        graphOptimizationLevel: 'all',
      });
      provider = p;
      break;
    } catch (e) {
      fallbackReason = p + ': ' + e.message;
    }
  }
  if (!session) throw new Error('could not create an inference session: ' + fallbackReason);

  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];
  const scale = 4;

  function runTile(srcCanvas, sx, sy, tw, th) {
    const data = srcCanvas
      .getContext('2d', { willReadFrequently: true })
      .getImageData(sx, sy, tw, th).data;
    const plane = tw * th;
    const f = new Float32Array(3 * plane);
    for (let i = 0, p = 0; i < plane; i++, p += 4) {
      f[i] = data[p] / 255;
      f[plane + i] = data[p + 1] / 255;
      f[2 * plane + i] = data[p + 2] / 255;
    }
    const tensor = new ort.Tensor('float32', f, [1, 3, th, tw]);
    return session.run({ [inputName]: tensor }).then((res) => {
      const t = res[outputName];
      const [, , oh, ow] = t.dims;
      return { data: t.data, w: ow, h: oh };
    });
  }

  async function run(srcCanvas, onStage = () => {}) {
    const W = srcCanvas.width;
    const H = srcCanvas.height;
    const outW = W * scale;
    const outH = H * scale;
    const out = canvasOf(outW, outH);
    const octx = out.getContext('2d', { alpha: false });
    octx.fillStyle = '#000';
    octx.fillRect(0, 0, outW, outH);
    const tilesX = Math.max(1, Math.ceil(W / TILE));
    const tilesY = Math.max(1, Math.ceil(H / TILE));
    const t0 = performance.now();
    let tiles = 0;
    for (let ty = 0; ty < tilesY; ty++) {
      for (let tx = 0; tx < tilesX; tx++) {
        // tile plus context padding, clipped to the image
        const x0 = Math.max(0, tx * TILE - PAD);
        const y0 = Math.max(0, ty * TILE - PAD);
        const x1 = Math.min(W, (tx + 1) * TILE + PAD);
        const y1 = Math.min(H, (ty + 1) * TILE + PAD);
        const tw = x1 - x0;
        const th = y1 - y0;
        const res = await runTile(srcCanvas, x0, y0, tw, th);
        // where this tile's own area lands in the output
        const cx0 = tx * TILE;
        const cy0 = ty * TILE;
        const cx1 = Math.min(W, (tx + 1) * TILE);
        const cy1 = Math.min(H, (ty + 1) * TILE);
        const sliceW = (cx1 - cx0) * scale;
        const sliceH = (cy1 - cy0) * scale;
        const offX = (cx0 - x0) * scale;
        const offY = (cy0 - y0) * scale;
        const img = octx.createImageData(sliceW, sliceH);
        const plane = res.w * res.h;
        for (let y = 0; y < sliceH; y++) {
          for (let x = 0; x < sliceW; x++) {
            const si = (offY + y) * res.w + (offX + x);
            const di = (y * sliceW + x) * 4;
            img.data[di] = Math.max(0, Math.min(255, Math.round(res.data[si] * 255)));
            img.data[di + 1] = Math.max(0, Math.min(255, Math.round(res.data[plane + si] * 255)));
            img.data[di + 2] = Math.max(0, Math.min(255, Math.round(res.data[2 * plane + si] * 255)));
            img.data[di + 3] = 255;
          }
        }
        octx.putImageData(img, cx0 * scale, cy0 * scale);
        tiles++;
        onStage('tile ' + tiles + '/' + (tilesX * tilesY));
      }
    }
    const ms = performance.now() - t0;

    // PNG only, and prove it: the first bytes of the blob must be the PNG magic.
    const blob = await new Promise((r) => out.toBlob(r, 'image/png'));
    const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
    const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const isPng = magic.every((b, i) => head[i] === b);
    if (!isPng) throw new Error('upscale output is not a PNG');
    return {
      canvas: out, blob, isPng, tiles, ms,
      srcW: W, srcH: H, outW, outH,
      bytes: blob.size,
      provider, caps, fallbackReason,
    };
  }

  return { run, provider, caps, scale, modelUrl };
}
