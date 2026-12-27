// STEP files through OpenCASCADE (public/vendor/occt: occt-import-js, LGPL-2.1, about 7.6 MB of WebAssembly), loaded
// only when a STEP file is opened. In the window it runs in a worker, so a big file doesn't freeze the page; in Node
// (the tests) it is loaded directly. → {parts: [{name, positions, color}], notes}
//
// Each mesh OpenCASCADE gives back is a shape of the file; its name comes from the product tree (the shape's own name,
// else the nearest named node above it), and its colour from the shape or, failing that, its first coloured face.

const VENDOR = '/vendor/occt/';
// Fine enough for printing: chords at most 1/1000 of the model's size off the true surface.
const PARAMS = { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.001, angularDeflection: 0.5 };

export async function readStep(bytes) {
  const result = typeof Worker !== 'undefined' && typeof document !== 'undefined' ? await inWorker(bytes) : await inNode(bytes);
  if (!result || !result.success) throw new Error('OpenCASCADE could not read this STEP file.');
  return toParts(result);
}

function inWorker(bytes) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(VENDOR + 'occt-import-js-worker.js');
    const done = (fn, v) => { worker.terminate(); fn(v); };
    worker.onmessage = (e) => done(resolve, e.data);
    worker.onerror = (e) => { e.preventDefault(); done(reject, new Error('The STEP reader could not start: ' + (e.message || 'unknown error'))); };
    // The worker's own copy: the page keeps `bytes` for saving the file as it came.
    const copy = bytes.slice();
    worker.postMessage({ format: 'step', buffer: copy, params: PARAMS }, [copy.buffer]);
  });
}

async function inNode(bytes) {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const occt = await require('../vendor/occt/occt-import-js.js')();
  return occt.ReadStepFile(bytes, PARAMS);
}

export function toParts(result) {
  const parts = [];
  const seen = new Set();
  const walk = (node, inherited) => {
    const label = clean(node.name) || inherited;
    for (const i of node.meshes || []) {
      const mesh = result.meshes[i];
      if (!mesh || seen.has(i)) continue;
      seen.add(i);
      const positions = triangles(mesh);
      if (!positions.length) continue;
      const faceColor = (mesh.brep_faces || []).find((f) => f.color)?.color;
      parts.push({ name: clean(mesh.name) || label || `Shape ${parts.length + 1}`, positions, color: hex(mesh.color || faceColor) });
    }
    for (const child of node.children || []) walk(child, label);
  };
  walk(result.root || { meshes: result.meshes.map((_, i) => i) }, '');
  // Meshes the tree doesn't reach (shouldn't happen) are still shown.
  result.meshes.forEach((mesh, i) => {
    if (seen.has(i)) return;
    const positions = triangles(mesh);
    if (positions.length) parts.push({ name: clean(mesh.name) || `Shape ${parts.length + 1}`, positions, color: hex(mesh.color) });
  });
  if (!parts.length) throw new Error('The STEP file has no solid shapes to show (it may only point at other STEP files kept beside it).');
  // Several shapes of one name (instances of the same part): number them so each can be told apart.
  const counts = {};
  for (const p of parts) counts[p.name] = (counts[p.name] || 0) + 1;
  const seenNames = {};
  for (const p of parts) if (counts[p.name] > 1) p.name = `${p.name} ${(seenNames[p.name] = (seenNames[p.name] || 0) + 1)}`;
  return { parts, notes: [] };
}

function triangles(mesh) {
  const v = mesh.attributes?.position?.array || [];
  const idx = mesh.index?.array;
  if (!idx) return Float32Array.from(v.slice(0, v.length - (v.length % 9)));
  const out = new Float32Array(idx.length * 3);
  for (let k = 0; k < idx.length; k++) {
    const i = idx[k] * 3;
    out[k * 3] = v[i]; out[k * 3 + 1] = v[i + 1]; out[k * 3 + 2] = v[i + 2];
  }
  return out;
}

const clean = (s) => (typeof s === 'string' ? s.replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 120) : '');
const hex = (c) => Array.isArray(c) && c.length >= 3
  ? '#' + c.slice(0, 3).map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('')
  : null;
