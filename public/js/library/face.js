// Realistic heads: a real head's surface (public/data/faces.bin: MakeHuman's CC0 mesh and adjustments, head and neck only,
// see bin/faces-data.py) reshaped by age, build, origin and named features. sculpt.js's shape `face` {size, set} once the
// data is loaded (loadFaces). In shares of its own height: the chin at z = 0, the crown at z = 1, facing -y, the neck's
// middle at y = 0.

import { solid } from './surface.js';

const { min, max, abs, sqrt, PI } = Math, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, lo, hi) => min(hi, max(lo, v));

// ---- The data --------------------------------------------------------------------------------------------------------

let data = null, loading = null;
export const facesLoaded = () => Boolean(data);
export function loadFaces() {
  return loading ||= (async () => {
    const url = new URL('../../data/faces.bin', import.meta.url);
    const bytes = url.protocol === 'file:' ? new Uint8Array(await (await import('node:fs/promises')).readFile(url)).buffer : await fetch(url).then((r) => { if (!r.ok) throw new Error("The faces' data didn't load."); return r.arrayBuffer(); });
    data = read(bytes);
  })().catch((e) => { loading = null; throw e; });
}
function read(buf) {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), o = 4 + n, targets = new Map();
  for (const t of head.targets) targets.set(t.name, { scale: t.scale, ids: t.ids === undefined ? null : new Uint16Array(buf, o + t.ids, t.n), d: new Int16Array(buf, o + t.at, t.n * 3) });
  const d = { ...head, targets, base: new Float32Array(buf, o + head.base, head.points * 3), faces: new Uint16Array(buf, o + head.faces, head.quads * 4), lining: new Uint8Array(buf, o + head.lining, head.body) };
  d.topo = topology(d.faces, head.body); d.finer = null;
  const near = [...Array(head.body)].map(() => []);
  for (let i = 0; i < d.topo.ends.length; i += 2) { near[d.topo.ends[i]].push(d.topo.ends[i + 1]); near[d.topo.ends[i + 1]].push(d.topo.ends[i]); }
  d.near = near;
  // How much each point belongs to an ear: how far turning the ears out moves it (nothing else moves with them).
  const ear = targets.get('ear-wing-incr'); d.ear = new Float32Array(head.points); let most = 0;
  ear.ids.forEach((v, i) => { d.ear[v] = Math.hypot(ear.d[i * 3], ear.d[i * 3 + 1], ear.d[i * 3 + 2]); most = max(most, d.ear[v]); });
  for (let i = 0; i < d.ear.length; i++) d.ear[i] = d.ear[i] / most;
  // The corners of the mouth: what raising them moves most, on each side.
  const lift = targets.get('mouth-angles-up'), far = [0, 0]; d.corners = [0, 0];
  lift.ids.forEach((v, i) => { const s = d.base[v * 3] > 0 ? 0 : 1, m = Math.hypot(lift.d[i * 3], lift.d[i * 3 + 1], lift.d[i * 3 + 2]); if (v < head.body && abs(d.base[v * 3]) > 0.05 && m > far[s]) { far[s] = m; d.corners[s] = v; } });
  return d;
}

// ---- Smoother surfaces: each four-sided face into four (Catmull and Clark) --------------------------------------------

function topology(F, n) {
  const m = F.length / 4, ids = new Map(), ends = [], sides = [], of = new Uint32Array(F.length);
  for (let f = 0; f < m; f++) for (let k = 0; k < 4; k++) {
    const a = F[f * 4 + k], b = F[f * 4 + ((k + 1) & 3)], key = min(a, b) * n + max(a, b); let e = ids.get(key);
    if (e === undefined) { ids.set(key, e = ends.length / 2); ends.push(a, b); sides.push(f, f); } else sides[e * 2 + 1] = f;
    of[f * 4 + k] = e;
  }
  const E = ends.length / 2, faces = new Uint32Array(m * 16), count = new Uint8Array(n);
  for (let f = 0; f < m; f++) for (let k = 0; k < 4; k++) { faces.set([F[f * 4 + k], n + of[f * 4 + k], n + E + f, n + of[f * 4 + ((k + 3) & 3)]], (f * 4 + k) * 4); count[F[f * 4 + k]]++; }
  return { F, n, m, E, ends: Uint32Array.from(ends), sides: Uint32Array.from(sides), faces, count };
}
// size: numbers a point (3 for places, 1 for amounts carried along).
function subdivide(tp, P, size = 3) {
  const { F, n, m, E, ends, sides, count } = tp, out = new Float32Array((n + E + m) * size), Q = new Float32Array(n * size), R = new Float32Array(n * size);
  for (let a = 0; a < size; a++) {
    for (let f = 0; f < m; f++) { const v = (P[F[f * 4] * size + a] + P[F[f * 4 + 1] * size + a] + P[F[f * 4 + 2] * size + a] + P[F[f * 4 + 3] * size + a]) / 4; out[(n + E + f) * size + a] = v; for (let k = 0; k < 4; k++) Q[F[f * 4 + k] * size + a] += v; }
    for (let e = 0; e < E; e++) { const u = ends[e * 2], w = ends[e * 2 + 1], s = P[u * size + a] + P[w * size + a]; out[(n + e) * size + a] = (s + out[(n + E + sides[e * 2]) * size + a] + out[(n + E + sides[e * 2 + 1]) * size + a]) / 4; R[u * size + a] += s / 2; R[w * size + a] += s / 2; }
    for (let v = 0; v < n; v++) { const k = count[v]; out[v * size + a] = k ? (Q[v * size + a] / k + (2 * R[v * size + a]) / k + (k - 3) * P[v * size + a]) / k : P[v * size + a]; }
  }
  return out;
}
const triangles = (F) => { const T = new Uint32Array((F.length / 4) * 6); for (let f = 0, w = 0; f < F.length; f += 4) { T[w++] = F[f]; T[w++] = F[f + 1]; T[w++] = F[f + 2]; T[w++] = F[f]; T[w++] = F[f + 2]; T[w++] = F[f + 3]; } return T; };

// ---- Features --------------------------------------------------------------------------------------------------------------

// Each a set of adjustments ("name": how much; a pair's lower one is negative), so they mix.
const T = (o) => o;
export const FACES = {
  oval: T({ 'head-oval': 0.7 }), round: T({ 'head-round': 0.8, 'cheek-volume': 0.3 }), square: T({ 'head-square': 0.8, 'chin-width': 0.3 }), long: T({ 'head-rectangular': 0.7, 'head-scale-vert': 0.25 }),
  heart: T({ 'head-invertedtriangular': 0.8, 'chin-width': -0.3 }), triangular: T({ 'head-triangular': 0.8 }), diamond: T({ 'head-diamond': 0.8, 'cheek-bones': 0.4 }),
};
export const EYES = {
  natural: T({}), almond: T({ 'eye-corner2': 0.35, 'eye-height2': -0.2, 'eye-scale': 0.1 }), round: T({ 'eye-height2': 0.6, 'eye-height1': 0.3, 'eye-height3': 0.3, 'eye-scale': 0.2 }), narrow: T({ 'eye-height1': -0.4, 'eye-height2': -0.6, 'eye-height3': -0.4 }), large: T({ 'eye-scale': 0.8, 'eye-height2': 0.2 }), small: T({ 'eye-scale': -0.6 }),
  hooded: T({ 'eye-eyefold': -0.8, 'eye-height2': -0.25 }), monolid: T({ 'eye-epicanthus': -0.8, 'eye-eyefold': -0.6, 'eye-height2': -0.25 }), 'deep-set': T({ 'eye-push1': -0.5, 'eye-push2': -0.5, 'eyebrows-trans-y': 0.5 }), upturned: T({ 'eye-corner2': 0.9, 'eye-corner1': -0.2 }), downturned: T({ 'eye-corner2': -0.8 }), tired: T({ 'eye-bag': 0.8, 'eye-eyefold': -0.4, 'eye-corner2': -0.3 }),
};
export const NOSES = {
  natural: T({}), straight: T({ 'nose-greek': 0.5, 'nose-hump': -0.4 }), button: T({ 'nose-scale-vert': -0.5, 'nose-point': 0.6, 'nose-volume': -0.2, 'nose-scale-depth': -0.2 }), snub: T({ 'nose-curve': -0.7, 'nose-point': 0.7, 'nose-scale-vert': -0.3 }), aquiline: T({ 'nose-hump': 0.8, 'nose-curve': 0.5, 'nose-scale-depth': 0.3 }), hooked: T({ 'nose-hump': 0.9, 'nose-point': -0.8, 'nose-scale-depth': 0.5, 'nose-scale-vert': 0.3 }),
  broad: T({ 'nose-scale-horiz': 0.6, 'nose-flaring': 0.5, 'nose-width2': 0.5, 'nose-width3': 0.4 }), narrow: T({ 'nose-scale-horiz': -0.6, 'nose-width1': -0.4, 'nose-width2': -0.4 }), long: T({ 'nose-scale-vert': 0.7, 'nose-scale-depth': 0.3 }), flat: T({ 'nose-scale-depth': -0.6, 'nose-greek': -0.4, 'nose-width1': 0.4 }), bulbous: T({ 'nose-point-width': 0.9, 'nose-volume': 0.7 }), big: T({ 'nose-volume': 0.6, 'nose-scale-depth': 0.7, 'nose-scale-horiz': 0.4, 'nose-scale-vert': 0.4 }),
};
export const MOUTHS = {
  natural: T({}), full: T({ 'mouth-upperlip-volume': 0.7, 'mouth-lowerlip-volume': 0.7, 'mouth-upperlip-height': 0.4, 'mouth-lowerlip-height': 0.4 }), thin: T({ 'mouth-upperlip-volume': -0.7, 'mouth-lowerlip-volume': -0.6, 'mouth-upperlip-height': -0.5, 'mouth-lowerlip-height': -0.4 }), wide: T({ 'mouth-scale-horiz': 0.7 }), small: T({ 'mouth-scale-horiz': -0.6 }),
  bow: T({ 'mouth-cupidsbow': 0.9, 'mouth-upperlip-volume': 0.4, 'mouth-upperlip-middle': 0.3 }), pouting: T({ 'mouth-lowerlip-volume': 0.9, 'mouth-scale-depth': 0.5, 'mouth-lowerlip-height': 0.4 }), stern: T({ 'mouth-angles': -0.5, 'mouth-upperlip-volume': -0.3 }),
};
// tip: how far the ear's upper end is drawn out, in heads: [up, back, out].
export const EARS = {
  human: T({ up: 0, back: 0, out: 0 }), small: T({ 'ear-scale': -0.6 }), large: T({ 'ear-scale': 0.7 }), round: T({ 'ear-shape-round': 0.9 }), protruding: T({ 'ear-wing': 0.9, 'ear-scale': 0.3 }), 'half-elf': T({ 'ear-shape-pointed': 1, up: 0.07, back: 0.03, out: 0.015 }), elf: T({ 'ear-shape-pointed': 1, 'ear-lobe': -0.5, up: 0.16, back: 0.09, out: 0.045 }), 'long elf': T({ 'ear-shape-pointed': 1, 'ear-lobe': -0.6, up: 0.2, back: 0.3, out: 0.2 }), goblin: T({ 'ear-shape-pointed': 1, 'ear-scale': 0.5, up: 0.06, back: 0.12, out: 0.42 }),
};
export const JAWS = { natural: T({}), strong: T({ 'chin-bones': 0.7, 'chin-width': 0.5, 'chin-prominent': 0.4, 'chin-jaw-drop': 0.4 }), soft: T({ 'chin-bones': -0.5, 'chin-width': -0.2 }), pointed: T({ 'chin-triangle': 0.8, 'chin-width': -0.5 }), weak: T({ 'chin-prognathism': -0.6, 'chin-prominent': -0.6 }), jutting: T({ 'chin-prognathism': 0.8, 'chin-prominent': 0.5 }), cleft: T({ 'chin-cleft': 0.9, 'chin-bones': 0.3 }), double: T({ 'neck-double': 0.8 }) };
export const CHEEKS = { natural: T({}), high: T({ 'cheek-bones': 0.8, 'cheek-trans': 0.5, 'cheek-inner': -0.2 }), full: T({ 'cheek-volume': 0.8, 'cheek-inner': 0.5 }), hollow: T({ 'cheek-volume': -0.8, 'cheek-inner': -0.6, 'cheek-bones': 0.4 }) };
const two = (n, v) => ({ [n.replace('*', 'left')]: v, [n.replace('*', 'right')]: v });
export const MOODS = {
  neutral: T({}), smile: T({ 'x-mouth-corner-puller': 0.55, 'x-mouth-elevation': 0.1 }), grin: T({ 'x-mouth-corner-puller': 0.9, 'x-mouth-part-later': 0.25, ...two('x-eye-*-slit', 0.25) }), smirk: T({ 'x-mouth-corner-puller': 0.3, 'mouth-angles': 0.3, 'x-eyebrows-left-up': 0.6 }),
  frown: T({ 'x-mouth-depression': 0.6, ...two('x-eyebrows-*-down', 0.4) }), angry: T({ 'x-mouth-compression': 0.5, 'x-mouth-depression': 0.3, ...two('x-eyebrows-*-down', 1), ...two('x-eye-*-slit', 0.25), ...two('x-nose-*-dilatation', 0.6) }), sad: T({ 'x-mouth-depression': 0.7, ...two('x-eyebrows-*-inner-up', 0.9), ...two('x-eye-*-slit', 0.2) }),
  surprised: T({ 'x-mouth-open': 0.45, ...two('x-eyebrows-*-up', 1), ...two('x-eye-*-opened-up', 0.8) }), fierce: T({ 'x-mouth-open': 0.35, 'x-mouth-retraction': 0.5, 'x-mouth-upward-retraction': 0.5, ...two('x-eyebrows-*-down', 1), ...two('x-nose-*-elevation', 0.6) }), shouting: T({ 'x-mouth-open': 0.95, ...two('x-eyebrows-*-down', 0.8), ...two('x-nose-*-dilatation', 0.5) }), determined: T({ 'x-mouth-compression': 0.5, ...two('x-eyebrows-*-down', 0.55) }), sleeping: T(two('x-eye-*-closure', 1)),
};
export const ORIGINS = { african: T({ african: 1, asian: 0, caucasian: 0 }), asian: T({ african: 0, asian: 1, caucasian: 0 }), european: T({ african: 0, asian: 0, caucasian: 1 }) };
// Fine tuning by plain names: [the adjustment, -1 → its lower one].
export const TUNES = {
  'forehead height': 'forehead-scale-vert', 'forehead slope': 'forehead-trans', temples: 'forehead-temple', 'head width': 'head-scale-horiz', 'head depth': 'head-scale-depth', 'brow height': 'eyebrows-trans', 'brow angle': 'eyebrows-angle',
  'eye size': 'eye-scale', 'eye height': 'eye-trans', 'eye spacing': 'eye-apart', 'eye opening': 'eye-height2', 'outer eye corner': 'eye-corner2', 'eye bags': 'eye-bag', eyelid: 'eye-eyefold',
  'nose length': 'nose-scale-vert', 'nose width': 'nose-scale-horiz', 'nose depth': 'nose-scale-depth', 'nose bridge': 'nose-greek', 'nose hump': 'nose-hump', 'nose curve': 'nose-curve', 'nose tip': 'nose-point', 'nose tip width': 'nose-point-width', nostrils: 'nose-flaring', 'nose height': 'nose-trans',
  'mouth width': 'mouth-scale-horiz', 'mouth height': 'mouth-trans', 'upper lip': 'mouth-upperlip-volume', 'lower lip': 'mouth-lowerlip-volume', 'mouth corners': 'mouth-angles', "cupid's bow": 'mouth-cupidsbow', dimples: 'mouth-dimples', 'laugh lines': 'mouth-laugh-lines',
  'chin height': 'chin-height', 'chin width': 'chin-width', 'chin forward': 'chin-prominent', jaw: 'chin-bones', cheekbones: 'cheek-bones', cheeks: 'cheek-volume', 'ear size': 'ear-scale', 'ear flare': 'ear-wing', 'ear lobes': 'ear-lobe',
};

const PAIRS = [['decr', 'incr'], ['down', 'up'], ['in', 'out'], ['backward', 'forward'], ['compress', 'uncompress'], ['concave', 'convex']];
const FLAT = { 'eye-apart': ['eye-trans-in', 'eye-trans-out'], 'eyebrows-trans-y': ['eyebrows-trans-forward', 'eyebrows-trans-backward'], 'forehead-trans': ['forehead-trans-forward', 'forehead-trans-backward'], 'eye-trans': ['eye-trans-down', 'eye-trans-up'], 'eyebrows-trans': ['eyebrows-trans-down', 'eyebrows-trans-up'], 'nose-trans': ['nose-trans-down', 'nose-trans-up'], 'mouth-trans': ['mouth-trans-down', 'mouth-trans-up'], 'mouth-dimples': ['mouth-dimples-out', 'mouth-dimples-in'], 'mouth-laugh-lines': ['mouth-laugh-lines-out', 'mouth-laugh-lines-in'] };
function named(name, v) {
  if (data.targets.has(name)) return data.targets.get(name);
  const f = FLAT[name] || PAIRS.map(([a, b]) => [`${name}-${a}`, `${name}-${b}`]).find(([a, b]) => data.targets.has(a) || data.targets.has(b));
  return f && data.targets.get(f[v < 0 ? 0 : 1]);
}
export const knows = (name) => Boolean(named(name, 1) || named(name, -1));

// ---- A head ----------------------------------------------------------------------------------------------------------------

const YEARS = (y) => (y <= 25 ? { child: clamp((25 - y) / 15, 0, 1.15), young: 1 - clamp((25 - y) / 15, 0, 1.15), old: 0 } : { child: 0, young: 1 - clamp((y - 25) / 65, 0, 1), old: clamp((y - 25) / 65, 0, 1) });
const kept = new Map();
const remember = (key, make) => { let v = kept.get(key); if (v) kept.delete(key); else v = make(); kept.set(key, v); while (kept.size > 24) kept.delete(kept.keys().next().value); return v; };

// set: people/head's settings, whole → {P: its points, eyes, places} in shares of its height.
export function headOf(set) {
  if (!data) throw new Error("The faces' data isn't loaded yet.");
  return remember('h' + JSON.stringify(set), () => {
    const P = Float32Array.from(data.base), body = data.body;
    const add = (t, w) => { if (!t || !w) return; const k = w * t.scale, { ids, d } = t; if (ids) for (let i = 0; i < ids.length; i++) { const o = ids[i] * 3; P[o] += k * d[i * 3]; P[o + 1] += k * d[i * 3 + 1]; P[o + 2] += k * d[i * 3 + 2]; } else for (let i = 0; i < P.length; i++) P[i] += k * d[i]; };
    const w = set.weight, W = { min: max(0, -w), average: 1 - min(1, abs(w)), max: max(0, w) }, S = set.figure.s;
    for (const [sex, s] of [['female', S], ['male', 1 - S]]) for (const [age, a] of Object.entries(YEARS(set.years))) {
      for (const [o, v] of Object.entries(set.origin)) add(data.targets.get(`${o}-${sex}-${age}`), s * a * v);
      for (const [q, v] of Object.entries(W)) add(data.targets.get(`${sex}-${age}-${q}`), s * a * v);
    }
    // The features, stronger when it's to be seen from afar.
    const sum = {}, tip = { up: 0, back: 0, out: 0 }, bold = set.bold;
    for (const f of [set.face, set.eyes, set.nose, set.mouth, set.ears, set.jaw, set.cheeks]) for (const [k, v] of Object.entries(f)) if (k in tip) tip[k] += v; else sum[k] = (sum[k] || 0) + v * (1 + 0.35 * bold);
    for (const [k, v] of Object.entries(set.expression)) sum[k] = (sum[k] || 0) + v * (1 + 0.25 * bold);
    for (const [k, v] of Object.entries(set.tune || {})) if (TUNES[k]) sum[TUNES[k]] = (sum[TUNES[k]] || 0) + v;
    for (const [k, v] of Object.entries(sum)) add(named(k, v), abs(clamp(v, -1.4, 1.4)));
    // Theirs: x to its left, y up, z ahead. Ours: x to its left, -y ahead, z up; the chin at 0, the crown at 1.
    let top = -Infinity; for (let i = 0; i < body; i++) top = max(top, P[i * 3 + 1]);
    const low = P[data.at.chin * 3 + 1], k = 1 / (top - low), mid = P[data.at.neck * 3 + 2];
    for (let i = 0; i < P.length; i += 3) { const y = P[i + 1]; P[i] *= k; P[i + 1] = -(P[i + 2] - mid) * k; P[i + 2] = (y - low) * k; }
    if (bold) relief(P, bold);
    drawnIn(P);
    if (tip.up || tip.back || tip.out) drawnOut(P, tip);
    const at = (n) => { const i = data.at[n] * 3; return [P[i], P[i + 1], P[i + 2]]; };
    const eyes = ['left eye', 'right eye'].map((n) => { const c = at(n), f = at(n + ' front'); return { c, r: Math.hypot(f[0] - c[0], f[1] - c[1], f[2] - c[2]) }; });
    const corners = data.corners.map((v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]), shut = ['x-mouth-open', 'x-mouth-part-later', 'x-mouth-parling', 'x-mouth-upward-retraction'].every((n) => !(sum[n] > 0.02));
    return { P, eyes, corners, shut };
  });
}
// Where an earring goes: the middle of the lobe, near the ear's low end (side 1: the left one).
export function lobeOf(head, side) {
  const { P } = head, on = []; let low = Infinity;
  for (let v = 0; v < data.body; v++) if (data.ear[v] > 0.3 && P[v * 3] * side > 0) { on.push(v); low = min(low, P[v * 3 + 2]); }
  const near = on.filter((v) => P[v * 3 + 2] < low + 0.022), c = [0, 1, 2].map((q) => near.reduce((n, v) => n + P[v * 3 + q], 0) / near.length);
  return [near.reduce((n, v) => (P[v * 3] * side > n * side ? P[v * 3] : n), 0) - side * 0.006, c[1], c[2] + 0.004];
}
// Forms a little deeper than they are: away from a smoothed copy.
function relief(P, bold) {
  const n = data.body, { near } = data; let a = Float32Array.from(P.subarray(0, n * 3)), b = new Float32Array(n * 3);
  for (let t = 0; t < 14; t++) { for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) { let s = 0; for (const q of near[v]) s += a[q * 3 + c]; b[v * 3 + c] = s / near[v].length; } [a, b] = [b, a]; }
  for (let i = 0; i < n * 3; i++) P[i] += clamp((P[i] - a[i]) * 0.55 * bold * (1 - data.ear[(i / 3) | 0]) * (data.lining[(i / 3) | 0] ? 0 : 1), -0.03, 0.03);
}
// The mouth's lining drawn in toward its middle, more the deeper it is: clear of the cheeks and chin, so they stay solid.
function drawnIn(P) {
  const c = [0, 0, 0]; let n = 0;
  for (let v = 0; v < data.body; v++) if (data.lining[v] > 2) { for (let a = 0; a < 3; a++) c[a] += P[v * 3 + a]; n++; }
  if (n) for (let v = 0; v < data.body; v++) { const d = data.lining[v]; if (d > 1) { const k = 0.6 * min(1, (d - 1) / 3); for (let a = 0; a < 3; a++) P[v * 3 + a] += (c[a] / n - P[v * 3 + a]) * k; } }
}
// The ears' upper ends drawn out to a point.
function drawnOut(P, tip) {
  let lo = Infinity, hi = -Infinity;
  for (let v = 0; v < data.body; v++) if (data.ear[v] > 0.3) { lo = min(lo, P[v * 3 + 2]); hi = max(hi, P[v * 3 + 2]); }
  const mid = lerp(lo, hi, 0.35);
  // The ear's outer edge moves, its root stays with the head.
  let root = Infinity, edge = -Infinity;
  for (let v = 0; v < data.body; v++) if (data.ear[v] > 0.3) { const x = abs(P[v * 3]); root = min(root, x); edge = max(edge, x); }
  for (let v = 0; v < data.body; v++) {
    const e = data.ear[v]; if (e < 0.02) continue;
    const o = v * 3, u = clamp((P[o + 2] - mid) / (hi - mid), 0, 1), own = clamp((e - 0.02) / 0.3, 0, 1) * clamp((abs(P[o]) - root) / (0.45 * (edge - root)), 0, 1), k = own * u * u * (0.35 + 0.65 * u), s = P[o] < 0 ? -1 : 1;
    P[o] += s * tip.out * k; P[o + 1] += tip.back * k; P[o + 2] += tip.up * k;
  }
}

function surfaceOf(set, fine) {
  return remember((fine ? 'f' : 's') + JSON.stringify(set), () => {
    const { P, eyes, corners, shut } = headOf(set); let Q = subdivide(data.topo, P.subarray(0, data.body * 3)), F = data.topo.faces;
    if (fine) { data.finer ||= topology(F, Q.length / 3); Q = subdivide(data.finer, Q); F = data.finer.faces; }
    const head = solid(Q, triangles(F)), ring = set.irises ? 1 : 0;
    // Behind shut lips it's solid: the hollow there would only be a crease that prints badly.
    const fill = [];
    if (shut) { const N = 8; let last = null; for (let i = 0; i <= N; i++) { const u = i / N, x = lerp(corners[1][0], corners[0][0], u) * 0.96, z = lerp(corners[1][2], corners[0][2], u); let y = -1.2; for (let k = 0; k < 60; k++) { const d = head.f(x, y, z, Infinity); if (d < 0.001) break; y += max(0.001, d * 0.9); } const now = [x, y + 0.036, z, 0.026 - 0.008 * abs(2 * u - 1)]; if (last) fill.push([last, now]); last = now; } }
    // Open lips: the lower one's lining comes up behind it like a tongue; hollowed out, so there's a mouth to see into.
    const hole = shut ? null : (() => {
      const zm = (corners[0][2] + corners[1][2]) / 2, wide = abs(corners[0][0] - corners[1][0]) / 2, front = (z) => { let y = -1.2; for (let k = 0; k < 60; k++) { const d = head.f(0, y, z, Infinity); if (d < 0.001) break; y += max(0.001, d * 0.9); } return y; };
      const col = [...Array(61)].map((_, i) => { const z = zm - 0.16 + i * 0.005; return [z, front(z)]; });
      // The gap: where going up the front comes forward at once, to the upper lip. The lower lip: the front-most under it.
      let gap = -1, step = 0.012; for (let i = 14; i < 60; i++) { const s = col[i][1] - col[i + 1][1]; if (s > step) { step = s; gap = i; } }
      if (gap < 0) return null;
      let lip = gap; for (let i = gap - 1; i > 0 && col[gap][0] - col[i][0] < 0.19 && col[i][1] < col[lip][1] + 0.012; i--) if (col[i][1] < col[lip][1]) lip = i;
      const low = col[lip][0] + 0.008, high = col[gap][0] + 0.012, h = (high - low) / 2;
      return h < 0.008 ? null : { c: [0, col[lip][1] + 0.125, (low + high) / 2], r: [wide * 0.62, 0.105, h] };
    })();
    const filled = (x, y, z, d) => { for (const [a, b] of fill) { const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez), 0, 1); d = min(d, sqrt((px - t * ex) ** 2 + (py - t * ey) ** 2 + (pz - t * ez) ** 2) - lerp(a[3], b[3], t)); } return d; };
    // The eyeballs, their irises carved: a groove round each, and the pupil sunk.
    const f = (x, y, z, need) => {
      let d = head.f(x, y, z, need); if (fill.length) d = filled(x, y, z, d);
      if (hole) { const { c, r } = hole, X = (x - c[0]) / r[0], Y = (y - c[1]) / r[1], Z = (z - c[2]) / r[2], l = sqrt(X * X + Y * Y + Z * Z), g = sqrt((X / r[0]) ** 2 + (Y / r[1]) ** 2 + (Z / r[2]) ** 2); d = max(d, l < 1e-4 ? r[2] : (l * (1 - l)) / g); }
      for (const { c, r } of eyes) {
        const X = x - c[0], Y = y - c[1], Z = z - c[2], l = sqrt(X * X + Y * Y + Z * Z);
        if (l - r >= d) continue;
        let R = r;
        if (ring && Y < 0 && l > 0.5 * r) { const a = sqrt(X * X + Z * Z) / l, g = 1 - min(1, abs(a - 0.44) / 0.09), p = 1 - clamp((a - 0.13) / 0.1, 0, 1); R -= r * (0.045 * g * g * (3 - 2 * g) + 0.1 * p * p * (3 - 2 * p)); }
        d = min(d, (l - R) * 0.9);
      }
      return d;
    };
    return { f, box: head.box };
  });
}
// For sculpt.js: the shape's distance and box, `size` millimetres from chin to crown.
// On a body (down: across, for each 1 down) the neck doesn't end in a cut: below a slanted plane, just over this head's
// lower edge all round, it goes on as it is there, bending the body's way and ever faster thinner, until it's in the
// body's own.
const EDGE = [4225, 4268], TAPER = 2.4, STEEP = 0.75; // (the edge's points in the data)
function cutOf({ P }) {
  const E = []; for (let v = EDGE[0]; v <= EDGE[1]; v++) E.push([P[v * 3 + 1], P[v * 3 + 2]]);
  const my = E.reduce((n, e) => n + e[0], 0) / E.length, mz = E.reduce((n, e) => n + e[1], 0) / E.length, slope = clamp(E.reduce((n, [y, z]) => n + (y - my) * (z - mz), 0) / E.reduce((n, [y]) => n + (y - my) ** 2, 0), 0, 0.6);
  return { slope, z: max(...E.map(([y, z]) => z - slope * y)) + 0.012 };
}
function goesDown({ f, box }, cut, [dx, dy]) {
  const end = -0.62, reach = max(abs(dx), abs(dy)) * 0.5;
  const g = (x, y, z, need = Infinity) => {
    const s = cut.z + cut.slope * y - z;
    if (s <= 0) return f(x, y, z, need);
    const over = (s * s) / (s + 0.1), X = x - dx * over, Y = y - dy * over, thin = s < STEEP / (2 * TAPER) ? TAPER * s * s : STEEP * s - (STEEP * STEEP) / (4 * TAPER);
    return max((f(X, Y, cut.z + cut.slope * Y, need) + thin) * 0.78, end - z);
  };
  return { f: g, box: [[box[0][0] - reach, box[0][1] - reach, end], [box[1][0] + reach, box[1][1] + reach, box[1][2]]] };
}
export function faceShape({ set, size: s, down }) {
  const own = surfaceOf(set, s >= 26), { f, box } = down ? goesDown(own, cutOf(headOf(set)), down) : own;
  return [(x, y, z, need = Infinity) => s * f(x / s, y / s, z / s, need / s), box.map((b) => b.map((v) => v * s))];
}
// Where the face is at (x, z), looking at it from the front; null where there's none.
export const headDistance = (set) => surfaceOf(set, false).f;
export function faceAt(set, x, z, off = 0) {
  const { f } = surfaceOf(set, false); let y = -1.2;
  for (let i = 0; i < 60; i++) { const d = f(x, y, z, Infinity) - off; if (d < 0.0006) return y; y += max(0.0006, d * 0.95); if (y > 0.9) return null; }
  return y;
}
