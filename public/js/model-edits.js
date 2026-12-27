// Edits to an imported model: shapes added to or cut from one of its parts, at exact coordinates in the model file's
// own millimetres. This is how a model made elsewhere is changed here: fill a pocket, cut a nut trap or a hole, add a
// boss, a foot or a rib, engrave a name. The file stays as it came; the edits are kept with the project and applied in
// order every time it's opened, and exports carry the result.
//
// An edit: {name, part, op: "add" | "cut", shape, at: [x, y, z], facing: "+x" | "-x" | "+y" | "-y" | "+z" | "-z",
//           go: "in" | "out", depth, width, height, angle, points?, text?, stroke?, repeat?}
//      or:  {name, part, op: "move", by: [dx, dy, dz], turn?: {axis: "x" | "y" | "z", angle, about?: [x, y, z]}}
//           (the whole part turned about a line through `about`, by default its middle, then shifted `by`)
// The shape (as for marks: rect, circle, slot, hex, ...) is drawn on a surface whose outward side is `facing`, centred
// on `at`, seen from outside (u to the right, v up as you look at that side; for ±z, v = +y), and pushed `depth` mm
// in (into the part) or out (away from it). A cut goes in (a hole, a pocket); an add goes out (a boss, a foot) or in
// (filling a pocket or a hole up to the surface).

import { Solid, Vec, fromTriangles, unionAll } from './csg.js';
import { MARK_SHAPES, TEXT_CHARS, extrude, outline, textQuads } from './marks.js';
import { meshBounds } from './files.js';

export const EDIT_OPS = ['add', 'cut', 'move'];
export const FACINGS = ['+x', '-x', '+y', '-y', '+z', '-z'];
const MAX_EDITS = 60, MAX_SHAPES = 400, MAX_LETTERS = 120;
const OVER = 0.3; // how far a cut starts outside its surface, and an add reaches into the part, so they meet cleanly

// (u, v, w) → model axes for a surface facing each way: u right and v up seen from outside, w outward. Rotations only.
const FRAMES = {
  '+z': [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  '-z': [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
  '-y': [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
  '+y': [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  '+x': [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
  '-x': [[0, -1, 0], [0, 0, 1], [-1, 0, 0]],
};

const num = (v, lo, hi, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};
const round = (n) => Math.round(n * 1000) / 1000;

// The edits as given (by a person or the assistant) → ones that can be built, and what was changed to get there.
// parts = how many parts the model has.
export function normalizeEdits(raw, parts = 1) {
  const problems = [];
  const list = Array.isArray(raw) ? raw : [];
  if (list.length > MAX_EDITS) problems.push(`Only the first ${MAX_EDITS} edits are kept.`);
  let shapes = 0, letters = 0;
  const edits = [];
  for (const [i, e] of list.slice(0, MAX_EDITS).entries()) {
    if (!e || typeof e !== 'object') { problems.push(`Edit ${i + 1} isn't an object: left out.`); continue; }
    const name = String(e.name || `Edit ${i + 1}`).slice(0, 80);
    if (e.op === 'move') {
      const part = Number.isInteger(Number(e.part)) && Number(e.part) >= 0 && Number(e.part) < parts ? Number(e.part) : null;
      if (part === null) { problems.push(`${name}: there is no part ${e.part} to move: left out.`); continue; }
      const vec = (v) => (Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(Number(n))) ? v.map((n) => round(num(n, -5000, 5000, 0))) : null);
      const out = { name, part, op: 'move', by: vec(e.by) || [0, 0, 0] };
      if (e.by !== undefined && !vec(e.by)) problems.push(`${name}: "by" must be [dx, dy, dz].`);
      const t = e.turn;
      if (t && typeof t === 'object' && Number(t.angle)) {
        if (!['x', 'y', 'z'].includes(t.axis)) problems.push(`${name}: a turn's axis is x, y or z; it turns about z.`);
        out.turn = { axis: ['x', 'y', 'z'].includes(t.axis) ? t.axis : 'z', angle: round(num(t.angle, -360, 360, 0)) };
        if (vec(t.about)) out.turn.about = vec(t.about);
      }
      if (!out.turn && out.by.every((n) => n === 0)) { problems.push(`${name}: it doesn't move anything: left out.`); continue; }
      if (e.off) out.off = true;
      edits.push(out);
      continue;
    }
    const at = Array.isArray(e.at) && e.at.length === 3 && e.at.every((n) => Number.isFinite(Number(n))) ? e.at.map((n) => round(num(n, -5000, 5000, 0))) : null;
    if (!at) { problems.push(`${name}: "at" must be [x, y, z]: left out.`); continue; }
    const part = Number.isInteger(Number(e.part)) && Number(e.part) >= 0 && Number(e.part) < parts ? Number(e.part) : 0;
    if (e.part !== undefined && part !== Number(e.part)) problems.push(`${name}: there is no part ${e.part}; it goes on part 0.`);
    const op = EDIT_OPS.includes(e.op) ? e.op : 'cut';
    if (e.op !== undefined && op !== e.op) problems.push(`${name}: op must be add, cut or move.`);
    const facing = FACINGS.includes(e.facing) ? e.facing : '+z';
    if (e.facing !== undefined && facing !== e.facing) problems.push(`${name}: facing must be one of ${FACINGS.join(', ')}.`);
    let shape = MARK_SHAPES.includes(e.shape) ? e.shape : 'rect';
    const go = op === 'cut' ? 'in' : e.go === 'in' ? 'in' : 'out';
    if (op === 'cut' && e.go === 'out') problems.push(`${name}: a cut goes into the part.`);
    const out = { name, part, op, shape, at, facing, go, depth: round(num(e.depth, 0.2, 500, 2)), angle: round(num(e.angle, -360, 360, 0)) };
    if (e.off) out.off = true; // kept, not made (to see the part without it)
    if (shape === 'text') {
      const text = [...String(e.text || '').toUpperCase()].filter((ch) => TEXT_CHARS.includes(ch)).join('').trim().slice(0, 40);
      if (text !== String(e.text || '').toUpperCase().trim()) problems.push(`${name}: only the font's letters are kept ("${text}").`);
      if (!text || letters + text.length > MAX_LETTERS) { problems.push(`${name}: no text left (${MAX_LETTERS} letters in all): left out.`); continue; }
      letters += text.length;
      out.text = text;
      out.height = round(num(e.height, 2, 100, 6));
      out.stroke = round(num(e.stroke, 0.6, out.height / 3, Math.max(0.8, out.height / 7)));
    } else {
      out.width = round(num(e.width, 0.4, 1000, 5));
      out.height = round(num(e.height, 0.4, 1000, out.width));
      if (shape === 'polygon') {
        const pts = (Array.isArray(e.points) ? e.points : []).filter((p) => Array.isArray(p) && p.length >= 2 && p.every((n) => Number.isFinite(Number(n)))).slice(0, 64).map(([x, y]) => [round(num(x, -1000, 1000, 0)), round(num(y, -1000, 1000, 0))]);
        if (pts.length < 3) { problems.push(`${name}: a polygon needs at least 3 points: drawn as a rectangle.`); shape = out.shape = 'rect'; }
        else out.points = pts;
      }
      if (shape === 'ring') out.stroke = round(num(e.stroke, 0.4, Math.min(out.width, out.height) / 2 - 0.2, 1.2));
    }
    const r = e.repeat;
    let copies = 1;
    if (r && typeof r === 'object') {
      out.repeat = { cols: Math.round(num(r.cols, 1, 40, 1)), rows: Math.round(num(r.rows, 1, 40, 1)), du: round(num(r.du, -500, 500, 0)), dv: round(num(r.dv, -500, 500, 0)), stagger: Boolean(r.stagger) };
      copies = out.repeat.cols * out.repeat.rows;
    }
    if (shapes + copies > MAX_SHAPES) { problems.push(`${name}: too many shapes (${MAX_SHAPES} in all): left out.`); continue; }
    shapes += copies;
    edits.push(out);
  }
  return { edits, problems };
}

// The outlines of one edit's shape (one, or several for rings and text), in (u, v), turned and repeated.
function pieces(e) {
  let base;
  if (e.shape === 'text') base = textQuads(e.text, e.height, e.stroke).quads;
  else if (e.shape === 'ring') {
    // A band as segments of quads (no unions needed: each is convex).
    const n = Math.max(16, Math.min(64, Math.round((Math.PI * Math.max(e.width, e.height)) / 1.5)));
    const a = e.width / 2, b = e.height / 2, s = e.stroke;
    base = [];
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * 2 * Math.PI, t1 = ((i + 1) / n) * 2 * Math.PI;
      const p = (t, k) => [(a - k) * Math.cos(t), (b - k) * Math.sin(t)];
      base.push([p(t0, s), p(t1, s), p(t1, 0), p(t0, 0)]);
    }
  } else base = [outline(e.shape, e.width, e.height, e.points)];
  const c = Math.cos((e.angle * Math.PI) / 180), s = Math.sin((e.angle * Math.PI) / 180);
  const turned = base.map((pts) => pts.map(([u, v]) => [u * c - v * s, u * s + v * c]));
  const r = e.repeat || { cols: 1, rows: 1, du: 0, dv: 0 };
  const out = [];
  for (let row = 0; row < r.rows; row++) {
    for (let col = 0; col < r.cols; col++) {
      const du = (col - (r.cols - 1) / 2) * r.du + (r.stagger && row % 2 ? r.du / 2 : 0);
      const dv = (row - (r.rows - 1) / 2) * r.dv;
      for (const pts of turned) out.push(pts.map(([u, v]) => [u + du, v + dv]));
    }
  }
  return out;
}

// One edit as a solid in model coordinates. nudge: a few microns along the surface, to step off coincident faces.
export function editSolid(e, nudge = 0) {
  // w ranges, outward positive: from the surface into the part is negative.
  const [w0, w1] = e.op === 'cut' ? [-e.depth, OVER] : e.go === 'in' ? [-e.depth, 0] : [-OVER, e.depth];
  const [U, V, W] = FRAMES[e.facing];
  // Pieces of one shape may overlap (text strokes, ring segments): unioned first, they're cheap next to the part.
  const parts = pieces(e).map((pts) => extrude(pts.map(([u, v]) => [u + nudge, v + nudge * 0.7]), w0, w1).solid);
  const solid = parts.length === 1 ? parts[0] : unionAll(parts);
  const [x, y, z] = e.at;
  return solid.map((p) => new Vec(
    x + p.x * U[0] + p.y * V[0] + p.z * W[0],
    y + p.x * U[1] + p.y * V[1] + p.z * W[1],
    z + p.x * U[2] + p.y * V[2] + p.z * W[2],
  ));
}

// A part's triangles with its edits made, in order → {positions (closed where the input was), notes, changed}. When
// the result isn't closed (faces exactly coincident), it's made again with the edits nudged a few microns.
export function applyEdits(positions, edits) {
  edits = edits.filter((e) => !e.off);
  if (!edits.length) return { positions, notes: [], changed: false };
  const notes = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    // Moves before the first add or cut change only where the triangles are; the mesh itself is left as it came.
    let pos = positions, solid = null, volume = 0;
    const found = [];
    for (const [k, e] of edits.entries()) {
      if (e.op === 'move') {
        const f = mover(e, solid ? solid.bounds() : meshBounds(pos));
        if (solid) solid = solid.map((v) => { const [x, y, z] = f(v.x, v.y, v.z); return new Vec(x, y, z); });
        else pos = movePositions(pos, f);
        continue;
      }
      if (!solid) { solid = fromTriangles(pos); volume = solid.volume(); }
      const nudge = attempt ? 0.0031 * (((k + 3 * attempt) % 7) + 1) : 0;
      const tool = editSolid(e, nudge);
      const next = e.op === 'cut' ? solid.subtractLocal(tool) : solid.unionLocal(tool);
      const v = next.volume();
      if (Math.abs(v - volume) < 1e-3) found.push(`${e.name}: it doesn't ${e.op === 'cut' ? 'cut into' : 'add to'} the part (it misses it, or the space is already ${e.op === 'cut' ? 'empty' : 'solid'}).`);
      solid = next;
      volume = v;
    }
    if (!solid) return { positions: pos, notes: found, changed: true };
    if (solid.openEdges() === 0 || attempt === 3) {
      if (solid.openEdges() !== 0) found.push('The edited part has a few tiny gaps in its mesh: move edits off the part\'s edges and faces a little, or check it in the slicer before ordering.');
      notes.push(...found);
      return { positions: solid.watertight(), notes, changed: true };
    }
  }
  return { positions, notes, changed: false };
}

// A move as a function of a point: turned about its axis through `about` (by default the middle of `b`), then shifted.
function mover(e, b) {
  const [dx, dy, dz] = e.by;
  if (!e.turn) return (x, y, z) => [x + dx, y + dy, z + dz];
  const c = e.turn.about || [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2);
  const a = (e.turn.angle * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a);
  const [i, j] = { x: [1, 2], y: [2, 0], z: [0, 1] }[e.turn.axis]; // counter-clockwise looking down the axis from its + end
  return (x, y, z) => {
    const p = [x - c[0], y - c[1], z - c[2]];
    const pi = p[i] * co - p[j] * si, pj = p[i] * si + p[j] * co;
    p[i] = pi; p[j] = pj;
    return [p[0] + c[0] + dx, p[1] + c[1] + dy, p[2] + c[2] + dz];
  };
}

function movePositions(pos, f) {
  const out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) { const [x, y, z] = f(pos[i], pos[i + 1], pos[i + 2]); out[i] = x; out[i + 1] = y; out[i + 2] = z; }
  return out;
}

// The flat areas of a part, biggest first: where its surfaces are, exactly, for placing edits. → [{facing, at, area,
// from, to}] (axis-aligned ones as facing "+x"... with the plane's coordinate; others with their normal).
export function flats(positions, limit = 14) {
  const groups = new Map();
  for (let i = 0; i + 8 < positions.length; i += 9) {
    const ax = positions[i], ay = positions[i + 1], az = positions[i + 2];
    const ux = positions[i + 3] - ax, uy = positions[i + 4] - ay, uz = positions[i + 5] - az;
    const vx = positions[i + 6] - ax, vy = positions[i + 7] - ay, vz = positions[i + 8] - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-9) continue;
    nx /= len; ny /= len; nz /= len;
    const d = nx * ax + ny * ay + nz * az;
    const key = `${nx.toFixed(3)},${ny.toFixed(3)},${nz.toFixed(3)},${d.toFixed(2)}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { n: [nx, ny, nz], d, area: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }));
    g.area += len / 2;
    for (let k = 0; k < 9; k++) { const a = k % 3; g.min[a] = Math.min(g.min[a], positions[i + k]); g.max[a] = Math.max(g.max[a], positions[i + k]); }
  }
  return [...groups.values()].filter((g) => g.area > 1).sort((a, b) => b.area - a.area).slice(0, limit).map((g) => {
    const axis = g.n.findIndex((c) => Math.abs(c) > 0.999);
    const out = { area: Math.round(g.area), from: g.min.map((n) => round(n)), to: g.max.map((n) => round(n)) };
    if (axis >= 0) Object.assign(out, { facing: (g.n[axis] > 0 ? '+' : '-') + 'xyz'[axis], at: round(g.d * Math.sign(g.n[axis])) });
    else Object.assign(out, { normal: g.n.map((n) => round(n)), offset: round(g.d) });
    return out;
  });
}

// The model cut by a plane (axis "x" | "y" | "z" at a coordinate) → line segments in the plane's two other axes
// (x: y across, z up; y: x across, z up; z: x across, y up), as [[a0, b0, a1, b1], ...].
export function section(positions, axis, at) {
  const k = 'xyz'.indexOf(axis), [ka, kb] = k === 0 ? [1, 2] : k === 1 ? [0, 2] : [0, 1];
  const segs = [];
  for (let i = 0; i + 8 < positions.length; i += 9) {
    const d = [0, 1, 2].map((j) => positions[i + j * 3 + k] - at);
    const pts = [];
    for (let j = 0; j < 3; j++) {
      const j2 = (j + 1) % 3, d0 = d[j], d1 = d[j2];
      if ((d0 < 0 && d1 >= 0) || (d0 >= 0 && d1 < 0)) {
        const t = d0 / (d0 - d1), p = i + j * 3, q = i + j2 * 3;
        pts.push([positions[p + ka] + t * (positions[q + ka] - positions[p + ka]), positions[p + kb] + t * (positions[q + kb] - positions[p + kb])]);
      }
    }
    if (pts.length === 2) segs.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]]);
  }
  return segs;
}

export function boundsOf(positions) {
  const b = meshBounds(positions);
  return { min: b.min.map(round), max: b.max.map(round) };
}

// applyEdits in a worker when the page can run module workers, else here. → Promise of the same result.
let worker = null, workerFailed = false, nextId = 0;
const waiting = new Map();
export function applyEditsAsync(positions, edits) {
  edits = edits.filter((e) => !e.off);
  if (!edits.length) return Promise.resolve({ positions, notes: [], changed: false });
  if (typeof Worker === 'undefined' || workerFailed) return Promise.resolve(applyEdits(positions, edits));
  if (!worker) {
    try {
      worker = new Worker(new URL('./edits-worker.js', import.meta.url), { type: 'module' });
    } catch {
      workerFailed = true;
      return Promise.resolve(applyEdits(positions, edits));
    }
    worker.onmessage = (e) => {
      const job = waiting.get(e.data.id);
      if (!job) return;
      waiting.delete(e.data.id);
      if (e.data.error) job.reject(new Error(e.data.error));
      else job.resolve({ positions: e.data.positions, notes: e.data.notes, changed: true });
    };
    // A webview that can't load module workers: everything waiting (and all from now on) is done here instead.
    worker.onerror = (e) => {
      e.preventDefault?.();
      workerFailed = true;
      worker = null;
      for (const job of waiting.values()) {
        try { job.resolve(applyEdits(job.positions, job.edits)); } catch (err) { job.reject(err); }
      }
      waiting.clear();
    };
  }
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    waiting.set(id, { resolve, reject, positions, edits });
    worker.postMessage({ id, positions: positions.slice(), edits });
  });
}
