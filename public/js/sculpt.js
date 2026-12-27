// Parts made here from a recipe of shapes (figures, game pieces, dolls, kit parts, anything not a case for a board).
// Each shape is a signed distance function (negative inside); shapes are added, cut or intersected in order, with an
// optional smooth blend, and the surface is taken from a grid (marching tetrahedra), which is closed by construction.
// No BSP: nothing here leaves slivers.
//
// A recipe: {format: 1, detail?: "draft" | "normal" | "fine", parts: [{name, color?, at?, turn?, shapes: [node, ...]}]}
//   (a part's at and turn place the whole part: it is made in its own frame, then moved, so moving it needs no remake)
// A node:   {shape, ...its sizes, at?: [x, y, z], turn?: [rx, ry, rz] (degrees: about x, then y, then z),
//            op?: "add" | "cut" | "intersect" (with what the nodes before it in the same list made), blend?: mm,
//            mirror?: "x" | "y" | "z" (also a copy mirrored in the list's own frame), repeat?: {count, around?: "z",
//            angle?: 360} | {count: [nx, ny, nz], step: [dx, dy, dz]}, name?}
// Shapes, each centred on its `at`: sphere {r}; ellipsoid {size: [rx, ry, rz]}; box {size: [x, y, z], round?};
//   cylinder {r, h, round?} (along z); cone {r1 (bottom), r2 (top), h}; capsule {from: [x, y, z], to, r, r2?} (a
//   tapered limb; from/to in the node's frame); torus {R, r} (around z); lathe {profile: [[r, z], ...]} (turned about
//   z); extrude {outline: [[x, y], ...], h, round?} (along z); text {text, size (letter height), stroke?, depth};
//   stroke {points: [[x, y, z], ...], r} (a brush stroke: a chain of balls of radius r along the points);
//   group {shapes: [node, ...]} (its own list, moved, turned, mirrored or repeated as one).

import { textSegments, TEXT_CHARS } from './marks.js';

export const SHAPES = ['sphere', 'ellipsoid', 'box', 'cylinder', 'cone', 'capsule', 'torus', 'lathe', 'extrude', 'text', 'stroke', 'group'];
const MAX_STROKE = 256; // points in one stroke
export const DETAIL = { preview: 90, draft: 140, normal: 220, fine: 340 }; // grid cells across the biggest part's longest side (preview: the view's first look)
const MAX_NODES = 400, MAX_COPIES = 2000, MAX_PARTS = 40, MAX_DEPTH = 6;

const num = (v, lo, hi, dflt) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };
const r3 = (n) => Math.round(n * 1000) / 1000;
const vec = (v, dflt = [0, 0, 0]) => (Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(Number(n))) ? v.map((n) => r3(num(n, -2000, 2000, 0))) : dflt);

// ---- Checking a recipe --------------------------------------------------------------------------------------------

// Any recipe (the assistant's, the JSON fold's) → one that can be made, and what was changed to get there.
export function normalizeBuild(raw) {
  const problems = [];
  const src = raw && typeof raw === 'object' ? raw : {};
  const count = { nodes: 0, copies: 0 };
  const parts = [];
  const list = Array.isArray(src.parts) ? src.parts : [];
  if (list.length > MAX_PARTS) problems.push(`Only the first ${MAX_PARTS} parts are kept.`);
  for (const [i, p] of list.slice(0, MAX_PARTS).entries()) {
    if (!p || typeof p !== 'object') { problems.push(`Part ${i + 1} isn't an object: left out.`); continue; }
    const name = String(p.name || `Part ${i + 1}`).slice(0, 80);
    const shapes = nodes(p.shapes, name, problems, count, 0);
    if (!shapes.length) { problems.push(`${name}: no shapes, so it's left out.`); continue; }
    if (shapes[0].op && shapes[0].op !== 'add') problems.push(`${name}: its first shape ${shapes[0].op}s from nothing.`);
    const part = { name, color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color.toLowerCase() : null, shapes };
    const at = vec(p.at), turn = vec(p.turn).map((a) => num(a, -720, 720, 0));
    if (at.some((v) => v)) part.at = at;
    if (turn.some((v) => v)) part.turn = turn;
    parts.push(part);
  }
  if (!parts.length) problems.push('There are no parts to make.');
  const detail = ['draft', 'normal', 'fine'].includes(src.detail) ? src.detail : 'normal';
  return { build: { format: 1, detail, parts }, problems };
}

function nodes(raw, where, problems, count, depth) {
  const out = [];
  for (const [i, n] of (Array.isArray(raw) ? raw : []).entries()) {
    if (count.nodes >= MAX_NODES) { problems.push(`Only ${MAX_NODES} shapes in all are kept.`); break; }
    if (!n || typeof n !== 'object') continue;
    const name = String(n.name || `${where} shape ${i + 1}`).slice(0, 80);
    if (!SHAPES.includes(n.shape)) { problems.push(`${name}: "${n.shape}" isn't a shape (${SHAPES.join(', ')}): left out.`); continue; }
    count.nodes++;
    const o = { name, shape: n.shape };
    if (n.at !== undefined) o.at = vec(n.at);
    if (n.turn !== undefined) o.turn = vec(n.turn).map((a) => num(a, -720, 720, 0));
    if (['cut', 'intersect'].includes(n.op)) o.op = n.op;
    else if (n.op !== undefined && n.op !== 'add') problems.push(`${name}: op is add, cut or intersect.`);
    if (Number(n.blend) > 0) o.blend = r3(num(n.blend, 0, 50, 0));
    if (['x', 'y', 'z'].includes(n.mirror)) o.mirror = n.mirror;
    let copies = o.mirror ? 2 : 1;
    if (n.repeat && typeof n.repeat === 'object') {
      const rp = n.repeat;
      if (Array.isArray(rp.count)) {
        const c = vec(rp.count, [1, 1, 1]).map((k) => Math.round(num(k, 1, 50, 1)));
        o.repeat = { count: c, step: vec(rp.step) };
        copies *= c[0] * c[1] * c[2];
      } else if (Number(rp.count) >= 2) {
        o.repeat = { count: Math.round(num(rp.count, 2, 64, 2)), around: ['x', 'y', 'z'].includes(rp.around) ? rp.around : 'z', angle: r3(num(rp.angle ?? 360, -360, 360, 360)) };
        copies *= o.repeat.count;
      }
    }
    count.copies += copies;
    if (count.copies > MAX_COPIES) { problems.push(`${name}: too many copies in all (over ${MAX_COPIES}): left out.`); count.copies -= copies; continue; }
    const pos = (k, lo, hi, d) => { const v = Number(n[k]); if (!(v > 0) && d === undefined) return null; return r3(num(n[k], lo, hi, d)); };
    const need = (...ks) => { const miss = ks.filter((k) => !(Number(n[k]) > 0)); if (miss.length) problems.push(`${name}: ${n.shape} needs ${miss.join(', ')} (mm, above 0): ${miss.map(() => 'a guess').join(', ')} used.`); };
    switch (n.shape) {
      case 'sphere': need('r'); o.r = pos('r', 0.05, 1000, 5); break;
      case 'ellipsoid': o.size = vec(n.size, [5, 5, 5]).map((v) => num(v, 0.05, 1000, 5)); break;
      case 'box': o.size = vec(n.size, [10, 10, 10]).map((v) => num(v, 0.05, 2000, 10)); o.round = r3(num(n.round, 0, Math.min(...o.size) / 2, 0)); break;
      case 'cylinder': need('r', 'h'); o.r = pos('r', 0.05, 1000, 5); o.h = pos('h', 0.05, 2000, 10); o.round = r3(num(n.round, 0, Math.min(o.r, o.h / 2), 0)); break;
      case 'cone': o.r1 = r3(num(n.r1, 0, 1000, 5)); o.r2 = r3(num(n.r2, 0, 1000, 0)); need('h'); o.h = pos('h', 0.05, 2000, 10); break;
      case 'capsule': o.from = vec(n.from); o.to = vec(n.to, [0, 0, 10]); need('r'); o.r = pos('r', 0.05, 500, 2); o.r2 = r3(num(n.r2 ?? o.r, 0.05, 500, o.r)); break;
      case 'stroke': {
        const pts = (Array.isArray(n.points) ? n.points : []).filter((q) => Array.isArray(q) && q.length === 3 && q.every((v) => Number.isFinite(Number(v)))).slice(0, MAX_STROKE).map((q) => vec(q));
        if (!pts.length) { problems.push(`${name}: a stroke needs points: left out.`); count.nodes--; continue; }
        o.points = pts; need('r'); o.r = pos('r', 0.05, 200, 1); break;
      }
      case 'torus': need('R', 'r'); o.R = pos('R', 0.05, 1000, 10); o.r = pos('r', 0.05, 500, 2); break;
      case 'lathe': {
        const pts = (Array.isArray(n.profile) ? n.profile : []).filter((q) => Array.isArray(q) && q.length === 2 && q.every((v) => Number.isFinite(Number(v)))).slice(0, 200).map(([r, z]) => [r3(num(r, 0, 1000, 0)), r3(num(z, -2000, 2000, 0))]);
        if (pts.length < 2) { problems.push(`${name}: a lathe needs a profile of at least two [r, z] points: left out.`); count.nodes--; continue; }
        o.profile = pts; break;
      }
      case 'extrude': {
        const pts = (Array.isArray(n.outline) ? n.outline : []).filter((q) => Array.isArray(q) && q.length === 2 && q.every((v) => Number.isFinite(Number(v)))).slice(0, 400).map(([x, y]) => [r3(num(x, -2000, 2000, 0)), r3(num(y, -2000, 2000, 0))]);
        if (pts.length < 3) { problems.push(`${name}: an extrude needs an outline of at least three [x, y] points: left out.`); count.nodes--; continue; }
        o.outline = pts; need('h'); o.h = pos('h', 0.05, 2000, 2); o.round = r3(num(n.round, 0, o.h / 2, 0)); break;
      }
      case 'text': {
        const text = [...String(n.text ?? '').toUpperCase()].filter((ch) => TEXT_CHARS.includes(ch)).join('').slice(0, 60);
        if (!text.trim()) { problems.push(`${name}: text needs letters (A-Z, digits and simple signs): left out.`); count.nodes--; continue; }
        o.text = text; need('size'); o.size = pos('size', 0.5, 500, 5); o.stroke = r3(num(n.stroke, 0.2, o.size / 2, Math.max(0.4, o.size / 7))); o.depth = r3(num(n.depth, 0.1, 500, 1)); break;
      }
      case 'group':
        if (depth >= MAX_DEPTH) { problems.push(`${name}: groups go ${MAX_DEPTH} deep at most: left out.`); count.nodes--; continue; }
        o.shapes = nodes(n.shapes, name, problems, count, depth + 1);
        if (!o.shapes.length) { problems.push(`${name}: an empty group: left out.`); continue; }
        break;
    }
    out.push(o);
  }
  return out;
}

// ---- Placing: every node becomes copies with a world → local transform (rotations, mirrors and moves only, so the
// distances stay true) ------------------------------------------------------------------------------------------------

// 3 × 4 matrices [r00 r01 r02 t0, r10 ...]: local → world.
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
function mul(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c];
    o[r * 4 + 3] = a[r * 4] * b[3] + a[r * 4 + 1] * b[7] + a[r * 4 + 2] * b[11] + a[r * 4 + 3];
  }
  return o;
}
const move = ([x, y, z]) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
function rot(axis, deg) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  if (axis === 'x') return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0];
  if (axis === 'y') return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0];
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0];
}
const mirrorOf = (axis) => (axis === 'x' ? [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] : axis === 'y' ? [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0] : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0]);
// The inverse of a rotation (or mirror) and move: Rᵀ, -Rᵀt.
function invert(m) {
  const o = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0];
  for (let r = 0; r < 3; r++) o[r * 4 + 3] = -(o[r * 4] * m[3] + o[r * 4 + 1] * m[7] + o[r * 4 + 2] * m[11]);
  return o;
}
const apply = (m, x, y, z) => [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];

function copiesOf(n) {
  let list = [I];
  if (n.repeat) {
    const rp = n.repeat;
    if (Array.isArray(rp.count)) {
      const out = [], [cx, cy, cz] = rp.count, [dx, dy, dz] = rp.step;
      for (let i = 0; i < cx; i++) for (let j = 0; j < cy; j++) for (let k = 0; k < cz; k++)
        out.push(move([(i - (cx - 1) / 2) * dx, (j - (cy - 1) / 2) * dy, (k - (cz - 1) / 2) * dz]));
      list = out;
    } else {
      const full = Math.abs(Math.abs(rp.angle) - 360) < 1e-6, step = rp.angle / (full ? rp.count : rp.count - 1);
      list = [...Array(rp.count)].map((_, i) => rot(rp.around, i * step));
    }
  }
  if (n.mirror) list = [...list, ...list.map((m) => mul(mirrorOf(n.mirror), m))];
  return list;
}

function own(n) {
  let m = n.at ? move(n.at) : I;
  if (n.turn) m = mul(m, mul(rot('z', n.turn[2]), mul(rot('y', n.turn[1]), rot('x', n.turn[0]))));
  return m;
}

// A part moved ({by: [x, y, z]}) or turned ({axis, angle (degrees, right-handed), about: [x, y, z]}) in the build's
// coordinates, as a new part: only its at and turn change, so its mesh is reused.
export function movedPart(part, change) {
  const r2 = (v) => Math.round(v * 100) / 100;
  const out = { ...part }, at = part.at || [0, 0, 0];
  if (change.by) out.at = at.map((v, k) => r2(v + change.by[k]));
  else {
    const R = rot(change.axis, change.angle), c = change.about, d = at.map((v, k) => v - c[k]);
    out.at = [0, 1, 2].map((r) => r2(R[r * 4] * d[0] + R[r * 4 + 1] * d[1] + R[r * 4 + 2] * d[2] + c[r]));
    out.turn = placing.turnOf(mul(R, own({ turn: part.turn })));
  }
  if (!out.at.some((v) => v)) delete out.at;
  if (!out.turn || !out.turn.some((v) => v)) delete out.turn;
  return out;
}

// A brush stroke as a shape of the part: hits = [{point, normal (outward)}] in the build's coordinates; a chain of
// balls of radius r whose surface stands `strength` × r out of the surface (or, carving, sinks that far in).
export function strokeShape(part, hits, { r, strength = 0.5, carve = false, mirror = false, name = null }) {
  const r2 = (v) => Math.round(v * 100) / 100;
  const inv = invert(own(part)), depth = strength * r, sink = carve ? r - depth : depth - r;
  const points = hits.slice(0, MAX_STROKE).map((h) => apply(inv, ...[0, 1, 2].map((k) => h.point[k] + h.normal[k] * sink)).map(r2));
  const count = part.shapes.filter((n) => n.shape === 'stroke').length;
  const node = { name: name || `${carve ? 'Carve' : 'Clay'} ${count + 1}`, shape: 'stroke', points, r: r2(r) };
  if (carve) node.op = 'cut';
  node.blend = r2(r * (carve ? 0.3 : 0.5));
  if (mirror) node.mirror = 'x';
  return node;
}

// For the page's move and turn tools: a part's place as a 3 × 4 matrix (row by row), its parts, and a matrix's turn
// back as [rx, ry, rz] in degrees (own()'s order: x, then y, then z).
export const placing = {
  own, mul, invert, rot, apply,
  turnOf(m) {
    const deg = (a) => Math.round(((a * 180) / Math.PI) * 100) / 100;
    const sy = Math.max(-1, Math.min(1, -m[8]));
    if (Math.abs(sy) > 0.99999) return [0, deg(Math.asin(sy)), deg(Math.atan2(-m[1], m[5]))];
    return [deg(Math.atan2(m[9], m[10])), deg(Math.asin(sy)), deg(Math.atan2(m[4], m[0]))];
  },
};

// A node in world space: {op, k, box: [min, max], copies: [{inv, f (prim) | list (group)}]}.
function compile(n, parent) {
  const out = { op: n.op || 'add', k: n.blend || 0, copies: [], box: [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]] };
  for (const c of copiesOf(n)) {
    const m = mul(parent, mul(c, own(n)));
    let copy, lb;
    if (n.shape === 'group') {
      const list = n.shapes.map((ch) => compile(ch, m));
      copy = { list };
      lb = null;
      for (const ch of list) if (ch.op === 'add') grow(out.box, ch.box);
    } else {
      const [f, local] = primitive(n);
      copy = { inv: invert(m), f };
      lb = local;
    }
    if (lb) for (let i = 0; i < 8; i++) {
      const p = apply(m, lb[i & 1 ? 1 : 0][0], lb[i & 2 ? 1 : 0][1], lb[i & 4 ? 1 : 0][2]);
      for (let a = 0; a < 3; a++) { out.box[0][a] = Math.min(out.box[0][a], p[a]); out.box[1][a] = Math.max(out.box[1][a], p[a]); }
    }
    out.copies.push(copy);
  }
  for (let a = 0; a < 3; a++) { out.box[0][a] -= out.k; out.box[1][a] += out.k; }
  return out;
}
function grow(box, b) { for (let a = 0; a < 3; a++) { box[0][a] = Math.min(box[0][a], b[0][a]); box[1][a] = Math.max(box[1][a], b[1][a]); } }

// ---- Distances --------------------------------------------------------------------------------------------------

const len2 = (x, y) => Math.sqrt(x * x + y * y), len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

// Signed distance to a closed polygon in 2D (any simple outline).
function polygon2(pts) {
  return (x, y) => {
    let d = (x - pts[0][0]) ** 2 + (y - pts[0][1]) ** 2, s = 1;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const ex = pts[j][0] - pts[i][0], ey = pts[j][1] - pts[i][1], wx = x - pts[i][0], wy = y - pts[i][1];
      const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
      const bx = wx - ex * t, by = wy - ey * t;
      d = Math.min(d, bx * bx + by * by);
      const c1 = y >= pts[i][1], c2 = y < pts[j][1], c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    return s * Math.sqrt(d);
  };
}
const extrudeD = (d2, z, hh) => { const wx = d2, wy = Math.abs(z) - hh; return Math.min(Math.max(wx, wy), 0) + len2(Math.max(wx, 0), Math.max(wy, 0)); };

// → [distance function of a local point, local bounding box].
function primitive(n) {
  switch (n.shape) {
    case 'sphere': return [(x, y, z) => len3(x, y, z) - n.r, [[-n.r, -n.r, -n.r], [n.r, n.r, n.r]]];
    case 'ellipsoid': {
      const [a, b, c] = n.size;
      // A bound (never more than the true distance), so the mesher can trust it to skip space.
      return [(x, y, z) => { const k0 = len3(x / a, y / b, z / c); return (k0 - 1) * Math.min(a, b, c); }, [[-a, -b, -c], [a, b, c]]];
    }
    case 'box': {
      const [hx, hy, hz] = n.size.map((v) => v / 2), r = n.round;
      return [(x, y, z) => {
        const qx = Math.abs(x) - hx + r, qy = Math.abs(y) - hy + r, qz = Math.abs(z) - hz + r;
        return len3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
      }, [[-hx, -hy, -hz], [hx, hy, hz]]];
    }
    case 'cylinder': {
      const r = n.round, hh = n.h / 2;
      return [(x, y, z) => { const dx = len2(x, y) - n.r + r, dy = Math.abs(z) - hh + r; return Math.min(Math.max(dx, dy), 0) + len2(Math.max(dx, 0), Math.max(dy, 0)) - r; }, [[-n.r, -n.r, -hh], [n.r, n.r, hh]]];
    }
    case 'cone': {
      const hh = n.h / 2, rm = Math.max(n.r1, n.r2), f = polygon2([[0, -hh], [n.r1, -hh], [n.r2, hh], [0, hh]]);
      return [(x, y, z) => f(len2(x, y), z), [[-rm, -rm, -hh], [rm, rm, hh]]];
    }
    case 'stroke': {
      const P = n.points, r = n.r, box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
      for (const q of P) for (let a = 0; a < 3; a++) { box[0][a] = Math.min(box[0][a], q[a] - r); box[1][a] = Math.max(box[1][a], q[a] + r); }
      return [(x, y, z) => {
        let d = Infinity;
        if (P.length === 1) return len3(x - P[0][0], y - P[0][1], z - P[0][2]) - r;
        for (let i = 1; i < P.length; i++) {
          const a = P[i - 1], b = P[i], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
          const t = Math.max(0, Math.min(1, (px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz || 1)));
          d = Math.min(d, len3(px - ux * t, py - uy * t, pz - uz * t));
        }
        return d - r;
      }, box];
    }
    case 'capsule': {
      const [ax, ay, az] = n.from, [bx, by, bz] = n.to, r1 = n.r, r2 = n.r2;
      const box = [[Math.min(ax - r1, bx - r2), Math.min(ay - r1, by - r2), Math.min(az - r1, bz - r2)], [Math.max(ax + r1, bx + r2), Math.max(ay + r1, by + r2), Math.max(az + r1, bz + r2)]];
      const ux = bx - ax, uy = by - ay, uz = bz - az, l2 = ux * ux + uy * uy + uz * uz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / (l2 || 1);
      return [(x, y, z) => {
        // A cone with round ends (r1 at from, r2 at to).
        const px = x - ax, py = y - ay, pz = z - az;
        const yy = px * ux + py * uy + pz * uz, zz = yy - l2;
        const cx = px * l2 - ux * yy, cy = py * l2 - uy * yy, cz = pz * l2 - uz * yy;
        const x2 = cx * cx + cy * cy + cz * cz, y2 = yy * yy * l2, z2 = zz * zz * l2;
        const k = Math.sign(rr) * rr * rr * x2;
        if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
        if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
        return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
      }, box];
    }
    case 'torus': return [(x, y, z) => len2(len2(x, y) - n.R, z) - n.r, [[-n.R - n.r, -n.R - n.r, -n.r], [n.R + n.r, n.R + n.r, n.r]]];
    case 'lathe': {
      const p = n.profile.slice();
      if (p[0][0] > 0) p.unshift([0, p[0][1]]);
      if (p[p.length - 1][0] > 0) p.push([0, p[p.length - 1][1]]);
      const f = polygon2(p), rm = Math.max(...p.map((q) => q[0])), z0 = Math.min(...p.map((q) => q[1])), z1 = Math.max(...p.map((q) => q[1]));
      return [(x, y, z) => f(len2(x, y), z), [[-rm, -rm, z0], [rm, rm, z1]]];
    }
    case 'extrude': {
      const f = polygon2(n.outline), r = n.round, hh = n.h / 2;
      const xs = n.outline.map((q) => q[0]), ys = n.outline.map((q) => q[1]);
      return [(x, y, z) => extrudeD(f(x, y) + r, z, hh - r) - r, [[Math.min(...xs), Math.min(...ys), -hh], [Math.max(...xs), Math.max(...ys), hh]]];
    }
    case 'text': {
      const segs = textSegments(n.text, n.size), e = n.stroke / 2, hh = n.depth / 2;
      const xs = segs.flatMap((s) => [s[0], s[2]]), ys = segs.flatMap((s) => [s[1], s[3]]);
      return [(x, y, z) => {
        let d = Infinity;
        for (const [ax, ay, bx, by] of segs) {
          const ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay, t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
          d = Math.min(d, len2(wx - ex * t, wy - ey * t));
        }
        return extrudeD(d - e, z, hh);
      }, [[Math.min(...xs) - e, Math.min(...ys) - e, -hh], [Math.max(...xs) + e, Math.max(...ys) + e, hh]]];
    }
  }
  throw new Error('Unknown shape ' + n.shape);
}

// Smooth union (polynomial: never more than the true distance), and cut and intersect from it.
const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const boxDist = (b, x, y, z) => len3(Math.max(b[0][0] - x, 0, x - b[1][0]), Math.max(b[0][1] - y, 0, y - b[1][1]), Math.max(b[0][2] - z, 0, z - b[1][2]));

// The distance at a point from a list of nodes, exact within `far` of the surface; beyond it, possibly less than the
// truth but never under `far` (parts far from the point are skipped by their boxes).
function fold(list, x, y, z, far) {
  let d = Infinity;
  for (const n of list) {
    if (n.op === 'add') {
      const lb = boxDist(n.box, x, y, z);
      // Beyond the blend's reach: no change. Both past `far`: a bound that stays past it (a blend of two values at least
      // far and far + k apart never comes under far). Never skip only because the box is far: a wide blend reaches in.
      if (lb >= d + n.k) continue;
      if (d >= far && lb >= far + n.k) { d = Math.max(far, Math.min(d, lb) - n.k / 4); continue; }
      d = smin(d, nodeD(n, x, y, z, far), n.k);
    } else if (n.op === 'cut') {
      if (d >= far) continue;
      // The box only bounds the cut from outside it (inside, the cut may be deep): skip only when outside and far.
      const lb = boxDist(n.box, x, y, z);
      if (lb > 0 && lb >= -d + n.k) continue;
      d = -smin(-d, nodeD(n, x, y, z, far), n.k);
    } else {
      if (d >= far) continue;
      d = -smin(-d, -nodeD(n, x, y, z, far), n.k);
    }
  }
  return d;
}
function nodeD(n, x, y, z, far) {
  let d = Infinity;
  for (const c of n.copies) {
    if (c.f) { const m = c.inv; d = Math.min(d, c.f(m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11])); }
    else d = Math.min(d, fold(c.list, x, y, z, far));
  }
  return d;
}

// ---- Making ------------------------------------------------------------------------------------------------------

// A part's own frame → the recipe's (its at and turn).
const partFrame = (p) => own(p);

// The grid cell for a recipe at a detail: the biggest part's longest side, or for many parts the side of a cube as big
// as all their boxes together, whichever is more, over DETAIL's cells. Only the parts' own shapes count, not
// where they are, so moving a part never changes the grid (and its mesh can be kept).
export function cellFor(build, detail = build.detail) {
  const boxes = build.parts.map((p) => boxOf(p.shapes.map((n) => compile(n, I))));
  const side = (b) => Math.max(b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2]);
  const bulk = boxes.reduce((v, b) => v + (b[1][0] - b[0][0]) * (b[1][1] - b[0][1]) * (b[1][2] - b[0][2]), 0);
  const longest = Math.max(1, ...boxes.map(side), boxes.length > 1 ? Math.cbrt(bulk) : 0);
  return Math.min(2, Math.max(0.05, longest / (DETAIL[detail] || DETAIL.normal)));
}
function boxOf(list) {
  const b = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const n of list) if (n.op === 'add') grow(b, n.box);
  return b;
}

// One part's mesh in its own frame at a cell: {positions, notes}.
export function makePart(part, cell) {
  const list = part.shapes.map((n) => compile(n, I));
  // Values past `far` are only bounds; a later blend wider than the gap would carry that to the surface.
  const K = widest(list);
  const positions = simplify(surface((x, y, z, far) => fold(list, x, y, z, far + K), boxOf(list), cell), Math.max(0.01, Math.min(0.03, cell * 0.15)));
  const notes = [];
  if (!positions.length) notes.push(`${part.name}: nothing is left of it (cut away, or its shapes don't overlap what they intersect).`);
  const pieces = piecesOf(positions);
  if (pieces > 1) notes.push(`${part.name} comes out as ${pieces} separate pieces: overlap its shapes to join them, or make each a part of its own.`);
  return { positions, notes };
}

// A part's mesh moved from its own frame to where the recipe places it (the same array when it isn't moved).
export function placed(positions, part) {
  if (!part.at && !part.turn) return positions;
  const m = partFrame(part), out = new Float32Array(positions.length);
  for (let i = 0; i < out.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    out[i] = m[0] * x + m[1] * y + m[2] * z + m[3]; out[i + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; out[i + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
  }
  return out;
}

// What the parts as placed do to each other: overlaps and touches (see fits).
export function fitNotes(build, positions) {
  const compiled = build.parts.map((p) => ({ p, list: p.shapes.map((n) => compile(n, partFrame(p))) }));
  return fits(compiled, positions.map((pos) => ({ positions: pos })), compiled.map(({ list }) => boxOf(list)));
}

// A checked recipe → {parts: [{name, color, positions}], notes, cell}. Every part's mesh is closed. detail overrides
// the recipe's own (the view shows a coarse 'preview' first).
export function makeBuild(build, detail = build.detail) {
  const cell = cellFor(build, detail), notes = [];
  const parts = build.parts.map((p) => {
    const made = makePart(p, cell);
    notes.push(...made.notes);
    return { name: p.name, color: p.color, positions: placed(made.positions, p) };
  });
  notes.push(...fitNotes(build, parts.map((p) => p.positions)));
  return { parts, notes, cell };
}

// The widest blend in a list of compiled nodes, groups included.
function widest(list) {
  let k = 0;
  for (const n of list) {
    k = Math.max(k, n.k);
    for (const c of n.copies) if (c.list) k = Math.max(k, widest(c.list));
  }
  return k;
}

// A checked part's signed distance at a point of the build (negative inside; its at and turn applied), for checks.
export function distanceOf(part) {
  const list = part.shapes.map((n) => compile(n, own(part)));
  return (x, y, z) => fold(list, x, y, z, Infinity);
}

// How many separate pieces a closed mesh is (triangles sharing points are one piece).
export function piecesOf(p) {
  const id = new Map(), up = [];
  const find = (a) => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; };
  const point = (i) => { const k = p[i] + ',' + p[i + 1] + ',' + p[i + 2]; let v = id.get(k); if (v === undefined) { v = up.length; up.push(v); id.set(k, v); } return v; };
  for (let t = 0; t < p.length; t += 9) {
    const a = find(point(t)), b = find(point(t + 3)), c = find(point(t + 6));
    up[b] = a; up[find(c)] = a;
  }
  let n = 0;
  for (let v = 0; v < up.length; v++) if (up[v] === v) n++;
  return n;
}

// Parts that run into each other, or touch: each part's points measured against the other parts' shapes. Parts that
// fit together (a peg in a socket, a ball in a joint, a head on a neck) need a gap between them.
function fits(compiled, parts, boxes) {
  const out = [];
  const near = (a, b, m) => [0, 1, 2].every((k) => a[0][k] - m <= b[1][k] && b[0][k] - m <= a[1][k]);
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    if (!parts[i].positions.length || !parts[j].positions.length || !near(boxes[i], boxes[j], 0.1)) continue;
    let least = Infinity, where = null;
    for (const [from, to] of [[j, i], [i, j]]) {
      const p = parts[from].positions, list = compiled[to].list, box = boxes[to];
      const step = Math.max(1, Math.floor(p.length / 3 / 6000)) * 3;
      for (let v = 0; v < p.length; v += step) {
        const x = p[v], y = p[v + 1], z = p[v + 2];
        if (x < box[0][0] - 0.1 || y < box[0][1] - 0.1 || z < box[0][2] - 0.1 || x > box[1][0] + 0.1 || y > box[1][1] + 0.1 || z > box[1][2] + 0.1) continue;
        const d = fold(list, x, y, z, 1 + widest(list));
        if (d < least) { least = d; where = [x, y, z]; }
      }
    }
    const at = where && where.map((n) => Math.round(n * 10) / 10).join(', ');
    if (least < -0.05) out.push(`${compiled[i].p.name} and ${compiled[j].p.name} overlap (by up to ${(-least).toFixed(2)} mm, near ${at}): parts that fit together need a gap.`);
    else if (least < 0.05) out.push(`${compiled[i].p.name} and ${compiled[j].p.name} touch (near ${at}): leave a gap if they're to move, come apart or print in place.`);
  }
  return out;
}

// The surface of a distance function inside a box: marching tetrahedra on a grid of `h` (each cube cut into the same
// six tetrahedra round its main diagonal, so neighbours share their faces' cuts and the mesh is always closed, thin
// features included), only in blocks of the grid the surface can reach (the distances are true or less, never more,
// so a block whose middle is further from the surface than its corners can't hold any). → {verts, tris} (indexed).
export function surface(f, box, h) {
  const B = 8, m = 2;
  const o = box[0].map((v) => v - m * h);
  const n = [0, 1, 2].map((a) => Math.max(2, Math.ceil((box[1][a] - box[0][a]) / h) + 2 * m));
  if (!Number.isFinite(n[0] + n[1] + n[2])) return { verts: new Float64Array(0), tris: new Int32Array(0) };
  const nb = n.map((v) => Math.ceil((v - 1) / B));
  const far = 4 * h, R = (B * h * Math.sqrt(3)) / 2;
  const S = B + 1, vals = new Float64Array(S * S * S);
  const verts = [], at = new Map(), tris = [];
  const P = (i, j, k) => i + n[0] * (j + n[1] * k);
  // The point where the surface crosses the grid edge from corner p (grid i, j, k; value va) by step d (bits x, y, z).
  function point(i, j, k, d, va, vb) {
    const key = P(i, j, k) * 8 + d;
    let id = at.get(key);
    if (id !== undefined) return id;
    const ax = o[0] + i * h, ay = o[1] + j * h, az = o[2] + k * h, dx = d & 1 ? h : 0, dy = d & 2 ? h : 0, dz = d & 4 ? h : 0;
    let t = va / (va - vb);
    // One step of false position with the true distance: the point lands on the surface, not on the chord.
    const vm = f(ax + dx * t, ay + dy * t, az + dz * t, far);
    if ((vm < 0) === (va < 0)) t = t + (1 - t) * (vm / (vm - vb)); else t = t * (va / (va - vm));
    t = Math.min(0.99, Math.max(0.01, t)); // two points never one (a corner exactly on the surface)
    id = verts.length / 3;
    verts.push(ax + dx * t, ay + dy * t, az + dz * t);
    at.set(key, id);
    return id;
  }
  const corner = new Float64Array(8);
  for (let bk = 0; bk < nb[2]; bk++) for (let bj = 0; bj < nb[1]; bj++) for (let bi = 0; bi < nb[0]; bi++) {
    const cx = o[0] + (bi + 0.5) * B * h, cy = o[1] + (bj + 0.5) * B * h, cz = o[2] + (bk + 0.5) * B * h;
    if (Math.abs(f(cx, cy, cz, 2 * R + far)) > 1.25 * R + h) continue;
    for (let k = 0; k < S; k++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const gi = bi * B + i, gj = bj * B + j, gk = bk * B + k;
      let v = gi < n[0] && gj < n[1] && gk < n[2] ? f(o[0] + gi * h, o[1] + gj * h, o[2] + gk * h, far) : 1;
      if (v === 0) v = 1e-9;
      vals[i + S * (j + S * k)] = v;
    }
    for (let k = 0; k < B; k++) for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
      const gi = bi * B + i, gj = bj * B + j, gk = bk * B + k;
      if (gi >= n[0] - 1 || gj >= n[1] - 1 || gk >= n[2] - 1) continue;
      let inside = 0;
      for (let c = 0; c < 8; c++) { corner[c] = vals[i + (c & 1) + S * (j + ((c >> 1) & 1) + S * (k + ((c >> 2) & 1)))]; if (corner[c] < 0) inside++; }
      if (inside === 0 || inside === 8) continue;
      for (const tet of TETS) march(tet, gi, gj, gk);
    }
  }
  function march(tet, gi, gj, gk) {
    const ins = [], outs = [];
    for (const c of tet) (corner[c] < 0 ? ins : outs).push(c);
    if (!ins.length || !outs.length) return;
    const pt = (a, b) => {
      const [p, q] = (a & b) === a ? [a, b] : [b, a]; // from the corner with fewer bits, so each edge has one key
      return point(gi + (p & 1), gj + ((p >> 1) & 1), gk + ((p >> 2) & 1), q ^ p, corner[p], corner[q]);
    };
    // Facing out: away from the inside corners.
    const away = [0, 1, 2].map((a) => outs.reduce((s, c) => s + ((c >> a) & 1), 0) / outs.length - ins.reduce((s, c) => s + ((c >> a) & 1), 0) / ins.length);
    const emit = (a, b, c) => {
      const A = a * 3, Bq = b * 3, C = c * 3;
      const ux = verts[Bq] - verts[A], uy = verts[Bq + 1] - verts[A + 1], uz = verts[Bq + 2] - verts[A + 2];
      const vx = verts[C] - verts[A], vy = verts[C + 1] - verts[A + 1], vz = verts[C + 2] - verts[A + 2];
      const d = (uy * vz - uz * vy) * away[0] + (uz * vx - ux * vz) * away[1] + (ux * vy - uy * vx) * away[2];
      if (d >= 0) tris.push(a, b, c); else tris.push(a, c, b);
    };
    if (ins.length === 1 || outs.length === 1) {
      const [one, rest] = ins.length === 1 ? [ins[0], outs] : [outs[0], ins];
      emit(pt(one, rest[0]), pt(one, rest[1]), pt(one, rest[2]));
    } else {
      const [a, b] = ins, [c, d] = outs;
      const p1 = pt(a, c), p2 = pt(a, d), p3 = pt(b, d), p4 = pt(b, c); // a loop round the quad
      emit(p1, p2, p3); emit(p1, p3, p4);
    }
  }
  return { verts: Float64Array.from(verts), tris: Int32Array.from(tris) };
}
// Indexed triangles → plain positions.
export function unindex({ verts, tris }) {
  const out = new Float32Array(tris.length * 3);
  for (let t = 0; t < tris.length; t++) { const v = tris[t] * 3; out[t * 3] = verts[v]; out[t * 3 + 1] = verts[v + 1]; out[t * 3 + 2] = verts[v + 2]; }
  return out;
}
// Each cube's six tetrahedra (corners by bits: 1 = +x, 2 = +y, 4 = +z), along the paths from corner 0 to corner 7.
const TETS = [[0, 1, 3, 7], [0, 1, 5, 7], [0, 2, 3, 7], [0, 2, 6, 7], [0, 4, 5, 7], [0, 4, 6, 7]];

// ---- Simplifying ---------------------------------------------------------------------------------------------------

// Fewer triangles for the same shape: edges collapsed cheapest first (quadric error: how far the merged point is from
// the planes of the triangles round it, per unit of their area), as long as the shape moves less than about `tol` mm,
// no triangle turns over or gets needle-thin, and the mesh stays closed and manifold (the two ends share exactly the
// two neighbours of the edge). Flat and gently curved areas lose most of their triangles; edges and detail keep theirs.
// {verts, tris} (indexed, closed) → positions.
export function simplify({ verts, tris }, tol) {
  const P = Float64Array.from(verts), T = Int32Array.from(tris);
  const nv = P.length / 3, nt = T.length / 3;
  const alive = new Uint8Array(nt).fill(1);
  const Q = new Float64Array(nv * 10), A = new Float64Array(nv);
  const around = new Array(nv);
  for (let v = 0; v < nv; v++) around[v] = [];
  const N = new Float64Array(3);
  const cross = (a, b, c, ax, ay, az) => { // the normal (× 2 area) of a, b, c with a's point replaced by ax, ay, az
    const ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[c] - ax, vy = P[c + 1] - ay, vz = P[c + 2] - az;
    N[0] = uy * vz - uz * vy; N[1] = uz * vx - ux * vz; N[2] = ux * vy - uy * vx;
  };
  for (let t = 0; t < nt; t++) {
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
    for (let k = 0; k < 3; k++) around[T[t * 3 + k]].push(t);
    cross(a, b, c, P[a], P[a + 1], P[a + 2]);
    const l = Math.hypot(N[0], N[1], N[2]);
    if (l < 1e-20) continue;
    const x = N[0] / l, y = N[1] / l, z = N[2] / l, d = -(x * P[a] + y * P[a + 1] + z * P[a + 2]), w = l / 6;
    for (let k = 0; k < 3; k++) {
      const v = T[t * 3 + k], q = v * 10;
      Q[q] += x * x * w; Q[q + 1] += x * y * w; Q[q + 2] += x * z * w; Q[q + 3] += x * d * w; Q[q + 4] += y * y * w;
      Q[q + 5] += y * z * w; Q[q + 6] += y * d * w; Q[q + 7] += z * z * w; Q[q + 8] += z * d * w; Q[q + 9] += d * d * w;
      A[v] += w;
    }
  }
  const tol2 = tol * tol, version = new Int32Array(nv);
  // Candidates in parallel arrays (cost, ends and their versions, the point), and a heap of their numbers.
  let cap = 1 << 16, used = 0, size = 0, bulk = false;
  let rc = new Float64Array(cap), re = new Int32Array(cap * 4), rp = new Float64Array(cap * 3), heap = new Int32Array(cap);
  function push(c, a, b, x, y, z) {
    if (used === cap) {
      cap *= 2;
      const c2 = new Float64Array(cap); c2.set(rc); rc = c2;
      const e2 = new Int32Array(cap * 4); e2.set(re); re = e2;
      const p2 = new Float64Array(cap * 3); p2.set(rp); rp = p2;
      const h2 = new Int32Array(cap); h2.set(heap); heap = h2;
    }
    const r = used++;
    rc[r] = c; re[r * 4] = a; re[r * 4 + 1] = b; re[r * 4 + 2] = version[a]; re[r * 4 + 3] = version[b]; rp[r * 3] = x; rp[r * 3 + 1] = y; rp[r * 3 + 2] = z;
    let i = size++;
    if (bulk) { heap[i] = r; return; }
    while (i > 0) { const p = (i - 1) >> 1; if (rc[heap[p]] <= c) break; heap[i] = heap[p]; i = p; }
    heap[i] = r;
  }
  function pop() {
    const top = heap[0], last = heap[--size], c = rc[last];
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      if (l >= size) break;
      const m = l + 1 < size && rc[heap[l + 1]] < rc[heap[l]] ? l + 1 : l;
      if (rc[heap[m]] >= c) break;
      heap[i] = heap[m]; i = m;
    }
    heap[i] = last;
    return top;
  }
  function consider(a, b) {
    const qa = a * 10, qb = b * 10;
    const q0 = Q[qa] + Q[qb], q1 = Q[qa + 1] + Q[qb + 1], q2 = Q[qa + 2] + Q[qb + 2], q3 = Q[qa + 3] + Q[qb + 3], q4 = Q[qa + 4] + Q[qb + 4];
    const q5 = Q[qa + 5] + Q[qb + 5], q6 = Q[qa + 6] + Q[qb + 6], q7 = Q[qa + 7] + Q[qb + 7], q8 = Q[qa + 8] + Q[qb + 8], q9 = Q[qa + 9] + Q[qb + 9];
    let best = Infinity, bx = 0, by = 0, bz = 0;
    for (let s = 0; s <= 1; s += 0.5) {
      const x = P[a * 3] + (P[b * 3] - P[a * 3]) * s, y = P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * s, z = P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * s;
      const c = q0 * x * x + 2 * q1 * x * y + 2 * q2 * x * z + 2 * q3 * x + q4 * y * y + 2 * q5 * y * z + 2 * q6 * y + q7 * z * z + 2 * q8 * z + q9;
      if (c < best) { best = c; bx = x; by = y; bz = z; }
    }
    best = Math.max(0, best) / Math.max(1e-12, 1.5 * (A[a] + A[b]));
    if (best <= tol2) push(best, a, b, bx, by, bz);
  }
  const prune = (v) => { const l = around[v]; let w = 0; for (let i = 0; i < l.length; i++) if (alive[l[i]]) l[w++] = l[i]; l.length = w; return w; };
  // Marks for the link check. (A point's list of triangles can still hold ones collapsed away: `alive` says.)
  const mark = new Int32Array(nv);
  let stamp = 0;
  // Every edge once, then the heap made in one go (cheaper than pushing each).
  bulk = true;
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const a = T[t * 3 + k], b = T[t * 3 + (k + 1) % 3]; if (a < b) consider(a, b); }
  bulk = false;
  for (let i = (size >> 1) - 1; i >= 0; i--) {
    const r = heap[i], c = rc[r];
    let j = i;
    for (;;) {
      const l = 2 * j + 1;
      if (l >= size) break;
      const m = l + 1 < size && rc[heap[l + 1]] < rc[heap[l]] ? l + 1 : l;
      if (rc[heap[m]] >= c) break;
      heap[j] = heap[m]; j = m;
    }
    heap[j] = r;
  }
  while (size) {
    const r = pop();
    const a = re[r * 4], b = re[r * 4 + 1];
    if (version[a] !== re[r * 4 + 2] || version[b] !== re[r * 4 + 3]) continue;
    const x = rp[r * 3], y = rp[r * 3 + 1], z = rp[r * 3 + 2];
    // Manifold: the ends share exactly two neighbours.
    // No point gathers a crowd of triangles (slow, and long thin fans). The lists lose their collapsed triangles here.
    const la0 = prune(a), lb0 = prune(b);
    if (la0 + lb0 > 26) continue;
    // Manifold: the ends share exactly two neighbours, the third points of the edge's two triangles.
    stamp++;
    let joined = false;
    for (const t of around[a]) for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; if (v !== a) mark[v] = stamp; if (v === b) joined = true; }
    if (!joined) continue;
    let shared = 0;
    stamp++;
    for (const t of around[b]) for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; if (v !== b && mark[v] === stamp - 1) { mark[v] = stamp; shared++; } }
    if (shared !== 2) continue;
    // Nothing turns over or gets thin round the merged point.
    let ok = true;
    for (let side = 0; side < 2 && ok; side++) {
      const v = side ? b : a;
      for (const t of around[v]) {
        if (!alive[t]) continue;
        const i0 = T[t * 3], i1 = T[t * 3 + 1], i2 = T[t * 3 + 2];
        if ((i0 === a || i1 === a || i2 === a) && (i0 === b || i1 === b || i2 === b)) continue;
        const [p, q, r] = i0 === v ? [i0, i1, i2] : i1 === v ? [i1, i2, i0] : [i2, i0, i1];
        cross(p * 3, q * 3, r * 3, P[p * 3], P[p * 3 + 1], P[p * 3 + 2]);
        const bx = N[0], by = N[1], bz = N[2], lb = Math.hypot(bx, by, bz);
        cross(p * 3, q * 3, r * 3, x, y, z);
        const la = Math.hypot(N[0], N[1], N[2]);
        if (la < 1e-12 || N[0] * bx + N[1] * by + N[2] * bz < 0.2 * la * lb) { ok = false; break; }
        const e1 = (P[q * 3] - x) ** 2 + (P[q * 3 + 1] - y) ** 2 + (P[q * 3 + 2] - z) ** 2, e2 = (P[r * 3] - x) ** 2 + (P[r * 3 + 1] - y) ** 2 + (P[r * 3 + 2] - z) ** 2;
        const e3 = (P[r * 3] - P[q * 3]) ** 2 + (P[r * 3 + 1] - P[q * 3 + 1]) ** 2 + (P[r * 3 + 2] - P[q * 3 + 2]) ** 2;
        if (la / Math.max(e1, e2, e3) < 0.005) { ok = false; break; }
      }
    }
    if (!ok) continue;
    // b goes into a.
    P[a * 3] = x; P[a * 3 + 1] = y; P[a * 3 + 2] = z;
    const keep = [];
    for (const t of around[a]) { if (!alive[t]) continue; const i0 = T[t * 3], i1 = T[t * 3 + 1], i2 = T[t * 3 + 2]; if (i0 === b || i1 === b || i2 === b) alive[t] = 0; else keep.push(t); }
    for (const t of around[b]) {
      if (!alive[t]) continue;
      for (let k = 0; k < 3; k++) if (T[t * 3 + k] === b) T[t * 3 + k] = a;
      keep.push(t);
    }
    around[a] = keep;
    around[b] = [];
    for (let e = 0; e < 10; e++) Q[a * 10 + e] += Q[b * 10 + e];
    A[a] += A[b];
    version[a]++; version[b]++;
    stamp++;
    for (const t of keep) for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; if (v !== a && mark[v] !== stamp) { mark[v] = stamp; consider(Math.min(a, v), Math.max(a, v)); } }
  }
  let count = 0;
  for (let t = 0; t < nt; t++) if (alive[t]) count++;
  const out = new Float32Array(count * 9);
  let w = 0;
  for (let t = 0; t < nt; t++) if (alive[t]) for (let k = 0; k < 3; k++) { const v = T[t * 3 + k] * 3; out[w++] = P[v]; out[w++] = P[v + 1]; out[w++] = P[v + 2]; }
  return out;
}

// ---- Off the page's thread -------------------------------------------------------------------------------------------

// makeBuild with the parts made in a worker (sculpt-worker.js): a figure takes seconds. Parts are kept here by their
// shapes and the cell, so a run makes only the parts that changed (a brush stroke remakes one part; moving a part,
// none). A new run stops the one before (its promise never settles), so only the latest recipe is made. Where module
// workers can't load, parts are made on the page.
let worker = null, workerBusy = false, workerFailed = false, jobs = 0;
const kept = new Map(); // key → {positions, notes}, the latest used last
const KEEP = 300;
const keyOf = (p, cell) => cell.toFixed(5) + JSON.stringify(p.shapes);

// prefer: a finer detail to use where it's kept already (after a move or a brush stroke, the parts not changed come
// back at once, at the detail they were). `whole`: every part came at `prefer`.
export async function makeBuildAsync(build, detail, prefer = null) {
  const cell = cellFor(build, detail), fine = prefer ? cellFor(build, prefer) : 0;
  const keys = build.parts.map((p) => (fine && kept.has(keyOf(p, fine)) ? keyOf(p, fine) : keyOf(p, cell)));
  const whole = Boolean(fine) && build.parts.every((p, i) => keys[i] === keyOf(p, fine));
  const missing = [...new Map(build.parts.map((p, i) => [keys[i], p]).filter(([k]) => !kept.has(k))).entries()];
  if (missing.length) {
    const made = await partsElsewhere(missing.map(([, p]) => ({ name: p.name, shapes: p.shapes })), cell);
    missing.forEach(([k], i) => kept.set(k, made[i]));
  }
  const notes = [];
  const parts = build.parts.map((p, i) => {
    const m = kept.get(keys[i]);
    kept.delete(keys[i]); kept.set(keys[i], m);
    notes.push(...m.notes.map((n) => n.replace(/^[^:]*?(?=( comes out|: nothing))/, p.name)));
    return { name: p.name, color: p.color, positions: placed(m.positions, p) };
  });
  while (kept.size > KEEP) kept.delete(kept.keys().next().value);
  notes.push(...fitNotes(build, parts.map((p) => p.positions)));
  return { parts, notes, cell, whole };
}

function partsElsewhere(parts, cell) {
  const here = () => parts.map((p) => makePart(p, cell));
  if (typeof Worker === 'undefined' || workerFailed) return Promise.resolve(here());
  if (worker && workerBusy) { worker.terminate(); worker = null; }
  const id = ++jobs;
  return new Promise((resolve, reject) => {
    try {
      worker = worker || new Worker(new URL('./sculpt-worker.js', import.meta.url), { type: 'module' });
    } catch {
      workerFailed = true;
      resolve(here());
      return;
    }
    workerBusy = true;
    worker.onmessage = (e) => {
      if (e.data.id !== id) return;
      workerBusy = false;
      if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.made);
    };
    worker.onerror = (e) => {
      e.preventDefault?.();
      workerFailed = true;
      workerBusy = false;
      worker = null;
      try { resolve(here()); } catch (err) { reject(err); }
    };
    worker.postMessage({ id, parts, cell });
  });
}
