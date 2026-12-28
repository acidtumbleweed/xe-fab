// How cloth and leather lie on a posed body: where the folds run, as paths for a layer's relief (relief.js).
//
// Cloth folds where it has too much room or is pulled: on the inside of a bent elbow or knee, stacked over a cuff or a
// boot, gathered at the waist, dragged from the armpit and the crotch. The paths only have to be near the garment:
// sculpt.js sets them on its surface. All in the body's own space.

import { apply } from '../places.js';

const { PI, cos, sin, max, min, abs } = Math, lerp = (a, b, t) => a + (b - a) * t;
const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed & 0xfffffff) / 0x10000000; };

// Half width, front and back of a form at a height.
function girth(rows, z) { let i = 0; while (i < rows.length - 2 && z > rows[i + 1][0]) i++; const a = rows[i], b = rows[i + 1], t = max(0, min(1, (z - a[0]) / (b[0] - a[0]))); return [1, 2, 3].map((q) => lerp(a[q], b[q], t)); }
// A path round a form: w(u) the angle (-PI/2 the front, 0 the outside), z(u) the height, r the widest, thin at its ends.
function round(form, m, w, z, r, n = 9) {
  return [...Array(n)].map((_, i) => { const u = i / (n - 1), a = w(u), [x, f, b] = girth(form.rows, z(u)), s = sin(a); return [...apply(m, cos(a) * x, s * (s < 0 ? f : b), z(u)), r * (0.25 + 0.75 * sin(PI * u) ** 0.8)]; });
}
const bendOf = (a, b) => Math.acos(max(-1, min(1, a[2] * b[2] + a[6] * b[6] + a[10] * b[10])));

// Folds round a joint: from the inside of the bend, fanning out toward its outside. inner: the angle of the inside.
function joint(up, low, mUp, mLow, inner, bend, r, rnd) {
  const out = [], n = bend > 0.5 ? 4 : 3, strong = 0.6 + 0.4 * min(1, bend / 1.2);
  for (const [form, m, end, way] of [[up, mUp, 0, 1], [low, mLow, 1, -1]]) {
    const rows = form.rows, lo = rows[1][0], hi = rows[rows.length - 2][0], L = hi - lo, z0 = end ? hi : lo;
    for (let i = 0; i < n; i++) {
      const at = z0 + way * L * (0.03 + 0.085 * i + 0.03 * rnd()), fan = way * L * (0.05 + 0.07 * i), half = lerp(1.9, 1.1, i / n) * (0.85 + 0.3 * rnd()), off = (rnd() - 0.5) * 0.7, tilt = (rnd() - 0.5) * 0.08 * L;
      out.push(round(form, m, (u) => inner + off + half * (2 * u - 1), (u) => at + fan * abs(2 * u - 1) ** 1.4 + tilt * (2 * u - 1), r * strong * lerp(1, 0.7, i / n) * (0.85 + 0.3 * rnd())));
    }
  }
  return out;
}
// Loose cloth stacked up over a cuff, a boot or a wrist: broken rings, leaning one way and then the other.
function stack(form, m, from, to, n, r, rnd) {
  const rows = form.rows, lo = rows[0][0], L = rows[rows.length - 1][0] - lo, out = [];
  for (let i = 0; i < n; i++) for (const half of [0, 1]) { const z = lo + L * lerp(from, to, (i + 0.25 + 0.5 * rnd()) / n), w = half * PI + i * 1.1 + rnd(), lean = (i % 2 ? 1 : -1) * L * (0.02 + 0.03 * rnd()), span = PI * (0.75 + 0.35 * rnd()); out.push(round(form, m, (u) => w + span * u, (u) => z + lean * cos(PI * u), r * (0.75 + 0.35 * rnd()))); }
  return out;
}
// Long pulls down a limb, winding a little round it.
function drags(form, m, list, r, rnd) {
  const rows = form.rows, lo = rows[0][0], L = rows[rows.length - 1][0] - lo;
  return list.map(([w0, w1, a, b]) => { const j = (rnd() - 0.5) * 0.3; return round(form, m, (u) => lerp(w0, w1, u) + j, (u) => lo + L * lerp(a, b, u), r * (0.8 + 0.3 * rnd())); });
}

export function armFolds(sk, F, flipped, { r, long, from = 0.12, seed = 1 }) {
  const out = [];
  sk.arms.forEach((a, i) => {
    const rnd = random(seed * 7919 + i * 104729 + 13), up = F.limbs.find((f) => f.part === 'arm' && f.side === a.side), low = F.limbs.find((f) => f.part === 'fore' && f.side === a.side), U = flipped(a.upper, a.side), E = flipped(a.fore, a.side);
    if (long) out.push(...joint(up, low, U, E, -PI / 2, bendOf(a.upper, a.fore), r, rnd), ...stack(low, E, from, from + 0.34, 4, r * 0.85, rnd), ...drags(up, U, [[0.5, -0.6, 0.85, 0.35], [2.4, 1.5, 0.8, 0.3]], r * 0.9, rnd));
    else out.push(...drags(up, U, [[-1.2, -0.5, 0.48, 0.85], [0.6, 0.2, 0.46, 0.8], [2, 1.5, 0.46, 0.78], [3.6, 3.2, 0.46, 0.7]], r * 0.8, rnd));
  });
  return out;
}
export function torsoFolds(sk, F, { r, waist, seed = 1 }) {
  const { D } = sk, rnd = random(seed * 6151 + 5), k = F.k, C = D.chest, out = [], [hips, chest] = F.trunk, on = (x, y, z, q) => [...apply(sk.chest, x, y, z), q];
  // From each armpit, down across the front and the back.
  for (const s of [1, -1]) for (const y of [-1, 1]) for (let i = 0; i < 3; i++) {
    const a = [s * F.rib * 0.98, y * F.F(0.035), C * (0.76 - 0.05 * i)], b = [s * F.rib * lerp(0.2, 0.75, i / 2) * (0.8 + 0.3 * rnd()), y * F.F(0.062), C * (0.5 - 0.17 * i) * (0.85 + 0.3 * rnd())];
    out.push([0, 0.25, 0.5, 0.75, 1].map((u) => on(lerp(a[0], b[0], u), lerp(a[1], b[1], u ** 0.6), lerp(a[2], b[2], u) - k(0.012) * sin(PI * u), r * (0.25 + 0.75 * sin(PI * min(1, 0.15 + u * 0.85)) ** 0.8))));
  }
  // Gathered in at the waist: up from it, each its own length.
  if (waist) { const n = 15; for (let i = 0; i < n; i++) { const w = ((i + 0.8 * rnd()) / n) * 2 * PI, l = C * (0.16 + 0.32 * rnd()), z0 = -D.waist * 0.2, lean = (rnd() - 0.5) * 0.45; out.push([0, 0.3, 0.6, 1].map((u) => { const [x, f, b] = girth(chest.rows, z0 + (l - z0) * u), a = w + lean * u; return on(cos(a) * x, sin(a) * (sin(a) < 0 ? f : b), z0 + (l - z0) * u, r * lerp(1.05, 0.25, u) * (u ? 1 : 0.2)); })); } }
  // Pressed together on each side of the waist.
  for (const s of [0, PI]) for (let i = 0; i < 2; i++) { const z = C * (0.1 + 0.13 * i + 0.05 * rnd()), t = C * 0.06 * (rnd() - 0.5); out.push(round(chest, sk.chest, (u) => s + 1.1 * (2 * u - 1), (u) => z + t * (2 * u - 1) - C * 0.05 * abs(2 * u - 1), r)); }
  return out;
}
export function legFolds(sk, F, flipped, { r, long, stop = 0, seed = 1 }) {
  const { D } = sk, out = [], k = F.k;
  sk.legs.forEach((g, i) => {
    const rnd = random(seed * 4241 + i * 15485863 + 3), up = F.limbs.find((f) => f.part === 'thigh' && f.side === g.side), low = F.limbs.find((f) => f.part === 'shin' && f.side === g.side), T = flipped(g.thigh, g.side), N = flipped(g.shin, g.side);
    // From the crotch, across the front of the thigh and up to the hip; and under the seat.
    out.push(...drags(up, T, [[-2.75, -0.5, 0.88, 0.97], [-2.8, -0.7, 0.8, 0.86], [-2.9, -1, 0.7, 0.72], [2.7, 0.9, 0.78, 0.86], [2.6, 1.1, 0.68, 0.7]], r, rnd));
    if (!long) return;
    out.push(...joint(up, low, T, N, PI / 2, bendOf(g.thigh, g.shin), r, rnd), ...drags(up, T, [[-0.4, -1.1, 0.5, 0.12], [0.6, 0.2, 0.6, 0.2]], r * 0.85, rnd));
    if (stop < 0.7) out.push(...stack(low, N, stop + 0.03, stop + 0.36, stop > 0.3 ? 3 : 5, r * 1.05, rnd));
  });
  return out;
}
// Creases in a boot over the ankle, where the foot bends.
export function bootFolds(sk, F, flipped, { r, high, seed = 1 }) {
  return sk.legs.flatMap((g, i) => { const rnd = random(seed * 3571 + i * 7907 + 11), low = F.limbs.find((f) => f.part === 'shin' && f.side === g.side), N = flipped(g.shin, g.side); return [...stack(low, N, 0.08, min(0.42, high * 0.62), high > 0.6 ? 4 : 3, r, rnd)]; });
}
