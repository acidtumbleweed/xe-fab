// Models from other programs, as parts: readModel(name, bytes) → {format, parts: [{name, positions, color?}], notes}.
// Positions are flat Float32Arrays in millimetres, 9 numbers a triangle.
//
//   3MF   every object of the build, by name and colour, components and transforms applied (also objects kept in
//         other model files of the package: the production extension, as Bambu Studio and PrusaSlicer write them)
//   OBJ   one part per object (o) or group (g); faces of any size; negative indices
//   STL   one file holds no parts, so each separate closed body becomes one ("Body 1", "Body 2"…)
//   STEP  through OpenCASCADE (step.js, loaded only when a STEP file is opened)
//   ZIP   every model file inside (any of the above), its parts named after the file

import { readStl } from './files.js';

export const FORMATS = ['stl', '3mf', 'obj', 'step', 'zip'];
const MODEL_FILE = /\.(stl|3mf|obj|step|stp)$/i;

export function formatOf(name) {
  const ext = String(name).toLowerCase().split('.').pop();
  return ext === 'stp' ? 'step' : FORMATS.includes(ext) ? ext : null;
}

export async function readModel(name, bytes) {
  const format = formatOf(name);
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  switch (format) {
    case 'stl': {
      const bodies = splitBodies(readStl(data));
      return {
        format,
        parts: bodies.length > 1 ? bodies.map((positions, i) => ({ name: `Body ${i + 1}`, positions })) : [{ name: baseName(name), positions: bodies[0] || new Float32Array() }],
        notes: bodies.length > 1 ? [`An STL file has no part names: its ${bodies.length} separate bodies are listed as parts.`] : [],
      };
    }
    case '3mf': return { format, ...(await read3mf(data)) };
    case 'obj': return { format, ...readObj(new TextDecoder().decode(data), baseName(name)) };
    case 'step': {
      const { readStep } = await import('./step.js');
      return { format, ...(await readStep(data)) };
    }
    case 'zip': return { format, ...(await readModelZip(data)) };
    default: throw new Error('xe-fab opens STL, 3MF, OBJ and STEP models, and zips of them.');
  }
}

// A zip of model files (as Claude's 3D builds export them): each file's parts, named after the file. Folders inside
// the zip are kept in the names, so "base/top.stl" stays apart from "lid/top.stl".
async function readModelZip(bytes) {
  const files = await readZip(bytes, (name) => MODEL_FILE.test(name) && !/(^|\/)(__MACOSX|\.)/.test(name));
  if (!files.size) throw new Error('The zip has no STL, 3MF, OBJ or STEP files in it.');
  const parts = [];
  const notes = [];
  for (const [path, data] of files) {
    const label = path.replace(/\.[^.\/]+$/, '');
    try {
      const model = await readModel(path, data);
      for (const part of model.parts) {
        parts.push({ ...part, name: model.parts.length > 1 ? `${label}: ${part.name}` : label });
      }
    } catch (err) {
      notes.push(`${path}: ${err.message}`);
    }
  }
  if (!parts.length) throw new Error(notes[0] || 'Nothing in the zip could be read.');
  // Several formats of the same thing (part.stl and part.3mf) would show twice: say so rather than guess.
  const stems = [...files.keys()].map((p) => p.replace(/\.[^.\/]+$/, ''));
  if (new Set(stems).size < stems.length) notes.push('The zip holds the same model in more than one format: hide the copies you don\'t need.');
  notes.unshift(`${files.size} model ${files.size === 1 ? 'file' : 'files'} in the zip.`);
  return { parts, notes };
}

const baseName = (name) => String(name).split('/').pop().replace(/\.[^.]+$/, '') || 'Model';

// ---- STL: separate bodies -------------------------------------------------------------------------------------------

// Triangles that share corners (to 1 µm) belong to one body. → [Float32Array, …], biggest first.
export function splitBodies(positions) {
  const count = positions.length / 9;
  if (count === 0) return [];
  const ids = new Map();
  const corner = new Int32Array(count * 3);
  for (let i = 0; i < count * 3; i++) {
    const k = Math.round(positions[i * 3] * 1e3) + ',' + Math.round(positions[i * 3 + 1] * 1e3) + ',' + Math.round(positions[i * 3 + 2] * 1e3);
    let id = ids.get(k);
    if (id === undefined) { id = ids.size; ids.set(k, id); }
    corner[i] = id;
  }
  // Union-find over the corners.
  const parent = new Int32Array(ids.size).map((_, i) => i);
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  for (let t = 0; t < count; t++) {
    const a = find(corner[t * 3]);
    for (const c of [corner[t * 3 + 1], corner[t * 3 + 2]]) {
      const b = find(c);
      if (a !== b) parent[b] = a;
    }
  }
  const groups = new Map();
  for (let t = 0; t < count; t++) {
    const root = find(corner[t * 3]);
    (groups.get(root) || groups.set(root, []).get(root)).push(t);
  }
  if (groups.size > 500) return [positions]; // a mesh of loose triangles, not parts
  return [...groups.values()].sort((a, b) => b.length - a.length).map((tris) => {
    const out = new Float32Array(tris.length * 9);
    tris.forEach((t, i) => out.set(positions.subarray(t * 9, t * 9 + 9), i * 9));
    return out;
  });
}

// ---- OBJ ------------------------------------------------------------------------------------------------------------

export function readObj(text, fallbackName = 'Model') {
  const v = [];
  const parts = [];
  let part = null;
  const start = (name) => { part = { name, tris: [] }; parts.push(part); };
  const index = (s) => {
    const i = parseInt(s, 10);
    return i < 0 ? v.length / 3 + i : i - 1;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '' || line[0] === '#') continue;
    const [key, ...rest] = line.split(/\s+/);
    if (key === 'v') v.push(Number(rest[0]), Number(rest[1]), Number(rest[2]));
    else if (key === 'o' || key === 'g') start(rest.join(' ') || fallbackName);
    else if (key === 'f') {
      if (!part) start(fallbackName);
      const idx = rest.map((r) => index(r.split('/')[0]));
      for (let k = 1; k < idx.length - 1; k++) part.tris.push(idx[0], idx[k], idx[k + 1]);
    }
  }
  const out = [];
  for (const p of parts) {
    if (!p.tris.length) continue;
    const pos = new Float32Array(p.tris.length * 3);
    p.tris.forEach((i, k) => {
      if (!(i >= 0 && i * 3 + 2 < v.length)) throw new Error('The OBJ file points at a corner it doesn\'t have.');
      pos[k * 3] = v[i * 3]; pos[k * 3 + 1] = v[i * 3 + 1]; pos[k * 3 + 2] = v[i * 3 + 2];
    });
    // Groups of the same name are one part.
    const same = out.find((o) => o.name === p.name);
    if (same) same.positions = concat([same.positions, pos]);
    else out.push({ name: p.name, positions: pos });
  }
  if (!out.length) throw new Error('The OBJ file has no faces.');
  return { parts: out, notes: ['OBJ files are unitless: xe-fab reads them as millimetres.'] };
}

// ---- 3MF ------------------------------------------------------------------------------------------------------------

const UNITS = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };

export async function read3mf(bytes) {
  const files = await readZip(bytes);
  const rels = files.get('_rels/.rels');
  let root = '3D/3dmodel.model';
  if (rels) {
    const m = new TextDecoder().decode(rels).match(/Target="\/?([^"]+\.model)"[^>]*3dmodel|3dmodel[^>]*Target="\/?([^"]+\.model)"/i);
    if (m) root = m[1] || m[2];
  }
  const models = new Map(); // path → parsed model
  const load = (path) => {
    const key = path.replace(/^\//, '');
    if (models.has(key)) return models.get(key);
    const raw = files.get(key) || [...files.entries()].find(([n]) => n.toLowerCase() === key.toLowerCase())?.[1];
    if (!raw) throw new Error(`The 3MF file names ${key}, which isn't in it.`);
    const model = parseModel(new TextDecoder().decode(raw));
    models.set(key, model);
    return model;
  };
  const main = load(root);
  const scale = main.scale;
  const notes = [];
  const parts = [];

  // An object's triangles in its build position: meshes as they are, components recursively.
  const collect = (model, id, matrix, out, depth = 0) => {
    const obj = model.objects.get(id);
    if (!obj || depth > 16) return;
    if (obj.mesh) out.push(transform(obj.mesh, matrix));
    for (const c of obj.components) {
      const target = c.path ? load(c.path) : model;
      collect(target, c.objectid, multiply(matrix, c.transform), out, depth + 1);
    }
  };

  const items = main.items.length ? main.items : [...main.objects.keys()].map((objectid) => ({ objectid, transform: identity() }));
  for (const item of items) {
    const target = item.path ? load(item.path) : main;
    const obj = target.objects.get(item.objectid);
    if (!obj) continue;
    // A build item made of several components: each component is a part of its own (that's how slicers keep
    // the pieces of one plate apart), named after it, or after the item.
    const pieces = obj.components.length && !obj.mesh ? obj.components : [null];
    for (const [i, c] of pieces.entries()) {
      const out = [];
      if (c) {
        const t = c.path ? load(c.path) : target;
        collect(t, c.objectid, multiply(item.transform, c.transform), out);
      } else {
        collect(target, item.objectid, item.transform, out);
      }
      const positions = concat(out);
      if (!positions.length) continue;
      if (scale !== 1) for (let k = 0; k < positions.length; k++) positions[k] *= scale;
      const sub = c ? (c.path ? load(c.path) : target).objects.get(c.objectid) : null;
      const name = (sub && sub.name) || (pieces.length > 1 ? `${obj.name || 'Object ' + item.objectid} ${i + 1}` : obj.name) || `Object ${item.objectid}`;
      const color = (sub && sub.color) || obj.color || null;
      parts.push({ name, positions, color });
    }
  }
  if (!parts.length) throw new Error('The 3MF file has no objects to show.');
  if (scale !== 1) notes.push(`The file is in ${main.unit}s: shown in millimetres.`);
  return { parts, notes };
}

// One .model file: its unit, objects (mesh and/or components, name, colour) and build items.
function parseModel(xml) {
  const tags = /<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  const attrs = (s) => {
    const a = {};
    for (const m of s.matchAll(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[localName(m[1])] = decode(m[2] ?? m[3]);
    return a;
  };
  const model = { unit: 'millimeter', scale: 1, objects: new Map(), items: [] };
  const materials = new Map(); // "id:index" → #rrggbb
  let obj = null, mesh = null, verts = null, tris = null, group = null, groupIndex = 0;
  for (const m of xml.matchAll(tags)) {
    const close = m[1] === '/', name = localName(m[2]), a = close ? {} : attrs(m[3]), selfClose = m[4] === '/';
    if (close) {
      if (name === 'object' && obj) {
        if (verts && tris && tris.length) {
          const pos = new Float32Array(tris.length * 3);
          for (let k = 0; k < tris.length; k++) {
            const i = tris[k];
            pos[k * 3] = verts[i * 3]; pos[k * 3 + 1] = verts[i * 3 + 1]; pos[k * 3 + 2] = verts[i * 3 + 2];
          }
          obj.mesh = pos;
        }
        model.objects.set(obj.id, obj);
        obj = null; mesh = null; verts = null; tris = null;
      } else if ((name === 'basematerials' || name === 'colorgroup') && !selfClose) group = null;
      continue;
    }
    switch (name) {
      case 'model': {
        model.unit = UNITS[a.unit] ? a.unit : 'millimeter';
        model.scale = UNITS[model.unit];
        break;
      }
      case 'basematerials': case 'colorgroup': group = a.id; groupIndex = 0; break;
      case 'base': case 'color': {
        const c = hex(a.displaycolor || a.color);
        if (group !== null && c) materials.set(group + ':' + groupIndex, c);
        groupIndex++;
        break;
      }
      case 'object': {
        obj = { id: a.id, name: a.name || '', components: [], mesh: null, color: null };
        if (a.pid !== undefined) obj.color = materials.get(a.pid + ':' + (a.pindex || 0)) || null;
        if (selfClose) { model.objects.set(obj.id, obj); obj = null; }
        break;
      }
      case 'mesh': mesh = true; verts = []; tris = []; break;
      case 'vertex': if (mesh) verts.push(Number(a.x), Number(a.y), Number(a.z)); break;
      case 'triangle': {
        if (!mesh) break;
        const t = [Number(a.v1), Number(a.v2), Number(a.v3)];
        if (t.every((i) => Number.isInteger(i) && i >= 0 && i * 3 + 2 < verts.length)) tris.push(...t);
        if (obj && !obj.color && a.pid !== undefined) obj.color = materials.get(a.pid + ':' + (a.p1 || 0)) || null;
        break;
      }
      case 'component': if (obj) obj.components.push({ objectid: a.objectid, path: a.path || null, transform: matrix(a.transform) }); break;
      case 'item': model.items.push({ objectid: a.objectid, path: a.path || null, transform: matrix(a.transform) }); break;
      // Some writers name objects in <metadata name="name">…: rare, not read.
    }
  }
  return model;
}

const localName = (n) => n.includes(':') ? n.split(':').pop() : n;
const decode = (s) => s.replace(/&(lt|gt|amp|quot|apos);/g, (_, e) => ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" })[e]);
const hex = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}/i.test(c) ? c.slice(0, 7).toLowerCase() : null);

// 3MF transforms: 12 numbers, a 3×4 matrix in rows of the 3 axes then the offset ("m00 m01 m02 m10 … m32").
function matrix(s) {
  const n = String(s || '').trim().split(/\s+/).map(Number);
  return n.length === 12 && n.every(Number.isFinite) ? n : identity();
}
const identity = () => [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
// a then b: a point goes through `b` first, then `a`. (3MF: p' = p · M, rows of M as above.)
function multiply(a, b) {
  const out = new Array(12);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
    let s = r === 3 ? a[9 + c] : 0;
    for (let k = 0; k < 3; k++) s += b[r * 3 + k] * a[k * 3 + c];
    out[r * 3 + c] = s;
  }
  return out;
}
function transform(pos, m) {
  if (m.every((v, i) => v === identity()[i])) return pos.slice();
  const out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    out[i] = x * m[0] + y * m[3] + z * m[6] + m[9];
    out[i + 1] = x * m[1] + y * m[4] + z * m[7] + m[10];
    out[i + 2] = x * m[2] + y * m[5] + z * m[8] + m[11];
  }
  return out;
}

export function concat(arrays) {
  const out = new Float32Array(arrays.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of arrays) { out.set(a, o); o += a.length; }
  return out;
}

// ---- Zip (stored and deflated entries) --------------------------------------------------------------------------------

// The entries `want` accepts (by name), unpacked. A 3MF needs only its .model and .rels files.
export async function readZip(bytes, want = (name) => /\.(model|rels)$/i.test(name)) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('This is not a zip file.');
  const entries = view.getUint16(end + 10, true);
  let p = view.getUint32(end + 16, true);
  const files = new Map();
  for (let n = 0; n < entries; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('The zip file is damaged.');
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true), extraLen = view.getUint16(p + 30, true), commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/') || !want(name)) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const raw = bytes.subarray(start, start + size);
    if (method === 0) files.set(name, raw);
    else if (method === 8) files.set(name, await inflate(raw));
    else throw new Error(`${name} uses a compression xe-fab can't read (method ${method}).`);
  }
  return files;
}

async function inflate(data) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This window can\'t unpack compressed files.');
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
