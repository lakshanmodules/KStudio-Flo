// Frame-to-frame motion estimation. Coarse grid search on a downscaled luma
// image, integer refine, then parabolic sub-pixel. Translation only for now;
// rotation/scale come in the path stage.

export function lumaFromCanvas(ctx, w, h) {
  const data = ctx.getImageData(0, 0, w, h).data;
  const d = new Float32Array(w * h);
  for (let i = 0, p = 0; i < d.length; i++, p += 4) {
    d[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  return { w, h, d };
}

export function halfSize(g) {
  const w = g.w >> 1, h = g.h >> 1;
  const d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * 2) * g.w + x * 2;
      d[y * w + x] = (g.d[o] + g.d[o + 1] + g.d[o + g.w] + g.d[o + g.w + 1]) * 0.25;
    }
  }
  return { w, h, d };
}

// Mean absolute difference of a's window shifted by (sx,sy) against b.
function mad(a, b, sx, sy, margin, stride) {
  let sum = 0, n = 0;
  const x0 = margin, x1 = a.w - margin, y0 = margin, y1 = a.h - margin;
  for (let y = y0; y < y1; y += stride) {
    const ay = y * a.w, by = (y + sy) * b.w;
    for (let x = x0; x < x1; x += stride) {
      const v = a.d[ay + x] - b.d[by + x + sx];
      sum += v < 0 ? -v : v;
      n++;
    }
  }
  return n ? sum / n : 1e9;
}

export function estimateTranslation(a, b, { range = 24, step = 4, refine = true } = {}) {
  const margin = range + 2;
  if (a.w <= margin * 2 + 8 || a.h <= margin * 2 + 8) return { dx: 0, dy: 0, conf: 0 };
  let best = { dx: 0, dy: 0, cost: Infinity };
  for (let sy = -range; sy <= range; sy += step) {
    for (let sx = -range; sx <= range; sx += step) {
      const c = mad(a, b, sx, sy, margin, 3);
      if (c < best.cost) best = { dx: sx, dy: sy, cost: c };
    }
  }
  if (refine) {
    const bx = best.dx, by = best.dy;
    for (let sy = by - step + 1; sy <= by + step - 1; sy++) {
      for (let sx = bx - step + 1; sx <= bx + step - 1; sx++) {
        if (sx === bx && sy === by) continue;
        if (Math.abs(sx) > range || Math.abs(sy) > range) continue;
        const c = mad(a, b, sx, sy, margin, 1);
        if (c < best.cost) best = { dx: sx, dy: sy, cost: c };
      }
    }
  }
  // Sub-pixel: parabola through the cost at dx-1, dx, dx+1 (and same in y).
  let sx = best.dx, sy = best.dy;
  const cAt = (x, y) => mad(a, b, x, y, margin, 1);
  const c0 = best.cost;
  if (Math.abs(sx) < range) {
    const cl = cAt(sx - 1, sy), cr = cAt(sx + 1, sy);
    const den = cl - 2 * c0 + cr;
    if (Math.abs(den) > 1e-6) sx += 0.5 * (cl - cr) / den;
  }
  if (Math.abs(sy) < range) {
    const cu = cAt(sx === best.dx ? sx : best.dx, sy - 1), cd = cAt(best.dx, sy + 1);
    const den = cu - 2 * c0 + cd;
    if (Math.abs(den) > 1e-6) sy += 0.5 * (cu - cd) / den;
  }
  // Confidence: how much better the winner is than the mean cost on the grid.
  let sum = 0, n = 0;
  for (let yy = -range; yy <= range; yy += step) {
    for (let xx = -range; xx <= range; xx += step) { sum += mad(a, b, xx, yy, margin, 6); n++; }
  }
  const mean = n ? sum / n : best.cost;
  const conf = mean > 1e-6 ? Math.max(0, Math.min(1, 1 - best.cost / mean)) : 0;
  return { dx: sx, dy: sy, conf };
}

export function frameJitter(grayFrames, opts) {
  const per = [];
  for (let i = 1; i < grayFrames.length; i++) {
    const m = estimateTranslation(grayFrames[i - 1], grayFrames[i], opts);
    per.push({ dx: m.dx, dy: m.dy, mag: Math.hypot(m.dx, m.dy), conf: m.conf });
  }
  const mags = per.map((p) => p.mag);
  const rms = Math.sqrt(mags.reduce((a, v) => a + v * v, 0) / Math.max(1, mags.length));
  const peak = mags.reduce((a, v) => Math.max(a, v), 0);
  return { rms, peak, frames: per.length, per };
}
