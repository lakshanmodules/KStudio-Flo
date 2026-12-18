// Media helpers: canvas draws. Works for both an HTMLVideoElement and a
// VideoFrame, so the same render code serves the WebCodecs path and any
// element-based fallback.

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function srcSize(src) {
  const w = src.displayWidth || src.videoWidth || src.codedWidth || 0;
  const h = src.displayHeight || src.videoHeight || src.codedHeight || 0;
  return { w, h };
}

// Draw one output frame: crop first (the pixels the correction may spend), then
// apply the correction offset.
export function drawCorrected(ctx, src, { outW, outH, cropX, cropY, dx, dy, zoom = 1 }) {
  const { w, h } = srcSize(src);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, outW, outH);
  const cx = outW / 2;
  const cy = outH / 2;
  ctx.translate(cx, cy);
  ctx.scale(zoom, zoom);
  ctx.translate(-cx, -cy);
  ctx.drawImage(src, -cropX + dx, -cropY + dy, w, h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
