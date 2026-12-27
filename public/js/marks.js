// Marks: shapes engraved into, raised from, or cut through a face of the case (logos, labels, patterns, grilles,
// windows). Each mark is drawn flat in its face's own (u, v) plane, extruded along the face's normal and placed on the
// case; enclosure.js unions or subtracts the result. Also the vent patterns, which are marks the case makes itself.
//
// Faces, as seen from outside: top (u = x to the right, v = y to the back, seen from above), bottom (seen from below:
// u runs the other way in x), front / back / left / right (u left to right as you face that side, v = height above the
// inside of the floor). The lid is the top; every other face is the base.

import { Polygon, Solid, Vec, unionAll } from './csg.js';

const CUT = 0.01;
const SKIN = 0.2; // raised marks start this far inside the surface, so they join it solidly

export const MARK_SHAPES = ['rect', 'circle', 'slot', 'hex', 'triangle', 'diamond', 'star', 'ring', 'polygon', 'text'];
export const MARK_MODES = ['engrave', 'raise', 'cut'];

// ---- Outlines (u, v), centred on 0 ------------------------------------------------------------------------------------

function circlePts(r, n, start = 0) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = start + (i / n) * Math.PI * 2;
    pts.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return pts;
}

const scaleTo = (pts, w, h) => {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const sx = w / (x1 - x0 || 1), sy = h / (y1 - y0 || 1), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return pts.map(([x, y]) => [(x - cx) * sx, (y - cy) * sy]);
};

// The outline of one shape, w × h. Ring and text aren't single outlines: see pieces().
export function outline(shape, w, h, points) {
  switch (shape) {
    case 'circle': return scaleTo(circlePts(1, Math.max(12, Math.min(48, Math.round((Math.PI * Math.max(w, h)) / 1.2)))), w, h);
    case 'hex': return scaleTo(circlePts(1, 6), w, h);
    case 'triangle': return scaleTo([[0, 1], [-0.866, -0.5], [0.866, -0.5]], w, h);
    case 'diamond': return [[0, -h / 2], [w / 2, 0], [0, h / 2], [-w / 2, 0]];
    case 'star': {
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + (i / 10) * Math.PI * 2, r = i % 2 ? 0.42 : 1;
        pts.push([r * Math.cos(a), r * Math.sin(a)]);
      }
      return scaleTo(pts, w, h);
    }
    case 'slot': {
      if (w < h) return rotate(outline('slot', h, w), 90);
      const r = h / 2, a = w / 2 - r, pts = [];
      for (let i = 0; i <= 12; i++) { const t = -Math.PI / 2 + (i / 12) * Math.PI; pts.push([a + r * Math.cos(t), r * Math.sin(t)]); }
      for (let i = 0; i <= 12; i++) { const t = Math.PI / 2 + (i / 12) * Math.PI; pts.push([-a + r * Math.cos(t), r * Math.sin(t)]); }
      return pts;
    }
    case 'polygon': return points && points.length >= 3 ? points.map(([x, y]) => [x, y]) : [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
    default: return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  }
}

// ---- A single-stroke font: polylines on a 4 × 6 grid, y up ------------------------------------------------------------

const GLYPHS = {
  A: '0,0 0,4 2,6 4,4 4,0;0,3 4,3', B: '0,0 0,6 3,6 4,5 4,4 3,3 0,3;3,3 4,2 4,1 3,0 0,0', C: '4,6 1,6 0,5 0,1 1,0 4,0',
  D: '0,0 0,6 3,6 4,5 4,1 3,0 0,0', E: '4,6 0,6 0,0 4,0;0,3 3,3', F: '4,6 0,6 0,0;0,3 3,3',
  G: '4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1 4,3 2,3', H: '0,0 0,6;4,0 4,6;0,3 4,3', I: '1,6 3,6;2,6 2,0;1,0 3,0',
  J: '4,6 4,1 3,0 1,0 0,1', K: '0,0 0,6;4,6 0,2;1,3 4,0', L: '0,6 0,0 4,0', M: '0,0 0,6 2,3 4,6 4,0', N: '0,0 0,6 4,0 4,6',
  O: '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0', P: '0,0 0,6 3,6 4,5 4,4 3,3 0,3', Q: '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0;2,2 4,0',
  R: '0,0 0,6 3,6 4,5 4,4 3,3 0,3;2,3 4,0', S: '4,5 3,6 1,6 0,5 0,4 1,3 3,3 4,2 4,1 3,0 1,0 0,1', T: '0,6 4,6;2,6 2,0',
  U: '0,6 0,1 1,0 3,0 4,1 4,6', V: '0,6 2,0 4,6', W: '0,6 1,0 2,3 3,0 4,6', X: '0,0 4,6;0,6 4,0', Y: '0,6 2,3 4,6;2,3 2,0',
  Z: '0,6 4,6 0,0 4,0', 0: '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0;1,1 3,5', 1: '1,5 2,6 2,0;1,0 3,0', 2: '0,5 1,6 3,6 4,5 4,4 0,0 4,0',
  3: '0,5 1,6 3,6 4,5 4,4 3,3 4,2 4,1 3,0 1,0 0,1;1,3 3,3', 4: '3,0 3,6 0,2 4,2', 5: '4,6 0,6 0,3 3,3 4,2 4,1 3,0 0,0',
  6: '4,6 1,6 0,5 0,1 1,0 3,0 4,1 4,2 3,3 0,3', 7: '0,6 4,6 1,0', 8: '1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3 1,3 0,2 0,1 1,0 3,0 4,1 4,2 3,3',
  9: '0,0 3,0 4,1 4,5 3,6 1,6 0,5 0,4 1,3 4,3', '-': '1,3 3,3', '+': '1,3 3,3;2,2 2,4', '.': '1.6,0 2.4,0', ',': '2,0.6 1.4,-0.6',
  ':': '2,0.5 2,1.3;2,3.7 2,4.5', '/': '0,0 4,6', '!': '2,6 2,2;2,0 2,0.8', '?': '0,5 1,6 3,6 4,5 4,4 2,3 2,2;2,0 2,0.8',
  "'": '2,6 2,4.8', '#': '1,0 1,6;3,0 3,6;0,2 4,2;0,4 4,4', '(': '3,6 2,5 2,1 3,0', ')': '1,6 2,5 2,1 1,0', '=': '0,2 4,2;0,4 4,4',
  '_': '0,0 4,0', '*': '2,1.5 2,4.5;0.7,2.2 3.3,3.8;0.7,3.8 3.3,2.2', '<': '4,5 0,3 4,1', '>': '0,5 4,3 0,1', '%': '0,0 4,6;0,6 1,6 1,5 0,5 0,6;3,1 4,1 4,0 3,0 3,1',
  '&': '4,0 1,4 1,5 2,6 3,5 3,4 0,2 0,1 1,0 2,0 4,2', '@': '3,2 2,2 2,4 3,4 3,2 4,2 4,5 3,6 1,6 0,5 0,1 1,0 4,0',
};
const PARSED = Object.fromEntries(Object.entries(GLYPHS).map(([k, s]) => [k, s.split(';').map((line) => line.split(' ').map((p) => p.split(',').map(Number)))]));
export const TEXT_CHARS = Object.keys(GLYPHS).join('') + ' ';

// Text → stroke quads (each a convex outline), centred on 0, `h` tall, strokes `stroke` wide.
export function textQuads(text, h, stroke) {
  const s = h / 6, chars = [...text.toUpperCase()];
  const width = (chars.length * 6 - 2) * s;
  const quads = [];
  chars.forEach((ch, i) => {
    const lines = PARSED[ch];
    if (!lines) return;
    const ox = -width / 2 + i * 6 * s, oy = -h / 2;
    for (const line of lines) {
      for (let k = 0; k + 1 < line.length; k++) {
        const ax = ox + line[k][0] * s, ay = oy + line[k][1] * s, bx = ox + line[k + 1][0] * s, by = oy + line[k + 1][1] * s;
        let dx = bx - ax, dy = by - ay;
        const len = Math.hypot(dx, dy) || 1;
        dx /= len; dy /= len;
        const e = stroke / 2, px = -dy * e, py = dx * e;
        quads.push([[ax - dx * e - px, ay - dy * e - py], [bx + dx * e - px, by + dy * e - py], [bx + dx * e + px, by + dy * e + py], [ax - dx * e + px, ay - dy * e + py]]);
      }
    }
  });
  return { quads, width };
}

// The strokes of a line of text, centred on (0, 0): [[ax, ay, bx, by], ...] (the centre lines; letters h tall).
export function textSegments(text, h) {
  const s = h / 6, chars = [...String(text).toUpperCase()], width = (chars.length * 6 - 2) * s, out = [];
  chars.forEach((ch, i) => {
    for (const line of PARSED[ch] || []) for (let k = 0; k + 1 < line.length; k++)
      out.push([-width / 2 + i * 6 * s + line[k][0] * s, -h / 2 + line[k][1] * s, -width / 2 + i * 6 * s + line[k + 1][0] * s, -h / 2 + line[k + 1][1] * s]);
  });
  return out;
}

export function textWidth(text, h) {
  return ([...text].length * 6 - 2) * (h / 6);
}

// ---- Extrusion of any simple outline ----------------------------------------------------------------------------------

const area2 = (pts) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length]; a += x0 * y1 - x1 * y0; }
  return a;
};

// Ear clipping: triangles of a simple polygon (counter-clockwise). Null when it isn't simple.
export function triangulate(pts) {
  const idx = pts.map((_, i) => i), tris = [];
  const cross = (a, b, c) => (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]);
  const inside = (p, a, b, c) => {
    const [px, py] = pts[p];
    const s = (i, j) => (pts[j][0] - pts[i][0]) * (py - pts[i][1]) - (pts[j][1] - pts[i][1]) * (px - pts[i][0]);
    return s(a, b) >= -1e-12 && s(b, c) >= -1e-12 && s(c, a) >= -1e-12;
  };
  let guard = 0;
  while (idx.length > 3 && guard++ < 10000) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (cross(a, b, c) <= 1e-12) continue;
      if (idx.some((p) => p !== a && p !== b && p !== c && inside(p, a, b, c))) continue;
      tris.push([a, b, c]);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) return null;
  }
  if (idx.length === 3) tris.push(idx.slice());
  return tris;
}

function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

// Points closer than 1 µm to the one before are dropped (a closed outline may repeat its first point).
function tidy(pts) {
  const out = [];
  for (const p of pts) if (!out.length || Math.hypot(p[0] - out.at(-1)[0], p[1] - out.at(-1)[1]) > 1e-3) out.push(p);
  while (out.length > 3 && Math.hypot(out[0][0] - out.at(-1)[0], out[0][1] - out.at(-1)[1]) <= 1e-3) out.pop();
  return out;
}

// An outline (any simple polygon) from w = w0 up to w1, in local (u, v, w). → {solid, fixed}: fixed = it wasn't simple,
// so its convex hull was used.
export function extrude(points, w0, w1) {
  let pts = tidy(points);
  if (area2(pts) < 0) pts = pts.reverse();
  let tris = triangulate(pts), fixed = false;
  if (!tris) { pts = hull(pts); tris = triangulate(pts); fixed = true; }
  const V = (i, w) => new Vec(pts[i][0], pts[i][1], w);
  const polys = [];
  for (const [a, b, c] of tris) {
    polys.push(new Polygon([V(a, w1), V(b, w1), V(c, w1)]));
    polys.push(new Polygon([V(c, w0), V(b, w0), V(a, w0)]));
  }
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    polys.push(new Polygon([V(i, w0), V(j, w0), V(j, w1), V(i, w1)]));
  }
  return { solid: new Solid(polys), fixed };
}

// ---- Faces --------------------------------------------------------------------------------------------------------------

// Local (u, v, w: outward from the surface) → case coordinates. Every mapping is a rotation, so windings stay right.
export function placer(face, m, c) {
  const hx = m.outerW / 2, hy = m.outerD / 2, z = (v) => c.floor + v;
  switch (face) {
    case 'top': return (p) => new Vec(p.x, p.y, m.height + p.z);
    case 'bottom': return (p) => new Vec(-p.x, p.y, -p.z);
    case 'front': return (p) => new Vec(p.x, -hy - p.z, z(p.y));
    case 'back': return (p) => new Vec(-p.x, hy + p.z, z(p.y));
    case 'right': return (p) => new Vec(hx + p.z, p.x, z(p.y));
    default: return (p) => new Vec(-hx - p.z, -p.x, z(p.y));
  }
}

// How far a face reaches in u and v (the flat part, inside the rounded corners), and how thick it is.
export function faceArea(face, m, c) {
  const flatW = Math.max(0, m.outerW - 2 * c.corner), flatD = Math.max(0, m.outerD - 2 * c.corner);
  switch (face) {
    case 'top': case 'bottom': return { u: [-m.outerW / 2, m.outerW / 2], v: [-m.outerD / 2, m.outerD / 2], thick: face === 'top' ? c.top : c.floor, round: c.corner };
    case 'front': case 'back': return { u: [-flatW / 2, flatW / 2], v: [-c.floor, m.innerTop - c.floor], thick: c.wall, round: 0 };
    default: return { u: [-flatD / 2, flatD / 2], v: [-c.floor, m.innerTop - c.floor], thick: c.wall, round: 0 };
  }
}

// ---- Marks → solids -----------------------------------------------------------------------------------------------------

const rotate = (pts, deg) => {
  if (!deg) return pts;
  const a = (deg * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a);
  return pts.map(([x, y]) => [x * co - y * si, x * si + y * co]);
};
const shift = (pts, du, dv) => pts.map(([x, y]) => [x + du, y + dv]);

// One mark's flat pieces at the origin: [{pts, hole?}] (a ring is an outline with a hole in it).
function pieces(mark) {
  if (mark.shape === 'text') return textQuads(mark.text, mark.height, mark.stroke).quads.map((pts) => ({ pts }));
  if (mark.shape === 'ring') {
    const t = Math.min(mark.stroke, Math.min(mark.width, mark.height) / 2 - 0.4);
    return [{ pts: outline('circle', mark.width, mark.height), hole: outline('circle', mark.width - 2 * t, mark.height - 2 * t) }];
  }
  return [{ pts: outline(mark.shape, mark.width, mark.height, mark.points) }];
}

// The places a mark is repeated at (a grid centred on its u, v).
function spots(mark) {
  const r = mark.repeat || { cols: 1, rows: 1, du: 0, dv: 0 };
  const out = [];
  for (let j = 0; j < r.rows; j++) for (let i = 0; i < r.cols; i++) {
    out.push([mark.u + (i - (r.cols - 1) / 2) * r.du + (r.stagger && j % 2 ? r.du / 2 : 0), mark.v + (j - (r.rows - 1) / 2) * r.dv, i, j]);
  }
  return out;
}

// marks (normalized) → {lid: {add, cut}, base: {add, cut}, notes}. Solids in case coordinates.
export function markSolids(marks, m, c, seed = 0) {
  const out = { lid: { add: [], cut: [] }, base: { add: [], cut: [] }, notes: [] };
  marks.forEach((mark, k) => {
    const area = faceArea(mark.face, m, c);
    // How deep, in local w: engrave goes into the face, raise stands out of it, cut goes through.
    // Each mark overshoots the surface by its own amount, so no two cutters share a face exactly.
    const over = CUT * (1.3 + 0.17 * ((k + 5 * seed) % 11));
    const [w0, w1] = mark.mode === 'engrave' ? [-mark.depth, over]
      : mark.mode === 'raise' ? [-SKIN - over, mark.depth]
      : mark.face === 'top' ? [-(c.top + 5) - over, 1 + over] : mark.face === 'bottom' ? [-(c.floor + 1) - over, 1 + over] : [-(c.wall + 3) - over, 1 + over];
    const place = placer(mark.face, m, c);
    // Edges that line up exactly with another shape's (a mark drawn over the vents) trip the booleans up, so each of
    // the design's marks is nudged by a few microns, a different amount each: nothing a printer could show.
    const nudge = mark.name === 'Vents' ? 0 : 0.0043 * (((k + 3 * seed) % 7) + 1);
    const solids = [];
    let fixed = false, outside = false;
    for (const [u0, v0, col, row] of spots(mark)) {
      // Copies in a grid would share edges exactly where they overlap or touch: each is nudged a little differently
      // too, and no two neighbours (across, up, or diagonally) by the same amount.
      const vent = mark.name === 'Vents';
      const u = u0 + nudge + (vent ? 0 : 0.0029 * ((3 * col + 2 * row + seed) % 7));
      const v = v0 + nudge * 0.61 + (vent ? 0 : 0.0023 * ((3 * row + col + 2 * seed) % 7));
      for (const piece of pieces(mark)) {
        const pts = shift(rotate(piece.pts, mark.angle), u, v);
        for (const [x, y] of pts) if (x < area.u[0] - 1e-6 || x > area.u[1] + 1e-6 || y < area.v[0] - 1e-6 || y > area.v[1] + 1e-6) outside = true;
        const e = extrude(pts, w0, w1);
        fixed ||= e.fixed;
        let s = e.solid;
        if (piece.hole) s = s.subtract(extrude(shift(rotate(piece.hole, mark.angle), u, v), w0 - 1, w1 + 1).solid);
        solids.push(s);
      }
    }
    let solid = unionAll(solids);
    // A raised mark past the flat of its face would only touch the rounded corner (or hang beside the lid): it's
    // trimmed to the flat.
    if (mark.mode === 'raise' && outside) {
      const e = 0.05, [u0, u1] = area.u, [v0, v1] = area.v;
      solid = solid.intersect(extrude([[u0 + e, v0 + e], [u1 - e, v0 + e], [u1 - e, v1 - e], [u0 + e, v1 - e]], w0 - 1, w1 + 1).solid);
    }
    solid = solid.map(place);
    if (fixed) out.notes.push(`${mark.name}: its outline crosses itself, so its outer shape was used.`);
    if (outside) out.notes.push(`${mark.name}: it reaches past the flat of the ${mark.face}${area.round ? ' (into the rounded corners)' : ''}${mark.mode === 'raise' ? ', so that part is left off' : ''}.`);
    const target = mark.face === 'top' ? out.lid : out.base;
    if (solid.polygons.length) (mark.mode === 'raise' ? target.add : target.cut).push(solid);
  });
  return out;
}

// ---- Vents: rows of holes the case makes itself, as cut marks --------------------------------------------------------

// pattern: slots | hex | round | diamond; where: top | sides | both. → marks.
export function ventMarks(c, m) {
  const out = [];
  const size = c.ventWidth, n = c.ventSlots;
  const add = (face, uSpan, vMid, vSpan) => {
    if (c.ventPattern === 'slots') {
      const pitch = size * 2.2, cols = Math.max(1, Math.min(n, Math.floor((uSpan - size) / pitch) + 1));
      out.push({ name: 'Vents', face, mode: 'cut', shape: 'slot', u: 0, v: vMid, width: size, height: vSpan, depth: 0, angle: 0, repeat: { cols, rows: 1, du: pitch, dv: 0 } });
      return;
    }
    const shape = c.ventPattern === 'round' ? 'circle' : c.ventPattern;
    const hex = shape === 'hex';
    const du = size * (shape === 'diamond' ? 1.45 : 1.5), dv = hex ? du * 0.866 : du;
    const cols = Math.max(1, Math.min(n, Math.floor((uSpan - size) / du) + 1));
    const rows = Math.max(1, Math.min(12, Math.floor((vSpan - size) / dv) + 1));
    const stagger = hex || shape === 'diamond';
    // A diamond or a hex with a point up prints in a wall without sagging: no flat top to bridge.
    out.push({ name: 'Vents', face, mode: 'cut', shape, u: stagger && rows > 1 ? -du / 4 : 0, v: vMid, width: size, height: size, depth: 0, angle: hex ? 90 : 0, repeat: { cols, rows, du, dv, stagger } });
  };
  if (c.vents === 'top' || c.vents === 'both') {
    const uSpan = Math.min(m.innerW - 8, 80), vSpan = Math.min(m.innerD * 0.6, 40);
    if (uSpan > size && vSpan > size) add('top', uSpan, 0, vSpan);
  }
  if (c.vents === 'sides' || c.vents === 'both') {
    const z0 = m.boardTop + 2, z1 = Math.max(z0 + 3, m.innerTop - 3);
    const vMid = (z0 + z1) / 2 - c.floor, vSpan = z1 - z0, uSpan = Math.min(m.innerD - 8, 60);
    if (uSpan > size) for (const face of ['left', 'right']) add(face, uSpan, vMid, vSpan);
  }
  return out;
}
