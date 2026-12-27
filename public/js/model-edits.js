// Edits to an imported model: shapes added to or cut from one of its parts, at exact coordinates in the model file's
// own millimetres. This is how a model made elsewhere is changed here: fill a pocket, cut a nut trap or a hole, add a
// boss, a foot or a rib, engrave a name. The file stays as it came; the edits are kept with the project and applied in
// order every time it's opened, and exports carry the result.
//
// An edit: {name, part, op: "add" | "cut", shape, at: [x, y, z], facing: "+x" | "-x" | "+y" | "-y" | "+z" | "-z",
//           go: "in" | "out", depth, width, height, angle, points?, text?, stroke?, repeat?}
//      or:  {name, part, op: "move", by: [dx, dy, dz], turn?: {axis: "x" | "y" | "z", angle, about?: [x, y, z]}}
//           (the whole part turned about a line through `about`, by default its middle, then shifted `by`)
//      or:  {name, part, op: "round" | "chamfer", axis: "x" | "y" | "z", at: [a, b], toward: "+x+y", from, to, size,
//           corner: "outside" | "inside"} (a straight edge along the axis, at the two other coordinates in xyz order,
//           whose open side is `toward`: an outside edge cut round or bevelled, an inside one filled)
//      or:  {name, part, op: "square", axis, at: [a, b], toward, from, to, size} (a rounded outside corner filled out
//           sharp: `at` = where its two flat walls would meet, size ≥ its radius)
//      or:  {name, part, op: "stretch", axis, at, by} (by > 0: by mm put in at the plane, all beyond moved on; by < 0:
//           the slab from at to at + |by| taken out, all beyond moved back; only where nothing but walls along the axis
//           crosses the plane or slab)
//      or:  {name, part, op: "round" | "chamfer", face: "+z", at, size} (the whole outer rim of a flat face, corners
//           included: the face facing that way at that coordinate, whose outline must be convex)
// The shape (as for marks: rect, circle, slot, hex, ...) is drawn on a surface whose outward side is `facing`, centred
// on `at`, seen from outside (u to the right, v up as you look at that side; for ±z, v = +y), and pushed `depth` mm
// in (into the part) or out (away from it). A cut goes in (a hole, a pocket); an add goes out (a boss, a foot) or in
// (filling a pocket or a hole up to the surface).

import { Polygon, Solid, Vec, fromTriangles, openEdgesIn, unionAll } from './csg.js';
import { MARK_SHAPES, TEXT_CHARS, extrude, outline, textQuads } from './marks.js';
import { meshBounds } from './files.js';

export const EDIT_OPS = ['add', 'cut', 'move', 'round', 'chamfer', 'square', 'stretch'];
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
    if (e.op === 'stretch') {
      const part = Number.isInteger(Number(e.part)) && Number(e.part) >= 0 && Number(e.part) < parts ? Number(e.part) : null;
      const axis = ['x', 'y', 'z'].includes(e.axis) ? e.axis : null, at = Number(e.at), by = Number(e.by);
      if (part === null || !axis || !Number.isFinite(at) || !Number.isFinite(by) || Math.abs(by) < 0.05) {
        problems.push(`${name}: a stretch needs "part", "axis" (x, y or z), "at" (the plane's coordinate) and "by" (mm to put in, or to take out when negative, at least 0.05): left out.`);
        continue;
      }
      const out = { name, part, op: 'stretch', axis, at: round(num(at, -5000, 5000, 0)), by: round(num(by, -500, 500, 0)) };
      if (e.off) out.off = true;
      edits.push(out);
      continue;
    }
    if (e.op === 'round' || e.op === 'chamfer' || e.op === 'square') {
      const part = Number.isInteger(Number(e.part)) && Number(e.part) >= 0 && Number(e.part) < parts ? Number(e.part) : 0;
      if (e.part !== undefined && part !== Number(e.part)) problems.push(`${name}: there is no part ${e.part}; it goes on part 0.`);
      if (e.face !== undefined && e.op !== 'square') {
        const at = Number(Array.isArray(e.at) ? e.at[0] : e.at);
        if (!FACINGS.includes(e.face) || !Number.isFinite(at)) { problems.push(`${name}: a rim needs "face" (one of ${FACINGS.join(', ')}) and "at" (the face's coordinate): left out.`); continue; }
        const out = { name, part, op: e.op, face: e.face, at: round(num(at, -5000, 5000, 0)), size: round(num(e.size ?? e.radius, 0.2, 100, 2)) };
        if (e.off) out.off = true;
        edits.push(out);
        continue;
      }
      const axis = ['x', 'y', 'z'].includes(e.axis) ? e.axis : null;
      const at = Array.isArray(e.at) && e.at.length === 2 && e.at.every((n) => Number.isFinite(Number(n))) ? e.at.map((n) => round(num(n, -5000, 5000, 0))) : null;
      const toward = axis && towardOf(e.toward, axis);
      if (!axis || !at || !toward) { problems.push(`${name}: an edge needs "axis" (x, y or z), "at" (its two other coordinates) and "toward" (its open side, such as "+x+y", along the two other axes): left out.`); continue; }
      let from = num(e.from, -5000, 5000, NaN), to = num(e.to, -5000, 5000, NaN);
      if (!Number.isFinite(from) || !Number.isFinite(to)) { problems.push(`${name}: an edge needs "from" and "to" along ${axis}: left out.`); continue; }
      if (from > to) [from, to] = [to, from];
      if (to - from < 0.5) { problems.push(`${name}: the edge is shorter than 0.5 mm: left out.`); continue; }
      const corner = e.corner === 'inside' && e.op !== 'square' ? 'inside' : 'outside';
      const out = { name, part, op: e.op, axis, at, toward, from: round(from), to: round(to), size: round(num(e.size ?? e.radius, 0.2, 100, 2)), corner };
      if (e.off) out.off = true;
      edits.push(out);
      continue;
    }
    const at = Array.isArray(e.at) && e.at.length === 3 && e.at.every((n) => Number.isFinite(Number(n))) ? e.at.map((n) => round(num(n, -5000, 5000, 0))) : null;
    if (!at) { problems.push(`${name}: "at" must be [x, y, z]: left out.`); continue; }
    const part = Number.isInteger(Number(e.part)) && Number(e.part) >= 0 && Number(e.part) < parts ? Number(e.part) : 0;
    if (e.part !== undefined && part !== Number(e.part)) problems.push(`${name}: there is no part ${e.part}; it goes on part 0.`);
    const op = EDIT_OPS.includes(e.op) ? e.op : 'cut';
    if (e.op !== undefined && op !== e.op) problems.push(`${name}: op must be add, cut, move, round or chamfer.`);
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
export function editSolid(e, nudge = 0, part = null) {
  if (e.face) return rimSolid(e, part.watertight(), nudge);
  if (e.op === 'round' || e.op === 'chamfer' || e.op === 'square') return edgeSolid(e, nudge);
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
      if (e.op === 'stretch') {
        try {
          const mapped = stretchPositions(solid ? solid.watertight() : pos, e);
          // Taking a slab out folds what was in it onto the plane: stitched again. Putting one in moves points only.
          if (solid || e.by < 0) { solid = fromTriangles(mapped); volume = solid.volume(); } else pos = mapped;
        } catch (err) {
          if (!(err instanceof EditProblem)) throw err;
          found.push(`${e.name}: ${err.message}`);
        }
        continue;
      }
      if (!solid) { solid = fromTriangles(pos); volume = solid.volume(); }
      const nudge = attempt ? 0.0031 * (((k + 3 * attempt) % 7) + 1) : 0;
      let tool;
      try { tool = editSolid(e, nudge, solid); } catch (err) {
        if (!(err instanceof EditProblem)) throw err;
        found.push(`${e.name}: ${err.message}`);
        continue;
      }
      const cuts = e.op === 'cut' || ((e.op === 'round' || e.op === 'chamfer') && (e.face || e.corner === 'outside'));
      const next = cuts ? solid.subtractLocal(tool) : solid.unionLocal(tool);
      const v = next.volume();
      if (e.op === 'square') {
        if (Math.abs(v - volume) < 1e-3) found.push(`${e.name}: it adds nothing: there's no rounded corner there (check "at" and "toward" against the rounded corners list).`);
      } else if (e.op === 'round' || e.op === 'chamfer') {
        if (Math.abs(v - volume) < 1e-3) found.push(e.face ? `${e.name}: it doesn't touch the part.` : `${e.name}: it doesn't touch the part: there's no ${e.corner} edge there (check "at" and "toward" against the edges list).`);
      } else if (Math.abs(v - volume) < 1e-3) found.push(`${e.name}: it doesn't ${cuts ? 'cut into' : 'add to'} the part (it misses it, or the space is already ${cuts ? 'empty' : 'solid'}).`);
      solid = next;
      volume = v;
    }
    if (!solid) return { positions: pos, notes: found, changed: true };
    // Checked as it's kept and exported (32-bit floats, as STL and the slicer have it), not in doubles.
    const out = solid.watertight(), open = openEdgesIn(out);
    if (open === 0 || attempt === 3) {
      if (open !== 0) found.push('The edited part has a few tiny gaps in its mesh: move edits off the part\'s edges and faces a little, or check it in the slicer before ordering.');
      notes.push(...found);
      return { positions: out, notes, changed: true };
    }
  }
  return { positions, notes, changed: false };
}

// A stretch made on triangles → the moved triangles; an EditProblem when something other than walls along the axis
// would be bent (it crosses the plane, or lies in the slab being taken out).
function stretchPositions(p, e) {
  const k = 'xyz'.indexOf(e.axis), c = e.at, d = Math.abs(e.by), grow = e.by > 0, tol = 1e-6;
  // 0: stays; 1: moves rigidly (by +d or -d); 2: folds onto the plane (inside the slab taken out).
  let lo = Infinity, hi = -Infinity;
  for (let i = k; i < p.length; i += 3) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); }
  if (grow ? c <= lo || c >= hi : c >= hi || c + d <= lo || c < lo)
    throw new EditProblem(`${grow ? `${e.axis} = ${c} doesn't cross the part` : `the slab from ${e.axis} = ${c} to ${round(c + d)} isn't inside the part`} (it runs from ${e.axis} = ${round(lo)} to ${round(hi)}), so nothing changed.`);
  const cls = (w) => (grow ? (w > c + tol ? 1 : 0) : w <= c + tol ? 0 : w >= c + d - tol ? 1 : 2);
  for (let i = 0; i + 8 < p.length; i += 9) {
    const a = cls(p[i + k]), b = cls(p[i + 3 + k]), g = cls(p[i + 6 + k]);
    if (a === b && b === g && a !== 2) continue;
    const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n);
    if (l < 1e-12 || Math.abs(n[k]) / l < 1e-3) continue; // a wall along the axis: it just gets longer or shorter
    const m = [0, 1, 2].map((j) => +((p[i + j] + p[i + 3 + j] + p[i + 6 + j]) / 3).toFixed(2));
    throw new EditProblem(`something that isn't a wall along ${e.axis} ${grow ? `crosses ${e.axis} = ${c}` : `lies between ${e.axis} = ${c} and ${round(c + d)}`} (near (${m.join(', ')})): it would be bent. Choose a plane${grow ? '' : ' and slab'} where only walls running straight along ${e.axis} cross (look at a section through ${e.axis} there).`);
  }
  if (grow) {
    const out = Float32Array.from(p);
    for (let i = k; i < p.length; i += 3) if (p[i] > c + tol) out[i] = p[i] + d;
    return out;
  }
  // Taking a slab out: the triangles split at both planes, those between dropped, those beyond moved back; the two cut
  // edges then meet on the plane (closed up by the stitcher).
  const cut = splitAt(splitAt(p, k, c), k, c + d), out = [];
  for (let i = 0; i + 8 < cut.length; i += 9) {
    const mid = (cut[i + k] + cut[i + 3 + k] + cut[i + 6 + k]) / 3;
    if (mid > c + tol && mid < c + d - tol) continue;
    for (let j = 0; j < 9; j++) out.push(j % 3 === k && cut[i + j] >= c + d - tol ? cut[i + j] - d : cut[i + j]);
  }
  return new Float32Array(out);
}

// Triangles split by the plane (axis k at w): each piece on one side (points on the plane in both). The point where an
// edge crosses is worked out the same way from both triangles that share it.
function splitAt(p, k, w) {
  const out = [], tol = 1e-7;
  const cross = (a, b) => {
    const [P, Q] = a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2]))) ? [a, b] : [b, a];
    const t = (w - P[k]) / (Q[k] - P[k]);
    const r = [0, 1, 2].map((j) => P[j] + t * (Q[j] - P[j]));
    r[k] = w;
    return r;
  };
  for (let i = 0; i + 8 < p.length; i += 9) {
    const v = [0, 3, 6].map((j) => [p[i + j], p[i + j + 1], p[i + j + 2]]);
    const sd = v.map((q) => q[k] - w);
    if (sd.every((x) => x >= -tol) || sd.every((x) => x <= tol)) { for (let j = 0; j < 9; j++) out.push(p[i + j]); continue; }
    const front = [], back = [];
    for (let j = 0; j < 3; j++) {
      const a = v[j], b = v[(j + 1) % 3], sa = sd[j], sb = sd[(j + 1) % 3];
      if (sa >= -tol) front.push(a);
      if (sa <= tol) back.push(a);
      if ((sa > tol && sb < -tol) || (sa < -tol && sb > tol)) { const x = cross(a, b); front.push(x); back.push(x); }
    }
    for (const poly of [front, back])
      for (let j = 1; j + 1 < poly.length; j++) out.push(...poly[0], ...poly[j], ...poly[j + 1]);
  }
  return new Float32Array(out);
}

// Rounded outside corners along x, y or z, read from the flat faces: two perpendicular faces that both stop about the
// same distance short of the other's plane → [{axis, at: [a, b] (where the planes meet), toward, radius, from, to}].
export function corners(positions, limit = 12) {
  const fl = flats(positions, 80).filter((f) => f.facing);
  const out = [];
  for (const f1 of fl) for (const f2 of fl) {
    const i = 'xyz'.indexOf(f1.facing[1]), j = 'xyz'.indexOf(f2.facing[1]);
    if (i >= j) continue;
    const s1 = f1.facing[0] === '+' ? 1 : -1, s2 = f2.facing[0] === '+' ? 1 : -1;
    const g1 = s2 > 0 ? f2.at - f1.to[j] : f1.from[j] - f2.at; // how far f1 stops short of f2's plane
    const g2 = s1 > 0 ? f1.at - f2.to[i] : f2.from[i] - f1.at;
    if (!(g1 > 0.2 && g2 > 0.2 && g1 < 40 && g2 < 40) || Math.abs(g1 - g2) > 0.25 * Math.max(g1, g2) + 0.05) continue;
    const k = 3 - i - j, from = Math.max(f1.from[k], f2.from[k]), to = Math.min(f1.to[k], f2.to[k]);
    if (to - from < 2) continue;
    const at = [], toward = [];
    at[i < j ? 0 : 1] = f1.at; at[i < j ? 1 : 0] = f2.at;
    const tw = { [i]: s1, [j]: s2 };
    const [a, b] = [Math.min(i, j), Math.max(i, j)];
    out.push({ axis: 'xyz'[k], at: [round(tw[a] === s1 && a === i ? f1.at : f2.at), round(b === j ? f2.at : f1.at)], toward: (tw[a] > 0 ? '+' : '-') + 'xyz'[a] + (tw[b] > 0 ? '+' : '-') + 'xyz'[b], radius: round((g1 + g2) / 2), from: round(from), to: round(to) });
  }
  return out.sort((x, y) => (y.to - y.from) - (x.to - x.from)).slice(0, limit);
}

// The two axes across an edge along `axis`, in xyz order.
const ACROSS = { x: [1, 2], y: [0, 2], z: [0, 1] };

// "+x+y" (or [sx, sy, sz]) → the signs along the edge's two other axes, [sa, sb]; null when it doesn't name both.
function towardOf(t, axis) {
  const [a, b] = ACROSS[axis], signs = [0, 0, 0];
  if (Array.isArray(t) && t.length === 3) t.forEach((n, k) => { signs[k] = Math.sign(Number(n) || 0); });
  else if (typeof t === 'string') for (const m of t.matchAll(/([+-])\s*([xyz])/g)) signs['xyz'.indexOf(m[2])] = m[1] === '+' ? 1 : -1;
  if (!signs[a] || !signs[b]) return null;
  return (signs[a] > 0 ? '+' : '-') + 'xyz'[a] + (signs[b] > 0 ? '+' : '-') + 'xyz'[b];
}

// The tool for rounding or bevelling an edge: a prism along it of what goes (outside: the corner past the curve) or
// what's added (inside: the corner's fill), in (p, q) across the edge with the open side toward +p, +q.
function edgeSolid(e, nudge) {
  const r = e.size, o = OVER, inside = e.corner === 'inside', h = 0.01;
  // A curve tangent to the faces leaves hair-thin slivers the stitcher drops (gaps): the arc's radius is a little
  // bigger (same centre), so it crosses each face at about 10° a few hundredths of a millimetre from the tangent line.
  const R = r + Math.max(0.02, 0.015 * r);
  const n = Math.min(32, Math.max(8, Math.ceil(r * 4)));
  const arc = (cx, cy, t0, t1) => [...Array(n + 1)].map((_, i) => { const t = t0 + ((t1 - t0) * i) / n; return [cx + R * Math.cos(t), cy + R * Math.sin(t)]; });
  const s = (r + h) / R, c = Math.sqrt(1 - s * s);
  let pq;
  // Square: the triangle between the two walls' planes and the chord past the curve, which lies in the material (so the
  // fill meets the part only inside it and on the walls' own planes, never along the curve).
  if (e.op === 'square') pq = [[0, 0], [-r, 0], [0, -r]];
  else if (!inside && e.op === 'round') // from just above the face q = 0 round to just past the face p = 0
    pq = [[o, o], [-r + R * c, o], ...arc(-r, -r, Math.atan2(s, c), Math.atan2(c, s)), [o, -r + R * c]];
  else if (!inside) pq = [[o, o], [-r - h, o], [-r - h, h], [h, -r - h], [o, -r - h]];
  else if (e.op === 'round') // the fill: outside the circle, its ends just inside the material
    pq = [[-o, r - R * c], [-o, -o], [r - R * c, -o], ...arc(r, r, Math.atan2(-s, -c), Math.atan2(-c, -s))];
  else pq = [[-o, r + h], [-o, -o], [r + h, -o], [r + h, -h], [-h, r + h]];
  const [ka, kb] = ACROSS[e.axis], kw = 'xyz'.indexOf(e.axis);
  const sa = e.toward[0] === '+' ? 1 : -1, sb = e.toward[2] === '+' ? 1 : -1;
  // It stops just short of the edge's ends: its end faces then cross only the flat faces beside the edge. Run on
  // into a curved corner, they cross its facets at an angle the stitcher can't always close.
  // A square fills a whole corner, so it does run to the end faces (flush with them: their outline then takes the
  // sharp corner, and a rim edit after it follows that).
  const end = e.op === 'square' ? nudge * 3 : 0.05 + nudge * 3;
  const [w0, w1] = [e.from + end, e.to - end];
  const { solid } = extrude(pq.map(([p, q]) => [e.at[0] + sa * (p + nudge), e.at[1] + sb * (q + nudge * 0.7)]), w0, w1);
  // (a, b, w) → (x, y, z); along y that's a mirror (a = x, b = z), so the faces are turned back the right way round.
  const to = (v) => { const c = [0, 0, 0]; c[ka] = v.x; c[kb] = v.y; c[kw] = v.z; return new Vec(c[0], c[1], c[2]); };
  const flip = e.axis === 'y';
  return new Solid(solid.polygons.map((poly) => { const vs = poly.vertices.map(to); return new poly.constructor(flip ? vs.reverse() : vs); }));
}

// Why an edit can't be made on this part (said in the notes; the other edits go on).
export class EditProblem extends Error {}

// The tool for rounding or bevelling the whole outer rim of a flat face: a ring lofted through copies of the face's
// outline set in along the curve (convex outlines only: their insets stay simple), crossing the walls and the face
// at a slight angle as the edge tool does.
function rimSolid(e, positions, nudge) {
  const [U, V, W] = FRAMES[e.face], k = W.findIndex((c) => c !== 0), wTop = e.at * W[k];
  const dot = (A, i) => A[0] * positions[i] + A[1] * positions[i + 1] + A[2] * positions[i + 2];
  const pts = [], directed = new Map();
  const key = (q) => `${Math.round(q[0] * 1e4)},${Math.round(q[1] * 1e4)}`;
  let area = 0;
  for (let i = 0; i + 8 < positions.length; i += 9) {
    const ux = positions[i + 3] - positions[i], uy = positions[i + 4] - positions[i + 1], uz = positions[i + 5] - positions[i + 2];
    const vx = positions[i + 6] - positions[i], vy = positions[i + 7] - positions[i + 1], vz = positions[i + 8] - positions[i + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n);
    if (l < 1e-12 || (n[0] * W[0] + n[1] * W[1] + n[2] * W[2]) / l < 0.9999) continue;
    if ([0, 3, 6].some((j) => Math.abs(dot(W, i + j) - wTop) > 0.01)) continue;
    area += l / 2;
    const t = [0, 3, 6].map((j) => [dot(U, i + j), dot(V, i + j)]);
    pts.push(...t);
    for (let j = 0; j < 3; j++) directed.set(key(t[j]) + '>' + key(t[(j + 1) % 3]), [t[j], t[(j + 1) % 3]]);
  }
  if (area < 1) throw new EditProblem(`there's no flat face facing ${e.face} at ${'xyz'[k]} = ${e.at} (take it from the flat surfaces).`);
  // The face's outer rim: its boundary edges chained into loops, the biggest; it must be (about) its own hull.
  const next = new Map();
  for (const [k, [a, b]] of directed) {
    const [ka, kb] = k.split('>');
    if (!directed.has(kb + '>' + ka)) (next.get(ka) || next.set(ka, []).get(ka)).push([kb, a]);
  }
  let outerArea = 0, outerPts = [];
  for (const start of [...next.keys()]) {
    const loop = [];
    let at = start;
    while (next.get(at)?.length && loop.length < 100000) {
      const [to, q] = next.get(at).pop();
      loop.push(q);
      at = to;
      if (at === start) break;
    }
    const a = Math.abs(polyArea(loop));
    if (loop.length >= 3 && a > outerArea) { outerArea = a; outerPts = loop; }
  }
  const hull = convexHull(outerPts.length ? outerPts : pts);
  const hullArea = Math.abs(polyArea(hull));
  if (outerArea < hullArea * 0.98) throw new EditProblem('the face\'s outline isn\'t convex enough to follow (its rim goes in and out): round its straight edges instead.');
  const r = e.size, o = OVER, h = 0.01, R = r + Math.max(0.02, 0.015 * r);
  // Layers: [inset, height below the face], from just outside the wall to just above the face.
  let layers;
  if (e.op === 'chamfer') layers = [[-h, r + h], [r + h, -h]];
  else {
    const s = (r + h) / R, f0 = Math.acos(s), f1 = Math.asin(s), n = Math.min(24, Math.max(8, Math.ceil(r * 4)));
    layers = [...Array(n + 1)].map((_, i) => { const f = f0 + ((f1 - f0) * i) / n; return [r - R * Math.cos(f), r - R * Math.sin(f)]; });
  }
  const rings = layers.map(([d, t]) => ({ ring: inset(hull, d - nudge), w: wTop - t }));
  if (rings.some((x) => !x.ring)) throw new EditProblem(`its corners are tighter than ${r} mm: use a smaller size.`);
  const outer = inset(hull, -o), w0 = rings[0].w, w1 = rings[rings.length - 1].w, m = hull.length;
  // Built from the face's own outline, the ring's corner lines would run through the part's facet edges exactly
  // (where the BSP can't decide): the whole ring is shifted sideways a few microns (never under ~2 µm).
  const su = 0.0041 + nudge, sv = 0.0029 + nudge * 0.6;
  const P = (q, w) => { const a = q[0] + su, b = q[1] + sv; return new Vec(U[0] * a + V[0] * b + W[0] * w, U[1] * a + V[1] * b + W[1] * w, U[2] * a + V[2] * b + W[2] * w); };
  const polys = [];
  const quad = (a, b, c, d) => {
    for (const t of [[a, b, c], [a, c, d]]) {
      const n = t[1].minus(t[0]).cross(t[2].minus(t[0]));
      if (n.length() > 1e-10) polys.push(new Polygon(t));
    }
  };
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    quad(P(outer[i], w0), P(outer[j], w0), P(outer[j], w1), P(outer[i], w1)); // the outside, facing out
    quad(P(outer[j], w0), P(outer[i], w0), P(rings[0].ring[i], w0), P(rings[0].ring[j], w0)); // the bottom, facing down
    quad(P(outer[i], w1), P(outer[j], w1), P(rings.at(-1).ring[j], w1), P(rings.at(-1).ring[i], w1)); // the top, facing up
    for (let l = 0; l + 1 < rings.length; l++) { // the curve, facing in
      const A = rings[l], B = rings[l + 1];
      quad(P(A.ring[j], A.w), P(A.ring[i], A.w), P(B.ring[i], B.w), P(B.ring[j], B.w));
    }
  }
  return new Solid(polys);
}

// Convex hull (counter-clockwise, no collinear points) of [u, v] points.
function convexHull(points) {
  const p = [...new Map(points.map((q) => [`${Math.round(q[0] * 1e4)},${Math.round(q[1] * 1e4)}`, q])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), q) <= 1e-9) lower.pop(); lower.push(q); }
  for (const q of p.slice().reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), q) <= 1e-9) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

function polyArea(p) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
  return a / 2;
}

// A convex counter-clockwise outline moved in by d (out when negative), each edge parallel to where it was; null when
// an edge would turn round (corners tighter than d).
function inset(p, d) {
  const m = p.length, out = [];
  for (let i = 0; i < m; i++) {
    const a = p[(i + m - 1) % m], b = p[i], c = p[(i + 1) % m];
    const e1 = [b[0] - a[0], b[1] - a[1]], e2 = [c[0] - b[0], c[1] - b[1]], l1 = Math.hypot(...e1), l2 = Math.hypot(...e2);
    const n1 = [-e1[1] / l1, e1[0] / l1], n2 = [-e2[1] / l2, e2[0] / l2], k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    out.push([b[0] + (d * (n1[0] + n2[0])) / k, b[1] + (d * (n1[1] + n2[1])) / k]);
  }
  for (let i = 0; i < m; i++) {
    const a = p[i], b = p[(i + 1) % m], A = out[i], B = out[(i + 1) % m];
    if ((b[0] - a[0]) * (B[0] - A[0]) + (b[1] - a[1]) * (B[1] - A[1]) <= 0) return null;
  }
  return out;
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

// The straight, sharp edges of a part along x, y or z (where to round or bevel), longest first → [{axis, at: [a, b],
// from, to, corner: "outside" | "inside", toward: "+x+y" (the open side), angle (between the faces' normals)}].
// Edges of facets under 40° (curves, already-rounded edges) are left out.
export function edges(positions, limit = 24) {
  const key = (i) => `${Math.round(positions[i] * 1e4)},${Math.round(positions[i + 1] * 1e4)},${Math.round(positions[i + 2] * 1e4)}`;
  const normal = (i) => {
    const ux = positions[i + 3] - positions[i], uy = positions[i + 4] - positions[i + 1], uz = positions[i + 5] - positions[i + 2];
    const vx = positions[i + 6] - positions[i], vy = positions[i + 7] - positions[i + 1], vz = positions[i + 8] - positions[i + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n);
    return l > 1e-12 ? n.map((c) => c / l) : null;
  };
  const sides = new Map();
  for (let i = 0; i + 8 < positions.length; i += 9) {
    const n = normal(i);
    if (!n) continue;
    for (let j = 0; j < 3; j++) {
      const p = i + j * 3, q = i + ((j + 1) % 3) * 3, r = i + ((j + 2) % 3) * 3;
      const d = [0, 1, 2].map((k) => positions[q + k] - positions[p + k]), len = Math.hypot(...d);
      const axis = d.findIndex((c) => Math.abs(c) > len * 0.9999);
      if (axis < 0 || len < 1e-4) continue;
      const kp = key(p), kq = key(q), k = kp < kq ? kp + '|' + kq : kq + '|' + kp;
      let s = sides.get(k);
      if (!s) sides.set(k, (s = { axis, p, q, faces: [] }));
      s.faces.push({ n, r });
    }
  }
  const runs = new Map();
  for (const s of sides.values()) {
    if (s.faces.length !== 2) continue;
    const [f1, f2] = s.faces, dot = f1.n[0] * f2.n[0] + f1.n[1] * f2.n[1] + f1.n[2] * f2.n[2];
    const angle = (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
    if (angle < 40) continue;
    const behind = [0, 1, 2].reduce((t, k) => t + f1.n[k] * (positions[f2.r + k] - positions[s.p + k]), 0);
    const [ka, kb] = s.axis === 0 ? [1, 2] : s.axis === 1 ? [0, 2] : [0, 1];
    const bis = [f1.n[ka] + f2.n[ka], f1.n[kb] + f2.n[kb]];
    if (Math.abs(bis[0]) < 0.2 || Math.abs(bis[1]) < 0.2) continue; // its open side isn't along both axes
    const corner = behind < 0 ? 'outside' : 'inside';
    const toward = (bis[0] > 0 ? '+' : '-') + 'xyz'[ka] + (bis[1] > 0 ? '+' : '-') + 'xyz'[kb];
    const a = round(positions[s.p + ka]), b = round(positions[s.p + kb]);
    const w0 = Math.min(positions[s.p + s.axis], positions[s.q + s.axis]), w1 = Math.max(positions[s.p + s.axis], positions[s.q + s.axis]);
    const id = `${s.axis}|${a}|${b}|${corner}|${toward}`;
    let list = runs.get(id);
    if (!list) runs.set(id, (list = { axis: 'xyz'[s.axis], at: [a, b], corner, toward, angle: Math.round(angle), spans: [] }));
    list.spans.push([w0, w1]);
  }
  const out = [];
  for (const g of runs.values()) {
    g.spans.sort((x, y) => x[0] - y[0]);
    let cur = null;
    for (const [w0, w1] of g.spans) {
      if (cur && w0 <= cur[1] + 0.01) cur[1] = Math.max(cur[1], w1);
      else { if (cur) out.push({ ...g, from: cur[0], to: cur[1] }); cur = [w0, w1]; }
    }
    if (cur) out.push({ ...g, from: cur[0], to: cur[1] });
  }
  return out.filter((e) => e.to - e.from >= 2).sort((x, y) => (y.to - y.from) - (x.to - x.from)).slice(0, limit)
    .map(({ spans, ...e }) => ({ ...e, from: round(e.from), to: round(e.to) }));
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
