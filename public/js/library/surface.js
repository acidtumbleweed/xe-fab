// The signed distance to a detailed surface: a closed one, which may run through itself where a posed body folds (what
// lies inside another part of it is no surface), or an open sheet of some thickness (cloth). For sculpt.js's shapes.

const { min, max, abs, sqrt } = Math;

// A tree of boxes over triangles: {near(x, y, z, bound) → squared distance, with .tri, .u, .v, .w and the point}.
function tree(P, T) {
  const nt = T.length / 3, order = new Uint32Array(nt), mid = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) { order[t] = t; for (let a = 0; a < 3; a++) mid[t * 3 + a] = (P[T[t * 3] * 3 + a] + P[T[t * 3 + 1] * 3 + a] + P[T[t * 3 + 2] * 3 + a]) / 3; }
  const LEAF = 6, box = [], kid = [], span = [];
  const build = (lo, hi) => {
    const n = kid.length, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    kid.push(0); span.push(0); box.push(0, 0, 0, 0, 0, 0);
    for (let i = lo; i < hi; i++) {
      const t = order[i];
      for (let a = 0; a < 3; a++) { const m = mid[t * 3 + a]; if (m < c[a]) c[a] = m; if (m > c[a + 3]) c[a + 3] = m; for (let k = 0; k < 3; k++) { const v = P[T[t * 3 + k] * 3 + a]; if (v < b[a]) b[a] = v; if (v > b[a + 3]) b[a + 3] = v; } }
    }
    for (let a = 0; a < 6; a++) box[n * 6 + a] = b[a];
    if (hi - lo <= LEAF) { kid[n] = -(lo + 1); span[n] = hi; return n; }
    let ax = 0; for (let a = 1; a < 3; a++) if (c[a + 3] - c[a] > c[ax + 3] - c[ax]) ax = a;
    // Halves by the middle's place (quickselect).
    const half = (lo + hi) >> 1; let l = lo, r = hi - 1;
    while (l < r) {
      const pv = mid[order[(l + r) >> 1] * 3 + ax]; let i = l, j = r;
      while (i <= j) { while (mid[order[i] * 3 + ax] < pv) i++; while (mid[order[j] * 3 + ax] > pv) j--; if (i <= j) { const q = order[i]; order[i] = order[j]; order[j] = q; i++; j--; } }
      if (half <= j) r = j; else if (half >= i) l = i; else break;
    }
    build(lo, half); kid[n] = build(half, hi);
    return n;
  };
  if (nt) build(0, nt);
  const B = Float32Array.from(box), K = Int32Array.from(kid), E = Uint32Array.from(span), stack = new Int32Array(96), sd = new Float64Array(96);
  // The triangles' corners and sides together, in the tree's order.
  const C = new Float32Array(nt * 9);
  for (let i = 0; i < nt; i++) { const t = order[i], a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3; for (let k = 0; k < 3; k++) { C[i * 9 + k] = P[a + k]; C[i * 9 + 3 + k] = P[b + k] - P[a + k]; C[i * 9 + 6 + k] = P[c + k] - P[a + k]; } }
  const hit = { tri: -1, v: 0, w: 0, dx: 0, dy: 0, dz: 0 };
  const boxD = (n, x, y, z) => { const o = n * 6, dx = max(B[o] - x, 0, x - B[o + 3]), dy = max(B[o + 1] - y, 0, y - B[o + 4]), dz = max(B[o + 2] - z, 0, z - B[o + 5]); return dx * dx + dy * dy + dz * dz; };
  let last = 0;
  const one = (i, x, y, z, best) => { // the closest point of a triangle (Ericson)
    const o = i * 9, px = x - C[o], py = y - C[o + 1], pz = z - C[o + 2], ex = C[o + 3], ey = C[o + 4], ez = C[o + 5], fx = C[o + 6], fy = C[o + 7], fz = C[o + 8];
    const d1 = ex * px + ey * py + ez * pz, d2 = fx * px + fy * py + fz * pz, ee = ex * ex + ey * ey + ez * ez, ef = ex * fx + ey * fy + ez * fz, ff = fx * fx + fy * fy + fz * fz;
    const d3 = d1 - ee, d4 = d2 - ef, d5 = d1 - ef, d6 = d2 - ff;
    let v, w;
    if (d1 <= 0 && d2 <= 0) { v = 0; w = 0; } else if (d3 >= 0 && d4 <= d3) { v = 1; w = 0; } else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) { v = d1 / (d1 - d3); w = 0; } else if (d6 >= 0 && d5 <= d6) { v = 0; w = 1; } else {
        const vb = d5 * d2 - d1 * d6;
        if (vb <= 0 && d2 >= 0 && d6 <= 0) { v = 0; w = d2 / (d2 - d6); } else {
          const va = d3 * d6 - d5 * d4;
          if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + (d5 - d6)); v = 1 - w; } else { const q = 1 / (va + vb + vc); v = vb * q; w = vc * q; }
        }
      }
    }
    const dx = px - v * ex - w * fx, dy = py - v * ey - w * fy, dz = pz - v * ez - w * fz, d = dx * dx + dy * dy + dz * dz;
    if (d < best) { hit.tri = i; hit.v = v; hit.w = w; hit.dx = dx; hit.dy = dy; hit.dz = dz; return d; }
    return best;
  };
  return {
    order, hit, corners: C,
    near(x, y, z, bound) {
      let best = bound; hit.tri = -1;
      if (!nt) return best;
      best = one(last, x, y, z, best); // points come in order: the last one's triangle is nearly always close
      let s = 0; const d0 = boxD(0, x, y, z);
      if (d0 < best) { stack[0] = 0; sd[0] = d0; s = 1; }
      while (s) {
        const n = stack[--s];
        if (sd[s] >= best) continue;
        const k = K[n];
        if (k < 0) { for (let i = -k - 1; i < E[n]; i++) best = one(i, x, y, z, best); continue; }
        const da = boxD(n + 1, x, y, z), db = boxD(k, x, y, z);
        if (da < db) { if (db < best) { stack[s] = k; sd[s++] = db; } if (da < best) { stack[s] = n + 1; sd[s++] = da; } } else { if (da < best) { stack[s] = n + 1; sd[s++] = da; } if (db < best) { stack[s] = k; sd[s++] = db; } }
      }
      if (hit.tri >= 0) last = hit.tri;
      return best;
    },
  };
}

const boundsOf = (P, T) => { const b = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]; for (const v of T) for (let a = 0; a < 3; a++) { const c = P[v * 3 + a]; if (c < b[0][a]) b[0][a] = c; if (c > b[1][a]) b[1][a] = c; } return b; };

// How many times a closed surface goes round a point: straight up from it, the crossings counted by which way they face.
function rounds(P, T, box) {
  const nx = 160, w = max(box[1][0] - box[0][0], box[1][1] - box[0][1]) / nx + 1e-9, x0 = box[0][0], y0 = box[0][1], W = Math.floor((box[1][0] - x0) / w) + 1, H = Math.floor((box[1][1] - y0) / w) + 1;
  const count = new Uint32Array(W * H + 1), nt = T.length / 3;
  const each = (t, f) => { const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3; const i0 = Math.floor((min(P[a], P[b], P[c]) - x0) / w), i1 = Math.floor((max(P[a], P[b], P[c]) - x0) / w), j0 = Math.floor((min(P[a + 1], P[b + 1], P[c + 1]) - y0) / w), j1 = Math.floor((max(P[a + 1], P[b + 1], P[c + 1]) - y0) / w); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * W + i); };
  for (let t = 0; t < nt; t++) each(t, (c) => count[c + 1]++);
  for (let i = 0; i < W * H; i++) count[i + 1] += count[i];
  const list = new Uint32Array(count[W * H]), at = count.slice();
  for (let t = 0; t < nt; t++) each(t, (c) => { list[at[c]++] = t; });
  return (x, y, z) => {
    x += 1.37e-6; y += 0.91e-6;
    const i = Math.floor((x - x0) / w), j = Math.floor((y - y0) / w);
    if (i < 0 || j < 0 || i >= W || j >= H) return 0;
    let n = 0;
    for (let q = count[j * W + i], e = count[j * W + i + 1]; q < e; q++) {
      const t = list[q] * 3, a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, ax = P[a] - x, ay = P[a + 1] - y, bx = P[b] - x, by = P[b + 1] - y, cx = P[c] - x, cy = P[c + 1] - y;
      const u = bx * cy - by * cx, v = cx * ay - cy * ax, s = ax * by - ay * bx;
      if (!((u > 0 && v > 0 && s > 0) || (u < 0 && v < 0 && s < 0))) continue;
      const k = u + v + s;
      if ((u * P[a + 2] + v * P[b + 2] + s * P[c + 2]) / k > z) n += k > 0 ? 1 : -1;
    }
    return n;
  };
}

// A closed surface (points, triangles facing out) → {f(x, y, z, need), box}.
export function solid(P, T) {
  const box = boundsOf(P, T), turns = rounds(P, T, box), nt = T.length / 3, size = max(...box[1].map((v, a) => v - box[0][a]));
  // What lies inside another part of it: gone when all of a triangle does, and round the places where the two meet the
  // side is counted, not read off the nearest triangle.
  const N = new Float32Array(P.length), F = new Float32Array(T.length);
  for (let t = 0; t < nt; t++) {
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = sqrt(nx * nx + ny * ny + nz * nz) || 1;
    F[t * 3] = nx / l; F[t * 3 + 1] = ny / l; F[t * 3 + 2] = nz / l;
    const lu = sqrt(ux * ux + uy * uy + uz * uz) || 1, lv = sqrt(vx * vx + vy * vy + vz * vz) || 1, wx = vx - ux, wy = vy - uy, wz = vz - uz, lw = sqrt(wx * wx + wy * wy + wz * wz) || 1;
    const A = Math.acos(max(-1, min(1, (ux * vx + uy * vy + uz * vz) / (lu * lv)))), Bq = Math.acos(max(-1, min(1, -(ux * wx + uy * wy + uz * wz) / (lu * lw))));
    for (const [v, g] of [[a, A], [b, Bq], [c, Math.PI - A - Bq]]) { N[v] += F[t * 3] * g; N[v + 1] += F[t * 3 + 1] * g; N[v + 2] += F[t * 3 + 2] * g; }
  }
  const e = size * 2e-5, within = new Uint8Array(P.length / 3), odd = new Uint8Array(P.length / 3);
  for (let v = 0; v < within.length; v++) { const l = sqrt(N[v * 3] ** 2 + N[v * 3 + 1] ** 2 + N[v * 3 + 2] ** 2) || 1; within[v] = turns(P[v * 3] + (N[v * 3] / l) * e, P[v * 3 + 1] + (N[v * 3 + 1] / l) * e, P[v * 3 + 2] + (N[v * 3 + 2] / l) * e) > 0 ? 1 : 0; }
  const kept = [];
  for (let t = 0; t < nt; t++) { const n = within[T[t * 3]] + within[T[t * 3 + 1]] + within[T[t * 3 + 2]]; if (n < 3) kept.push(t); if (n) for (let k = 0; k < 3; k++) odd[T[t * 3 + k]] = 1; }
  for (let r = 0; r < 2; r++) { const more = []; for (let t = 0; t < nt; t++) if (odd[T[t * 3]] || odd[T[t * 3 + 1]] || odd[T[t * 3 + 2]]) more.push(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]); for (const v of more) odd[v] = 1; }
  const Q = new Uint32Array(kept.length * 3); kept.forEach((t, i) => { Q[i * 3] = T[t * 3]; Q[i * 3 + 1] = T[t * 3 + 1]; Q[i * 3 + 2] = T[t * 3 + 2]; });
  const K = tree(P, Q), { order, hit } = K;
  // Which side, far from it: known on a coarse grid.
  const G = 56, g = size / G, dims = [0, 1, 2].map((a) => Math.ceil((box[1][a] - box[0][a]) / g) + 1), inside = new Uint8Array(dims[0] * dims[1] * dims[2]);
  for (let i = 0; i < dims[0]; i++) for (let j = 0; j < dims[1]; j++) for (let k = 0; k < dims[2]; k++) inside[(k * dims[1] + j) * dims[0] + i] = turns(box[0][0] + i * g, box[0][1] + j * g, box[0][2] + k * g) > 0 ? 1 : 0;
  const far = g * 0.9;
  const f = (x, y, z, need = Infinity) => {
    const bound = max(abs(need), far), d2 = K.near(x, y, z, bound === Infinity ? Infinity : bound * bound);
    if (hit.tri < 0) {
      const i = Math.round((x - box[0][0]) / g), j = Math.round((y - box[0][1]) / g), k = Math.round((z - box[0][2]) / g);
      return i >= 0 && j >= 0 && k >= 0 && i < dims[0] && j < dims[1] && k < dims[2] && inside[(k * dims[1] + j) * dims[0] + i] ? -bound : bound;
    }
    const t = order[hit.tri], a = Q[t * 3], b = Q[t * 3 + 1], c = Q[t * 3 + 2], d = sqrt(d2);
    if (odd[a] || odd[b] || odd[c]) return turns(x, y, z) > 0 ? -d : d;
    const { v, w } = hit, u = 1 - v - w; let nx, ny, nz;
    if (u > 1e-5 && v > 1e-5 && w > 1e-5) { const o = kept[t] * 3; nx = F[o]; ny = F[o + 1]; nz = F[o + 2]; }
    else { nx = u * N[a * 3] + v * N[b * 3] + w * N[c * 3]; ny = u * N[a * 3 + 1] + v * N[b * 3 + 1] + w * N[c * 3 + 1]; nz = u * N[a * 3 + 2] + v * N[b * 3 + 2] + w * N[c * 3 + 2]; }
    return hit.dx * nx + hit.dy * ny + hit.dz * nz < 0 ? -d : d;
  };
  return { f, box, dropped: nt - kept.length };
}

// An open sheet: everything within its thickness (per point, half) of the triangles.
export function sheet(P, T, half) {
  const K = tree(P, T), { order, hit } = K, most = half.reduce((a, b) => max(a, b), 0), box = boundsOf(P, T);
  for (let a = 0; a < 3; a++) { box[0][a] -= most; box[1][a] += most; }
  return {
    box,
    f(x, y, z, need = Infinity) {
      const bound = need === Infinity ? Infinity : max(0, need) + most, d2 = K.near(x, y, z, bound * bound);
      if (hit.tri < 0) return need;
      const t = order[hit.tri] * 3;
      return sqrt(d2) - ((1 - hit.v - hit.w) * half[T[t]] + hit.v * half[T[t + 1]] + hit.w * half[T[t + 2]]);
    },
  };
}

// Strands: many tapering paths [[x, y, z, r], ...] as one shape, each eased into its neighbours over k (hair, fur, rope).
export function strands(paths, k) {
  const S = [];
  paths.forEach((p, i) => { for (let j = 1; j < p.length; j++) S.push([...p[j - 1], ...p[j], i]); });
  const n = S.length, order = S.map((_, i) => i), box = [], kid = [], last = [];
  const lo = (s, a) => min(s[a] - s[3], s[a + 4] - s[7]), hi = (s, a) => max(s[a] + s[3], s[a + 4] + s[7]);
  const build = (from, to) => {
    const at = kid.length, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; kid.push(0); last.push(to); box.push(b);
    for (let i = from; i < to; i++) for (let a = 0; a < 3; a++) { b[a] = min(b[a], lo(S[order[i]], a)); b[a + 3] = max(b[a + 3], hi(S[order[i]], a)); }
    if (to - from <= 4) { kid[at] = -(from + 1); return at; }
    let ax = 0; for (let a = 1; a < 3; a++) if (b[a + 3] - b[a] > b[ax + 3] - b[ax]) ax = a;
    const part = order.slice(from, to).sort((p, q) => S[p][ax] + S[p][ax + 4] - S[q][ax] - S[q][ax + 4]); for (let i = from; i < to; i++) order[i] = part[i - from];
    const half = (from + to) >> 1; build(from, half); kid[at] = build(half, to); return at;
  };
  build(0, n);
  const B = Float32Array.from(box.flat()), C = Float32Array.from(order.flatMap((i) => S[i])), stack = new Int32Array(64), sd = new Float64Array(64);
  const boxD = (q, x, y, z) => { const o = q * 6, dx = max(B[o] - x, 0, x - B[o + 3]), dy = max(B[o + 1] - y, 0, y - B[o + 4]), dz = max(B[o + 2] - z, 0, z - B[o + 5]); return sqrt(dx * dx + dy * dy + dz * dz); };
  const piece = (i, x, y, z) => { const o = i * 9, ex = C[o + 4] - C[o], ey = C[o + 5] - C[o + 1], ez = C[o + 6] - C[o + 2], px = x - C[o], py = y - C[o + 1], pz = z - C[o + 2], t = max(0, min(1, (px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez || 1))), dx = px - t * ex, dy = py - t * ey, dz = pz - t * ez; return sqrt(dx * dx + dy * dy + dz * dz) - C[o + 3] - t * (C[o + 7] - C[o + 3]); };
  let i1 = 0, i2 = 0;
  const f = (x, y, z, need = Infinity) => {
    let d1 = Infinity, d2 = Infinity, own = -1, s = 1; stack[0] = 0; sd[0] = boxD(0, x, y, z);
    if (sd[0] > need + k) return sd[0];
    let a1 = 0, a2 = -1;
    // The two strands nearest the last point asked are most likely it again: nothing further than them matters.
    const u1 = piece(i1, x, y, z), u2 = piece(i2, x, y, z), most = max(0, min(C[i1 * 9 + 8] === C[i2 * 9 + 8] ? Infinity : max(u1, u2), min(u1, u2) + k)) + 1e-9; // (inside one, a box says 0)
    while (s) {
      const q = stack[--s];
      if (sd[s] > most || sd[s] > max(0, min(d2, d1 + k))) continue;
      if (kid[q] < 0) {
        for (let i = -kid[q] - 1; i < last[q]; i++) {
          const o = i * 9, ex = C[o + 4] - C[o], ey = C[o + 5] - C[o + 1], ez = C[o + 6] - C[o + 2], px = x - C[o], py = y - C[o + 1], pz = z - C[o + 2], t = max(0, min(1, (px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez || 1))), dx = px - t * ex, dy = py - t * ey, dz = pz - t * ez;
          const d = sqrt(dx * dx + dy * dy + dz * dz) - C[o + 3] - t * (C[o + 7] - C[o + 3]), l = C[o + 8];
          if (l === own) { if (d < d1) { d1 = d; a1 = i; } } else if (d < d1) { d2 = d1; a2 = a1; d1 = d; a1 = i; own = l; } else if (d < d2) { d2 = d; a2 = i; }
        }
        continue;
      }
      const a = q + 1, b = kid[q], da = boxD(a, x, y, z), db = boxD(b, x, y, z);
      if (da < db) { stack[s] = b; sd[s++] = db; stack[s] = a; sd[s++] = da; } else { stack[s] = a; sd[s++] = da; stack[s] = b; sd[s++] = db; }
    }
    i1 = a1; i2 = a2 < 0 ? a1 : a2;
    if (d2 - d1 >= k) return d1;
    const h = (k - (d2 - d1)) / k; return d1 - h * h * k * 0.25;
  };
  // The same values within r of a point (r a little more than that, as they may change a little faster), from only the
  // pieces that can matter there: a piece counts when it is no further than the nearest and k.
  f.within = (x, y, z, r) => {
    const near = f(x, y, z), most = near + k * 1.25 + 2 * r, L = [], todo = [0];
    while (todo.length) { const q = todo.pop(); if (boxD(q, x, y, z) > most) continue; if (kid[q] >= 0) { todo.push(q + 1, kid[q]); continue; } for (let i = -kid[q] - 1; i < last[q]; i++) { if (L.length === 40) return f; L.push(i); } }
    const c = Float64Array.from(L.flatMap((i) => [...C.subarray(i * 9, i * 9 + 9)])), m = c.length;
    return (x, y, z) => {
      let d1 = Infinity, d2 = Infinity, own = -1;
      for (let o = 0; o < m; o += 9) {
        const ex = c[o + 4] - c[o], ey = c[o + 5] - c[o + 1], ez = c[o + 6] - c[o + 2], px = x - c[o], py = y - c[o + 1], pz = z - c[o + 2], t = max(0, min(1, (px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez || 1))), dx = px - t * ex, dy = py - t * ey, dz = pz - t * ez;
        const d = sqrt(dx * dx + dy * dy + dz * dz) - c[o + 3] - t * (c[o + 7] - c[o + 3]), l = c[o + 8];
        if (l === own) { if (d < d1) d1 = d; } else if (d < d1) { d2 = d1; d1 = d; own = l; } else if (d < d2) d2 = d;
      }
      if (d2 - d1 >= k) return d1;
      const h = (k - (d2 - d1)) / k; return d1 - h * h * k * 0.25;
    };
  };
  return { box: [box[0].slice(0, 3).map((v) => v - k), box[0].slice(3).map((v) => v + k)], f };
}
