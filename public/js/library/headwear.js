// Hats, hoods, helmets and what else is worn on a head, fitted to that head. Drawn in shares of the head's height (chin
// 0, crown 1, facing -y), then sized. `room`: the hair there's room for under it.

import { faceAt, headOf } from './face.js';

const { PI, cos, sin, max } = Math, TURN = 2 * PI, lerp = (a, b, t) => a + (b - a) * t;
// The skull's outline at a height: [half width, front, back] from y = MID, a little outside the skin.
const MID = -0.085, OUT = [[0.35, 0.33, 0.42, 0.38], [0.5, 0.36, 0.42, 0.435], [0.65, 0.35, 0.425, 0.44], [0.8, 0.31, 0.39, 0.39], [0.9, 0.245, 0.31, 0.305], [0.97, 0.15, 0.19, 0.19], [1.01, 0.05, 0.07, 0.07]];
const girth = (z) => { let i = 0; while (i < OUT.length - 2 && z > OUT[i + 1][0]) i++; const a = OUT[i], b = OUT[i + 1], t = max(0, Math.min(1, (z - a[0]) / (b[0] - a[0]))); return [1, 2, 3].map((q) => lerp(a[q], b[q], t)); };

// The crowns of the pointed and the wide hat: [over the brim, back, how much of the brim's opening, to its left].
const CROWNS = { 'wizard hat': [[-0.02, 0.005, 1, 0], [0.1, 0, 0.98, 0], [0.35, 0.02, 0.8, 0.01], [0.6, 0.06, 0.56, 0.03], [0.82, 0.13, 0.37, 0.05], [1.0, 0.24, 0.24, 0.07], [1.12, 0.38, 0.13, 0.08], [1.17, 0.5, 0.05, 0.08]], 'wide hat': [[-0.02, 0, 1, 0], [0.12, 0, 0.98, 0], [0.27, 0, 0.9, 0], [0.36, 0, 0.72, 0], [0.39, 0, 0.4, 0]],
  'top hat': [[-0.02, 0, 1, 0], [0.12, 0, 0.97, 0], [0.4, 0, 0.96, 0], [0.6, 0, 1, 0], [0.66, 0, 1.03, 0], [0.68, 0, 1, 0]], bowler: [[-0.02, 0, 1, 0], [0.14, 0, 1, 0], [0.28, 0, 0.93, 0], [0.38, 0, 0.75, 0], [0.43, 0, 0.45, 0], [0.445, 0, 0.12, 0]] };
// As tall as the head under it needs, however low its eyes are set.
const crownOf = (style, z0, room) => { const c = CROWNS[style], tall = max(1, (1.06 + room - z0) / c[c.length - 1][0]); return c.map(([z, ...q]) => [z > 0 ? z * tall : z, ...q]); };
export const HEADWEAR = Object.fromEntries(['hood', 'wizard hat', 'wide hat', 'top hat', 'bowler', 'beret', 'feathered cap', 'knit cap', 'headscarf', 'headband', 'circlet', 'tiara', 'crown', 'laurel', 'flower crown', 'open helmet', 'nose helmet', 'full helmet', 'horned helmet', 'glasses', 'goggles', 'eye patch'].map((n) => [n, 1]));

// What a hat covers, for the hair under it: from `rim` up (tilted like the hat), and how far off the head there is room.
// null: open on top, or nothing there.
export function coverOf(set, style, room) {
  const ez = headOf(set).eyes[0].c[2], from = { 'wizard hat': [ez + 0.19, -7], 'wide hat': [ez + 0.19, -4], 'top hat': [ez + 0.19, -3], bowler: [ez + 0.19, -3], beret: [ez + 0.2, -6], 'feathered cap': [ez + 0.11, -3], 'knit cap': [ez + 0.12, 0], headscarf: [ez + 0.13, 0], 'open helmet': [ez + 0.1, 0], 'nose helmet': [ez + 0.1, 0], 'horned helmet': [ez + 0.1, 0], 'full helmet': [0, 0], hood: [-0.2, 0] }[style];
  if (!from) return null;
  const t = (from[1] * PI) / 180;
  if (style === 'full helmet') room = Math.min(room, 0.035);
  const z0 = ez + 0.21, g = girth(z0), crown = CROWNS[style] && crownOf(style, z0, room), top = crown ? z0 + crown[crown.length - 1][0] - 0.02 : 1 + room;
  // How much of the opening a crown leaves at a height.
  const left = (z) => { let i = 0; while (i < crown.length - 2 && z - z0 > crown[i + 1][0]) i++; const a = crown[i], b = crown[i + 1]; return lerp(a[2], b[2], max(0, Math.min(1, (z - z0 - a[0]) / (b[0] - a[0])))); };
  const height = (p) => cos(t) * p[2] - sin(t) * p[1] + (t ? 0.02 : 0);
  return {
    rim: from[0], room, under: (p) => height(p) > from[0] - 0.05,
    // Drawn in level with the hat's own inside (a head can be bigger there than the outline hats are made on).
    inside: (p0, r) => { const over = height(p0) + r + 0.006 - top, p = over > 0 ? [p0[0], p0[1], p0[2] - over] : p0, z = height(p), e = girth(Math.min(1, max(0.35, z))), k = crown ? left(z) : 1, [a, f, b] = e.map((v, i) => Math.min(v + room, crown ? (g[i] + room + 0.03) * k - 0.02 : 9) - r - 0.006), shift = t ? sin(t) * (p[2] + 0.02) : 0, y = cos(t) * p[1] + shift - MID, q = Math.hypot(p[0] / max(0.02, a), y / max(0.02, y < 0 ? f : b)); return q > 1 ? [p[0] / q, (MID + y / q - shift) / cos(t), p[2]] : p; }, // (in the hat's own lean)
  };
}

export function headwearShapes(set, style, s, { room = 0.05, seed = 1, folds = 1 } = {}) {
  const v = (n) => Math.round(n * s * 1000) / 1000, V = (p) => p.map(v), least = Math.max(0.3, s * 0.012), th = Math.max(0.035, 0.75 / s), out = [];
  const { eyes } = headOf(set), ez = eyes[0].c[2], wave = (i, k = 1) => Math.sin(i * 12.9898 * k + seed * 4.1);
  const ring = (z, more = 0, y = 0) => { const [a, f, b] = girth(Math.min(1, z)); return { at: V([0, MID + y, z]), size: V([a + room + more, f + room + more, b + room + more]) }; };
  const loft = (name, sections, o = {}) => ({ name, shape: 'loft', sections, ...o });
  // A shell over the skull from z0 up.
  const dome = (name, z0, more, o = {}) => loft(name, [...[z0, 0.65, 0.8, 0.9].filter((z, i) => !i || z > z0 + 0.04).map((z) => ring(z, more)), { at: V([0, MID, 0.985 + more + room * 0.6]), size: V([0.17 + more, 0.21 + more, 0.21 + more]) }, { at: V([0, MID, 1.03 + more + room]), size: V([0.05, 0.06, 0.06]) }], o);
  const band = (name, z, h, more, o = {}) => loft(name, [ring(z - h / 2, more), ring(z + h / 2, more)], { round: v(Math.min(h * 0.3, 0.02)), ...o });
  const around = (z, more, a) => { const [w, f, b] = girth(z); return [cos(a) * (w + room + more), MID + sin(a) * ((sin(a) < 0 ? f : b) + room + more), z]; };
  const brow = (z, more, a) => around(z, more - room * 0.8 * max(0, -sin(a)) ** 2, a); // (over hair at the sides, on the skin in front)
  const cloth = (paths, r, depth) => (folds ? [{ kind: 'folds', paths: paths.map((p) => p.map(([x, y, z, q]) => V([x, y, z, q]))), ease: v(r * 0.5), r: v(r), depth: v(depth) * folds }] : []);
  const hem = (z, w = 0.045, d = 0.012) => ({ kind: 'band', m: [1, 0, 0, 0, 0, 1, 0, v(MID), 0, 0, 1, 0], z: v(z), width: v(w), depth: v(d), stitch: s < 14 ? 0 : v(0.045) });

  if (style === 'hood') {
    const r = room + 0.045, sec = [[-0.24, 0.36, 0.34, 0.42, 0.06], [-0.08, 0.36, 0.36, 0.42, 0.03], [0.2, 0.37, 0.42, 0.42, 0], [0.5, 0.39, 0.44, 0.45, 0], [0.75, 0.355, 0.42, 0.44, 0], [0.93, 0.25, 0.32, 0.36, 0.01], [1.03, 0.13, 0.18, 0.25, 0.04], [1.075, 0.04, 0.05, 0.1, 0.1]];
    const paths = [...[...Array(6)].map((_, i) => { const z = 0.16 - i * 0.065; return [...Array(11)].map((_, j) => { const u = j / 10, a = lerp(-0.45, PI + 0.45, u); return [cos(a) * 0.4, MID + sin(a) * 0.42, z + 0.07 * wave(i) * cos(a) + 0.08 * sin(PI * u), 0.034 * (0.4 + 0.6 * sin(PI * u))]; }); }),
      ...[1, -1].flatMap((q) => [0, 1, 2].map((i) => [0, 0.33, 0.66, 1].map((u) => [q * lerp(0.36, 0.2, u), MID + lerp(-0.25, 0.3 + 0.08 * i, u), lerp(0.86 - 0.18 * i, 0.78 - 0.26 * i, u), 0.036 * lerp(1, 0.3, u)])))];
    const open = { name: 'Face opening', shape: 'ellipsoid', size: V([0.285 + room * 0.5, 0.62, 0.5]), at: V([0, -0.72, 0.47]), op: 'cut', blend: v(0.03) };
    const brim = [...Array(25)].map((_, i) => { const a = lerp(-0.25 * PI, 1.25 * PI, i / 24); return [cos(a) * (0.315 + room), -0.47, 0.47 + sin(a) * (0.47 + room * 0.6)]; });
    out.push({ name: 'Hood', shape: 'group', relief: cloth(paths, 0.036, 0.022), shapes: [loft('Hood', sec.map(([z, a, f, b, y]) => ({ at: V([0, MID + y, z]), size: V([a + r - 0.02, f + r - 0.03, b + r]) })), { round: v(0.02) }), open] });
    out.push({ name: 'Hood edge', shape: 'stroke', r: v(0.026), points: brim.map((p) => V([p[0], -0.44 + 0.13 * Math.abs(p[2] - 0.5), p[2]])), blend: v(0.03) });
  } else if (CROWNS[style]) {
    const wiz = style === 'wizard hat', z0 = ez + 0.21, B = { 'wizard hat': 0.78, 'top hat': 0.6, bowler: 0.59 }[style] || 0.86;
    const tip = crownOf(style, z0, room).map(([z, ...q]) => [z0 + z, ...q]), g = girth(z0);
    const creases = wiz ? [0, 1, 2, 3, 4].map((i) => { const q = tip[2 + Math.min(3, i)], a0 = wave(i, 2) * PI; return [...Array(8)].map((_, j) => { const u = j / 7, a = a0 + 2.6 * u, w = q[2] * (g[0] + room); return [q[3] + cos(a) * w, MID + q[1] + sin(a) * w * 1.15, q[0] + 0.07 * wave(i) * cos(a * 1.3), 0.034 * sin(PI * (0.12 + 0.76 * u))]; }); }) : [];
    out.push({ name: 'Hat', shape: 'group', turn: [wiz ? -7 : style === 'wide hat' ? -4 : -3, 0, 0], at: V([0, 0, -0.02]), shapes: [
      loft('Brim', [[-0.028, 0.93, 0], [0, 1, 0], [0.03, 0.93, 0], [0.06, 0.6, 0]].map(([z, q]) => ({ at: V([0, MID, z0 + z * max(1, th / 0.062)]), size: V([B * q, B * 1.06 * q, B * 1.06 * q]) }))),
      loft('Crown', tip.map(([z, y, q, x]) => ({ at: V([x, MID + y, z]), size: V([(g[0] + room + 0.03) * q, (g[1] + room + 0.03) * q, (g[2] + room + 0.03) * q]) })), { blend: v(0.05) }), { name: 'Hatband', ...loft('Hatband', [0.05, 0.13].map((d) => ({ at: V([0, MID, z0 + d]), size: V(g.map((q) => (q + room + 0.03) * (wiz ? 1.005 - d * 0.35 : 0.99) + 0.03)) })), { round: v(0.012) }) }] });
    if (creases.length) out[out.length - 1].shapes[1] = { name: 'Crown', shape: 'group', blend: v(0.05), relief: cloth(creases, 0.05, 0.03), shapes: [{ ...out[out.length - 1].shapes[1], blend: 0 }] };
  } else if (style === 'feathered cap') {
    const z0 = ez + 0.17;
    out.push({ name: 'Cap', shape: 'group', turn: [-3, 6, 0], relief: cloth([0, 1, 2, 3].map((i) => [0, 0.5, 1].map((u) => [lerp(-0.2, 0.26, u), MID - 0.1 + 0.14 * i, 1 - 0.06 * Math.abs(i - 1.5), 0.04])), 0.04, 0.02), shapes: [dome('Cap', z0, 0.07), loft('Turned-up brim', [ring(z0 - 0.02, 0.04), ring(z0 + 0.05, 0.075), { ...ring(z0 + 0.13, 0.1) }], { round: v(0.02), blend: v(0.015) }), { name: 'Peak', shape: 'loft', round: v(0.01), blend: v(0.04), sections: [{ at: V([0, MID - 0.34, z0 - 0.02]), size: V([0.16, 0.36, 0.1]) }, { at: V([0, MID - 0.34, z0 + 0.03]), size: V([0.2, 0.34, 0.1]) }] }] });
    const q = [...Array(9)].map((_, i) => { const u = i / 8; return [0.41 + room + 0.09 * u, MID - 0.12 + 0.75 * u, z0 + 0.12 + 0.42 * sin(u * 2.1), max(0.012, 0.05 * sin(PI * (0.12 + 0.8 * u)))]; });
    out.push({ name: 'Feather', shape: 'strands', paths: [q.map(([x, y, z, r]) => [...V([x, y, z]), max(least, v(r))])], ease: v(0.01), blend: v(0.01) });
  } else if (style === 'knit cap') {
    const z0 = ez + 0.14, ribs = [...Array(26)].map((_, i) => { const a = (TURN * i) / 26; return [z0 - 0.02, z0 + 0.14].map((z) => [...around(z0 + 0.05, 0.06, a).slice(0, 2), z, 0.026]); });
    out.push({ name: 'Knit cap', shape: 'group', relief: cloth([...ribs, ...[...Array(13)].map((_, i) => { const a = (TURN * i) / 13; return [0.25, 0.6, 0.9].map((u) => { const p = around(lerp(z0, 0.99, u), 0.05, a); return [...p, 0.03 * (1.1 - u)]; }); })], 0.03, 0.016), shapes: [dome('Cap', z0, 0.045), band('Turned-up edge', z0 + 0.05, 0.17, 0.065, { blend: v(0.01) })] });
  } else if (style === 'headscarf') {
    const z0 = ez + 0.13;
    out.push({ name: 'Headscarf', shape: 'group', relief: cloth([...Array(7)].map((_, i) => [0, 0.5, 1].map((u) => { const p = around(lerp(0.96, z0 + 0.04, u), 0.03, lerp(-PI / 2 + (i - 3) * 0.32, PI / 2 - (i - 3) * 0.12, 0.25 + 0.75 * u)); return [...p, 0.045]; })), 0.045, 0.032), shapes: [dome('Scarf', z0, 0.022), { name: 'Knot', shape: 'ellipsoid', size: V([0.07, 0.055, 0.055]), at: V([0, MID + 0.47 + room, z0 + 0.03]), blend: v(0.02) }, ...[[-0.09, 0.3], [0.08, 0.38]].map(([x, l]) => ({ name: 'Tail', shape: 'loft', round: v(0.012), blend: v(0.02), at: V([x * 0.3, MID + 0.48 + room, z0 + 0.03]), turn: [9, x * -130, 0], sections: [{ at: V([0, 0.03, -l]), size: V([0.075, th * 0.7]) }, { at: V([0, 0.015, -l / 2]), size: V([0.06, th * 0.75]) }, { at: [0, 0, 0], size: V([0.03, th]) }] }))] });
  } else if (style === 'headband') out.push({ name: 'Headband', shape: 'group', relief: [hem(ez + 0.22, 0.03, 0.008)], shapes: [band('Headband', ez + 0.22, 0.09, 0.02)] });
  else if (style === 'beret') {
    const z0 = ez + 0.21, flat = [[z0 + 0.02, 0.03, 0, 0], [z0 + 0.08, 0.12, 0.03, 0.03], [z0 + 0.17, 0.17, 0.05, 0.05], [z0 + 0.27, 0.1, 0.05, 0.04]].map(([z, d, x, y]) => { const q = ring(z0, d, y); return { at: V([x, MID + y, z]), size: q.size }; }), top = V([0.05, MID + 0.04, max(z0 + 0.33, 1.05 + room)]);
    out.push({ name: 'Beret', shape: 'group', turn: [-4, 7, 0], relief: cloth([...Array(10)].map((_, i) => [0.95, 0.75, 0.55].map((u) => { const a = (TURN * i) / 10 + wave(i) * 0.2, p = around(z0, 0.13, a); return [p[0] * u + 0.04, MID + (p[1] - MID) * u + 0.04, z0 + 0.12 + (1 - u) * 0.35, 0.035]; })), 0.035, 0.016), shapes: [loft('Beret', [...flat, { at: top, size: V([0.24, 0.28, 0.28]) }], { round: v(0.02) }), dome('Inside it', z0, 0.02, { blend: v(0.03) }), { name: 'Stalk', shape: 'capsule', from: top, to: [top[0], top[1], top[2] + v(0.05)], r: max(least, v(0.018)), blend: v(0.02) }] }, band('Beret band', z0 + 0.025, 0.11, 0.035, { blend: v(0.008) }));
  } else if (style === 'laurel' || style === 'flower crown') {
    // Leaves (and flowers) set round the head on a twig.
    const z0 = ez + 0.24, wreath = style === 'laurel', n = wreath ? 26 : 20, twig = max(0.016, least / s * 0.8);
    out.push({ name: 'Twig', shape: 'strands', ease: v(0.01), paths: [[...Array(41)].map((_, i) => { const a = (TURN * i) / 40; return [...V(brow(z0, 0.01, a)), v(twig)]; })] });
    for (let i = 0; i < n; i++) {
      const a = (TURN * (i + 0.5)) / n, front = Math.abs(((a / PI + 2.5) % 2) - 1), p = brow(z0, 0.02, a), way = Math.cos(a) >= 0 ? 1 : -1, deg = (a * 180) / PI, up = i % 2 ? 1 : -1; if (wreath && front < 0.06) continue;
      const leaf = (tilt, l, w) => ({ name: 'Leaf', shape: 'group', at: V(p), turn: [0, 0, deg + 90], blend: v(0.006), shapes: [{ name: 'Leaf', shape: 'ellipsoid', size: [v(l), max(least * 0.8, v(0.018)), max(least, v(w))], at: V([way * l * 0.55, 0.012, up * 0.022]), turn: [0, tilt * way, 0] }] });
      if (wreath) out.push(leaf(-up * 24, 0.075, 0.03)); else if (i % 2) out.push(leaf(-24, 0.06, 0.028), leaf(24, 0.06, 0.028));
      else { const R = i % 4 ? 0.05 : 0.066, c = brow(z0 + 0.012 * wave(i), 0.035, a); out.push({ name: 'Flower', shape: 'group', at: V(c), turn: [90, 0, deg + 90], shapes: [...[...Array(5)].map((_, j) => { const b = (TURN * j) / 5; return { name: 'Petal', shape: 'ellipsoid', size: V([R * 0.56, R * 0.56, max(R * 0.34, least * 0.7 / s)]), at: V([cos(b) * R * 0.62, sin(b) * R * 0.62, 0.004]), blend: v(0.004) }; }), { name: 'Middle', shape: 'sphere', r: max(least * 0.7, v(R * 0.34)), at: V([0, 0, R * 0.26]) }] }); }
    }
  } else if (style === 'tiara') {
    // Over the forehead only: a band that rises to the middle, with stones.
    const z0 = ez + 0.27, n = 17, r = max(0.02, least / s), half = PI * 0.46, P = (u, up = 0, more = 0) => brow(z0 + up, 0.018 + more, -PI / 2 + half * u), rise = (u) => 0.17 * cos((u * PI) / 2) ** 2;
    const line = (f, q = r) => [...Array(n)].map((_, i) => { const u = (2 * i) / (n - 1) - 1; return [...V(P(u, f(u))), v(q)]; });
    out.push({ name: 'Tiara', shape: 'strands', ease: v(0.008), paths: [line(() => 0, r * 1.15), line((u) => rise(u) + 0.004), ...[-0.55, -0.28, 0, 0.28, 0.55].map((u) => [[...V(P(u)), v(r * 0.9)], [...V(P(u, rise(u) + 0.03)), v(r * 0.9)]])] }, ...[-0.55, -0.28, 0, 0.28, 0.55].map((u) => ({ name: 'Stone', shape: 'sphere', r: max(least, v(u ? 0.026 : 0.036)), at: V(P(u, rise(u) + 0.045)) })), { name: 'Stone', shape: 'ellipsoid', size: V([0.03, 0.026, 0.04]).map((q) => max(q, least * 0.8)), at: V(P(0, 0.07)) });
  } else if (style === 'circlet') {
    out.push(band('Circlet', ez + 0.24, max(0.035, 0.9 / s), 0.018)); const y = MID - girth(ez + 0.24)[1] - room - 0.02;
    out.push({ name: 'Setting', shape: 'loft', sections: [{ at: V([0, y, ez + 0.13]), size: V([0.012, 0.02]) }, { at: V([0, y, ez + 0.22]), size: V([0.06, 0.024]) }, { at: V([0, y, ez + 0.32]), size: V([0.012, 0.02]) }], blend: v(0.015) }, { name: 'Gem', shape: 'ellipsoid', size: V([0.032, 0.03, 0.045]), at: V([0, y - 0.018, ez + 0.225]) });
  } else if (style === 'crown') {
    const z0 = ez + 0.2, n = 8, R = 0.47 + room, tall = 0.24;
    out.push({ name: 'Crown', shape: 'group', shapes: [loft('Ring', [ring(z0, 0.03), ring(z0 + tall, 0.09)]), loft('Inside', [ring(z0 - 0.1, 0.03 - th - 0.02), ring(z0 + tall + 0.1, 0.105 - th)], { op: 'cut' }), ...[...Array(n)].map((_, i) => { const a = (360 * (i + 0.5)) / n; return { name: 'Between points', shape: 'group', op: 'cut', at: V([0, MID, z0 + tall + 0.035]), turn: [0, 0, a], shapes: [{ name: 'Notch', shape: 'box', size: V([0.2, 1.2, 0.2]), at: V([0, R, 0]), turn: [0, 45, 0] }] }; })] });
    out.push(band('Lower rim', z0 + 0.022, 0.045, 0.048, { blend: v(0.006) }), { name: 'Hollow', shape: 'loft', op: 'cut', sections: [ring(z0 - 0.02, 0.03 - th), ring(z0 + 0.06, 0.03 - th)] });
    for (let i = 0; i < n; i++) { const a = (TURN * i) / n - PI / 2, p = around(z0 + 0.09, 0.055, a), q = around(z0 + tall, 0.085, a); out.push({ name: 'Jewel', shape: 'sphere', r: v(i % 2 ? 0.024 : 0.036), at: V(p) }, { name: 'Point', shape: 'sphere', r: max(least, v(0.024)), at: V([q[0], q[1], z0 + tall + 0.005]), blend: v(0.01) }); }
  } else if (style.endsWith('helmet')) {
    const full = style === 'full helmet', z0 = full ? 0.02 : ez + 0.13, plate = max(0.03, th), m = [1, 0, 0, 0, 0, 1, 0, v(MID), 0, 0, 1, 0];
    const ridge = { kind: 'folds', paths: [[...Array(9)].map((_, i) => { const a = lerp(0.1, PI - 0.1, i / 8); return V([0, MID - cos(a) * 0.43, 0.62 + sin(a) * 0.45, 0.05]); })], ease: v(0.02), r: v(0.05), depth: v(0.035) }, dents = { kind: 'dents', size: v(0.3), depth: v(0.006) };
    if (full) {
      out.push({ name: 'Helmet', shape: 'group', relief: [ridge, dents, { kind: 'band', m, z: v(0.05), width: v(0.06), depth: v(0.02) }], shapes: [
        loft('Helmet', [{ at: V([0, MID - 0.03, 0]), size: V([0.4, 0.5, 0.42]) }, { at: V([0, MID - 0.03, 0.3]), size: V([0.43, 0.545, 0.46]) }, { at: V([0, MID - 0.01, 0.6]), size: V([0.445, 0.525, 0.48]) }, { at: V([0, MID, 0.8]), size: V([0.39, 0.44, 0.44]) }, { at: V([0, MID, 0.95]), size: V([0.25, 0.31, 0.31]) }, { at: V([0, MID, 1.06]), size: V([0.08, 0.1, 0.1]) }]),
        ...[1, -1].map((q) => ({ name: 'Eye slit', shape: 'box', size: V([0.24, 0.16, max(0.045, 0.45 / s)]), round: v(0.012), at: V([q * 0.17, -0.57, ez + 0.01]), turn: [0, 0, q * 18], op: 'cut' })),
        ...[1, -1].flatMap((q) => [0, 1, 2, 3, 4, 5].map((i) => ({ name: 'Breath hole', shape: 'cylinder', r: max(0.2, v(0.017)), h: v(0.16), turn: [90, 0, q * 22], at: V([q * (0.13 + 0.075 * (i % 3)), -0.6 + 0.03 * (i % 3), 0.24 + 0.1 * Math.floor(i / 3)]), op: 'cut' })))] });
      out.push({ name: 'Brow band', shape: 'group', shapes: [loft('Band', [{ at: V([0, MID - 0.02, ez + 0.06]), size: V([0.47, 0.555, 0.5]) }, { at: V([0, MID - 0.02, ez + 0.12]), size: V([0.462, 0.545, 0.495]) }], { round: v(0.012) })] }, { name: 'Face bar', shape: 'capsule', from: V([0, -0.655, 0.08]), to: V([0, -0.63, ez + 0.09]), r: v(0.028), blend: v(0.012) });
    } else {
      out.push({ name: 'Helmet', shape: 'group', relief: [ridge, dents], shapes: [dome('Helmet', z0, plate)] }, band('Rim', z0 + 0.03, 0.07, plate + 0.022, { blend: v(0.008) }));
      for (let i = 0; i < 10; i++) out.push({ name: 'Rivet', shape: 'sphere', r: max(0.22, v(0.018)), at: V(around(z0 + 0.03, plate + 0.022, (TURN * (i + 0.5)) / 10)) });
      if (style !== 'open helmet') out.push({ name: 'Nose bar', shape: 'loft', round: v(0.01), blend: v(0.015), sections: [{ at: V([0, -0.6 - room * 0.5, 0.36]), size: V([0.05, 0.022]) }, { at: V([0, -0.585 - room * 0.7, ez - 0.02]), size: V([0.035, 0.024]) }, { at: V([0, MID - girth(z0)[1] - room - plate, z0 + 0.04]), size: V([0.05, 0.03]) }] });
      for (const q of [1, -1]) out.push({ name: 'Cheek plate', shape: 'group', blend: v(0.01), relief: [{ kind: 'crisp', size: v(0.05) }], shapes: [{ name: 'Cheek plate', shape: 'loft', round: v(0.012), sections: [{ at: V([q * (0.3 + room), MID - 0.13, 0.17]), size: V([0.03, 0.06, 0.05]) }, { at: V([q * (0.36 + room), MID - 0.1, 0.36]), size: V([0.034, 0.13, 0.11]) }, { at: V([q * (0.375 + room + plate * 0.5), MID - 0.05, z0 + 0.03]), size: V([0.034, 0.12, 0.13]) }] }] });
      if (style === 'horned helmet') for (const q of [1, -1]) { const p = [...Array(9)].map((_, i) => { const u = i / 8; return [...V([q * (0.33 + room + 0.34 * sin(u * 1.75)), MID - 0.02 - 0.1 * u * u, z0 + 0.14 + 0.52 * u ** 1.5]), max(least, v(0.085 * (1 - u) ** 0.8 + 0.004))]; }); out.push({ name: 'Horn', shape: 'strands', paths: [p], ease: v(0.01), blend: v(0.015) }, { name: 'Horn ring', shape: 'torus', R: v(0.08), r: v(0.022), at: V([q * (0.37 + room), MID - 0.02, z0 + 0.15]), turn: [0, 78 * q, 0], blend: v(0.01) }); }
    }
  } else {
    // On the eyes.
    const r = max(0.016, 0.4 / s), gog = style === 'goggles', y = Math.min(...eyes.map((e) => faceAt(set, e.c[0], e.c[2]) ?? -0.4)) - 0.045, X = Math.abs(eyes[0].c[0]), R = eyes[0].r * (gog ? 1.35 : 1.45);
    if (style === 'eye patch') { out.push({ name: 'Patch', shape: 'ellipsoid', size: V([R * 1.05, 0.035, R * 1.1]), at: V([X, y + 0.02, ez]) }, { name: 'Strap', shape: 'stroke', r: max(0.35, v(0.018)), points: [...Array(41)].map((_, i) => { const a = (TURN * i) / 40, z = ez + 0.09 - 0.13 * cos(a); return V(around(Math.min(0.99, z), 0.004 - room, a)); }) }); }
    else {
      for (const q of [1, -1]) out.push({ name: gog ? 'Goggle' : 'Rim', shape: 'torus', R: v(R), r: v(gog ? r * 1.7 : r), at: V([q * X, y, ez - 0.01]), turn: [90, 0, q * 9] }, ...(gog ? [{ name: 'Glass', shape: 'ellipsoid', size: V([R, 0.03, R]), at: V([q * X, y + 0.01, ez - 0.01]), turn: [0, 0, q * 9] }, { name: 'Cup', shape: 'cylinder', r: v(R * 1.06), h: v(0.11), at: V([q * X, y + 0.055, ez - 0.01]), turn: [90, 0, q * 9] }] : []));
      out.push({ name: 'Bridge', shape: 'capsule', from: V([-(X - R) - r, y - 0.01, ez + 0.02]), to: V([X - R + r, y - 0.01, ez + 0.02]), r: v(r) });
      if (gog) out.push(band('Strap', ez, max(0.07, 0.9 / s), 0.02)); else for (const q of [1, -1]) out.push({ name: 'Arm', shape: 'stroke', r: v(r), points: [[X + R, y + 0.01, ez + 0.01], [0.365, y + 0.12, ez + 0.015], [0.39, -0.03, ez + 0.02], [0.4, 0.06, ez - 0.05]].map((p) => V([q * p[0], p[1], p[2]])) });
    }
  }
  return out;
}
