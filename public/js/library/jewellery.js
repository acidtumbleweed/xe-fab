// Jewellery: on a dressed body (neck, chest, arms, hands, belt) and on a head's ears. It lies on whatever is worn under
// it; a necklace hangs there by its own weight (onto.js), in any pose. Never thinner than can be made.

import { apply, mul, invert } from '../places.js';
import { clothesShapes, bodyShapes, handShapes, skeleton } from './body.js';
import { headOf, lobeOf } from './face.js';
import { skinOf } from './onto.js';

const { PI, sin, cos, max, min } = Math, TURN = 2 * PI, lerp = (a, b, t) => a + (b - a) * t;
const FLIP = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const JEWELLERY = ['amulet', 'beads', 'long beads', 'chain', 'torc', 'choker', 'brooch', 'armbands', 'bangles', 'rings', 'key ring'];
export const PENDANTS = Object.fromEntries(['disc', 'gem', 'drop', 'star', 'moon', 'sun', 'leaf', 'heart', 'tooth', 'key'].map((n) => [n, 1]));
export const EARRINGS = Object.fromEntries(['studs', 'hoops', 'drops', 'long drops'].map((n) => [n, 1]));

// Something flat, about 1 either way, its face toward -y, hung by its top (z = 0.95); w: how thick.
function pendant(kind, w) {
  const plate = (name, outline, more = {}) => ({ name, shape: 'extrude', outline, h: w, turn: [90, 0, 0], round: w * 0.25, ...more });
  const ring = { name: 'Loop', shape: 'torus', R: 0.17, r: max(0.07, w * 0.22), at: [0, 0, 0.98], turn: [90, 0, 90], blend: 0.05 };
  const round = (n, r, from = 0) => [...Array(n)].map((_, i) => { const a = from + (TURN * i) / n; return [cos(a) * (typeof r === 'function' ? r(i) : r), sin(a) * (typeof r === 'function' ? r(i) : r)]; });
  const stone = (s, z = 0) => ({ name: 'Stone', shape: 'ellipsoid', size: [s, w * 0.5 + s * 0.35, s], at: [0, -w * 0.2, z] });
  const made = {
    disc: [{ name: 'Disc', shape: 'cylinder', r: 0.8, h: w, turn: [90, 0, 0], round: w * 0.2 }, { name: 'Rim', shape: 'torus', R: 0.72, r: max(0.1, w * 0.3), at: [0, -w * 0.4, 0], turn: [90, 0, 0] }, stone(0.3)],
    gem: [{ name: 'Setting', shape: 'ellipsoid', size: [0.72, w * 0.7, 0.86] }, { name: 'Setting rim', shape: 'group', shapes: [{ name: 'Stone', shape: 'ellipsoid', size: [0.52, w * 0.6 + 0.24, 0.66], at: [0, -w * 0.35, 0] }] }],
    drop: [{ name: 'Drop', shape: 'loft', sections: [[-0.85, 0.12], [-0.6, 0.48], [-0.25, 0.6], [0.2, 0.4], [0.75, 0.1]].map(([z, r]) => ({ at: [0, 0, z], size: [r, max(w * 0.6, r * 0.75)] })) }],
    star: [plate('Star', round(10, (i) => (i % 2 ? 0.4 : 0.95), PI / 2)), stone(0.22)],
    moon: [{ name: 'Moon', shape: 'group', shapes: [{ name: 'Moon', shape: 'cylinder', r: 0.85, h: w, turn: [90, 0, 0] }, { name: 'Bite', shape: 'cylinder', r: 0.68, h: w * 3, turn: [90, 0, 0], at: [0.42, 0, 0.12], op: 'cut' }] }, { name: 'Bar', shape: 'capsule', from: [0, 0, 0.72], to: [0, 0, 0.98], r: max(0.1, w * 0.3), blend: 0.06 }],
    sun: [plate('Sun', round(24, (i) => (i % 3 === 0 ? 0.98 : 0.6), PI / 2)), { name: 'Face', shape: 'ellipsoid', size: [0.45, w * 0.95, 0.45], at: [0, -w * 0.1, 0] }],
    leaf: [plate('Leaf', [[0, 0.9], [0.32, 0.55], [0.5, 0.1], [0.4, -0.4], [0, -0.95], [-0.4, -0.4], [-0.5, 0.1], [-0.32, 0.55]]), { name: 'Rib', shape: 'capsule', from: [0, -w * 0.45, 0.8], to: [0, -w * 0.45, -0.75], r: max(0.07, w * 0.22) }],
    heart: [plate('Heart', [...Array(28)].map((_, i) => { const a = (TURN * i) / 28; return [0.052 * 16 * sin(a) ** 3, 0.052 * (13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a)) + 0.05]; }))],
    tooth: [{ name: 'Tooth', shape: 'strands', ease: 0.02, paths: [[[0, 0, 0.8, 0.3], [0.02, 0, 0.4, 0.32], [0.1, 0, -0.1, 0.25], [0.26, 0, -0.55, 0.15], [0.46, 0, -0.9, 0.07]]] }, { name: 'Cap', shape: 'cylinder', r: 0.38, h: 0.3, at: [0, 0, 0.75], round: 0.08 }],
    key: [{ name: 'Bow', shape: 'torus', R: 0.34, r: max(0.13, w * 0.4), at: [0, 0, 0.5], turn: [90, 0, 0] }, { name: 'Stem', shape: 'capsule', from: [0, 0, 0.2], to: [0, 0, -0.95], r: max(0.12, w * 0.36) }, { name: 'Bit', shape: 'box', size: [0.42, w * 0.7, 0.2], at: [0.22, 0, -0.85] }, { name: 'Bit', shape: 'box', size: [0.34, w * 0.7, 0.16], at: [0.18, 0, -0.52] }],
  }[kind];
  return [...made, ring];
}
// A pendant hung from p: its face along `out`, its top toward `up`.
function hung(kind, p, out, up, s, least, name = 'Pendant') {
  const y = unit(out.map((v) => -v)), z0 = unit(up), dot = z0.reduce((n, v, i) => n + v * y[i], 0), z = unit(z0.map((v, i) => v - y[i] * dot)), x = cross(y, z), w = max(0.24, least / s);
  const m = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0], at = p.map((v, i) => v - z[i] * s * 0.98 + out[i] * s * (w * 0.5 - 0.02));
  at.forEach((v, i) => { m[i * 4 + 3] = v; });
  return { name, shape: 'group', m, scale: 1, shapes: pendant(kind, w).map((n) => sized(n, s)) };
}
// A shape made about 1 big, at a size.
function sized(n, s) {
  const o = { ...n };
  for (const k of ['r', 'r1', 'r2', 'R', 'h', 'round', 'blend', 'ease']) if (o[k]) o[k] *= s;
  for (const k of ['at', 'from', 'to']) if (o[k]) o[k] = o[k].map((v) => v * s);
  if (o.size) o.size = o.size.map((v) => v * s);
  if (o.outline) o.outline = o.outline.map((p) => p.map((v) => v * s));
  if (o.paths) o.paths = o.paths.map((q) => q.map((p) => p.map((v) => v * s)));
  if (o.sections) o.sections = o.sections.map((q) => ({ at: q.at.map((v) => v * s), size: q.size.map((v) => v * s) }));
  if (o.shapes) o.shapes = o.shapes.map((q) => sized(q, s));
  return o;
}

export function jewelleryShapes(set, wear, worn, { kind = 'gem', big = 1 } = {}) {
  const sk = skeleton(set), { D } = sk, k = (v) => v * D.B, has = (n) => wear.includes(n), out = [], least = D.H < 70 ? 0.62 : 0.8;
  const thin = max(least * 0.42, k(0.0055)); // half as thick as a cord may be: it lies on something all the way
  let skin = null; const on = () => (skin ||= skinOf([...bodyShapes({ ...set, hands: false, feet: false }).shapes, ...(worn.length ? clothesShapes(set, worn, null, null, { texture: 0 }) : [])], k(0.012)));
  let bare = null; const neck = () => (bare ||= skinOf(bodyShapes({ ...set, hands: false, feet: false }).shapes, k(0.012)));
  const flip = (m, side) => (side < 0 ? mul(m, FLIP) : m);
  // A cord round the neck: laid close round it, `long` times a neck's reach, and let go.
  const cord = (long, r, n = 64) => {
    const R = D.hh * 0.42 * long, points = [...Array(n)].map((_, i) => { const a = (TURN * i) / n - PI / 2, front = sin(a) < 0 ? 1 : 0; return apply(sk.base, cos(a) * D.hh * 0.42 * lerp(1, long, 0.35), front ? sin(a) * R : sin(a) * D.hh * 0.42, D.hh * (0.12 + 0.12 * sin(a))); });
    return on().hang(points, r);
  };
  const low = (P) => P.reduce((b, p, i) => (p[2] < P[b][2] ? i : b), 0);
  const string = (P, r, name, more = {}) => ({ name, shape: 'strands', ease: r * 0.3, paths: [[...P, P[0], P[1]].map((p) => [...p, r])], ...more });
  // Beads: a cord whose thickness swells and shrinks, each bead round.
  const beads = (P, r, name, step = 2.15, grade = 0) => {
    let L = 0; const len = [0]; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; L += Math.hypot(...q.map((v, j) => v - p[j])); len.push(L); });
    const at = (u) => { let i = 0; while (i < P.length - 1 && len[i + 1] < u) i++; const t = (u - len[i]) / (len[i + 1] - len[i] || 1), a = P[i], b = P[(i + 1) % P.length]; return a.map((v, j) => lerp(v, b[j], t)); };
    const count = max(8, Math.round(L / (r * step))), i0 = low(P), start = len[i0], shapes = [];
    for (let i = 0; i < count; i++) { const u = (start + (L * i) / count) % L, away = min(i, count - i) / (count / 2); shapes.push({ name: 'Bead', shape: 'sphere', r: r * lerp(1 + grade, 1 - grade * 0.4, away), at: at(u) }); }
    return { name, shape: 'group', shapes: [{ ...string(P, r * 0.5, 'Thread') }, ...shapes] };
  };
  if (has('amulet')) { const P = cord(2.1, thin), i = low(P), p = P[i], o = on().out(p), s = max(least * 1.5, k(0.021)) * big; out.push(string(P, thin, 'Cord'), hung(kind, p, o, [0, 0, 1], s, least)); }
  if (has('chain')) {
    // A heavy one, over the shoulders: links, with a plate in front.
    const r = max(least * 0.6, k(0.0085)), P = cord(2.35, r * 0.8, 72), i = low(P); out.push(beads(P, r, 'Chain', 2.5), hung(kind, P[i], on().out(P[i]), [0, 0, 1], max(least * 2, k(0.03)) * big, least, 'Badge'));
  }
  if (has('beads')) { const r = max(least * 0.52, k(0.0095)); out.push(beads(cord(1.45, r * 0.75), r, 'Beads', 2.05, 0.3)); }
  if (has('long beads')) { const r = max(least * 0.5, k(0.0075)); out.push(beads(cord(2.9, r * 0.75, 90), r, 'Long beads', 2.1)); }
  if (has('torc') || has('choker')) {
    // Round the neck itself: a stiff ring open in front, lying on the shoulders; or a band close on the skin.
    const torc = has('torc'), r = max(least * 0.55, torc ? k(0.0105) : k(0.006)), n = 41, m = sk.base, gap = torc ? 0.26 : 0, w = (i) => -PI / 2 + gap + ((TURN - 2 * gap) * i) / (n - 1);
    const ringAt = (R, z, lean) => [...Array(n)].map((_, i) => apply(m, cos(w(i)) * R, sin(w(i)) * R * 1.02 - D.hh * 0.03, z + lean * sin(w(i)))); let P;
    if (torc) { let z = -D.hh * 0.05; do { P = ringAt(D.hh * 0.41, z, D.hh * 0.11); z += D.hh * 0.015; } while (z < D.hh * 0.4 && P.filter((p) => on().d(p) < r * 0.35).length > n * 0.12); }
    // (in the neck's own frame, high enough that the shoulders aren't in the way)
    else P = [...Array(n)].map((_, i) => { const z = D.hh * (-0.045 + 0.035 * sin(w(i))), c = apply(sk.neck, 0, 0, z), p = apply(sk.neck, cos(w(i)) * D.hh * 0.42, sin(w(i)) * D.hh * 0.42, z); return neck().reach(p, c.map((v, j) => v - p[j]), r * 0.45, D.hh * 0.42) || p.map((v, j) => lerp(c[j], v, 0.48)); });
    if (torc) out.push({ name: 'Torc', shape: 'strands', ease: r * 0.2, paths: [[...Array(3 * n - 2)].map((_, i) => { const a = Math.floor(i / 3), u = (i % 3) / 3, p = P[a], q = P[min(n - 1, a + 1)]; return [...p.map((v, j) => lerp(v, q[j], u)), r * (1 + 0.13 * sin(i * 1.9))]; })] }, ...[P[0], P[n - 1]].map((p) => ({ name: 'Torc end', shape: 'sphere', r: r * 1.7, at: p })));
    else out.push({ name: 'Choker', shape: 'strands', ease: r * 0.4, paths: [-0.8, 0, 0.8].map((q) => P.map((p) => [p[0], p[1], p[2] + q * r, r])) }, { name: 'Choker stone', shape: 'ellipsoid', size: [r * 1.9, r * 1.5, r * 2.2], at: P[0].map((v, j) => v + neck().out(P[0])[j] * r * 0.8) });
  }
  if (has('brooch')) {
    // On the left of the chest, on the cloth.
    const far = apply(sk.chest, D.shoulder * 0.55, -D.B * 0.4, D.chest * 0.8), way = apply(sk.chest, D.shoulder * 0.55, 0, D.chest * 0.8).map((v, i) => v - far[i]), p = on().reach(far, way, 0, D.B);
    if (p) { const o = on().out(p), s = max(least * 1.3, k(0.018)) * big, up = [sk.chest[2], sk.chest[6], sk.chest[10]], y = unit(o.map((v) => -v)), d = up.reduce((n, v, i) => n + v * y[i], 0), z = unit(up.map((v, i) => v - y[i] * d)), x = cross(y, z), w = max(0.3, least / s);
      out.push({ name: 'Brooch', shape: 'group', m: [x[0], y[0], z[0], p[0], x[1], y[1], z[1], p[1], x[2], y[2], z[2], p[2]], shapes: [{ name: 'Back', shape: 'ellipsoid', size: [1, w * 1.1, 0.8] }, { name: 'Rim', shape: 'strands', ease: 0.05, paths: [[...Array(26)].map((_, i) => [cos((i / 24) * TURN) * 0.9, -w * 0.35, sin((i / 24) * TURN) * 0.7, 0.17 + 0.05 * (i % 2)])] }, { name: 'Stone', shape: 'ellipsoid', size: [0.5, w * 0.9 + 0.22, 0.38], at: [0, -w * 0.35, 0] }].map((n) => sized(n, s)) }); }
  }
  const sleeves = worn.some((n) => ['robe', 'tunic', 'shirt', 'jacket', 'long coat'].includes(n)), t = max(D.H < 70 ? 0.34 : 0.5, D.H * 0.0062);
  // Round a limb at a height, on what's there; where the limb lies against the body, as far out as elsewhere.
  const ring = (name, m, z, r, tilt = 0) => {
    const n = 25, way = [...Array(n)].map((_, i) => { const a = (TURN * i) / n, zz = z + tilt * r * sin(a), c = apply(m, 0, 0, zz); return [c, apply(m, cos(a), sin(a), zz).map((v, j) => v - c[j])]; });
    const far = way.map(([c, w]) => { for (const f of [0.075, 0.055, 0.042]) { const from = c.map((v, j) => v + w[j] * k(f)); if (on().d(from) < r) continue; const p = on().reach(from, w.map((v) => -v), r * 0.4, k(f)); if (p) return Math.hypot(...p.map((v, j) => v - c[j])); } return null; });
    const usual = far.filter((v) => v !== null).sort((a, b) => a - b), mid = usual[usual.length >> 1] ?? k(0.03), d = far.map((v) => (v === null || v > mid * 1.3 ? mid : v));
    return string(way.map(([c, w], i) => { const q = (d[(i + n - 1) % n] + 2 * d[i] + d[(i + 1) % n]) / 4; return c.map((v, j) => v + w[j] * q); }), r, name);
  };
  if (has('armbands')) for (const a of sk.arms) { const m = flip(a.upper, a.side), z = -D.arm * (sleeves ? 0.6 : 0.62), r = max(least * 0.5, k(0.006)); out.push(...[-1, 0, 1].map((q) => ring('Armband', m, z + q * r * 1.5, q ? r * 0.85 : r))); }
  if (has('bangles')) for (const a of sk.arms) { const m = flip(a.fore, a.side), r = max(least * 0.5, k(0.0055)), z0 = -D.fore * (sleeves ? 1 : 0.92); for (let i = 0; i < 3; i++) out.push(ring('Bangle', m, z0 + i * r * 1.9, r, (i - 1) * 0.35)); }
  if (has('rings')) for (const a of sk.arms) {
    const hand = handShapes(D.hand, set[a.side > 0 ? 'left_hand' : 'right_hand'] || 'relaxed', { holds: set.grip_holds, ajar: set.grip_ajar, thin: D.thin }), M = flip(a.hand, a.side);
    for (const i of a.side > 0 ? [3] : [2, 4]) { const f = hand.shapes.find((n) => n.name === `Finger ${i}.1`); if (!f) continue; const w = unit(f.to.map((v, j) => v - f.from[j])), x = unit(cross(w, [0, 1, 0.01])), y = cross(w, x), c = f.from.map((v, j) => lerp(v, f.to[j], 0.52)), r = max(0.2, f.r * 0.32); out.push({ name: 'Ring', shape: 'group', m: mul(M, [x[0], y[0], w[0], c[0], x[1], y[1], w[1], c[1], x[2], y[2], w[2], c[2]]), shapes: [{ name: 'Ring', shape: 'torus', R: f.r + r * 0.35, r }] }); const back = unit(cross(w, cross([1, 0, 0], w))); out.push({ name: 'Ring stone', shape: 'group', m: M, shapes: [{ name: 'Stone', shape: 'sphere', r: r * 1.6, at: c.map((v, j) => v + back[j] * (f.r + r * 0.9)) }] }); }
  }
  if (has('key ring')) {
    // On the belt's right, its keys hanging down.
    const a = -PI / 2 - 0.85, z = D.waist * 0.5, c = apply(sk.pelvis, 0, 0, z), way = apply(sk.pelvis, cos(a), sin(a), z).map((v, i) => v - c[i]), hit = on().reach(c.map((v, i) => v + way[i] * D.B * 0.4), way.map((v) => -v), 0, D.B * 0.4);
    if (hit) { const R = max(least * 1.6, k(0.017)), r = max(least * 0.5, k(0.0042)), y = unit([-way[0], -way[1], 0]), x = cross(y, [0, 0, 1]), drop = k(0.05), centre = hit.map((v, i) => v + way[i] * r - (i === 2 ? R : 0)), m = [x[0], y[0], 0, centre[0], x[1], y[1], 0, centre[1], x[2], y[2], 1, centre[2]];
      out.push({ name: 'Key ring', shape: 'group', m, shapes: [{ name: 'Key ring', shape: 'torus', R, r, turn: [90, 0, 0] }, { name: 'Hook', shape: 'capsule', from: [0, r, R + k(0.012)], to: [0, 0, R], r: r * 1.3 }] });
      for (const [i, q] of [-0.9, 0, 0.9].entries()) { const s = drop * (0.52 - 0.05 * i) * big, top = apply(m, sin(q) * R, 0, -cos(q) * R), lie = on().reach(top.map((v, j) => v - (j === 2 ? s * 1.5 : 0) + way[j] * D.B * 0.3), way.map((v) => -v), 0, D.B * 0.5), foot = lie || top; // each lies against what's behind it
        const up = [x[0] * -q * 0.35, x[1] * -q * 0.35, 1].map((v, j) => (j < 2 ? v + (lie ? (top[j] - foot[j] - way[j] * least * 0.5) / (s * 1.5) : 0) : v)); out.push(hung('key', top.map((v, j) => v + (j === 2 ? s * 0.12 : 0)), unit([way[0], way[1], 0]), up, s, least, 'Key')); } }
  }
  return out;
}

// On the ears of a head of `s` mm: where each ear is lowest.
export function earringShapes(set, s, style, { side = 'both', kind = 'gem', big = 1 } = {}) {
  const head = headOf(set), out = [], least = s < 9 ? 0.62 : 0.8;
  for (const q of side === 'left' ? [1] : side === 'right' ? [-1] : [1, -1]) {
    const lobe = lobeOf(head, q), p = lobe.map((v) => v * s), w = max(least * 0.36, s * 0.011), hold = [p[0], p[1], p[2] + s * 0.016];
    if (style === 'studs') out.push({ name: 'Stud', shape: 'sphere', r: max(least * 0.55, s * 0.024) * big, at: [hold[0] + q * s * 0.014, hold[1] - s * 0.006, hold[2] + s * 0.004] });
    else if (style === 'hoops') { const R = max(least * 1.2, s * 0.062) * big; out.push({ name: 'Hoop', shape: 'torus', R, r: w, at: [hold[0], hold[1], hold[2] - R], turn: [90, 0, 90] }); }
    else { const long = style === 'long drops' ? 0.13 : 0.03, end = [hold[0] + q * s * 0.01, hold[1], hold[2] - s * long]; out.push({ name: 'Wire', shape: 'capsule', from: hold, to: end, r: w }, ...(long > 0.1 ? [0.35, 0.7].map((u) => ({ name: 'Bead', shape: 'sphere', r: max(least * 0.5, s * 0.02), at: hold.map((v, i) => lerp(v, end[i], u)) })) : []), hung(kind, end, [q, 0, 0], [0, 0, 1], max(least * 1.1, s * 0.055) * big, least)); }
  }
  return out;
}
