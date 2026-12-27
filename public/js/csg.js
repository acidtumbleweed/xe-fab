// Solid geometry with boolean operations (union, subtract, intersect) on BSP trees: the classic method of
// constructive solid geometry. A solid is a list of convex polygons whose vertices wind counter-clockwise seen from
// outside. Units are millimetres, Z is up.

const EPS = 1e-5;

export class Vec {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  plus(b) { return new Vec(this.x + b.x, this.y + b.y, this.z + b.z); }
  minus(b) { return new Vec(this.x - b.x, this.y - b.y, this.z - b.z); }
  times(k) { return new Vec(this.x * k, this.y * k, this.z * k); }
  dot(b) { return this.x * b.x + this.y * b.y + this.z * b.z; }
  cross(b) { return new Vec(this.y * b.z - this.z * b.y, this.z * b.x - this.x * b.z, this.x * b.y - this.y * b.x); }
  length() { return Math.sqrt(this.dot(this)); }
  unit() { const l = this.length() || 1; return this.times(1 / l); }
  lerp(b, t) { return this.plus(b.minus(this).times(t)); }
  negated() { return new Vec(-this.x, -this.y, -this.z); }
}

class Plane {
  constructor(normal, w) { this.normal = normal; this.w = w; }
  static from(a, b, c) {
    const n = b.minus(a).cross(c.minus(a)).unit();
    return new Plane(n, n.dot(a));
  }
  flipped() { return new Plane(this.normal.negated(), -this.w); }

  // Sorts `polygon` into the four lists by which side of this plane it lies on, splitting it when it spans the plane.
  split(polygon, coplanarFront, coplanarBack, front, back) {
    const COPLANAR = 0, FRONT = 1, BACK = 2, SPANNING = 3;
    let kind = 0;
    const types = [];
    for (const v of polygon.vertices) {
      const t = this.normal.dot(v) - this.w;
      const type = t < -EPS ? BACK : t > EPS ? FRONT : COPLANAR;
      kind |= type;
      types.push(type);
    }
    switch (kind) {
      case COPLANAR:
        (this.normal.dot(polygon.plane.normal) > 0 ? coplanarFront : coplanarBack).push(polygon);
        break;
      case FRONT: front.push(polygon); break;
      case BACK: back.push(polygon); break;
      default: {
        const f = [], b = [];
        const vs = polygon.vertices;
        for (let i = 0; i < vs.length; i++) {
          const j = (i + 1) % vs.length;
          const ti = types[i], tj = types[j], vi = vs[i], vj = vs[j];
          if (ti !== BACK) f.push(vi);
          if (ti !== FRONT) b.push(vi);
          if ((ti | tj) === SPANNING) {
            const t = (this.w - this.normal.dot(vi)) / this.normal.dot(vj.minus(vi));
            const v = vi.lerp(vj, t);
            f.push(v);
            b.push(v);
          }
        }
        if (f.length >= 3) front.push(new Polygon(f, polygon.plane));
        if (b.length >= 3) back.push(new Polygon(b, polygon.plane));
      }
    }
  }
}

export class Polygon {
  constructor(vertices, plane) {
    this.vertices = vertices;
    this.plane = plane || Plane.from(vertices[0], vertices[1], vertices[2]);
  }
  flipped() { return new Polygon(this.vertices.slice().reverse(), this.plane.flipped()); }
}

class Node {
  constructor(polygons) {
    this.plane = null;
    this.front = null;
    this.back = null;
    this.polygons = [];
    if (polygons) this.build(polygons);
  }
  invert() {
    for (let n = [this]; n.length;) {
      const node = n.pop();
      node.polygons = node.polygons.map((p) => p.flipped());
      if (node.plane) node.plane = node.plane.flipped();
      [node.front, node.back] = [node.back, node.front];
      if (node.front) n.push(node.front);
      if (node.back) n.push(node.back);
    }
  }
  // Removes the parts of `polygons` inside this tree's solid.
  clipPolygons(polygons) {
    if (!this.plane) return polygons.slice();
    let front = [], back = [];
    for (const p of polygons) this.plane.split(p, front, back, front, back);
    if (this.front) front = this.front.clipPolygons(front);
    back = this.back ? this.back.clipPolygons(back) : [];
    return front.concat(back);
  }
  clipTo(tree) {
    for (let n = [this]; n.length;) {
      const node = n.pop();
      node.polygons = tree.clipPolygons(node.polygons);
      if (node.front) n.push(node.front);
      if (node.back) n.push(node.back);
    }
  }
  allPolygons() {
    const out = [];
    for (let n = [this]; n.length;) {
      const node = n.pop();
      for (const p of node.polygons) out.push(p);
      if (node.front) n.push(node.front);
      if (node.back) n.push(node.back);
    }
    return out;
  }
  build(polygons) {
    // Iterative, so deep trees never overflow the stack.
    const work = [[this, polygons]];
    while (work.length) {
      const [node, list] = work.pop();
      if (!list.length) continue;
      if (!node.plane) node.plane = list[0].plane;
      const front = [], back = [];
      for (const p of list) node.plane.split(p, node.polygons, node.polygons, front, back);
      if (front.length) { node.front = node.front || new Node(); work.push([node.front, front]); }
      if (back.length) { node.back = node.back || new Node(); work.push([node.back, back]); }
    }
  }
}

// Edges of a triangle list (as exported) not shared by exactly one other triangle the other way round: 0 = closed.
// For triangles that are final: stitching them again (fromTriangles(...).openEdges()) can drop slivers and say less.
export function openEdgesIn(p) {
  const Q = 1e4;
  const key = (i) => Math.round(p[i] * Q) + ',' + Math.round(p[i + 1] * Q) + ',' + Math.round(p[i + 2] * Q);
  const edges = new Map();
  for (let t = 0; t < p.length; t += 9) {
    const v = [key(t), key(t + 3), key(t + 6)];
    for (let e = 0; e < 3; e++) { const k = v[e] + '>' + v[(e + 1) % 3]; edges.set(k, (edges.get(k) || 0) + 1); }
  }
  let open = 0;
  for (const [k, n] of edges) {
    const [a, b] = k.split('>');
    if (n !== 1 || edges.get(b + '>' + a) !== 1) open++;
  }
  return open;
}

// The stitched triangles as they're kept (32-bit floats): points within 0.1 µm made one (two can be apart in doubles
// and together in floats), and triangles that fold to a line or a point dropped, so what's counted, shown and
// exported is the same closed mesh.
function weld(p) {
  const Q = 1e4, first = new Map(), out = new Float32Array(p.length);
  // The point kept for one within 0.2 µm, also across a key's rounding boundary (the neighbouring keys are looked at).
  const find = (j) => {
    const x = Math.round(p[j] * Q), y = Math.round(p[j + 1] * Q), z = Math.round(p[j + 2] * Q), k = x + ',' + y + ',' + z;
    let i = first.get(k);
    if (i !== undefined) return i;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      if (!dx && !dy && !dz) continue;
      const c = first.get((x + dx) + ',' + (y + dy) + ',' + (z + dz));
      if (c !== undefined && Math.hypot(p[c] - p[j], p[c + 1] - p[j + 1], p[c + 2] - p[j + 2]) < 2e-4) { first.set(k, c); return c; }
    }
    first.set(k, j);
    return j;
  };
  // Triangles kept, and pairs of the same triangle facing both ways (a flap of no volume) dropped together.
  const tris = [], pairs = new Map();
  for (let t = 0; t < p.length; t += 9) {
    const a = find(t), b = find(t + 3), c = find(t + 6);
    if (a === b || b === c || a === c) continue;
    const m = Math.min(a, b, c), [x, y] = m === a ? [b, c] : m === b ? [c, a] : [a, b];
    const k = m + ',' + Math.min(x, y) + ',' + Math.max(x, y), way = x < y ? 1 : -1;
    const twin = pairs.get(k);
    if (twin && twin.length && tris[twin.at(-1)][3] === -way) { tris[twin.pop()] = null; continue; }
    (twin || pairs.set(k, []).get(k)).push(tris.length);
    tris.push([a, b, c, way]);
  }
  let n = 0;
  for (const tri of tris) {
    if (!tri) continue;
    for (let j = 0; j < 3; j++) { const i = tri[j]; out[n++] = p[i]; out[n++] = p[i + 1]; out[n++] = p[i + 2]; }
  }
  return n === p.length ? out : out.slice(0, n);
}

// Cracks left after stitching: two sides of a cut whose points came out a fraction of a micron apart (too far for the
// stitcher's T-junctions). Only open edges are touched: a point of the open boundary within 1 µm of an open edge
// splits the triangle on that edge there; then the points are welded again. A closed mesh comes back as it was.
function closeCracks(p) {
  for (let pass = 0; pass < 3; pass++) {
    const Q = 1e4, key = (i) => Math.round(p[i] * Q) + ',' + Math.round(p[i + 1] * Q) + ',' + Math.round(p[i + 2] * Q);
    const edges = new Map();
    for (let t = 0; t < p.length; t += 9)
      for (let e = 0; e < 3; e++) { const k = key(t + e * 3) + '>' + key(t + ((e + 1) % 3) * 3); (edges.get(k) || edges.set(k, []).get(k)).push(t); }
    const open = [], ends = new Map();
    for (const [k, ts] of edges) {
      const [a, b] = k.split('>');
      if (ts.length === 1 && !edges.has(b + '>' + a)) {
        open.push([ts[0], a, b]);
        const t = ts[0];
        for (let e = 0; e < 3; e++) { const kk = key(t + e * 3); if (kk === a || kk === b) ends.set(kk, t + e * 3); }
      }
    }
    if (!open.length) return p;
    const split = new Map(); // triangle → [edge index, points along it]
    for (const [t, ka, kb] of open) {
      const e = [0, 1, 2].find((j) => key(t + j * 3) === ka);
      const A = t + e * 3, B = t + ((e + 1) % 3) * 3;
      const d = [p[B] - p[A], p[B + 1] - p[A + 1], p[B + 2] - p[A + 2]], len2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
      if (len2 < 1e-12) continue;
      const on = [];
      for (const [kv, v] of ends) {
        if (kv === ka || kv === kb) continue;
        const w = [p[v] - p[A], p[v + 1] - p[A + 1], p[v + 2] - p[A + 2]], s = (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / len2;
        if (s <= 1e-6 || s >= 1 - 1e-6) continue;
        const off = [w[0] - s * d[0], w[1] - s * d[1], w[2] - s * d[2]];
        if (off[0] * off[0] + off[1] * off[1] + off[2] * off[2] < 1e-6) on.push([s, v]);
      }
      if (on.length && !split.has(t)) split.set(t, [e, on.sort((x, y) => x[0] - y[0]).map((x) => x[1])]);
    }
    if (!split.size) return p;
    const out = [];
    for (let t = 0; t < p.length; t += 9) {
      const s = split.get(t);
      if (!s) { for (let j = 0; j < 9; j++) out.push(p[t + j]); continue; }
      const [e, pts] = s, A = t + e * 3, B = t + ((e + 1) % 3) * 3, C = t + ((e + 2) % 3) * 3;
      const chain = [A, ...pts, B];
      for (let i = 0; i + 1 < chain.length; i++)
        for (const v of [chain[i], chain[i + 1], C]) out.push(p[v], p[v + 1], p[v + 2]);
    }
    p = weld(new Float32Array(out));
  }
  return p;
}

export class Solid {
  constructor(polygons = []) { this.polygons = polygons; }

  union(other) {
    if (!this.polygons.length) return other;
    if (!other.polygons.length) return this;
    const a = new Node(this.polygons), b = new Node(other.polygons);
    a.clipTo(b); b.clipTo(a); b.invert(); b.clipTo(a); b.invert();
    a.build(b.allPolygons());
    return new Solid(a.allPolygons());
  }
  subtract(other) {
    if (!this.polygons.length || !other.polygons.length) return this;
    const a = new Node(this.polygons), b = new Node(other.polygons);
    a.invert(); a.clipTo(b); b.clipTo(a); b.invert(); b.clipTo(a); b.invert();
    a.build(b.allPolygons()); a.invert();
    return new Solid(a.allPolygons());
  }
  intersect(other) {
    const a = new Node(this.polygons), b = new Node(other.polygons);
    a.invert(); b.clipTo(a); b.invert(); a.clipTo(b); b.clipTo(a);
    a.build(b.allPolygons()); a.invert();
    return new Solid(a.allPolygons());
  }

  // The same for a big solid (an imported mesh) and a small tool: only the faces near the tool are cut, the rest kept
  // as they are. The plain operations split every face by the tool's planes, which leaves slivers on a dense mesh.
  subtractLocal(other) { return local(this, other, true); }
  unionLocal(other) { return local(this, other, false); }

  translate(x, y, z) {
    const d = new Vec(x, y, z);
    return this.map((v) => v.plus(d));
  }
  // Rotation about Z by `deg` degrees (positive = counter-clockwise seen from above).
  rotateZ(deg) {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    return this.map((v) => new Vec(v.x * c - v.y * s, v.x * s + v.y * c, v.z));
  }
  rotateX(deg) {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    return this.map((v) => new Vec(v.x, v.y * c - v.z * s, v.y * s + v.z * c));
  }
  map(fn) {
    return new Solid(this.polygons.map((p) => new Polygon(p.vertices.map(fn))));
  }

  // Triangles as a flat Float32Array of positions (9 per triangle) and one of face normals.
  triangles() {
    let count = 0;
    for (const p of this.polygons) count += p.vertices.length - 2;
    const pos = new Float32Array(count * 9), nrm = new Float32Array(count * 9);
    let i = 0;
    for (const p of this.polygons) {
      const n = p.plane.normal, v = p.vertices;
      for (let k = 1; k < v.length - 1; k++) {
        for (const q of [v[0], v[k], v[k + 1]]) {
          pos[i] = q.x; pos[i + 1] = q.y; pos[i + 2] = q.z;
          nrm[i] = n.x; nrm[i + 1] = n.y; nrm[i + 2] = n.z;
          i += 3;
        }
      }
    }
    return { positions: pos, normals: nrm };
  }

  // Triangles that close up: boolean operations leave T-junctions (a corner of one face on the edge of the next),
  // which print services and slicers see as holes. Each polygon edge gets every vertex lying on it, then the polygon
  // (still convex) is fanned from its centre, so no triangle is degenerate. → Float32Array of positions.
  watertight() {
    // Solids never change once made, so the stitched triangles are kept for the next caller.
    if (this.tight) return this.tight;
    return (this.tight = this.stitch());
  }

  // How many edges of the stitched triangles aren't shared by exactly two triangles running opposite ways (0 = closed).
  openEdges() {
    return openEdgesIn(this.watertight());
  }

  stitch() {
    const Q = 1e4, key = (v) => Math.round(v.x * Q) + ',' + Math.round(v.y * Q) + ',' + Math.round(v.z * Q);
    const unique = new Map();
    const polys = this.polygons.map((p) => p.vertices.map((v) => {
      const k = key(v);
      let u = unique.get(k);
      // The first exact position stands for every vertex within 0.1 µm of it: snapping them all to a grid would
      // knock corners off the edges they lie on.
      if (!u) { u = v; unique.set(k, u); }
      return u;
    }).filter((v, i, a) => v !== a[(i + 1) % a.length]));
    // A grid of the vertices, so finding those near an edge is quick.
    const CELL = 2, cell = (x) => Math.floor(x / CELL);
    const grid = new Map();
    for (const v of unique.values()) {
      const k = cell(v.x) + ',' + cell(v.y) + ',' + cell(v.z);
      (grid.get(k) || grid.set(k, []).get(k)).push(v);
    }
    const onEdge = (a, b) => {
      const d = b.minus(a), len2 = d.dot(d), found = [];
      if (len2 < 1e-12) return found;
      for (let x = cell(Math.min(a.x, b.x) - 1e-3); x <= cell(Math.max(a.x, b.x) + 1e-3); x++)
        for (let y = cell(Math.min(a.y, b.y) - 1e-3); y <= cell(Math.max(a.y, b.y) + 1e-3); y++)
          for (let z = cell(Math.min(a.z, b.z) - 1e-3); z <= cell(Math.max(a.z, b.z) + 1e-3); z++) {
            for (const v of grid.get(x + ',' + y + ',' + z) || []) {
              if (v === a || v === b) continue;
              const t = v.minus(a).dot(d) / len2;
              if (t <= 1e-6 || t >= 1 - 1e-6) continue;
              const off = a.plus(d.times(t)).minus(v);
              if (off.dot(off) < 1e-10) found.push([t, v]);
            }
          }
      return found.sort((p, q) => p[0] - q[0]).map((p) => p[1]);
    };
    const out = [];
    // Twice the area of a polygon: slivers (collinear corners) are dropped; their corners still close the
    // neighbours' edges above.
    const area2 = (vs) => {
      let n = new Vec();
      for (let i = 1; i < vs.length - 1; i++) n = n.plus(vs[i].minus(vs[0]).cross(vs[i + 1].minus(vs[0])));
      return n.length();
    };
    for (const vs of polys) {
      if (vs.length < 3 || area2(vs) < 1e-9) continue;
      const ring = [];
      for (let i = 0; i < vs.length; i++) ring.push(vs[i], ...onEdge(vs[i], vs[(i + 1) % vs.length]));
      if (ring.length === 3) {
        for (const q of ring) out.push(q.x, q.y, q.z);
        continue;
      }
      let c = new Vec();
      for (const q of vs) c = c.plus(q);
      c = c.times(1 / vs.length);
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        out.push(c.x, c.y, c.z, a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }
    return closeCracks(weld(new Float32Array(out)));
  }

  bounds() {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const p of this.polygons) for (const v of p.vertices) {
      min[0] = Math.min(min[0], v.x); min[1] = Math.min(min[1], v.y); min[2] = Math.min(min[2], v.z);
      max[0] = Math.max(max[0], v.x); max[1] = Math.max(max[1], v.y); max[2] = Math.max(max[2], v.z);
    }
    return { min, max };
  }

  // Volume in mm³ (the solid must be closed): the sum of signed tetrahedra from the origin.
  volume() {
    let vol = 0;
    for (const p of this.polygons) {
      const v = p.vertices;
      for (let k = 1; k < v.length - 1; k++) vol += v[0].dot(v[k].cross(v[k + 1]));
    }
    return vol / 6;
  }
}

// ---- Primitives --------------------------------------------------------------------------------------------------

// An axis-aligned box from corner (x0, y0, z0) to (x1, y1, z1).
// The classic operations (union, subtract above), with the faces of `a` that can't reach `b` set aside first. `b` is
// still clipped by all of `a`, so what's inside or outside is decided as before.
function local(a, b, cut) {
  if (!a.polygons.length) return cut ? a : b;
  if (!b.polygons.length) return a;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], M = 1e-3;
  for (const p of b.polygons) for (const v of p.vertices) {
    lo[0] = Math.min(lo[0], v.x); lo[1] = Math.min(lo[1], v.y); lo[2] = Math.min(lo[2], v.z);
    hi[0] = Math.max(hi[0], v.x); hi[1] = Math.max(hi[1], v.y); hi[2] = Math.max(hi[2], v.z);
  }
  const near = [], far = [];
  for (const p of a.polygons) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const v of p.vertices) { x0 = Math.min(x0, v.x); y0 = Math.min(y0, v.y); z0 = Math.min(z0, v.z); x1 = Math.max(x1, v.x); y1 = Math.max(y1, v.y); z1 = Math.max(z1, v.z); }
    const touches = x1 >= lo[0] - M && x0 <= hi[0] + M && y1 >= lo[1] - M && y0 <= hi[1] + M && z1 >= lo[2] - M && z0 <= hi[2] + M;
    (touches ? near : far).push(p);
  }
  const A = new Node(a.polygons), B = new Node(b.polygons);
  if (cut) {
    // As subtract(): a inverted and clipped by b, b clipped by inverted a (twice, for faces that coincide), all flipped.
    const kept = B.clipPolygons(near.map((p) => p.flipped())).map((p) => p.flipped());
    A.invert();
    B.clipTo(A); B.invert(); B.clipTo(A); B.invert();
    return new Solid([...far, ...kept, ...B.allPolygons().map((p) => p.flipped())]);
  }
  const kept = B.clipPolygons(near);
  B.clipTo(A); B.invert(); B.clipTo(A); B.invert();
  return new Solid([...far, ...kept, ...B.allPolygons()]);
}

export function box(x0, y0, z0, x1, y1, z1) {
  const c = (x, y, z) => new Vec(x ? x1 : x0, y ? y1 : y0, z ? z1 : z0);
  const faces = [
    [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], // -x
    [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], // +x
    [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], // -y
    [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], // +y
    [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], // -z
    [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], // +z
  ];
  return new Solid(faces.map((f) => new Polygon(f.map(([x, y, z]) => c(x, y, z)))));
}

// A prism: the convex outline `points` ([[x, y], …] counter-clockwise) from z0 up to z1.
export function prism(points, z0, z1) {
  const n = points.length;
  const polys = [];
  polys.push(new Polygon(points.slice().reverse().map(([x, y]) => new Vec(x, y, z0))));
  polys.push(new Polygon(points.map(([x, y]) => new Vec(x, y, z1))));
  for (let i = 0; i < n; i++) {
    const [ax, ay] = points[i], [bx, by] = points[(i + 1) % n];
    polys.push(new Polygon([new Vec(ax, ay, z0), new Vec(bx, by, z0), new Vec(bx, by, z1), new Vec(ax, ay, z1)]));
  }
  return new Solid(polys);
}

// A vertical cylinder centred on (x, y) from z0 to z1. `segments` sides.
export function cylinder(x, y, r, z0, z1, segments = 24) {
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
  }
  return prism(pts, z0, z1);
}

// The outline of a rectangle with rounded corners, centred on (cx, cy): w × h, corner radius r.
export function roundedRect(cx, cy, w, h, r, segmentsPerCorner = 6) {
  r = Math.max(0, Math.min(r, w / 2 - EPS, h / 2 - EPS));
  if (r < 0.05) {
    return [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
  }
  const pts = [];
  const corners = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 90], [-w / 2 + r, -h / 2 + r, 180], [w / 2 - r, -h / 2 + r, 270]];
  for (const [ox, oy, start] of corners) {
    for (let i = 0; i <= segmentsPerCorner; i++) {
      const a = ((start + (90 * i) / segmentsPerCorner) * Math.PI) / 180;
      pts.push([cx + ox + r * Math.cos(a), cy + oy + r * Math.sin(a)]);
    }
  }
  return pts;
}

// A rounded-rectangle block (vertical edges rounded) from z0 to z1.
export function roundedBox(cx, cy, w, h, r, z0, z1) {
  return prism(roundedRect(cx, cy, w, h, r), z0, z1);
}

// Many solids in one: unions them pairwise, which keeps the trees balanced and fast.
export function unionAll(solids) {
  let list = solids.filter((s) => s && s.polygons.length);
  if (!list.length) return new Solid();
  while (list.length > 1) {
    const next = [];
    for (let i = 0; i < list.length; i += 2) next.push(i + 1 < list.length ? list[i].union(list[i + 1]) : list[i]);
    list = next;
  }
  return list[0];
}

// A solid from raw triangles (an imported STL), for viewing and measuring only.
export function fromTriangles(positions) {
  const polys = [];
  for (let i = 0; i + 8 < positions.length; i += 9) {
    const a = new Vec(positions[i], positions[i + 1], positions[i + 2]);
    const b = new Vec(positions[i + 3], positions[i + 4], positions[i + 5]);
    const c = new Vec(positions[i + 6], positions[i + 7], positions[i + 8]);
    if (b.minus(a).cross(c.minus(a)).length() < 1e-12) continue;
    polys.push(new Polygon([a, b, c]));
  }
  return new Solid(polys);
}
