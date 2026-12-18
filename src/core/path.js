// Camera path: accumulate frame-to-frame motion, smooth it, and turn the
// difference into a per-frame correction that fits inside the crop budget.

export function toPath(deltas) {
  const path = [{ x: 0, y: 0 }];
  for (let i = 0; i < deltas.length; i++) {
    path.push({ x: path[i].x + deltas[i].dx, y: path[i].y + deltas[i].dy });
  }
  return path;
}

function gaussKernel(sigma) {
  const r = Math.max(1, Math.ceil(sigma * 3));
  const k = new Float64Array(2 * r + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    k[i + r] = v;
    s += v;
  }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  return { k, r };
}

export function smoothPath(path, sigmaFrames) {
  const { k, r } = gaussKernel(Math.max(1, sigmaFrames / 2));
  const n = path.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    let sx = 0;
    let sy = 0;
    for (let j = -r; j <= r; j++) {
      const idx = Math.min(n - 1, Math.max(0, i + j));
      sx += path[idx].x * k[j + r];
      sy += path[idx].y * k[j + r];
    }
    out[i] = { x: sx, y: sy };
  }
  return out;
}

// correction = smoothed - real, clamped to the pixels the crop can hide.
export function buildCorrections(path, smooth, maxCropX, maxCropY) {
  const corr = [];
  let maxX = 0;
  let maxY = 0;
  let clipped = 0;
  for (let i = 0; i < path.length; i++) {
    let dx = smooth[i].x - path[i].x;
    let dy = smooth[i].y - path[i].y;
    if (Math.abs(dx) > maxCropX) {
      dx = Math.sign(dx) * maxCropX;
      clipped++;
    }
    if (Math.abs(dy) > maxCropY) {
      dy = Math.sign(dy) * maxCropY;
      clipped++;
    }
    maxX = Math.max(maxX, Math.abs(dx));
    maxY = Math.max(maxY, Math.abs(dy));
    corr.push({ dx, dy });
  }
  return { corr, usedX: maxX, usedY: maxY, clipped };
}
