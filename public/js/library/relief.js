// Relief on a layer (sculpt.js: a group's `relief`): how far its surface stands out more, or less, from place to place.
// A list of:  {kind: 'folds', paths: [[[x, y, z, r], ...], ...], ease, r (the widest), depth}  ridges along paths
//             {kind: 'band', m, z, width, depth, reach, soft?, stitch?}  a strip across a frame's z: a hem, a slack roll (soft)
//             {kind: 'collar', m, from, to, r, r2, width, depth, stitch?}  a strip round an opening
//             {kind: 'weave' | 'leather' | 'dents', size, depth}  what it's made of; left out where the grid can't hold it
// Lengths in millimetres; m: the frame, of the group's own.

import { invert } from '../places.js';

const { min, max, abs, sqrt, floor } = Math, ease = (t) => { t = max(0, min(1, t)); return t * t * (3 - 2 * t); };

// Smooth noise, -1 .. 1.
const hash = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; };
function noise(x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z), u = ease(x - i), v = ease(y - j), w = ease(z - k), mix = (a, b, t) => a + (b - a) * t;
  return mix(mix(mix(hash(i, j, k), hash(i + 1, j, k), u), mix(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v), mix(mix(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), mix(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v), w);
}

// Folds: along each path a rise with a round crest and a soft foot, fading out at its ends. It keeps its width there (a
// ridge that narrows to nothing is finer than any grid, and comes out as teeth), and folds that meet melt together.
function softFolds(r) {
  const S = [], reach = 1.95, least = 0.72 * r.r, W = 5; // a point: [x, y, z, half width, rise]
  r.paths.forEach((path, own) => {
    const p = evened(path), n = p.length, most = max(...p.map((q) => q[3]), 1e-9), full = 1.2 * min(1, most / r.r) ** 0.6;
    const at = p.map((q) => {
      // Where the way out turns fast along the path it runs through a crease (an armpit, a bent elbow): it fades there.
      const calm = q.length > 4 ? ease((sqrt(q[4] ** 2 + q[5] ** 2 + q[6] ** 2) - 0.6) / 0.3) : 1;
      return [q[0], q[1], q[2], reach * max(least, q[3]), full * ease((q[3] / most - 0.2) / 0.7) * (q[7] ?? 1) * calm];
    });
    const go = (i, t) => { const a = at[max(0, i - 1)], b = at[i], c = at[min(n - 1, i + 1)], d = at[min(n - 1, i + 2)]; return b.map((v, k) => { const q = 0.5 * (2 * v + (c[k] - a[k]) * t + (2 * a[k] - 5 * v + 4 * c[k] - d[k]) * t * t + (3 * v - a[k] - 3 * c[k] + d[k]) * t * t * t); return k > 2 ? max(0, q) : q; }); };
    let last = at[0]; for (let i = 0; i < n - 1; i++) for (let k = 1; k <= 4; k++) { const q = go(i, k / 4); S.push([...last, ...q, own]); last = q; }
  });
  // Which pieces are near a place: lists on a coarse grid.
  const size = max(1e-6, reach * r.r * 1.2), near = new Map(), key = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + k + 512;
  S.forEach((q, n) => {
    const w = max(q[3], q[W + 3]), lo = [0, 1, 2].map((a) => floor((min(q[a], q[a + W]) - w) / size)), hi = [0, 1, 2].map((a) => floor((max(q[a], q[a + W]) + w) / size));
    for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) { const id = key(i, j, k), L = near.get(id); if (L) L.push(n); else near.set(id, [n]); }
  });
  return [(x, y, z) => {
    const L = near.get(key(floor(x / size), floor(y / size), floor(z / size))); if (!L) return 0;
    let sum = 0, own = -1, best = 0; // (pieces are in order, so those of one path come together: its nearest counts)
    for (const n of L) {
      const q = S[n], ex = q[W] - q[0], ey = q[W + 1] - q[1], ez = q[W + 2] - q[2], px = x - q[0], py = y - q[1], pz = z - q[2], t = max(0, min(1, (px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez || 1)));
      const dx = px - t * ex, dy = py - t * ey, dz = pz - t * ez, w = q[3] + t * (q[W + 3] - q[3]), ww = w * w;
      if (q[2 * W] !== own) { sum += best ** 1.5; best = 0; own = q[2 * W]; }
      const u = 1 - (dx * dx + dy * dy + dz * dz) / ww;
      if (u > 0) best = max(best, u * u * u * (q[4] + t * (q[W + 4] - q[4])));
    }
    return r.depth * MELT * (1 - Math.exp(-((sum + best ** 1.5) ** (2 / 3)) / MELT));
  }, r.depth * MELT];
}
const MELT = 1.6; // how far folds on top of each other can rise, in depths
// A path's points moved a little toward their neighbours: set on a garment one by one, they can step.
const evened = (p) => { for (let k = 0; k < 2; k++) p = p.map((q, i) => (i && i < p.length - 1 ? q.map((v, a) => (a === 3 || a === 7 ? v : 0.5 * v + 0.25 * (p[i - 1][a] + p[i + 1][a]))) : q)); return p; };

const KINDS = {
  crisp: () => [() => 0, 0], // nothing on the surface: only asks for a grid fine enough for plate's edges (its cells `size`), in a draft too
  folds: softFolds,
  band(r) {
    const i = invert(r.m), half = r.width / 2, soft = r.soft || 0;
    return [(X, Y, Z) => {
      const z = i[8] * X + i[9] * Y + i[10] * Z + i[11] - r.z, a = abs(z); if (a > half) return 0;
      const x = i[0] * X + i[1] * Y + i[2] * Z + i[3], y = i[4] * X + i[5] * Y + i[6] * Z + i[7]; const near = r.reach ? ease((1 - sqrt(x * x + y * y) / r.reach) / 0.28) : 1; if (!near) return 0; // (what's beside a sleeve doesn't get its hem)
      if (soft) return r.depth * near * ease(1 - a / half);
      let h = r.depth * ease((half - a) / (0.75 * half));
      if (r.stitch) { const w = Math.atan2(y, x) * sqrt(x * x + y * y) / r.stitch, u = abs(w - Math.round(w)); h -= 0.7 * r.depth * ease(1 - a / (0.3 * half)) * ease((0.36 - u) / 0.12); }
      return h * near;
    }, r.depth];
  },
  collar(r) {
    const i = invert(r.m), [ax, ay, az] = r.from, ex = r.to[0] - ax, ey = r.to[1] - ay, ez = r.to[2] - az, ee = ex * ex + ey * ey + ez * ez;
    return [(X, Y, Z) => {
      const x = i[0] * X + i[1] * Y + i[2] * Z + i[3] - ax, y = i[4] * X + i[5] * Y + i[6] * Z + i[7] - ay, z = i[8] * X + i[9] * Y + i[10] * Z + i[11] - az, t = max(0, min(1, (x * ex + y * ey + z * ez) / ee));
      const d = sqrt((x - t * ex) ** 2 + (y - t * ey) ** 2 + (z - t * ez) ** 2) - r.r - t * (r.r2 - r.r); return d > r.width ? 0 : r.depth * ease((r.width - d) / (0.5 * r.width));
    }, r.depth];
  },
  weave(r) { const k = Math.PI / r.size; return [(x, y, z) => { const u = x + 0.35 * y, v = z + 0.2 * y, a = Math.sin(k * u + 0.35 * Math.sin(k * v * 0.21)), b = Math.sin(k * v); return r.depth * a * b; }, r.depth]; },
  // Creases: thin winding lines where smooth noise crosses nothing, bent by more of it, and fading in and out.
  leather(r) {
    const q = 1 / r.size, c = q * 0.6, w = 0.55;
    return [(X, Y, Z) => {
      const a = noise(X * c + 9.1, Y * c, Z * c), b = noise(X * c, Y * c + 5.7, Z * c), x = 0.8 * X + 0.6 * Y, y = 0.48 * Y - 0.64 * X * 0.75 + 0.6 * Z, z = 0.8 * Z - 0.36 * Y + 0.48 * X;
      const n = abs(noise(x * q + w * a, y * q + w * b, z * q - w * a)); return -r.depth * ease(1 - n / 0.27) * ease(0.35 + 0.9 * a);
    }, 0];
  },
  // Rings linked in rows (mail): each row's bumps halfway between those of the next.
  mail(r) { const q = 1 / r.size; return [(x, y, z) => { const v = z * q * 1.25, j = Math.round(v), dv = v - j, u = (x + 0.6 * y) * q + (j & 1) * 0.5, du = u - Math.round(u), d = sqrt(du * du + dv * dv); return r.depth * (1 - ease(abs(d - 0.3) / 0.2)); }, r.depth]; },
  // Fur: tufts in columns down and outward from a neck at z, each rising to its tip over the next, no two in step.
  fur(r) {
    const i = invert(r.m), n = r.around;
    return [(X, Y, Z) => {
      const x = i[0] * X + i[1] * Y + i[2] * Z + i[3], y = i[4] * X + i[5] * Y + i[6] * Z + i[7], z = i[8] * X + i[9] * Y + i[10] * Z + i[11], rho = sqrt(x * x + y * y), v0 = (rho + r.z - z) / r.size;
      let h = 0; const a = (Math.atan2(y, x) / (2 * Math.PI)) * n + 0.35 * noise(v0 * 0.9, r.seed, 0.5);
      for (const c of [Math.floor(a), Math.floor(a) + 1]) { const k = ((c % n) + n) % n, v = v0 * (0.85 + 0.15 * hash(k, 3, r.seed)) + 0.5 * hash(k, 7, r.seed), t = v - floor(v), w = 0.95 * (1 - 0.75 * t * t), d = abs(a - c - 0.25 * hash(k, floor(v), r.seed) * t); if (d < w) h = max(h, (0.25 + 0.75 * t) * sqrt(1 - (d / w) ** 2) * ease((1 - t) / 0.12)); }
      return r.depth * h;
    }, r.depth];
  },
  // Quilting: soft pads between seams, along z (rows 0) or in diamonds (rows 1).
  quilt(r) { const q = 1 / r.size, i = invert(r.m); return [(X, Y, Z) => { const x = i[0] * X + i[1] * Y + i[2] * Z + i[3], y = i[4] * X + i[5] * Y + i[6] * Z + i[7], z = i[8] * X + i[9] * Y + i[10] * Z + i[11], n = r.around, a = Math.atan2(y, x) / (2 * Math.PI) * n, s = z * q, u = r.diamond ? a + s : a, v = r.diamond ? a - s : 0.5, e = (w) => abs(Math.sin(Math.PI * w)); return r.depth * sqrt(min(e(u), r.diamond ? e(v) : 1)); }, r.depth]; },
  // Overlapping scales, round ends down.
  scales(r) { const q = 1 / r.size; return [(x, y, z) => { let h = 0; const v = z * q * 1.5, u0 = (x + 0.6 * y) * q; for (let j = Math.floor(v); j <= Math.floor(v) + 1; j++) { const u = u0 + (j & 1) * 0.5, du = u - Math.round(u), dv = v - j, low = 1.35 * sqrt(max(0, 0.25 - du * du)); if (dv > -low + 0.45 - 0.45) h = max(h, 0.35 + 0.65 * max(0, 1 - max(0, dv + low))); } return r.depth * h; }, r.depth]; },
  dents(r) { const q = 1 / r.size; return [(x, y, z) => { const n = noise(x * q, y * q, z * q), m = noise(x * q * 2.7 + 3, y * q * 2.7, z * q * 2.7); return r.depth * (0.75 * n + 0.25 * m); }, r.depth]; },
};
const GRAIN = new Set(['weave', 'leather', 'dents', 'mail', 'scales']), FINE = { weave: 1, leather: 0.4, mail: 0.55, scales: 0.6 }; // (how fine a grid each needs, of its size)

// → {f(x, y, z), most}: most is the furthest it stands out. cell: the grid it'll be made on.
export function reliefOf(list, cell = 0) {
  // (stitches finer than the grid would only roughen the hem)
  const all = list.map((r) => (r.stitch && r.stitch < 3.2 * cell ? { ...r, stitch: 0 } : r)).filter((r) => !(GRAIN.has(r.kind) && r.size < 2.4 * cell) && !(r.paths && !r.paths.length)).map((r) => KINDS[r.kind](r));
  return { f: (x, y, z) => { let h = 0; for (const [f] of all) h += f(x, y, z); return h; }, most: all.reduce((n, [, m]) => n + m, 0) };
}
export const scaledRelief = (list, s) => list.map((r) => {
  const o = { ...r }, V = (v) => v.map((c) => c * s);
  for (const k of ['ease', 'r', 'r2', 'depth', 'z', 'width', 'reach', 'size', 'stitch']) if (typeof o[k] === 'number') o[k] *= s;
  if (o.paths) o.paths = o.paths.map((p) => p.map(V)); for (const k of ['from', 'to']) if (o[k]) o[k] = V(o[k]);
  if (o.m) o.m = o.m.map((v, i) => (i % 4 === 3 ? v * s : v));
  return o;
});
export const crispOf = (list) => list.reduce((n, r) => (r.kind === 'crisp' ? min(n, r.size) : n), Infinity);
// The finest grain there is, for choosing a grid.
export const grainOf = (list) => list.reduce((n, r) => (FINE[r.kind] ? min(n, r.size * FINE[r.kind] * 2) : n), Infinity);
