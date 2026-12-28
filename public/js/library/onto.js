// Lying on something already made: what a necklace, a button or a brooch needs to know is where the clothes' surface is.
//
// `skinOf(shapes)`: their outside, as a distance (folds and all, a little coarsely), a way in from outside, and a cord
// that hangs on it by its own weight.

import { distanceOf, whole } from '../sculpt.js';

const add = (a, b, s = 1) => a.map((v, i) => v + b[i] * s), size = (v) => Math.hypot(...v), unit = (v) => { const l = size(v) || 1; return v.map((c) => c / l); };

export function skinOf(shapes, cell = 0) {
  const f = distanceOf({ name: 'Under it', shapes: shapes.map(whole) }, cell), h = 0.02;
  const d = (p) => f(p[0], p[1], p[2]);
  const out = (p, at = d(p)) => unit([0, 1, 2].map((i) => { const q = [...p]; q[i] += h; return d(q) - at; }));
  // From `from` along `way` until the surface is `off` away; null when it never is.
  const reach = (from, way, off = 0, far = 1e3) => { let u = 0; const w = unit(way); for (let i = 0; i < 90; i++) { const p = add(from, w, u), v = d(p) - off; if (v < 0.015) return p; u += Math.max(0.02, v * 0.7); if (u > far) return null; } return null; };
  // A closed cord of `r`, from where it's laid (points round a neck), let go: as long as it was, down as far as it goes.
  const hang = (points, r, { steps = 110, down = [0, 0, -1], length = null } = {}) => {
    const n = points.length, P = points.map((p) => [...p]);
    let L = 0; P.forEach((p, i) => { L += size(add(P[(i + 1) % n], p, -1)); });
    const rest = (length ?? L) / n, fall = rest * 0.16;
    for (let s = 0; s < steps; s++) {
      const soft = Math.min(1, (steps - s) / (steps * 0.4)); // (settles at the end)
      for (const p of P) for (let i = 0; i < 3; i++) p[i] += down[i] * fall * soft;
      for (let q = 0; q < 7; q++) for (let i = q % 2; i < n + (q % 2); i++) { const a = P[i % n], b = P[(i + 1) % n], v = add(b, a, -1), l = size(v) || 1, c = ((l - rest) / l) * 0.5; if (l > rest) for (let j = 0; j < 3; j++) { a[j] += v[j] * c; b[j] -= v[j] * c; } }
      for (const p of P) { const v = d(p); if (v < r) { const o = out(p, v); for (let i = 0; i < 3; i++) p[i] += o[i] * (r - v); } }
    }
    return P;
  };
  return { d, out, reach, hang };
}
