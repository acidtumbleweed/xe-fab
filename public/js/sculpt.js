// Parts made here from a recipe of shapes (figures, game pieces, dolls, kit parts, anything not a case for a board).
// Each shape is a signed distance function (negative inside); shapes are added, cut or intersected in order, with an
// optional smooth blend, and the surface is taken from a grid (marching tetrahedra), which is closed by construction.
// No BSP: nothing here leaves slivers.
//
// A recipe: {format: 1, detail?: "draft" | "normal" | "fine", parts: [{name, color?, at?, turn?, detail?, shapes: [node, ...]}]}
//   (a part's at and turn place the whole part: it is made in its own frame, then moved, so moving it needs no remake;
//   its own detail is for a small part that needs a finer grid than the rest: a head, a hand)
// A node:   {shape, ...its sizes, at?: [x, y, z], turn?: [rx, ry, rz] (degrees: about x, then y, then z),
//            op?: "add" | "cut" | "intersect" (with what the nodes before it in the same list made), blend?: mm,
//            mirror?: "x" | "y" | "z" (also a copy mirrored in the list's own frame), repeat?: {count, around?: "z",
//            angle?: 360} | {count: [nx, ny, nz], step: [dx, dy, dz]}, name?}
// Shapes, each centred on its `at`: sphere {r}; ellipsoid {size: [rx, ry, rz]}; box {size: [x, y, z], round?};
//   cylinder {r, h, round?} (along z); cone {r1 (bottom), r2 (top), h}; capsule {from: [x, y, z], to, r, r2?} (a
//   tapered limb; from/to in the node's frame); torus {R, r} (around z); lathe {profile: [[r, z], ...]} (turned about
//   z); extrude {outline: [[x, y], ...], h, round?} (along z); text {text, size (letter height), stroke?, depth};
//   loft {sections: [{at: [x, y, z], size: [rx, ry] or [rx, front, back]}, ...], round?} (a body through ovals stacked
//   along z, smooth between them: rx half the width, front its depth toward -y and back toward +y; flat ends, round
//   rounds their rims; torsos, calves, necks, bottles, fuselages); stroke {points: [[x, y, z], ...], r} (a brush stroke: a chain of balls of radius r along the points);
//   thread {r (over the crests), pitch, h, depth?, left?} (a screw thread's helix, along z, centred, flat ends);
//   group {shapes: [node, ...]} (its own list, moved, turned, mirrored or repeated as one).
//   asset {asset: "pack/name", set?: {...}, scale?, of?}: something from the library (library/index.js), made into the
//   shapes above by resolveBuild before anything is measured or made.
// Any node may have on: "Node/anchor": its at and turn count from an anchor of an asset (top level lists only).

import { faceShape, loadFaces } from './library/face.js';
import { crispOf, grainOf, reliefOf, scaledRelief } from './library/relief.js';
import { strands } from './library/surface.js';
import { assetOf, checkSettings, fullSettings } from './library/index.js';
import { textSegments, TEXT_CHARS } from './marks.js';
import { I, apply, invert, mirrorOf, move, mul, own, placing, rot } from './places.js';

export { placing };

export const SHAPES = ['sphere', 'ellipsoid', 'box', 'cylinder', 'cone', 'capsule', 'torus', 'lathe', 'loft', 'extrude', 'text', 'stroke', 'thread', 'group', 'asset'];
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
    if (['draft', 'normal', 'fine'].includes(p.detail)) part.detail = p.detail;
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
    if (n.shape === 'asset' && !assetOf(n.asset)) { problems.push(`${name}: the library has no "${String(n.asset || '').slice(0, 60)}": left out.`); count.nodes--; continue; }
    if (n.on !== undefined && String(n.on).includes('/')) { if (depth) problems.push(`${name}: "on" only works outside groups.`); else o.on = String(n.on).slice(0, 120); }
    else if (n.on) problems.push(`${name}: "on" is "a shape's name/its anchor".`);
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
      case 'asset': {
        const a = assetOf(n.asset), set = checkSettings(a, n.set, name, problems);
        o.asset = a.key;
        if (Object.keys(set).length) o.set = set;
        if (n.of !== undefined) o.of = String(n.of).slice(0, 80);
        if (a.of && !o.of) problems.push(`${name}: ${a.key} needs "of": the name of the ${a.of} it goes with.`);
        const scale = r3(num(n.scale, 0.01, 100, 1));
        if (scale !== 1) o.scale = scale;
        if (n.op === 'add' && a.op) o.op = 'add'; // said on purpose: the asset's own is something else
        break;
      }
      case 'thread': need('r', 'pitch', 'h'); o.r = pos('r', 0.5, 500, 5); o.pitch = r3(num(n.pitch, 0.2, 50, 1)); o.h = pos('h', 0.2, 2000, 10); o.depth = r3(num(n.depth, 0.05, o.r * 0.8, Math.min(o.r * 0.8, 0.6134 * o.pitch))); if (n.left === true) o.left = true; break;
      case 'torus': need('R', 'r'); o.R = pos('R', 0.05, 1000, 10); o.r = pos('r', 0.05, 500, 2); break;
      case 'lathe': {
        const pts = (Array.isArray(n.profile) ? n.profile : []).filter((q) => Array.isArray(q) && q.length === 2 && q.every((v) => Number.isFinite(Number(v)))).slice(0, 200).map(([r, z]) => [r3(num(r, 0, 1000, 0)), r3(num(z, -2000, 2000, 0))]);
        if (pts.length < 2) { problems.push(`${name}: a lathe needs a profile of at least two [r, z] points: left out.`); count.nodes--; continue; }
        o.profile = pts; break;
      }
      case 'loft': {
        const list = (Array.isArray(n.sections) ? n.sections : []).filter((q) => q && Array.isArray(q.at) && q.at.length === 3 && Array.isArray(q.size) && q.size.length >= 2 && [...q.at, ...q.size].every((v) => Number.isFinite(Number(v)))).slice(0, 60)
          .map((q) => ({ at: vec(q.at), size: q.size.slice(0, 3).map((v) => r3(num(v, 0.05, 1000, 1))) })).sort((a, b) => a.at[2] - b.at[2]);
        const kept = list.filter((q, k) => !k || q.at[2] - list[k - 1].at[2] >= 0.01);
        if (kept.length < 2) { problems.push(`${name}: a loft needs at least two sections at different heights ({at: [x, y, z], size: [rx, ry]}): left out.`); count.nodes--; continue; }
        o.sections = kept; o.round = r3(num(n.round, 0, Math.min((kept[kept.length - 1].at[2] - kept[0].at[2]) / 2, ...[kept[0], kept[kept.length - 1]].flatMap((q) => q.size)), 0)); break;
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

// ---- Library assets into shapes ----------------------------------------------------------------------------------------

const MAX_MADE = 8000; // shapes in all once assets are made
const r6 = (n) => Math.round(n * 1e6) / 1e6;
const made = new Map(); // asset, settings and what it follows → {shapes, anchors, notes}, the latest used last

// Every length of a shape times s.
function scaled(n, s) {
  if (s === 1) return n;
  const o = { ...n }, V = (v) => v.map((c) => c * s);
  for (const k of ['at', 'size', 'from', 'to']) if (Array.isArray(o[k])) o[k] = V(o[k]);
  for (const k of ['r', 'r1', 'r2', 'R', 'h', 'round', 'blend', 'pitch', 'depth', 'stroke', 'grow']) if (typeof o[k] === 'number') o[k] *= s;
  if (n.shape === 'text' || n.shape === 'face') o.size = n.size * s;
  for (const k of ['points', 'profile', 'outline']) if (o[k]) o[k] = o[k].map(V);
  if (o.sections) o.sections = o.sections.map((q) => ({ at: V(q.at), size: V(q.size) }));
  if (o.paths) { o.paths = o.paths.map((p) => p.map(V)); o.ease *= s; }
  if (o.relief) o.relief = scaledRelief(o.relief, s);
  if (o.m) o.m = o.m.map((v, i) => (i % 4 === 3 ? v * s : v));
  if (o.repeat?.step) o.repeat = { ...o.repeat, step: V(o.repeat.step) };
  if (o.shapes) o.shapes = o.shapes.map((c) => scaled(c, s));
  return o;
}
// What primitive() counts on, for shapes that come from an asset (not through normalizeBuild).
export function whole(n) {
  const o = { ...n };
  if (['box', 'cylinder', 'loft', 'extrude'].includes(o.shape)) o.round = o.round || 0;
  if (o.shape === 'capsule') o.r2 = o.r2 ?? o.r;
  if (o.shape === 'thread') o.depth = o.depth ?? 0.6134 * o.pitch;
  if (o.shape === 'loft') { o.sections = o.sections.slice().sort((a, b) => a.at[2] - b.at[2]); o.round = Math.min(o.round, (o.sections[o.sections.length - 1].at[2] - o.sections[0].at[2]) / 2, ...[o.sections[0], o.sections[o.sections.length - 1]].flatMap((q) => q.size)); }
  if (o.repeat && !Array.isArray(o.repeat.count)) o.repeat = { around: 'z', angle: 360, ...o.repeat };
  if (o.shapes) o.shapes = o.shapes.map(whole);
  return o;
}

// A checked recipe → the same with every asset made and every "on" placed: plain shapes only. → {build, notes}.
export function resolveBuild(build) {
  if (!build.parts.some((p) => p.shapes.some((n) => n.on || uses(n)))) return { build, notes: [] };
  const notes = [], ready = new Map();
  let total = 0;
  // An asset by its node's name, in this part first, then in the others.
  const find = (name, part) => { const all = [part, ...build.parts.filter((p) => p !== part)]; for (const p of all) { const n = p.shapes.find((q) => q.shape === 'asset' && q.name === name); if (n) return [n, p]; } return null; };
  const say = (t) => { if (!notes.includes(t)) notes.push(t); };
  // Parts one figure is made of, one for each colour (its skin, hair, clothes, what it holds): they run into each other
  // on purpose and print as one. A hand sized to hold something (grip_holds) holds a thing made apart.
  const same = new Map(build.parts.map((p) => [p, p])), root = (p) => { while (same.get(p) !== p) p = same.get(p); return p; };
  const join = (part, [host, other], anchor = '') => { if (assetOf(host.asset)?.pack.one && !(host.set?.grip_holds && /hand$/i.test(anchor))) same.set(root(part), root(other)); };

  // Where a node goes (its anchor, at and turn), and its anchor's size.
  function place(n, part, trail) {
    let ground = null, base = I, size = null, down = null;
    if (n.on) {
      const cut = n.on.lastIndexOf('/'), name = n.on.slice(0, cut), anchor = n.on.slice(cut + 1), got = find(name, part);
      if (!got || trail.includes(name)) say(`${n.name}: there's no library asset named "${name}" to go on.`);
      else {
        join(part, got, anchor);
        const host = asset(got[0], got[1], [...trail, name]), a = host.anchors[anchor] || host.anchors[Object.keys(host.anchors).find((k) => k.toLowerCase() === anchor.toLowerCase())];
        if (!a) say(`${n.name}: ${name} has no anchor "${anchor}" (${Object.keys(host.anchors).join(', ') || 'none'}).`);
        else { base = mul(host.m, a.m || own(a)); size = a.size ?? null; ground = a.ground ?? null; down = a.down ?? null; }
      }
    }
    return { m: mul(base, own(n)), size, ground, down };
  }

  function asset(n, part, trail = [n.name]) {
    if (ready.has(n)) return ready.get(n);
    const a = assetOf(n.asset), s = n.scale || 1;
    let { m, size, ground, down } = place(n, part, trail), of = null;
    if (n.of) {
      const got = find(n.of, part);
      if (!got || trail.includes(n.of)) say(`${n.name}: there's no library asset named "${n.of}" for it to go with.`);
      else { join(part, got); const host = asset(got[0], got[1], [...trail, n.of]); of = { asset: got[0].asset, set: fullSettings(assetOf(got[0].asset), got[0].set), size: host.size, others: build.parts.flatMap((p) => p.shapes).filter((q) => q !== n && q.asset === n.asset && q.of === n.of).map((q) => q.set || {}), along: build.parts.flatMap((p) => p.shapes).filter((q) => q.of === n.of && q.asset !== n.asset && assetOf(q.asset)).map((q) => ({ asset: q.asset, set: fullSettings(assetOf(q.asset), q.set) })) }; if (!n.on) m = mul(host.m, own(n)); }
    }
    const op = n.op || a.op || 'add', key = JSON.stringify([n.asset, n.set || 0, s, size, ground, down, of, op]);
    let out = made.get(key);
    if (!out) {
      const got = a.of && !of ? { shapes: [] } : a.make(fullSettings(a, n.set), { of, size: size === null ? null : size / s, ground: ground === null ? null : ground / s, down, op });
      const anchors = Object.fromEntries(Object.entries(got.anchors || {}).map(([k, v]) => { const q = own(v); return [k, { m: q.map((c, i) => (i % 4 === 3 ? c * s : c)), size: v.size === undefined ? null : v.size * s, ground: v.ground === undefined ? null : v.ground * s, down: v.down ?? null }]; }));
      out = { shapes: got.shapes.map((q) => scaled(whole(q), s)), anchors, notes: got.notes || [] };
    }
    made.delete(key); made.set(key, out);
    while (made.size > 200) made.delete(made.keys().next().value);
    for (const t of out.notes) say(`${n.name}: ${t}`);
    const result = { ...out, m, size, op, joins: a.joins && op === 'add' };
    ready.set(n, result);
    return result;
  }

  const plain = (list, part) => list.flatMap((n) => {
    const { on, of, asset: key, set, scale, at, turn, ...rest } = n;
    if (n.shape !== 'asset') {
      if (!on && !uses(n)) return [n];
      const o = on ? { ...rest, m: place(n, part, []).m.map(r6) } : { ...n };
      if (n.shapes) o.shapes = plain(n.shapes, part);
      return [o];
    }
    const { shapes, m, op, joins } = asset(n, part);
    if (!shapes.length) return [];
    total += JSON.stringify(shapes).split('"shape":').length - 1;
    if (total > MAX_MADE) { say(`${n.name}: too many shapes in all: left out.`); return []; }
    const M = m.map(r6);
    if (!joins) return [{ ...rest, shape: 'group', op, m: M, shapes }];
    // One by one: each keeps what it does; the first blends as the recipe says.
    return shapes.map((q, i) => ({ name: q.name, shape: 'group', op: q.op || 'add', blend: i || !n.blend ? q.blend || 0 : n.blend, m: M, ...(n.mirror ? { mirror: n.mirror } : {}), ...(n.repeat ? { repeat: n.repeat } : {}), shapes: [{ ...q, op: 'add', blend: 0 }] }));
  });
  const plainParts = build.parts.map((p) => ({ ...p, shapes: plain(p.shapes, p) }));
  build.parts.forEach((p, i) => { const r = root(p), n = build.parts.filter((q) => root(q) === r).length; if (n > 1) plainParts[i].figure = build.parts.indexOf(r) + 1; });
  const parts = plainParts.filter((p) => p.shapes.length || say(`${p.name}: nothing is left of it.`));
  return { build: { ...build, parts }, notes };
}
const uses = (n) => n.shape === 'asset' || Boolean(n.shapes?.some(uses));

// A node in world space: {op, k, box: [min, max], copies: [{inv, f (prim) | list (group)}]}.
// A layer's folds set on its surface: each point of their paths moved to the nearest place on it, with the way out there
// and how fast the layer's distance grows that way (under 1 round the hips: a fold would stand out that much further).
function seated(relief, list, g, m, inv) {
  const f = (x, y, z) => fold(list, x, y, z, Infinity) - g;
  return relief.map((r) => (r.kind !== 'folds' ? r : { ...r, paths: r.paths.map((p) => p.map(([x, y, z, w]) => {
    let q = apply(m, x, y, z);
    for (let i = 0; i < 6; i++) { const d = gradient(f, ...q, 0.05, Infinity); if (!Number.isFinite(d) || Math.abs(d) < 0.03) break; const s = Math.max(-8, Math.min(8, d)); q = q.map((v, a) => v - s * G[a]); }
    gradient(f, ...q, 0.05, Infinity); const n = [G[0], G[1], G[2]], e = 0.15, rate = (f(...q.map((v, a) => v + e * n[a])) - f(...q.map((v, a) => v - e * n[a]))) / (2 * e), o = apply(inv, ...q), top = apply(inv, ...q.map((v, a) => v + n[a]));
    return [...o, w, ...top.map((v, a) => v - o[a]), Number.isFinite(rate) ? Math.max(0.35, Math.min(1, rate)) : 1];
  })) }));
}
let gridCell = 0; // the grid a part is being made on: grain finer than it is left out
function compile(n, parent) {
  const out = { op: n.op || 'add', k: n.blend || 0, copies: [], box: [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]] };
  for (const c of copiesOf(n)) {
    const m = mul(parent, mul(c, own(n)));
    let copy, lb;
    if (n.shape === 'group') {
      const list = n.shapes.map((ch) => compile(ch, m));
      const g = n.grow || 0; // the whole group that much fatter: a layer over it
      copy = { list, grow: g };
      if (n.relief) { const i = invert(m), R = reliefOf(gridCell ? seated(n.relief, list, g, m, i) : n.relief, gridCell); copy.relief = { most: R.most, f: (x, y, z) => R.f(...apply(i, x, y, z)) }; }
      lb = null;
      for (const ch of list) if (ch.op === 'add') grow(out.box, [ch.box[0].map((v) => v - g - (copy.relief?.most || 0)), ch.box[1].map((v) => v + g + (copy.relief?.most || 0))]);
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

// The true distance to an ellipsoid with half sides a, b, c (or an ellipse, with z = 0 and c = 0): the closest point is
// (a²x / (t + a²), ...) for the root t of a falling, convex function, found by Newton from its low side, never past it.
function oval2(x, y, a, b) { // (the same sums with z = 0 and c = 0: most of a figure's time)
  const a2 = a * a, b2 = b * b, X = Math.max(Math.abs(x), 1e-7) * a, Y = Math.max(Math.abs(y), 1e-7) * b;
  let t = Math.max(X - a2, Y - b2, Math.sqrt(X * X + Y * Y) - Math.max(a2, b2));
  for (let i = 0; i < 16; i++) {
    const ta = t + a2, tb = t + b2, p = X / ta, q = Y / tb, step = (p * p + q * q - 1) / (2 * (p * p / ta + q * q / tb));
    t += step;
    if (step <= 1e-7 * a) break;
  }
  const p = X / (a * (t + a2)), q = Y / (b * (t + b2));
  return t * Math.sqrt(p * p + q * q);
}
function oval(x, y, z, a, b, c) {
  const a2 = a * a, b2 = b * b, c2 = c * c, flat = c === 0;
  const X = Math.max(Math.abs(x), 1e-7) * a, Y = Math.max(Math.abs(y), 1e-7) * b, Z = flat ? 0 : Math.max(Math.abs(z), 1e-7) * c;
  let t = Math.max(X - a2, Y - b2, flat ? -Infinity : Z - c2, Math.sqrt(X * X + Y * Y + Z * Z) - Math.max(a2, b2, c2));
  for (let i = 0; i < 16; i++) {
    const p = X / (t + a2), q = Y / (t + b2), r = flat ? 0 : Z / (t + c2), g = p * p + q * q + r * r - 1;
    const step = g / (2 * (p * p / (t + a2) + q * q / (t + b2) + (flat ? 0 : r * r / (t + c2))));
    t += step;
    if (step <= 1e-7 * a) break;
  }
  const p = X / (a * (t + a2)), q = Y / (b * (t + b2)), r = flat ? 0 : Z / (c * (t + c2));
  return t * Math.sqrt(p * p + q * q + r * r);
}

// Ovals stacked along z: rx, front, back and the middle by a smooth curve through the sections (no overshoot), the
// distance taken in the point's own level and scaled by how fast the outline moves there, so it stays a bound.
function loft(n) {
  const S = n.sections.map((q) => [q.at[2], q.size[0], q.size[1], q.size[2] ?? q.size[1], q.at[0], q.at[1]]), m = S.length;
  // Slopes at the sections, held back where the curve would swing past them (Fritsch and Carlson).
  const D = S.map(() => new Float64Array(6));
  for (let k = 1; k < 6; k++) {
    const d = S.slice(1).map((q, i) => (q[k] - S[i][k]) / (q[0] - S[i][0]));
    for (let i = 0; i < m; i++) {
      if (i === 0) D[i][k] = d[0]; else if (i === m - 1) D[i][k] = d[m - 2];
      else if (d[i - 1] * d[i] > 0) { const h0 = S[i][0] - S[i - 1][0], h1 = S[i + 1][0] - S[i][0], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; D[i][k] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
    }
  }
  const z0 = S[0][0], z1 = S[m - 1][0], E = new Float64Array(6);
  const level = (z) => {
    let i = 0;
    while (i < m - 2 && z > S[i + 1][0]) i++;
    const A = S[i], B = S[i + 1], h = B[0] - A[0], u = Math.max(0, Math.min(1, (z - A[0]) / h)), u2 = u * u, u3 = u2 * u;
    const a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c = 3 * u2 - 2 * u3, d = (u3 - u2) * h;
    for (let k = 1; k < 6; k++) E[k] = a * A[k] + b * D[i][k] + c * B[k] + d * D[i + 1][k];
  };
  const flat = (x, y, z) => {
    level(z);
    const px = x - E[4], py = y - E[5], a = E[1], b = py < 0 ? E[2] : E[3], o = py < 0 ? E[3] : E[2], d = oval2(px, py, a, b);
    return d < 0 && o < b ? Math.max(d, Math.min(0, oval2(px, 0, a, o)) - Math.abs(py)) : d;
  };
  // How fast that changes with height: at each of 128 levels, the most round the outline.
  const N = 128, hz = (z1 - z0) / N, slope = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const z = Math.min(z1 - hz / 4, Math.max(z0 + hz / 4, z0 + i * hz)), e = hz / 4;
    level(z);
    const [, a, f, b, cx, cy] = E;
    for (let k = 0; k < 24; k++) {
      const w = (k * Math.PI) / 12, x = cx + a * Math.cos(w), y = cy + Math.sin(w) * (Math.sin(w) < 0 ? f : b);
      slope[i] = Math.max(slope[i], Math.abs(flat(x, y, z + e) - flat(x, y, z - e)) / (2 * e));
    }
  }
  const all = Math.max(...slope), reach = Math.max(1, Math.round(N / 16)), scale = new Float64Array(N + 1), most = 1 / Math.sqrt(1 + all * all);
  for (let i = 0; i <= N; i++) { // the steepest nearby counts, eased between levels
    let v = 0, w = 0;
    for (let k = -reach; k <= reach; k++) {
      let top = 0;
      for (let q = -reach; q <= reach; q++) top = Math.max(top, slope[Math.max(0, Math.min(N, i + k + q))]);
      v += top; w++;
    }
    scale[i] = 1 / Math.sqrt(1 + (v / w) ** 2);
  }
  const r = n.round || 0, hh = (z1 - z0) / 2, mid = (z0 + z1) / 2, near = reach * hz;
  const box = [[Infinity, Infinity, z0], [-Infinity, -Infinity, z1]];
  for (let i = 0; i <= 256; i++) {
    level(z0 + (i / 256) * (z1 - z0));
    box[0][0] = Math.min(box[0][0], E[4] - E[1]); box[1][0] = Math.max(box[1][0], E[4] + E[1]);
    box[0][1] = Math.min(box[0][1], E[5] - E[2]); box[1][1] = Math.max(box[1][1], E[5] + E[3]);
  }
  return [(x, y, z) => {
    const zc = Math.max(z0, Math.min(z1, z)), u = (zc - z0) / hz, i = Math.min(N - 1, Math.floor(u)), s = scale[i] + (scale[i + 1] - scale[i]) * (u - i);
    let d = flat(x, y, zc) * s;
    if (Math.abs(d) > near) d = Math.sign(d) * (near + (Math.abs(d) - near) * (most / s));
    return extrudeD(d + r, z - mid, hh - r) - r;
  }, box];
}

// → [distance function of a local point, local bounding box].
function primitive(n) {
  switch (n.shape) {
    case 'sphere': return [(x, y, z) => len3(x, y, z) - n.r, [[-n.r, -n.r, -n.r], [n.r, n.r, n.r]]];
    case 'ellipsoid': {
      const [a, b, c] = n.size;
      if (a === b && b === c) return [(x, y, z) => len3(x, y, z) - a, [[-a, -a, -a], [a, a, a]]];
      return [(x, y, z) => oval(x, y, z, a, b, c), [[-a, -b, -c], [a, b, c]]];
    }
    case 'loft': return loft(n);
    case 'strands': { const S = strands(n.paths, n.ease); return [S.f, S.box]; }
    case 'face': return faceShape(n); // (a library head's: never in a recipe)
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
      const runs = [];
      for (let i = 0; i < P.length - 1; i += 4) {
        const q = P.slice(i, i + 5);
        runs.push([[0, 1, 2].map((a) => Math.min(...q.map((v) => v[a]))), [0, 1, 2].map((a) => Math.max(...q.map((v) => v[a])))]);
      }
      return [(x, y, z, need = Infinity) => {
        let d = need + r;
        if (P.length === 1) return len3(x - P[0][0], y - P[0][1], z - P[0][2]) - r;
        for (let i = 1; i < P.length; i++) {
          // (Four pieces at a time passed over when their box is further than what's found, or than matters.)
          if (i % 4 === 1 && boxDist(runs[(i - 1) / 4], x, y, z) >= d) { i += 3; continue; }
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
    case 'thread': {
      // Its profile in the plane through the axis: half a turn's worth, mirrored (crest P/8 wide, root P/4 or so). The
      // helix makes the true distance a little less than the flat one: the lead's cosine at the root.
      const P = n.pitch, R = n.r, D = n.depth, u1 = P / 16, u2 = Math.min(P * 0.45, Math.max(P * 0.3, u1 + D * 0.5774)), hh = n.h / 2, turn = (n.left ? -1 : 1) / (2 * Math.PI);
      const dx = u2 - u1, l2 = dx * dx + D * D, tight = 1 / Math.sqrt(1 + (P / (2 * Math.PI * Math.max(0.2 * R, R - D))) ** 2);
      return [(x, y, z) => {
        const q = len2(x, y), w = z / P - Math.atan2(y, x) * turn, u = Math.abs(w - Math.round(w)) * P;
        const t = Math.max(0, Math.min(1, ((u - u1) * dx + (R - q) * D) / l2)), flank = len2(u - u1 - t * dx, q - R + t * D);
        const d = Math.min(flank, u < u1 ? Math.abs(q - R) : Infinity, u > u2 ? Math.abs(q - R + D) : Infinity);
        const edge = u <= u1 ? R : u >= u2 ? R - D : R - ((u - u1) / dx) * D;
        return extrudeD((q < edge ? -d : d) * tight, z, hh);
      }, [[-R, -R, -hh], [R, R, hh]]];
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
// (Both may be Infinity: nothing near.)
const smin = (a, b, k) => { if (!(Math.abs(a - b) < k)) return Math.min(a, b); const h = (k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };
const boxDist = (b, x, y, z) => len3(Math.max(b[0][0] - x, 0, x - b[1][0]), Math.max(b[0][1] - y, 0, y - b[1][1]), Math.max(b[0][2] - z, 0, z - b[1][2]));

// The distance at a point from a list of nodes, exact within `far` of the surface; beyond it, possibly less than the
// truth but never under `far` (parts far from the point are skipped by their boxes).
function fold(list, x, y, z, far) {
  let d = Infinity;
  for (let i = 0; i < list.length; i++) {
    const n = list[i], k = n.k;
    if (n.op === 'intersect') {
      if (d >= far) continue;
      d = -smin(-d, -nodeD(n, x, y, z, far), k);
      continue;
    }
    const lo = n.box[0], hi = n.box[1], bx = x < lo[0] ? lo[0] - x : x > hi[0] ? x - hi[0] : 0, by = y < lo[1] ? lo[1] - y : y > hi[1] ? y - hi[1] : 0, bz = z < lo[2] ? lo[2] - z : z > hi[2] ? z - hi[2] : 0, lb2 = bx * bx + by * by + bz * bz;
    if (n.op === 'add') {
      // Beyond the blend's reach: no change. Both past `far`: a bound that stays past it (a blend of two values at least
      // far and far + k apart never comes under far). Never skip only because the box is far: a wide blend reaches in.
      const need = d + k;
      if (lb2 > 0 && (need <= 0 || lb2 >= need * need)) continue; // (inside its box it may be deeper than what's there: cuts and layers go by that)
      if (d >= far && lb2 >= (far + k) * (far + k)) { d = Math.max(far, Math.min(d, Math.sqrt(lb2)) - k / 4); continue; }
      d = smin(d, nodeD(n, x, y, z, far, need), k);
    } else {
      if (d >= far) continue;
      // The box only bounds the cut from outside it (inside, the cut may be deep): skip only when outside and far.
      if (lb2 > 0 && (k <= d || lb2 >= (k - d) * (k - d))) continue;
      d = -smin(-d, nodeD(n, x, y, z, far, k - d), k);
    }
  }
  return d;
}
// (A distance of `need` or more changes nothing: a shape may then stop short and say `need`.)
function nodeD(n, x, y, z, far, need = Infinity) {
  let d = Infinity;
  const list = n.copies;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c.f) { const m = c.inv; d = Math.min(d, c.f(m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11], need)); }
    else {
      let v = fold(c.list, x, y, z, far + c.grow + (c.relief?.most || 0)) - c.grow;
      if (c.relief) v -= v < 3 * c.relief.most + 0.3 ? c.relief.f(x, y, z) : c.relief.most;
      d = Math.min(d, v);
    }
  }
  return d;
}

// ---- Making ------------------------------------------------------------------------------------------------------

// A part's own frame → the recipe's (its at and turn).
const partFrame = (p) => own(p);

// The grid cell for a recipe at a detail: the biggest part's longest side, or for many parts the side of a cube as big
// as all their boxes together, whichever is more, over DETAIL's cells. Only the parts' own shapes count, not
// where they are, so moving a part never changes the grid (and its mesh can be kept).
const least = (detail) => (detail === 'fine' ? 0.05 : 0.08); // finer than this no service prints
export function cellFor(build, detail = build.detail) {
  const boxes = build.parts.map((p) => boxOf(p.shapes.map((n) => compile(n, I))));
  const side = (b) => Math.max(b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2]);
  const bulk = boxes.reduce((v, b) => v + (b[1][0] - b[0][0]) * (b[1][1] - b[0][1]) * (b[1][2] - b[0][2]), 0);
  const longest = Math.max(1, ...boxes.map(side), boxes.length > 1 ? Math.cbrt(bulk) : 0);
  return Math.min(2, Math.max(least(detail), longest / (DETAIL[detail] || DETAIL.normal)));
}
const grainIn = (list, of = grainOf) => list.reduce((m, n) => Math.min(m, n.relief ? of(n.relief) : Infinity, n.shapes ? grainIn(n.shapes, of) : Infinity), Infinity);
const faceIn = (list) => list.reduce((m, n) => { const v = n.shape === 'face' ? n.size : n.shapes ? faceIn(n.shapes) : 0; return v && (!m || v < m) ? v : m; }, 0);
// A part's own cell: the build's, or finer when it asks (its longest side over its own detail's cells; coarser grids
// than normal, the first look's, keep the same share).
export function cellOf(part, cell, detail) {
  const face = faceIn(part.shapes); // a head keeps enough of a grid for its face, whatever it's on
  if (face) cell = Math.min(cell, Math.max(least(detail), face / ({ preview: 26, draft: 42, normal: 68, fine: 100 }[detail] || 68)));
  const grain = grainIn(part.shapes); // and so does what cloth and leather are made of, when it's for printing
  if (grain < Infinity && (detail === 'normal' || detail === 'fine')) cell = Math.min(cell, Math.max(least(detail), grain / (detail === 'fine' ? 4 : 3)));
  const crisp = grainIn(part.shapes, crispOf);
  if (crisp < Infinity) cell = Math.min(cell, Math.max(least(detail), crisp * ({ preview: 1, draft: 0.62, normal: 0.5, fine: 0.36 }[detail] || 0.5)));
  if (!part.detail) return cell;
  const b = boxOf(part.shapes.map((n) => compile(n, I))), longest = Math.max(1, b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2]);
  const own = longest / DETAIL[part.detail] * Math.max(1, DETAIL.normal / (DETAIL[detail] || DETAIL.normal));
  return Math.min(cell, Math.max(least(part.detail === 'fine' ? 'fine' : detail), own));
}
function boxOf(list) {
  const b = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const n of list) if (n.op === 'add') grow(b, n.box);
  return b;
}

// The list's distance for meshing at a cell: (x, y, z, far) → fold's, with only the shapes that can matter there. Space
// is taken in blocks of 6 cells (their lists made from those of blocks 4 times as big). Left out of a block's list: a
// shape further from its middle than its corners, the 4 cells the mesher asks about and the blends reach; and one that
// changes nothing anywhere in it, going by the values at its middle and how fast they can change (STEEP: a loft's or a
// relief's field can be a little steeper than a distance).
const STEEP = 1.3;
function nearby(list, cell) {
  const K = widest(list), size = 6 * cell, reach = 4 * cell, small = new Map(), big = new Map();
  const short = (all, cx, cy, cz, most, slack) => {
    const out = [];
    let d = Infinity; // the list's value so far, at the middle
    for (const n of all) {
      const add = n.op === 'add';
      if (n.op !== 'intersect' && boxDist(n.box, cx, cy, cz) >= most + n.k) continue;
      let v = Infinity;
      const copies = [];
      for (const c of n.copies) {
        const rise = c.relief?.most || 0;
        let q;
        if (c.f) q = c.f(...apply(c.inv, cx, cy, cz), Infinity);
        else { q = fold(c.list, cx, cy, cz, Infinity) - c.grow; if (rise) q -= c.relief.f(cx, cy, cz); }
        v = Math.min(v, q);
        if (n.op !== 'intersect' && q - rise >= most + n.k) continue;
        copies.push([c, q, rise]);
      }
      if (!copies.length) continue;
      const far = add ? d + n.k : n.op === 'cut' ? n.k - d : Infinity;
      if (n.op === 'intersect' ? v + 2 * slack + n.k <= d && d < Infinity : v - 2 * slack >= far) continue;
      out.push({ ...n, copies: copies.filter(([, q]) => n.op === 'intersect' || copies.length === 1 || q - 2 * slack < v).map(([c, , rise]) => {
        if (!c.f) return { list: short(c.list, cx, cy, cz, most + c.grow + rise, slack), grow: c.grow, relief: c.relief };
        return c.f.within ? { inv: c.inv, f: c.f.within(...apply(c.inv, cx, cy, cz), slack) } : c;
      }) });
      d = add ? smin(d, v, n.k) : n.op === 'cut' ? -smin(-d, v, n.k) : -smin(-d, -v, n.k);
    }
    return out;
  };
  const block = (kept, from, x, y, z, side) => {
    const i = Math.floor(x / side), j = Math.floor(y / side), k = Math.floor(z / side), key = (i + 1e5) * 4e10 + (j + 1e5) * 2e5 + (k + 1e5);
    let got = kept.get(key);
    if (!got) { const corner = (side * Math.sqrt(3)) / 2; kept.set(key, got = short(from(x, y, z), (i + 0.5) * side, (j + 0.5) * side, (k + 0.5) * side, corner + reach + K, corner * STEEP)); }
    return got;
  };
  const wide = (x, y, z) => block(big, () => list, x, y, z, 4 * size);
  let li = NaN, lj = NaN, lk = NaN, last = list;
  return (x, y, z, far) => {
    if (!(far <= reach)) return fold(list, x, y, z, far + K);
    const i = Math.floor(x / size), j = Math.floor(y / size), k = Math.floor(z / size);
    if (i !== li || j !== lj || k !== lk) { last = block(small, wide, x, y, z, size); li = i; lj = j; lk = k; }
    const d = fold(last, x, y, z, far + K);
    return d === Infinity ? far + K : d;
  };
}

// A mesh without its crumbs: loose bits under a millimetre (and 5 cells) left where two cuts nearly meet, which a print
// service would refuse. A part that is itself that small is kept whole.
// filled: closed pockets inside go too (behind a head's eyes, between locks of hair), which only trap resin.
function swept({ verts, tris }, cell, filled = false) {
  const up = new Int32Array(verts.length / 3).map((_, i) => i), find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let t = 0; t < tris.length; t += 3) { up[find(tris[t])] = find(tris[t + 1]); up[find(tris[t + 1])] = find(tris[t + 2]); }
  const boxes = new Map();
  for (let v = 0; v < up.length; v++) {
    const r = find(v);
    let b = boxes.get(r);
    if (!b) boxes.set(r, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
    for (let a = 0; a < 3; a++) { const q = verts[v * 3 + a]; if (q < b[a]) b[a] = q; if (q > b[a + 3]) b[a + 3] = q; }
  }
  if (boxes.size < 2) return { verts, tris };
  const side = (b) => Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]), most = Math.min(1, 5 * cell, 0.1 * Math.max(...[...boxes.values()].map(side)));
  const crumb = new Set([...boxes].filter(([, b]) => side(b) < most).map(([r]) => r));
  if (filled) {
    const bulk = new Map(), P = (v) => [verts[v * 3], verts[v * 3 + 1], verts[v * 3 + 2]];
    for (let t = 0; t < tris.length; t += 3) { const [a, b, c] = [P(tris[t]), P(tris[t + 1]), P(tris[t + 2])], k = find(tris[t]); bulk.set(k, (bulk.get(k) || 0) + a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])); }
    for (const [k, v] of bulk) if (v < 0) crumb.add(k);
  }
  if (!crumb.size) return { verts, tris };
  const at = new Int32Array(up.length).fill(-1), V = [], T = [];
  for (const v of tris) {
    if (crumb.has(find(v))) continue;
    if (at[v] < 0) { at[v] = V.length / 3; V.push(verts[v * 3], verts[v * 3 + 1], verts[v * 3 + 2]); }
    T.push(at[v]);
  }
  return { verts: Float64Array.from(V), tris: Int32Array.from(T) };
}

// Cloth: long soft curves, where big triangles show as flat patches.
const soft = (list) => list.some((n) => n.relief?.some((r) => r.kind === 'folds') || (n.shapes && soft(n.shapes)));
const fills = (list) => list.some((n) => n.filled || n.shape === 'face' || (n.shapes && fills(n.shapes)));

// One part's mesh in its own frame at a cell: {positions, normals (the shapes' own, for shading), notes}.
export function makePart(part, cell) {
  gridCell = cell;
  let list; try { list = part.shapes.map((n) => compile(n, I)); } finally { gridCell = 0; }
  // Values past `far` are only bounds; a later blend wider than the gap would carry that to the surface.
  const f = nearby(list, cell), cloth = soft(part.shapes), tol = Math.max(0.006, Math.min(0.03, cell * (part.detail === 'fine' ? 0.05 : 0.12))) * (cloth ? 0.3 : 1);
  const positions = settle(simplify(sharpen(swept(surface(f, boxOf(list), cell), cell, !!part.figure || fills(part.shapes)), f, cell, cloth ? 0.55 : 0.88), tol, f, 4 * cell), f, cell, tol);
  const normals = shapeNormals(positions, f, cell);
  const notes = [];
  if (!positions.length) notes.push(`${part.name}: nothing is left of it (cut away, or its shapes don't overlap what they intersect).`);
  const pieces = piecesOf(positions);
  if (pieces > 1 && !part.figure) notes.push(`${part.name} comes out as ${pieces} separate pieces: overlap its shapes to join them, or make each a part of its own.`);
  return { positions, normals, notes };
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

// Its normals, turned with it.
export function turned(normals, part) {
  return part.turn ? placed(normals, { turn: part.turn }) : normals;
}

// What the parts as placed do to each other: overlaps and touches (see fits).
export function fitNotes(build, positions, final = true) {
  const compiled = build.parts.map((p) => ({ p, list: p.shapes.map((n) => compile(n, partFrame(p))) }));
  const parts = positions.map((pos) => ({ positions: pos })), boxes = compiled.map(({ list }) => boxOf(list));
  return [...(final ? loose(compiled, parts, boxes) : []), ...fits(compiled, parts, boxes)];
}

// What a figure in several parts (resolveBuild's `figure`) has floating free: a piece that runs into nothing else of it.
function loose(compiled, parts, boxes) {
  const out = [], near = (a, b) => [0, 1, 2].every((k) => a[0][k] <= b[1][k] && b[0][k] <= a[1][k]);
  for (const figure of new Set(compiled.map(({ p }) => p.figure).filter(Boolean))) {
    const bits = compiled.flatMap(({ p }, i) => (p.figure === figure ? pieces(parts[i].positions).map((points) => ({ i, points, n: points.length, box: [0, 1].map((e) => [0, 1, 2].map((k) => points.reduce((m, q) => (e ? Math.max(m, q[k]) : Math.min(m, q[k])), e ? -Infinity : Infinity))) })) : []));
    const up = bits.map((_, b) => b), find = (a) => { while (up[a] !== a) a = up[a]; return a; }, far = (q, r) => (q[0] - r[0]) ** 2 + (q[1] - r[1]) ** 2 + (q[2] - r[2]) ** 2;
    bits.forEach((bit, b) => {
      const step = Math.max(1, Math.floor(bit.n / 1500));
      for (const j of new Set(bits.map((q) => q.i))) {
        const others = bits.map((q, o) => o).filter((o) => bits[o].i === j && near(bits[o].box, bit.box));
        if (j === bit.i || !others.length || !near(boxes[j], bit.box)) continue;
        for (let v = 0; v < bit.n && others.some((o) => find(o) !== find(b)); v += step) {
          const q = bit.points[v];
          if (fold(compiled[j].list, ...q, 1 + widest(compiled[j].list)) > -0.02) continue;
          let best = others[0], least = Infinity; // (which of that part's pieces it is in: the one with a point nearest)
          if (others.length > 1) for (const o of others) for (let w = 0, s = Math.max(1, Math.floor(bits[o].n / 300)); w < bits[o].n; w += s) { const d = far(q, bits[o].points[w]); if (d < least) { least = d; best = o; } }
          up[find(b)] = find(best);
        }
      }
    });
    const size = new Map();
    bits.forEach((bit, b) => size.set(find(b), (size.get(find(b)) || 0) + bit.n));
    const main = [...size].sort((a, b) => b[1] - a[1])[0]?.[0];
    for (const [r] of [...size].filter(([q]) => q !== main).slice(0, 8)) {
      const of = bits.filter((_, b) => find(b) === r).sort((a, b) => b.n - a.n)[0], mid = of.box[0].map((v, k) => Math.round((v + of.box[1][k]) * 5) / 10);
      out.push(`${compiled[of.i].p.name}: a piece of it near ${mid.join(', ')} (${Math.max(...of.box[1].map((v, k) => v - of.box[0][k])).toFixed(1)} mm across) touches nothing else of the figure and would come loose: move it in until it overlaps.`);
    }
  }
  return out;
}

// A checked recipe → {parts: [{name, color, positions}], notes, cell}. Every part's mesh is closed. detail overrides
// the recipe's own (the view shows a coarse 'preview' first).
export function makeBuild(recipe, detail = recipe.detail) {
  const { build, notes } = resolveBuild(recipe), cell = cellFor(build, detail);
  const parts = build.parts.map((p) => {
    const made = makePart(p, cellOf(p, cell, detail));
    notes.push(...made.notes);
    return { name: p.name, color: p.color, positions: placed(made.positions, p), normals: turned(made.normals, p) };
  });
  notes.push(...fitNotes(build, parts.map((p) => p.positions), detail !== 'preview'));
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
// cell: as made on that grid (folds seated on the cloth, grain finer than the grid left out), to check a mesh against.
export function distanceOf(part, cell = 0) {
  const shapes = resolveBuild({ parts: [part] }).build.parts[0]?.shapes || [];
  gridCell = cell;
  let list; try { list = shapes.map((n) => compile(n, own(part))); } finally { gridCell = 0; }
  return (x, y, z) => fold(list, x, y, z, Infinity);
}

// How many separate pieces a closed mesh is (triangles sharing points are one piece).
export const piecesOf = (p) => pieces(p).length;
// Those pieces, each as its points.
function pieces(p) {
  const id = new Map(), at = [], up = [];
  const find = (a) => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; };
  const point = (i) => { const k = p[i] + ',' + p[i + 1] + ',' + p[i + 2]; let v = id.get(k); if (v === undefined) { v = up.length; up.push(v); id.set(k, v); at.push([p[i], p[i + 1], p[i + 2]]); } return v; };
  for (let t = 0; t < p.length; t += 9) {
    const a = find(point(t)), b = find(point(t + 3)), c = find(point(t + 6));
    up[b] = a; up[find(c)] = a;
  }
  const out = new Map();
  for (let v = 0; v < up.length; v++) { const r = find(v); if (!out.has(r)) out.set(r, []); out.get(r).push(at[v]); }
  return [...out.values()];
}

// Parts that run into each other, or touch: each part's points measured against the other parts' shapes. Parts that
// fit together (a peg in a socket, a ball in a joint, a head on a neck) need a gap between them.
function fits(compiled, parts, boxes) {
  const out = [];
  const near = (a, b, m) => [0, 1, 2].every((k) => a[0][k] - m <= b[1][k] && b[0][k] - m <= a[1][k]);
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    if ((compiled[i].p.figure && compiled[i].p.figure === compiled[j].p.figure) || !parts[i].positions.length || !parts[j].positions.length || !near(boxes[i], boxes[j], 0.1)) continue;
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
// so a block whose middle is further from the surface than its corners can't hold any). A relief (fur, a deep fold) can
// be steeper than that: where the mesh is left open, the blocks round the gap are measured whole. → {verts, tris} (indexed).
export function surface(f, box, h, tries = 0) {
  const B = 8, m = 2;
  const o = box[0].map((v) => v - m * h);
  const n = [0, 1, 2].map((a) => Math.max(2, Math.ceil((box[1][a] - box[0][a]) / h) + 2 * m));
  if (!Number.isFinite(n[0] + n[1] + n[2])) return { verts: new Float64Array(0), tris: new Int32Array(0) };
  const nb = n.map((v) => Math.ceil((v - 1) / B));
  const far = 4 * h, R = (B * h * Math.sqrt(3)) / 2;
  const S = B + 1, vals = new Float64Array(S * S * S);
  const verts = [], at = new Map(), made = new Map(); // made: each block's triangles
  let tris = [];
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
  // Blocks of 8 cells the surface may pass through: whole groups of 4 x 4 x 4 are passed over by one look at their middle.
  const U = 4, R4 = U * R, empty = new Uint8Array(Math.ceil(nb[0] / U) * Math.ceil(nb[1] / U) * Math.ceil(nb[2] / U)), eu = Math.ceil(nb[0] / U), ev = Math.ceil(nb[1] / U);
  for (let q = 0; q < empty.length; q++) { const i = q % eu, j = Math.floor(q / eu) % ev, k = Math.floor(q / eu / ev); if (Math.abs(f(o[0] + (i + 0.5) * U * B * h, o[1] + (j + 0.5) * U * B * h, o[2] + (k + 0.5) * U * B * h, 2 * R4 + far)) > 1.25 * R4 + h) empty[q] = 1; }
  // In a block, the same by halves: only corners of cells the surface can touch are measured (the others: their side of it).
  const known = new Uint8Array(S * S * S);
  const fill = (i0, j0, k0, m, bi, bj, bk) => {
    if (m > 2) for (let c = 0, q = m / 2; c < 8; c++) {
      const i = i0 + (c & 1) * q, j = j0 + ((c >> 1) & 1) * q, k = k0 + ((c >> 2) & 1) * q, v = f(o[0] + (bi * B + i + q / 2) * h, o[1] + (bj * B + j + q / 2) * h, o[2] + (bk * B + k + q / 2) * h, far), r = (q * h * Math.sqrt(3)) / 2;
      if (Math.abs(v) > 1.25 * r + 0.25 * h) { for (let z = k; z <= k + q; z++) for (let y = j; y <= j + q; y++) for (let x = i; x <= i + q; x++) { const at = x + S * (y + S * z); if (!known[at]) vals[at] = v < 0 ? -far : far; } } else fill(i, j, k, q, bi, bj, bk);
    } else measure(i0, j0, k0, m, bi, bj, bk);
  };
  const measure = (i0, j0, k0, m, bi, bj, bk) => {
    for (let k = k0; k <= k0 + m; k++) for (let j = j0; j <= j0 + m; j++) for (let i = i0; i <= i0 + m; i++) {
      const at = i + S * (j + S * k);
      if (known[at]) continue;
      known[at] = 1;
      const gi = bi * B + i, gj = bj * B + j, gk = bk * B + k;
      let v = gi < n[0] && gj < n[1] && gk < n[2] ? f(o[0] + gi * h, o[1] + gj * h, o[2] + gk * h, far) : 1;
      if (v === 0) v = 1e-9;
      vals[at] = v;
    }
  };
  const block = (bi, bj, bk, whole) => {
    if (!whole) {
      if (empty[(bi >> 2) + eu * ((bj >> 2) + ev * (bk >> 2))]) return;
      const cx = o[0] + (bi + 0.5) * B * h, cy = o[1] + (bj + 0.5) * B * h, cz = o[2] + (bk + 0.5) * B * h;
      if (Math.abs(f(cx, cy, cz, 2 * R + far)) > 1.25 * R + h) return;
    }
    tris = [];
    known.fill(0); if (whole) measure(0, 0, 0, B, bi, bj, bk); else fill(0, 0, 0, B, bi, bj, bk);
    for (let k = 0; k < B; k++) for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
      const gi = bi * B + i, gj = bj * B + j, gk = bk * B + k;
      if (gi >= n[0] - 1 || gj >= n[1] - 1 || gk >= n[2] - 1) continue;
      let inside = 0;
      for (let c = 0; c < 8; c++) { corner[c] = vals[i + (c & 1) + S * (j + ((c >> 1) & 1) + S * (k + ((c >> 2) & 1)))]; if (corner[c] < 0) inside++; }
      if (inside === 0 || inside === 8) continue;
      for (const tet of TETS) march(tet, gi, gj, gk);
    }
    made.set(bi + nb[0] * (bj + nb[1] * bk), tris);
  };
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
  for (let bk = 0; bk < nb[2]; bk++) for (let bj = 0; bj < nb[1]; bj++) for (let bi = 0; bi < nb[0]; bi++) block(bi, bj, bk, false);
  // Open anywhere? Every edge of a closed mesh is run once each way, so what its ends add up to for it is nothing.
  const whole = new Set();
  for (let round = 0; round < 24; round++) {
    const sum = new Float64Array(verts.length / 3), mark = (v) => (Math.imul(v + 1, 0x9e3779b1) >>> 4) + 1, again = new Set(); let cut = false;
    for (const t of made.values()) for (let i = 0; i < t.length; i += 3) for (let e = 0; e < 3; e++) { const a = t[i + e], b = t[i + ((e + 1) % 3)]; sum[a] += mark(b); sum[b] -= mark(a); }
    for (let v = 0; v < sum.length; v++) if (sum[v]) {
      for (let a = 0; a < 3; a++) { const g = (verts[v * 3 + a] - o[a]) / h; if (g < 0.02 || g > n[a] - 1.02) cut = true; }
      const near = [0, 1, 2].map((a) => { const g = (verts[v * 3 + a] - o[a]) / h; return [Math.max(0, Math.floor((g - 1) / B)), Math.min(nb[a] - 1, Math.floor((g + 1) / B))]; });
      for (let k = near[2][0]; k <= near[2][1]; k++) for (let j = near[1][0]; j <= near[1][1]; j++) for (let i = near[0][0]; i <= near[0][1]; i++) { const b = i + nb[0] * (j + nb[1] * k); if (!whole.has(b)) again.add(b); }
    }
    // Cut off by the box: it stands out further than its shapes said (a relief, a blend's swell). Again, in a wider one.
    if (cut && tries < 4) return surface(f, box.map((q, e) => q.map((c) => c + (e ? 6 : -6) * h)), h, tries + 1);
    if (!again.size) break;
    for (const b of again) { whole.add(b); block(b % nb[0], Math.floor(b / nb[0]) % nb[1], Math.floor(b / nb[0] / nb[1]), true); }
  }
  let count = 0; for (const t of made.values()) count += t.length;
  const all = new Int32Array(count); let to = 0;
  for (const t of made.values()) { all.set(t, to); to += t.length; }
  if (!whole.size) return { verts: Float64Array.from(verts), tris: all };
  // (points only a first try used are left out)
  const id = new Int32Array(verts.length / 3).fill(-1), V = [];
  for (let i = 0; i < all.length; i++) { const v = all[i]; if (id[v] < 0) { id[v] = V.length / 3; V.push(verts[v * 3], verts[v * 3 + 1], verts[v * 3 + 2]); } all[i] = id[v]; }
  return { verts: Float64Array.from(V), tris: all };
}
// Indexed triangles → plain positions.
export function unindex({ verts, tris }) {
  const out = new Float32Array(tris.length * 3);
  for (let t = 0; t < tris.length; t++) { const v = tris[t] * 3; out[t * 3] = verts[v]; out[t * 3 + 1] = verts[v + 1]; out[t * 3 + 2] = verts[v + 2]; }
  return out;
}
// Each cube's six tetrahedra (corners by bits: 1 = +x, 2 = +y, 4 = +z), along the paths from corner 0 to corner 7.
const TETS = [[0, 1, 3, 7], [0, 1, 5, 7], [0, 2, 3, 7], [0, 2, 6, 7], [0, 4, 5, 7], [0, 4, 6, 7]];

// ---- Creases, and the shapes' own normals --------------------------------------------------------------------------

// The direction the surface faces at a point (the distance's gradient, four taps e apart), into G; → about the distance.
const G = new Float64Array(3);
function gradient(f, x, y, z, e, far) {
  const a = f(x + e, y - e, z - e, far), b = f(x - e, y - e, z + e, far), c = f(x - e, y + e, z - e, far), d = f(x + e, y + e, z + e, far);
  const gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d, l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
  G[0] = gx / l; G[1] = gy / l; G[2] = gz / l;
  return ((a + b + c + d) / 4) / Math.max(0.25, l / (4 * e)); // (a field steeper or flatter than a distance, evened out)
}

// Marching only puts points on the grid's edges, so it cuts a crease (a rim, a box's edge) into teeth. Here the points
// round every crease move to where the surfaces on its sides meet: the least-squares point of the planes the triangles
// round it touch the shape in (their middles brought onto it). Smooth places are left as they are. The triangles stay
// the same, only points move, so the mesh stays closed; a move that turns a triangle over is taken back.
// crease: the least cosine between a triangle's corners that isn't one (cloth turns further than most within a cell, and
// its folds aren't creases: sharpened, they come out as teeth).
export function sharpen({ verts, tris }, f, h, crease = 0.88) {
  const nv = verts.length / 3, nt = tris.length / 3, e = h * 0.02, far = 2 * h;
  const N = new Float32Array(nv * 3);
  // The shape's own direction only where the triangles round a point turn at all (10 degrees; tiny ones don't count):
  // on the smooth rest, by far the most, their average will do.
  const F = new Float32Array(nt * 3), turns = new Uint8Array(nv);
  for (let t = 0; t < nt; t++) {
    const a = tris[t * 3] * 3, b = tris[t * 3 + 1] * 3, c = tris[t * 3 + 2] * 3, ux = verts[b] - verts[a], uy = verts[b + 1] - verts[a + 1], uz = verts[b + 2] - verts[a + 2], vx = verts[c] - verts[a], vy = verts[c + 1] - verts[a + 1], vz = verts[c + 2] - verts[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    F[t * 3] = x; F[t * 3 + 1] = y; F[t * 3 + 2] = z;
    for (const v of [a, b, c]) { N[v] += x; N[v + 1] += y; N[v + 2] += z; }
  }
  for (let v = 0; v < nv * 3; v += 3) { const l = Math.sqrt(N[v] ** 2 + N[v + 1] ** 2 + N[v + 2] ** 2) || 1; N[v] /= l; N[v + 1] /= l; N[v + 2] /= l; }
  for (let t = 0; t < nt; t++) {
    const x = F[t * 3], y = F[t * 3 + 1], z = F[t * 3 + 2], l = Math.sqrt(x * x + y * y + z * z);
    if (l > 0.02 * h * h) for (let k = 0; k < 3; k++) { const v = tris[t * 3 + k]; if (x * N[v * 3] + y * N[v * 3 + 1] + z * N[v * 3 + 2] < 0.985 * l) turns[v] = 1; }
  }
  for (let i = 0; i < nv; i++) if (turns[i]) { const v = i * 3; gradient(f, verts[v], verts[v + 1], verts[v + 2], e, far); N[v] = G[0]; N[v + 1] = G[1]; N[v + 2] = G[2]; }
  const at = new Int32Array(nv).fill(-1), points = [];
  const dotN = (a, b) => N[a * 3] * N[b * 3] + N[a * 3 + 1] * N[b * 3 + 1] + N[a * 3 + 2] * N[b * 3 + 2];
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t], b = tris[t + 1], c = tris[t + 2];
    if (Math.min(dotN(a, b), dotN(b, c), dotN(c, a)) > crease) continue;
    for (const v of [a, b, c]) if (at[v] < 0) { at[v] = points.length; points.push(v); }
  }
  if (!points.length) return { verts, tris };
  const near = []; // the triangles round those points
  for (let t = 0; t < nt; t++) if (at[tris[t * 3]] >= 0 || at[tris[t * 3 + 1]] >= 0 || at[tris[t * 3 + 2]] >= 0) near.push(t);
  const V = Float64Array.from(verts), first = Float64Array.from(verts), M = new Float64Array(near.length * 6), S = new Float64Array(points.length * 13);
  const facing = (i) => { // the triangle's own direction against the shape's there
    const t = near[i] * 3, a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    return (x * M[i * 6 + 3] + y * M[i * 6 + 4] + z * M[i * 6 + 5]) / (Math.sqrt(x * x + y * y + z * z) || 1);
  };
  // Measured again only where a point has moved since (most places settle after a pass or two).
  const stale = new Uint8Array(near.length).fill(2), first3 = new Int32Array(points.length + 1), round = [];
  for (const t of near) for (let k = 0; k < 3; k++) { const p = at[tris[t * 3 + k]]; if (p >= 0) first3[p + 1]++; }
  for (let p = 0; p < points.length; p++) first3[p + 1] += first3[p];
  const fill = first3.slice();
  near.forEach((t, i) => { for (let k = 0; k < 3; k++) { const p = at[tris[t * 3 + k]]; if (p >= 0) round[fill[p]++] = i; } });
  const put = (p, x, y, z) => {
    const v = points[p] * 3, far2 = (V[v] - x) ** 2 + (V[v + 1] - y) ** 2 + (V[v + 2] - z) ** 2;
    V[v] = x; V[v + 1] = y; V[v + 2] = z;
    if (far2 > 4e-4 * h * h) for (let q = first3[p]; q < first3[p + 1]; q++) stale[round[q]] = Math.max(stale[round[q]], 1);
  };
  const middles = () => {
    for (let i = 0; i < near.length; i++) {
      if (!stale[i]) continue;
      const t = near[i] * 3, a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
      let x = (V[a] + V[b] + V[c]) / 3, y = (V[a + 1] + V[b + 1] + V[c + 1]) / 3, z = (V[a + 2] + V[b + 2] + V[c + 2]) / 3;
      for (let k = 0; k < stale[i]; k++) { const d = Math.max(-h, Math.min(h, gradient(f, x, y, z, e, far))); x -= d * G[0]; y -= d * G[1]; z -= d * G[2]; if (Math.abs(d) < 0.04 * h) break; }
      M[i * 6] = x; M[i * 6 + 1] = y; M[i * 6 + 2] = z; M[i * 6 + 3] = G[0]; M[i * 6 + 4] = G[1]; M[i * 6 + 5] = G[2];
      stale[i] = 0;
    }
  };
  // Triangles turned over: their points go part of the way back, then all of it, until none is. → the points put back.
  const undo = () => {
    const back = new Set();
    middles();
    for (let pass = 0; pass < 10; pass++) {
      let bad = 0;
      for (let i = 0; i < near.length; i++) if (facing(i) < 0.1) for (let k = 0; k < 3; k++) {
        const id = tris[near[i] * 3 + k], v = id * 3;
        if (V[v] !== first[v] || V[v + 1] !== first[v + 1] || V[v + 2] !== first[v + 2]) { const w = pass < 3 ? 0.6 : 0; put(at[id], first[v] + w * (V[v] - first[v]), first[v + 1] + w * (V[v + 1] - first[v + 1]), first[v + 2] + w * (V[v + 2] - first[v + 2])); back.add(id); bad++; }
      }
      if (!bad) break;
    }
    return back;
  };
  // (Points put back get another try once the ones round them are in place.)
  let todo = null;
  for (let pass = 0; pass < 6; pass++) {
    if (pass > 2) { todo = undo(); if (!todo.size) break; }
    middles();
    S.fill(0);
    for (let i = 0; i < near.length; i++) for (let k = 0; k < 3; k++) {
      const p = at[tris[near[i] * 3 + k]];
      if (p < 0) continue;
      const o = p * 13, m = i * 6, nx = M[m + 3], ny = M[m + 4], nz = M[m + 5];
      S[o] += nx * nx; S[o + 1] += nx * ny; S[o + 2] += nx * nz; S[o + 3] += ny * ny; S[o + 4] += ny * nz; S[o + 5] += nz * nz;
      const d = nx * M[m] + ny * M[m + 1] + nz * M[m + 2];
      S[o + 6] += nx * d; S[o + 7] += ny * d; S[o + 8] += nz * d;
      S[o + 9] += M[m]; S[o + 10] += M[m + 1]; S[o + 11] += M[m + 2]; S[o + 12]++;
    }
    for (let p = 0; p < points.length; p++) {
      if (todo && !todo.has(points[p])) continue;
      const o = p * 13, v = points[p] * 3, n = S[o + 12], mx = S[o + 9] / n, my = S[o + 10] / n, mz = S[o + 11] / n;
      const A = [S[o], S[o + 1], S[o + 2], S[o + 1], S[o + 3], S[o + 4], S[o + 2], S[o + 4], S[o + 5]];
      const x = flattest(A, S[o + 6] - (A[0] * mx + A[1] * my + A[2] * mz), S[o + 7] - (A[3] * mx + A[4] * my + A[5] * mz), S[o + 8] - (A[6] * mx + A[7] * my + A[8] * mz), n);
      let dx = mx + x[0] - first[v], dy = my + x[1] - first[v + 1], dz = mz + x[2] - first[v + 2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz), most = 1.2 * h;
      if (l > most) { dx *= most / l; dy *= most / l; dz *= most / l; }
      put(p, first[v] + dx, first[v + 1] + dy, first[v + 2] + dz);
    }
  }
  undo();
  return { verts: V, tris: uncross(V, tris, near, f, h) };
}

// Edges that cut across a crease (their middle off the shape, both ends on it) turned to join the other two points of
// their two triangles, where that lies closer to the shape and turns nothing over.
function uncross(V, tris, near, f, h) {
  const T = Int32Array.from(tris), nv = V.length / 3, edge = new Map(), far = 2 * h;
  const off = (a, b) => Math.abs(f((V[a * 3] + V[b * 3]) / 2, (V[a * 3 + 1] + V[b * 3 + 1]) / 2, (V[a * 3 + 2] + V[b * 3 + 2]) / 2, far));
  const cross = (a, b, c) => { const ux = V[b * 3] - V[a * 3], uy = V[b * 3 + 1] - V[a * 3 + 1], uz = V[b * 3 + 2] - V[a * 3 + 2], vx = V[c * 3] - V[a * 3], vy = V[c * 3 + 1] - V[a * 3 + 1], vz = V[c * 3 + 2] - V[a * 3 + 2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const t of near) for (let k = 0; k < 3; k++) edge.set(T[t * 3 + k] * nv + T[t * 3 + (k + 1) % 3], t);
  const touched = new Set();
  for (const t of near) for (let k = 0; k < 3; k++) {
    const a = T[t * 3 + k], b = T[t * 3 + (k + 1) % 3], c = T[t * 3 + (k + 2) % 3], u = edge.get(b * nv + a);
    if (a > b || u === undefined || touched.has(t) || touched.has(u)) continue;
    const e = off(a, b);
    if (e < 0.05 * h) continue;
    const d = T[u * 3] !== a && T[u * 3] !== b ? T[u * 3] : T[u * 3 + 1] !== a && T[u * 3 + 1] !== b ? T[u * 3 + 1] : T[u * 3 + 2];
    if (c === d || edge.has(c * nv + d) || edge.has(d * nv + c) || off(c, d) > 0.5 * e) continue;
    const n1 = cross(a, b, c), n2 = cross(b, a, d), m1 = cross(a, d, c), m2 = cross(d, b, c), sum = [0, 1, 2].map((i) => n1[i] + n2[i]);
    if (dot(m1, sum) < 0 || dot(m2, sum) < 0) continue;
    T.set([a, d, c], t * 3); T.set([d, b, c], u * 3);
    edge.delete(a * nv + b); edge.delete(b * nv + a);
    for (const w of [t, u]) for (let i = 0; i < 3; i++) edge.set(T[w * 3 + i] * nv + T[w * 3 + (i + 1) % 3], w);
    touched.add(t); touched.add(u);
  }
  return T;
}

// Solves A x = b (A symmetric, of n unit normals) by its eigenvectors, leaving out the directions the planes say little
// about (along a crease, or along a flat): there x stays 0, the middle of the points.
function flattest(A, bx, by, bz, n) {
  const a = A, U = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let sweep = 0; sweep < 8; sweep++) {
    if (a[1] * a[1] + a[2] * a[2] + a[5] * a[5] < 1e-18) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      const apq = a[p * 3 + q];
      if (Math.abs(apq) < 1e-12) continue;
      const th = (a[q * 4] - a[p * 4]) / (2 * apq), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) { const x = a[k * 3 + p], y = a[k * 3 + q]; a[k * 3 + p] = c * x - s * y; a[k * 3 + q] = s * x + c * y; }
      for (let k = 0; k < 3; k++) { const x = a[p * 3 + k], y = a[q * 3 + k]; a[p * 3 + k] = c * x - s * y; a[q * 3 + k] = s * x + c * y; }
      for (let k = 0; k < 3; k++) { const x = U[k * 3 + p], y = U[k * 3 + q]; U[k * 3 + p] = c * x - s * y; U[k * 3 + q] = s * x + c * y; }
    }
  }
  const out = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    if (a[k * 4] < 0.06 * n) continue;
    const w = (U[k] * bx + U[3 + k] * by + U[6 + k] * bz) / a[k * 4];
    out[0] += U[k] * w; out[1] += U[3 + k] * w; out[2] += U[6 + k] * w;
  }
  return out;
}

// After simplifying, points that slid off a curved surface go back onto it (points on creases, where the surface turns
// within a little, stay), unless that turns a triangle or brings two points together. positions → positions.
function settle(p, f, h, tol) {
  const e = h * 0.02, far = 2 * h, ids = new Map(), n = p.length / 3, at = new Int32Array(n), was = [], now = [];
  for (let i = 0; i < n; i++) {
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], key = x + ',' + y + ',' + z;
    let v = ids.get(key);
    if (v === undefined) {
      ids.set(key, v = was.length);
      const q = [x, y, z], d = gradient(f, x, y, z, e, far), nx = G[0], ny = G[1], nz = G[2];
      was.push(q);
      let to = q;
      if (Math.abs(d) > 1e-4 && Math.abs(d) < 3 * tol) {
        // The same direction a little to each side: not on a crease.
        const s = 0.3 * h, ux = ny + nz, uy = nz - nx, uz = -nx - ny;
        gradient(f, x + s * ux, y + s * uy, z + s * uz, e, far);
        let flat = G[0] * nx + G[1] * ny + G[2] * nz;
        gradient(f, x - s * ux, y - s * uy, z - s * uz, e, far);
        flat = Math.min(flat, G[0] * nx + G[1] * ny + G[2] * nz);
        if (flat > 0.9) to = [Math.fround(x - d * nx), Math.fround(y - d * ny), Math.fround(z - d * nz)];
      }
      now.push(to);
    }
    at[i] = v;
  }
  const shape = (L, t) => { // a triangle's normal and shortest side
    const a = L[at[t]], b = L[at[t + 1]], c = L[at[t + 2]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0], Math.min(len3(...u), len3(...v), len3(c[0] - b[0], c[1] - b[1], c[2] - b[2]))];
  };
  for (let bad = 1; bad;) {
    bad = 0;
    for (let t = 0; t < n; t += 3) {
      if (now[at[t]] === was[at[t]] && now[at[t + 1]] === was[at[t + 1]] && now[at[t + 2]] === was[at[t + 2]]) continue;
      const a = shape(was, t), b = shape(now, t);
      if (b[3] >= 0.5 * a[3] && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] >= 0.5 * len3(a[0], a[1], a[2]) * len3(b[0], b[1], b[2])) continue;
      for (let k = 0; k < 3; k++) now[at[t + k]] = was[at[t + k]];
      bad++;
    }
  }
  const out = new Float32Array(p.length);
  for (let i = 0; i < n; i++) out.set(now[at[i]], i * 3);
  return out;
}

// Each corner's normal from the shape itself, taken a little inside its triangle, so curves shade smooth however long
// the triangles are and creases stay crisp.
export function shapeNormals(p, f, h) {
  const out = new Float32Array(p.length), e = h * 0.02, far = 2 * h, known = new Map();
  // A point's own direction, shared by every triangle round it (so small round forms show no facets); null on a crease,
  // where it changes a hair to either side.
  const shared = (x, y, z) => {
    const key = x + ',' + y + ',' + z;
    let n = known.get(key);
    if (n !== undefined) return n;
    gradient(f, x, y, z, e, far);
    n = [G[0], G[1], G[2]];
    const [a, b, c] = n, flat = Math.abs(c) < 0.8 ? [b, -a, 0] : [0, c, -b], l = len3(...flat) || 1, u = flat.map((v) => v / l), w = [b * u[2] - c * u[1], c * u[0] - a * u[2], a * u[1] - b * u[0]], s = 0.12 * h;
    for (const [i, j] of [[s, 0], [-s, 0], [0, s], [0, -s]]) {
      gradient(f, x + i * u[0] + j * w[0], y + i * u[1] + j * w[1], z + i * u[2] + j * w[2], e, far);
      if (!(G[0] * a + G[1] * b + G[2] * c > 0.985)) { n = null; break; }
    }
    known.set(key, n);
    return n;
  };
  for (let t = 0; t < p.length; t += 9) {
    const mx = (p[t] + p[t + 3] + p[t + 6]) / 3, my = (p[t + 1] + p[t + 4] + p[t + 7]) / 3, mz = (p[t + 2] + p[t + 5] + p[t + 8]) / 3;
    const ux = p[t + 3] - p[t], uy = p[t + 4] - p[t + 1], uz = p[t + 5] - p[t + 2], vx = p[t + 6] - p[t], vy = p[t + 7] - p[t + 1], vz = p[t + 8] - p[t + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= l; ny /= l; nz /= l;
    // In a thin triangle, far enough in to be clear of its long sides (which may be creases).
    const wx = vx - ux, wy = vy - uy, wz = vz - uz, low = l / Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, wx * wx + wy * wy + wz * wz, 1e-300));
    const inside = Math.min(1, (0.4 * h) / (low || 1));
    for (let k = t; k < t + 9; k += 3) {
      const dx = mx - p[k], dy = my - p[k + 1], dz = mz - p[k + 2], s = Math.max(inside, Math.min(0.25, (0.25 * h) / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1)));
      gradient(f, p[k] + dx * s, p[k + 1] + dy * s, p[k + 2] + dz * s, e, far);
      let agree = G[0] * nx + G[1] * ny + G[2] * nz;
      if (agree < 0.96) { // on a curve, or on a crease: deeper inside, a curve still says about the same
        const gx = G[0], gy = G[1], gz = G[2], s2 = Math.min(1, s + 0.35);
        gradient(f, p[k] + dx * s2, p[k + 1] + dy * s2, p[k + 2] + dz * s2, e, far);
        if (agree > 0.7 && G[0] * gx + G[1] * gy + G[2] * gz > 0.96) { G[0] = gx; G[1] = gy; G[2] = gz; } else agree = G[0] * nx + G[1] * ny + G[2] * nz;
      }
      const own = agree > 0.6; // (else it reached over a crease: the triangle's own)
      out[k] = own ? G[0] : nx; out[k + 1] = own ? G[1] : ny; out[k + 2] = own ? G[2] : nz;
      const n = shared(p[k], p[k + 1], p[k + 2]);
      if (n && n[0] * out[k] + n[1] * out[k + 1] + n[2] * out[k + 2] > 0.8 && n[0] * nx + n[1] * ny + n[2] * nz > 0.6) { out[k] = n[0]; out[k + 1] = n[1]; out[k + 2] = n[2]; }
    }
  }
  return out;
}

// ---- Simplifying ---------------------------------------------------------------------------------------------------

// Fewer triangles for the same shape: edges collapsed cheapest first (quadric error: how far the merged point is from
// the planes of the triangles round it, per unit of their area), as long as the shape moves less than about `tol` mm,
// no triangle turns over or gets needle-thin, and the mesh stays closed and manifold (the two ends share exactly the
// two neighbours of the edge). Flat and gently curved areas lose most of their triangles; edges and detail keep theirs.
// The planes' average hides a small corner beside big flats, so with the shape's distance f given, a merge must also keep
// the point and the new triangles' middles within 1.5 tol of the shape itself. (The shape is slow to ask, so it's asked
// only once the merges made there could have added up to a third of that: `off`, by the planes before and after.)
// {verts, tris} (indexed, closed) → positions.
export function simplify({ verts, tris }, tol, f = null, far = 1) {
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
  const most = 1.5 * tol, tol2 = tol * tol, version = new Int32Array(nv);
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
  // What merging a and b costs (squared mm), and where the point goes, into C.
  const C = new Float64Array(3);
  function cost(a, b) {
    const qa = a * 10, qb = b * 10;
    const q0 = Q[qa] + Q[qb], q1 = Q[qa + 1] + Q[qb + 1], q2 = Q[qa + 2] + Q[qb + 2], q3 = Q[qa + 3] + Q[qb + 3], q4 = Q[qa + 4] + Q[qb + 4];
    const q5 = Q[qa + 5] + Q[qb + 5], q6 = Q[qa + 6] + Q[qb + 6], q7 = Q[qa + 7] + Q[qb + 7], q8 = Q[qa + 8] + Q[qb + 8], q9 = Q[qa + 9] + Q[qb + 9];
    let best = Infinity, bx = 0, by = 0, bz = 0;
    for (let s = 0; s <= 1; s += 0.5) {
      const x = P[a * 3] + (P[b * 3] - P[a * 3]) * s, y = P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * s, z = P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * s;
      const c = q0 * x * x + 2 * q1 * x * y + 2 * q2 * x * z + 2 * q3 * x + q4 * y * y + 2 * q5 * y * z + 2 * q6 * y + q7 * z * z + 2 * q8 * z + q9;
      if (c < best) { best = c; bx = x; by = y; bz = z; }
    }
    C[0] = bx; C[1] = by; C[2] = bz;
    return Math.max(0, best) / Math.max(1e-12, 1.5 * (A[a] + A[b]));
  }
  function consider(a, b) {
    const c = cost(a, b);
    if (c <= tol2) push(c, a, b, C[0], C[1], C[2]);
  }
  const prune = (v) => { const l = around[v]; let w = 0; for (let i = 0; i < l.length; i++) if (alive[l[i]]) l[w++] = l[i]; l.length = w; return w; };
  // Marks for the link check. (A point's list of triangles can still hold ones collapsed away: `alive` says.)
  const mark = new Int32Array(nv);
  let stamp = 0;
  const middle = new Float64Array(90), off = new Float32Array(nv);
  // b into a, at x, y, z, unless that would spoil the mesh. → the triangles round it now, or null.
  function collapse(a, b, x, y, z) {
    // No point gathers a crowd of triangles (slow, and long thin fans). The lists lose their collapsed triangles here.
    const la0 = prune(a), lb0 = prune(b);
    if (la0 + lb0 > 26) return null;
    // Manifold: the ends share exactly two neighbours, the third points of the edge's two triangles.
    stamp++;
    let joined = false;
    for (const t of around[a]) for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; if (v !== a) mark[v] = stamp; if (v === b) joined = true; }
    if (!joined) return null;
    let shared = 0;
    stamp++;
    for (const t of around[b]) for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; if (v !== b && mark[v] === stamp - 1) { mark[v] = stamp; shared++; } }
    if (shared !== 2) return null;
    // Nothing turns over or gets thin round the merged point.
    let ok = true, asked = 0, moved = 0;
    for (let side = 0; side < 2 && ok; side++) {
      const v = side ? b : a;
      for (const t of around[v]) {
        if (!alive[t]) continue;
        const i0 = T[t * 3], i1 = T[t * 3 + 1], i2 = T[t * 3 + 2];
        if ((i0 === a || i1 === a || i2 === a) && (i0 === b || i1 === b || i2 === b)) continue;
        const [p, q, r] = i0 === v ? [i0, i1, i2] : i1 === v ? [i1, i2, i0] : [i2, i0, i1];
        cross(p * 3, q * 3, r * 3, P[p * 3], P[p * 3 + 1], P[p * 3 + 2]);
        const bx = N[0], by = N[1], bz = N[2], lb = Math.hypot(bx, by, bz);
        const e3 = (P[r * 3] - P[q * 3]) ** 2 + (P[r * 3 + 1] - P[q * 3 + 1]) ** 2 + (P[r * 3 + 2] - P[q * 3 + 2]) ** 2;
        const was = lb / Math.max(1e-300, e3, (P[q * 3] - P[p * 3]) ** 2 + (P[q * 3 + 1] - P[p * 3 + 1]) ** 2 + (P[q * 3 + 2] - P[p * 3 + 2]) ** 2, (P[r * 3] - P[p * 3]) ** 2 + (P[r * 3 + 1] - P[p * 3 + 1]) ** 2 + (P[r * 3 + 2] - P[p * 3 + 2]) ** 2);
        cross(p * 3, q * 3, r * 3, x, y, z);
        const la = Math.hypot(N[0], N[1], N[2]);
        const e1 = (P[q * 3] - x) ** 2 + (P[q * 3 + 1] - y) ** 2 + (P[q * 3 + 2] - z) ** 2, e2 = (P[r * 3] - x) ** 2 + (P[r * 3 + 1] - y) ** 2 + (P[r * 3 + 2] - z) ** 2;
        // Not thinner than a needle, unless it was one already (points brought together at a corner: they have to go).
        const thin = la / Math.max(1e-300, e1, e2, e3);
        if (was < 0.005) { if (thin < was * 0.5 && la > 1e-12) { ok = false; break; } if (la < 1e-9 || lb < 1e-9) continue; }
        else if (la < 1e-12 || thin < 0.005) { ok = false; break; }
        if (N[0] * bx + N[1] * by + N[2] * bz < 0.2 * la * lb) { ok = false; break; }
        // Off the plane of a triangle it was a corner of.
        const away = Math.abs((x - P[p * 3]) * bx + (y - P[p * 3 + 1]) * by + (z - P[p * 3 + 2]) * bz);
        if (away > most * lb) { ok = false; break; }
        if (f) for (const o of [a * 3, b * 3]) moved = Math.max(moved, Math.abs((P[o] - x) * N[0] + (P[o + 1] - y) * N[1] + (P[o + 2] - z) * N[2]) / (la || 1));
        moved = Math.max(moved, away / (lb || 1));
        if (f && la > 0.02 * most) { const m = asked++ * 3; middle[m] = (x + P[q * 3] + P[r * 3]) / 3; middle[m + 1] = (y + P[q * 3 + 1] + P[r * 3 + 1]) / 3; middle[m + 2] = (z + P[q * 3 + 2] + P[r * 3 + 2]) / 3; }
      }
    }
    if (!ok) return null;
    // (The shape itself is asked last: by far the slowest.)
    let sum = Math.max(off[a], off[b]) + moved;
    if (f && sum > most / 3) {
      sum = Math.abs(f(x, y, z, far));
      if (sum > most) return null;
      for (let m = 0; m < asked * 3; m += 3) { const d = Math.abs(f(middle[m], middle[m + 1], middle[m + 2], far)); if (d > most) return null; if (d > sum) sum = d; }
    }
    off[a] = sum;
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
    return keep;
  }
  // First a sweep over the triangles as they lie, merging what costs next to nothing (flat and nearly flat areas: most
  // of a fine grid's triangles), then a little more: far cheaper than putting a million edges in order.
  let live = nt;
  for (const share of [0.0004, 0.004, 0.02, 0.06]) for (let again = 0; again < 3; again++) {
    let done = 0;
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3 && alive[t]; k++) {
      const a = T[t * 3 + k], b = T[t * 3 + (k + 1) % 3];
      if (cost(a, b) <= tol2 * share && collapse(a, b, C[0], C[1], C[2])) done++;
    }
    live -= 2 * done;
    if (done < live * 0.05) break;
  }
  // Then every edge left once, and the heap made in one go (cheaper than pushing each).
  bulk = true;
  for (let t = 0; t < nt; t++) if (alive[t]) for (let k = 0; k < 3; k++) { const a = T[t * 3 + k], b = T[t * 3 + (k + 1) % 3]; if (a < b) consider(a, b); }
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
    const keep = collapse(a, b, x, y, z);
    if (!keep) continue;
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
let workerBusy = false, workerFailed = false, jobs = 0;
const kept = new Map(); // key → {positions, notes}, the latest used last
const KEEP = 300;
const keyOf = (p, cell) => cell.toFixed(5) + (p.figure ? 'f' : '') + JSON.stringify(p.shapes); // (its notes go by whether it's a figure's)

// prefer: a finer detail to use where it's kept already (after a move or a brush stroke, the parts not changed come
// back at once, at the detail they were). `whole`: every part came at `prefer`.
// The data some library assets are made from, loaded once: before a recipe with one is resolved.
export const needsFaces = (recipe) => /"asset":"people\/(head|hair|beard)"|"shape":"face"/.test(JSON.stringify(recipe));
export const readyFor = async (recipe) => { if (needsFaces(recipe)) await loadFaces(); };
export async function makeBuildAsync(recipe, detail, prefer = null) {
  await readyFor(recipe);
  const { build, notes } = resolveBuild(recipe);
  const cell = cellFor(build, detail), fine = prefer ? cellFor(build, prefer) : 0;
  const cells = build.parts.map((p) => cellOf(p, cell, detail)), keys = build.parts.map((p, i) => keyOf(p, cells[i]));
  const best = fine ? build.parts.map((p) => keyOf(p, cellOf(p, fine, prefer))) : [];
  best.forEach((k, i) => { if (kept.has(k)) keys[i] = k; });
  const whole = Boolean(fine) && best.every((k, i) => k === keys[i]);
  const missing = [...new Map(build.parts.map((p, i) => [keys[i], { name: p.name, detail: p.detail, shapes: p.shapes, cell: cells[i], ...(p.figure ? { figure: p.figure } : {}) }]).filter(([k]) => !kept.has(k))).entries()];
  if (missing.length) {
    const made = await partsElsewhere(missing.map(([, p]) => p));
    missing.forEach(([k], i) => kept.set(k, made[i]));
  }
  const parts = build.parts.map((p, i) => {
    const m = kept.get(keys[i]);
    kept.delete(keys[i]); kept.set(keys[i], m);
    notes.push(...m.notes.map((n) => n.replace(/^[^:]*?(?=( comes out|: nothing))/, p.name)));
    return { name: p.name, color: p.color, positions: placed(m.positions, p), normals: turned(m.normals, p) };
  });
  while (kept.size > KEEP) kept.delete(kept.keys().next().value);
  notes.push(...fitNotes(build, parts.map((p) => p.positions), detail !== 'preview'));
  return { parts, notes, cell, whole };
}

// Parts ({name, shapes, cell}) made off the page's thread, several at once (one core left for the page), the biggest
// grids first. A new job stops the one before.
let team = [];
function partsElsewhere(parts) {
  const here = () => parts.map((p) => makePart(p, p.cell));
  if (typeof Worker === 'undefined' || workerFailed) return Promise.resolve(here());
  if (workerBusy) { team.forEach((w) => w.terminate()); team = []; }
  const id = ++jobs, made = new Array(parts.length), size = Math.max(1, Math.min(4, parts.length, (globalThis.navigator?.hardwareConcurrency || 2) - 1));
  const queue = parts.map((p, i) => [i, JSON.stringify(p.shapes).length / p.cell]).sort((a, b) => a[1] - b[1]).map(([i]) => i);
  let left = parts.length;
  return new Promise((resolve, reject) => {
    const failed = () => {
      workerFailed = true; workerBusy = false;
      team.forEach((w) => w.terminate()); team = [];
      try { resolve(here()); } catch (err) { reject(err); }
    };
    try {
      while (team.length < size) team.push(new Worker(new URL('./sculpt-worker.js', import.meta.url), { type: 'module' }));
    } catch { failed(); return; }
    workerBusy = true;
    for (const w of team) {
      const next = () => { const i = queue.pop(); if (i !== undefined) w.postMessage({ id, i, part: parts[i], cell: parts[i].cell }); };
      w.onmessage = (e) => {
        if (e.data.id !== id) return;
        if (e.data.error) { workerBusy = false; queue.length = 0; team.forEach((o) => o.terminate()); team = []; reject(new Error(e.data.error)); return; }
        made[e.data.i] = e.data.made;
        if (--left) next(); else { workerBusy = false; resolve(made); }
      };
      w.onerror = (e) => { e.preventDefault?.(); if (id === jobs) failed(); };
      next();
    }
  });
}
