// xe-fab's browser code, run in Node: node tests/js.test.mjs
// (JS_SHARD=1/4 runs every fourth test from the first, so four runs side by side do them all; `node tests/js.all.mjs`.)
import assert from 'node:assert/strict';
import { elapsed, joined } from '../public/js/assistant.js';
import { BOARDS } from '../public/js/boards.js';
import { readFileSync, readdirSync } from 'node:fs';
import { box, cylinder, fromTriangles, openEdgesIn, roundedBox } from '../public/js/csg.js';
import { FACES, newDesign, normalize, measure } from '../public/js/design.js';
import { markSolids } from '../public/js/marks.js';
import { FACINGS as FACINGS_ALL, applyEdits, corners, edges, editSolid, flats, normalizeEdits, section } from '../public/js/model-edits.js';
import { build, lidForPrinting } from '../public/js/enclosure.js';
import { indexMesh, meshBounds, meshVolume, readStl, write3mf, writeStl, crc32, zip } from '../public/js/files.js';
import { readModel, splitBodies } from '../public/js/import.js';
import { cellFor, distanceOf, makeBuild, makeBuildAsync, movedPart, normalizeBuild, piecesOf, placing, simplify, strokeShape, surface } from '../public/js/sculpt.js';
import { assets, assetOf, checkSettings, fullSettings, libraryGuide } from '../public/js/library/index.js';
import { ARMS, CLOTHES, HANDS, POSES, bodyShapes } from '../public/js/library/body.js';
import { reliefOf } from '../public/js/library/relief.js';
import { jewelleryShapes } from '../public/js/library/jewellery.js';
import { HEADWEAR } from '../public/js/library/headwear.js';
import { SHELVES, THINGS, found, pictureOf } from '../public/js/library/shelf.js';
import { addThing, changePiece, figureHeight, goesWith, piecesIn, placesFor, removePiece } from '../public/js/library/placing.js';
import { makePart, readyFor, resolveBuild, whole } from '../public/js/sculpt.js';
import { PRESETS, presetBuild, presetNotes } from '../public/js/presets.js';

let passed = 0, failed = 0;
const pending = [];
function test(name, fn) {
  const run = async () => {
    try { await fn(); passed++; console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); }
  };
  if (!process.env.JS_ONLY || name.includes(process.env.JS_ONLY)) pending.push(run); // (JS_ONLY=neck: the tests with that in their name)
}

// A zip whose entries are deflated (as most zip and 3MF writers do), made with the platform's own compressor.
async function deflatedZip(entries) {
  const out = [];
  for (const e of entries) {
    const data = typeof e.data === 'string' ? new TextEncoder().encode(e.data) : e.data;
    const packed = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    out.push({ name: e.name, data, packed });
  }
  // Build it with zip() (stored), then patch each entry to "deflated" with the packed bytes.
  const parts = [], central = [];
  let offset = 0;
  const enc = new TextEncoder();
  for (const e of out) {
    const name = enc.encode(e.name), crc = crc32(e.data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, 8, true);
    h.setUint32(14, crc, true); h.setUint32(18, e.packed.length, true); h.setUint32(22, e.data.length, true); h.setUint16(26, name.length, true);
    parts.push(new Uint8Array(h.buffer), name, e.packed);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(10, 8, true);
    c.setUint32(16, crc, true); c.setUint32(20, e.packed.length, true); c.setUint32(24, e.data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + e.packed.length;
  }
  const size = central.reduce((n, x) => n + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, out.length, true); end.setUint16(10, out.length, true); end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Uint8Array(await new Blob([...parts, ...central, new Uint8Array(end.buffer)]).arrayBuffer());
}

const cubeXml = (s) => {
  const v = [[0, 0, 0], [s, 0, 0], [s, s, 0], [0, s, 0], [0, 0, s], [s, 0, s], [s, s, s], [0, s, s]];
  const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return `<mesh><vertices>${v.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('')}</vertices><triangles>${f.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('')}</triangles></mesh>`;
};

// Every edge of a closed mesh is shared by exactly two triangles, in opposite directions.
function openEdges(positions) {
  const { triangles } = indexMesh(positions);
  const edges = new Map();
  for (let i = 0; i < triangles.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = triangles[i + k], b = triangles[i + (k + 1) % 3];
    edges.set(a + '>' + b, (edges.get(a + '>' + b) || 0) + 1);
  }
  let bad = 0;
  for (const [key, n] of edges) {
    const [a, b] = key.split('>');
    if (n !== 1 || edges.get(b + '>' + a) !== 1) bad++;
  }
  return bad;
}

test('a box minus a cylinder is closed, with the right volume', () => {
  const s = box(0, 0, 0, 20, 20, 10).subtract(cylinder(10, 10, 4, -1, 11, 32));
  const p = s.watertight();
  assert.equal(openEdges(p), 0);
  const want = 20 * 20 * 10 - 0.5 * 32 * Math.sin((2 * Math.PI) / 32) * 16 * 10;
  assert.ok(Math.abs(meshVolume(p) - want) < 0.01, `volume ${meshVolume(p)} vs ${want}`);
});

test('normalize clamps, reports and keeps the board', () => {
  const d = newDesign('pi-4b');
  d.case.wall = 99;
  d.case.lid = 'glue';
  d.cutouts.push({ face: 'nowhere', width: 5 });
  const { design, problems } = normalize(d);
  assert.equal(design.case.wall, 6);
  assert.equal(design.case.lid, 'lip');
  assert.equal(design.cutouts[0].face, 'top');
  assert.equal(design.board.key, 'pi-4b');
  assert.equal(design.board.ports.length, BOARDS['pi-4b'].ports.length);
  assert.ok(problems.length >= 3);
  assert.deepEqual(normalize(design).problems, []);
});

test('normalize turns rubbish into a buildable design', () => {
  const { design } = normalize({ board: 'x', case: [], cutouts: 'no' });
  assert.equal(design.board.key, 'custom');
  build(design);
});

test('the case leaves room for the board', () => {
  const { design } = normalize(newDesign('arduino-uno'));
  const m = measure(design);
  assert.ok(m.innerW >= design.board.width + 2 * design.case.clearance);
  assert.ok(m.innerTop - m.boardTop >= design.board.tall);
});

for (const key of Object.keys(BOARDS)) {
  for (const lid of ['lip', 'screws']) {
    test(`${key}, ${lid}: base and lid are closed solids`, () => {
      const d = newDesign(key);
      Object.assign(d.case, { lid, vents: lid === 'lip' ? 'top' : 'sides', ears: lid === 'screws' });
      d.cutouts.push({ face: 'top', shape: 'circle', u: 4, v: 2, width: 5 }, { face: 'back', shape: 'circle', v: 6, width: 6 }, { face: 'right', shape: 'rect', v: 5, width: 6, height: 4 });
      const r = build(normalize(d).design);
      const base = r.base.watertight(), lidP = lidForPrinting(r.lid, r.size).watertight();
      assert.equal(openEdges(base), 0, 'base');
      assert.equal(openEdges(lidP), 0, 'lid');
      assert.ok(meshVolume(base) > 1000 && meshVolume(lidP) > 500);
    });
  }
}

test('the lid for printing lies on the bed, beside the base', () => {
  const r = build(normalize(newDesign('esp32-devkitc')).design);
  const p = lidForPrinting(r.lid, r.size).bounds();
  assert.ok(Math.abs(p.min[2]) < 1e-6, 'on z = 0');
  assert.ok(p.min[1] > r.base.bounds().max[1], 'beside the base');
});

test('STL: binary out, back in', () => {
  const p = box(0, 0, 0, 1, 2, 3).watertight();
  const back = readStl(writeStl(p));
  assert.equal(back.length, p.length);
  assert.ok(Math.abs(meshVolume(back) - 6) < 1e-4);
});

test('STL: text files are read', () => {
  const text = 'solid t\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid t\n';
  assert.equal(readStl(new TextEncoder().encode(text)).length, 9);
  assert.throws(() => readStl(new TextEncoder().encode('hello, not a model at all')), /not an STL/);
});

test('3MF: a zip with the model in millimetres', () => {
  const bytes = write3mf([{ name: 'a & b', positions: box(0, 0, 0, 1, 1, 1).watertight() }]);
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), 'PK\x03\x04');
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.includes('unit="millimeter"') && text.includes('a &amp; b') && text.includes('3D/3dmodel.model'));
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('STL: separate bodies become parts, one body stays one part', async () => {
  const two = box(0, 0, 0, 10, 10, 10).watertight(), one = box(20, 0, 0, 25, 5, 5).watertight();
  const both = new Float32Array([...two, ...one]);
  assert.equal(splitBodies(both).length, 2);
  const m = await readModel('pair.stl', writeStl(both));
  assert.deepEqual(m.parts.map((p) => p.name), ['Body 1', 'Body 2']);
  assert.ok(Math.abs(meshVolume(m.parts[1].positions) - 125) < 1e-3);
  assert.equal((await readModel('single.stl', writeStl(two))).parts[0].name, 'single');
});

test('3MF: objects, components across model files, transforms, units and colours', async () => {
  const main = `<?xml version="1.0"?><model unit="centimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06">
    <resources><basematerials id="9"><base name="Red" displaycolor="#FF0000FF"/></basematerials>
    <object id="1" name="Lid &amp; clip" pid="9" pindex="0">${cubeXml(1)}</object>
    <object id="3" name="Plate"><components><component objectid="1" transform="1 0 0 0 1 0 0 0 1 5 0 0"/><component objectid="2" p:path="/3D/Objects/base.model"/></components></object>
    </resources><build><item objectid="3" transform="1 0 0 0 1 0 0 0 1 0 0 2"/></build></model>`;
  const other = `<?xml version="1.0"?><model unit="centimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="2" name="Base">${cubeXml(2)}</object></resources><build/></model>`;
  const rels = '<Relationships><Relationship Target="/3D/3dmodel.model" Id="r" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
  const bytes = await deflatedZip([{ name: '_rels/.rels', data: rels }, { name: '3D/3dmodel.model', data: main }, { name: '3D/Objects/base.model', data: other }]);
  const m = await readModel('plate.3mf', bytes);
  assert.deepEqual(m.parts.map((p) => [p.name, p.color]), [['Lid & clip', '#ff0000'], ['Base', null]]);
  const lid = meshBounds(m.parts[0].positions), base = meshBounds(m.parts[1].positions);
  assert.deepEqual(lid.min, [50, 0, 20]); // 1 cm cube moved 5 cm along x, the item 2 cm up: in millimetres
  assert.deepEqual(base.max, [20, 20, 40]);
});

test('3MF: our own export comes back with names and colours', async () => {
  const m = await readModel('x.3mf', write3mf([{ name: 'A', positions: box(0, 0, 0, 1, 1, 1).watertight(), color: '#ff8800' }, { name: 'B', positions: box(3, 0, 0, 4, 1, 1).watertight() }]));
  assert.deepEqual(m.parts.map((p) => [p.name, p.color]), [['A', '#ff8800'], ['B', null]]);
});

test('OBJ: objects and groups are parts; negative indices and bigger faces work', async () => {
  const text = 'o Bracket\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1 2 3 4\ng Clip\nv 5 0 0\nv 6 0 0\nv 5 1 0\nf -3/1/1 -2/2/2 -1/3/3\n';
  const m = await readModel('bits.obj', new TextEncoder().encode(text));
  assert.deepEqual(m.parts.map((p) => [p.name, p.positions.length / 9]), [['Bracket', 2], ['Clip', 1]]);
  await assert.rejects(readModel('bad.obj', new TextEncoder().encode('v 0 0 0\nf 1 2 3\n')), /corner/);
});

test('zip: every model file inside, named after its file; other files skipped', async () => {
  const stl = writeStl(new Float32Array([...box(0, 0, 0, 1, 1, 1).watertight(), ...box(5, 0, 0, 6, 1, 1).watertight()]));
  const threemf = write3mf([{ name: 'Knob', positions: box(0, 0, 0, 2, 2, 2).watertight() }]);
  const bytes = await deflatedZip([
    { name: 'case/base.stl', data: stl }, { name: 'knob.3mf', data: threemf }, { name: 'README.md', data: '# hi' }, { name: '__MACOSX/._base.stl', data: 'x' },
  ]);
  const m = await readModel('build.zip', bytes);
  assert.deepEqual(m.parts.map((p) => p.name), ['case/base: Body 1', 'case/base: Body 2', 'knob']);
  // A stored zip works too.
  const stored = await readModel('b.zip', zip([{ name: 'one.stl', data: writeStl(box(0, 0, 0, 1, 1, 1).watertight()) }]));
  assert.deepEqual(stored.parts.map((p) => p.name), ['one']);
  await assert.rejects(readModel('empty.zip', zip([{ name: 'a.txt', data: new TextEncoder().encode('x') }])), /no STL/);
});

test('STEP: read through OpenCASCADE, in millimetres, with its colour', async () => {
  const m = await readModel('cube.stp', new Uint8Array(readFileSync(new URL('./fixtures/cube.stp', import.meta.url))));
  assert.equal(m.format, 'step');
  assert.equal(m.parts.length, 1);
  assert.ok(Math.abs(meshVolume(m.parts[0].positions) - 27e6) < 1, 'a 300 mm cube');
  assert.match(m.parts[0].color, /^#[0-9a-f]{6}$/);
});

test('marks: normalize keeps them printable', () => {
  const { design, problems } = normalize({ board: { key: 'pi-4b' }, case: {}, marks: [
    { face: 'top', mode: 'raise', shape: 'star', width: 10 },
    { face: 'front', mode: 'engrave', shape: 'rect', depth: 5, width: 0.2 },
    { face: 'left', mode: 'cut', shape: 'text', text: 'hi ~ there' },
    { face: 'back', mode: 'raise', shape: 'polygon', points: [[0, 0], [1]] },
    { face: 'sideways', shape: 'blob' },
  ] });
  const [star, rect, text, unknown] = design.marks;
  assert.equal(star.mode, 'engrave', 'the lid prints upside down: nothing raised on it');
  assert.equal(rect.depth, 1.2, 'engraving leaves 0.8 mm of a 2 mm wall');
  assert.equal(rect.width, 0.8, 'nothing under a printer\'s smallest detail');
  assert.equal(text.mode, 'engrave');
  assert.equal(text.text, 'hi  there');
  assert.equal(design.marks.length, 4, 'a polygon without 3 points is left out');
  assert.deepEqual([unknown.face, unknown.shape], ['top', 'rect']);
  assert.ok(problems.length >= 7);
  // A library board named without its holes and ports gets them from the library.
  assert.equal(design.board.holes.length, 4);
  assert.ok(design.board.ports.length > 3);
  assert.deepEqual(normalize({ board: { key: 'pi-4b', holes: [] } }).design.board.holes, []);
});

test('marks: every shape, mode and face, with every vent pattern, builds closed', () => {
  const shapes = ['rect', 'circle', 'slot', 'hex', 'triangle', 'diamond', 'star', 'ring', 'polygon', 'text'];
  for (const ventPattern of ['slots', 'hex', 'round', 'diamond']) {
    const d = newDesign('pi-4b');
    Object.assign(d.case, { vents: 'both', ventPattern, ventWidth: 3, ventSlots: 10, feet: true });
    d.marks = shapes.map((shape, i) => ({ name: shape, face: FACES[i % 6], mode: ['engrave', 'raise', 'cut'][i % 3], shape, u: (i % 3 - 1) * 12, v: i % 6 >= 1 && i % 6 <= 4 ? 10 : (i % 2 ? 10 : -10), width: 8, height: 6, text: 'XE-FAB 42', points: [[0, 0], [6, 0], [6, 6], [3, 3], [0, 6]], repeat: i === 3 ? { cols: 3, rows: 2, du: 6, dv: 5, stagger: true } : undefined }));
    const r = build(normalize(d).design);
    assert.equal(openEdges(r.base.watertight()), 0, ventPattern + ' base');
    assert.equal(openEdges(lidForPrinting(r.lid, r.size).watertight()), 0, ventPattern + ' lid');
  }
});

test('marks: text reads left to right on every face, seen from outside', () => {
  // A wide engraved bar left of centre (u < 0) must land on the viewer's left on each face.
  const d = newDesign('pi-4b');
  for (const face of FACES) {
    d.marks = [{ face, mode: 'engrave', shape: 'rect', u: -15, v: face === 'top' || face === 'bottom' ? 0 : 8, width: 6, height: 4, depth: 0.6 }];
    const { design } = normalize(d);
    const m = measure(design);
    const made = markSolids(design.marks, m, design.case).base.cut.concat(markSolids(design.marks, m, design.case).lid.cut)[0];
    const b = made.bounds(), cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
    // Seen from outside: left is −x from the front and the top, +x from the back and from below, +y from the left, −y from the right.
    const left = { top: cx < 0, front: cx < 0, back: cx > 0, bottom: cx > 0, left: cy > 0, right: cy < 0 }[face];
    assert.ok(left, face);
  }
});

test('model edits: normalize keeps them buildable', () => {
  const { edits, problems } = normalizeEdits([
    { name: 'Hole', op: 'cut', shape: 'circle', at: [0, 0, 0], facing: '-z', width: 6.6, depth: 8 },
    { op: 'cut', go: 'out', shape: 'blob', at: [1, 2, 3], facing: 'up', part: 7, depth: 9999 },
    { op: 'add', shape: 'text', text: 'hi ~', at: [0, 0, 10], facing: '+z' },
    { op: 'add', at: [0, 0] },
    { op: 'cut', shape: 'polygon', points: [[0, 0], [1, 1]], at: [0, 0, 0], off: true },
  ], 2);
  assert.equal(edits.length, 4, 'one without a proper "at" is left out');
  assert.deepEqual([edits[1].shape, edits[1].facing, edits[1].part, edits[1].go, edits[1].depth], ['rect', '+z', 0, 'in', 500]);
  assert.equal(edits[2].text, 'HI');
  assert.equal(edits[2].go, 'out', 'an add goes out unless told in');
  assert.equal(edits[3].shape, 'rect', 'a polygon without 3 points is a rectangle');
  assert.equal(edits[3].off, true);
  assert.ok(problems.length >= 6);
});

test('model edits: fill, boss, nut trap, hole and text on a STEP part stay closed', async () => {
  const read = await readModel('cube.stp', new Uint8Array(readFileSync(new URL('./fixtures/cube.stp', import.meta.url))));
  const pos = read.parts[0].positions, b = meshBounds(pos);
  const [cx, cy] = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2], top = b.max[2], bottom = b.min[2];
  const size = b.max[0] - b.min[0];
  const before = meshVolume(pos);
  const { edits } = normalizeEdits([
    { name: 'Pocket', op: 'cut', shape: 'hex', at: [cx, cy, bottom], facing: '-z', width: size / 3, height: size / 3 * 0.866, depth: size / 4 },
    { name: 'Hole', op: 'cut', shape: 'circle', at: [cx, cy, bottom], facing: '-z', width: size / 8, depth: size * 2 },
    { name: 'Boss', op: 'add', shape: 'circle', at: [cx, cy, top], facing: '+z', width: size / 2, depth: size / 5 },
    { name: 'Name', op: 'cut', shape: 'text', text: 'XE', at: [cx, b.min[1], (top + bottom) / 2], facing: '-y', height: size / 5, depth: 0.4 },
    { name: 'Fill', op: 'add', go: 'in', shape: 'rect', at: [cx, cy, bottom], facing: '-z', width: size / 10, height: size / 10, depth: 1 },
  ], 1);
  const r = applyEdits(pos, edits);
  assert.deepEqual(r.notes, [], r.notes.join(' '));
  assert.equal(openEdges(r.positions), 0);
  const boss = Math.PI * (size / 4) ** 2 * (size / 5);
  assert.ok(meshVolume(r.positions) > before && Math.abs(meshVolume(r.positions) - before) < boss, 'a boss added, smaller holes cut');
  assert.ok(meshBounds(r.positions).max[2] > top + size / 5 - 0.01, 'the boss stands on the top');
  // An edit off, or one that misses, changes nothing (and says so).
  assert.equal(applyEdits(pos, [{ ...edits[2], off: true }]).changed, false);
  assert.match(applyEdits(pos, normalizeEdits([{ op: 'cut', at: [b.max[0] + 50, 0, 0] }]).edits).notes[0], /doesn't cut into/);
});

test('model edits: every facing pushes in and out the right way', () => {
  const cube = box(-10, -10, -10, 10, 10, 10), pos = cube.watertight();
  const n = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] };
  for (const facing of FACINGS_ALL) {
    const at = n[facing].map((c) => c * 10);
    const { edits } = normalizeEdits([{ op: 'add', shape: 'rect', at, facing, width: 4, height: 2, depth: 3 }]);
    const s = editSolid(edits[0]).bounds();
    const k = n[facing].findIndex((c) => c), out = n[facing][k] * 13;
    assert.ok(Math.abs((n[facing][k] > 0 ? s.max[k] : s.min[k]) - out) < 1e-6, facing + ' boss reaches 3 out');
    const cut = editSolid(normalizeEdits([{ op: 'cut', shape: 'rect', at, facing, width: 4, height: 2, depth: 3 }]).edits[0]).bounds();
    assert.ok(Math.abs((n[facing][k] > 0 ? cut.min[k] : cut.max[k]) - n[facing][k] * 7) < 1e-6, facing + ' cut goes 3 in');
    // Width runs along u: across the face, never along its normal.
    const span = [0, 1, 2].map((a) => s.max[a] - s.min[a]);
    assert.ok(span.some((v, a) => a !== k && Math.abs(v - 4) < 1e-6) && span.some((v, a) => a !== k && Math.abs(v - 2) < 1e-6), facing + ' 4 x 2 on the face');
  }
  // Text on the front reads left to right seen from the front: its first letter at -x.
  const t = normalizeEdits([{ op: 'cut', shape: 'text', text: 'L', at: [0, -10, 0], facing: '-y', height: 6 }]).edits[0];
  const l = editSolid(t).bounds();
  assert.ok(applyEdits(pos, [t]).changed && l.max[2] > 0 && l.min[0] < 0);
});

test('model edits: the local boolean matches the classic one, without splitting faces far away', () => {
  const big = fromTriangles(box(-20, -20, 0, 20, 20, 10).subtract(cylinder(10, 10, 4, -1, 11, 40)).watertight());
  const tool = box(-5, -5, 8, 5, 5, 12);
  for (const [local, classic] of [[big.subtractLocal(tool), big.subtract(tool)], [big.unionLocal(tool), big.union(tool)]]) {
    assert.ok(Math.abs(local.volume() - classic.volume()) < 1e-6);
    assert.equal(local.openEdges(), 0);
    assert.ok(local.polygons.length <= classic.polygons.length);
  }
});

test('model edits: a move turns and shifts a whole part exactly, and later edits work where it went', () => {
  const nut = box(-5, -2, 0, 5, 2, 3).watertight();
  const r = normalizeEdits([{ op: 'move', part: 0, by: [10, 0, -5], turn: { axis: 'z', angle: 90 } }, { op: 'move', part: 4 }, { op: 'move', part: 0 }], 1);
  assert.equal(r.edits.length, 1);
  assert.equal(r.problems.length, 2);
  const out = applyEdits(nut, r.edits);
  const b = meshBounds(out.positions);
  [[8, -5, -5], [12, 5, -2]].forEach((want, k) => want.forEach((n, j) => assert.ok(Math.abs((k ? b.max : b.min)[j] - n) < 1e-4)));
  assert.equal(out.positions.length, nut.length, 'the mesh is moved, not rebuilt');
  const cut = applyEdits(nut, normalizeEdits([{ op: 'move', part: 0, by: [0, 0, 10] }, { op: 'cut', shape: 'circle', at: [0, 0, 13], facing: '+z', width: 2, depth: 5 }]).edits);
  assert.ok(meshVolume(cut.positions) < meshVolume(nut) - 2 && cut.notes.length === 0);
  assert.equal(fromTriangles(cut.positions).openEdges(), 0);
});

test('model edits: straight edges are found, and rounded, bevelled or filled closed', () => {
  const b = box(-16, -19.5, 0, 16, 19.5, 60).watertight();
  const es = edges(b);
  assert.equal(es.length, 12);
  assert.ok(es.every((e) => e.corner === 'outside' && e.angle === 90));
  assert.deepEqual(es.find((e) => e.axis === 'z' && e.at[0] === 16 && e.at[1] === 19.5), { axis: 'z', at: [16, 19.5], corner: 'outside', toward: '+x+y', angle: 90, from: 0, to: 60 });
  const all = applyEdits(b, normalizeEdits(es.map((e) => ({ op: 'round', ...e, size: 4 }))).edits);
  assert.equal(openEdgesIn(all.positions), 0);
  const one = applyEdits(b, normalizeEdits([{ op: 'round', ...es[0], size: 4 }]).edits);
  const lost = meshVolume(b) - meshVolume(one.positions), ideal = (1 - Math.PI / 4) * 16 * (es[0].to - es[0].from);
  assert.ok(lost > ideal * 0.85 && lost < ideal * 1.02, `a round of 4 takes about (1 - π/4) r² per mm: ${lost} vs ${ideal}`);
  const ch = applyEdits(b, normalizeEdits([{ op: 'chamfer', axis: 'y', at: [16, 60], toward: '+x+z', from: -19.5, to: 19.5, size: 3 }]).edits);
  assert.ok(Math.abs(meshVolume(b) - meshVolume(ch.positions) - 4.5 * 39) < 6 && openEdgesIn(ch.positions) === 0);
  // An inside edge (a wall on a floor) is filled.
  const L = box(0, 0, 0, 20, 20, 5).union(box(0, 0, 5, 5, 20, 20)).watertight();
  const inner = edges(L).filter((e) => e.corner === 'inside');
  assert.deepEqual(inner.map((e) => [e.axis, e.at, e.toward]), [['y', [5, 5], '+x+z']]);
  const f = applyEdits(L, normalizeEdits([{ op: 'round', ...inner[0], size: 3 }]).edits);
  assert.ok(meshVolume(f.positions) > meshVolume(L) + 30 && openEdgesIn(f.positions) === 0);
  // Along a case with rounded corners, the straight runs stop where the corners begin, and rounding them stays closed.
  const c = roundedBox(0, 0, 32, 39, 3, 0, 60).watertight();
  const runs = edges(c).filter((e) => e.axis === 'y');
  assert.ok(runs.length === 4 && runs.every((e) => e.from === -16.5 && e.to === 16.5));
  const rc = applyEdits(c, normalizeEdits(edges(c).map((e) => ({ op: 'round', ...e, size: 1.5 }))).edits);
  assert.equal(openEdgesIn(rc.positions), 0);
  assert.deepEqual(normalizeEdits([{ op: 'round', axis: 'z', at: [16, 19.5], from: 0, to: 60 }]).edits, []);
});

test('model edits: the rim of a flat face is rounded or bevelled all round, corners included, closed', () => {
  const c = roundedBox(0, 0, 32, 39, 3, 0, 60).watertight();
  const out = applyEdits(c, normalizeEdits([{ name: 'Top', op: 'round', face: '+z', at: 60, size: 2.5 }, { name: 'Bottom', op: 'chamfer', face: '-z', at: 0, size: 0.8 }]).edits);
  assert.equal(openEdgesIn(out.positions), 0);
  assert.deepEqual(out.notes, []);
  // The corners are softened too: nothing of the part is left at the top's outer corner.
  const at = (x, y, z) => { for (let i = 0; i < out.positions.length; i += 3) if (Math.hypot(out.positions[i] - x, out.positions[i + 1] - y, out.positions[i + 2] - z) < 0.3) return true; return false; };
  const corner = [16 - 3 + 3 * Math.SQRT1_2, 19.5 - 3 + 3 * Math.SQRT1_2];
  assert.ok(!at(corner[0], corner[1], 60), 'the rounded corner\'s top outer point is gone');
  assert.ok(meshVolume(c) - meshVolume(out.positions) > 100);
  // An open tray's top is a ring: its outer rim still counts; a face that isn't there, or a size the corners can't
  // take, is said and left out.
  const tray = roundedBox(0, 0, 60, 40, 5, 0, 25).subtract(roundedBox(0, 0, 56, 36, 3, 2, 30)).watertight();
  assert.equal(openEdgesIn(applyEdits(tray, normalizeEdits([{ op: 'round', face: '+z', at: 25, size: 1.5 }]).edits).positions), 0);
  assert.match(applyEdits(c, normalizeEdits([{ name: 'X', op: 'round', face: '+z', at: 50, size: 1 }]).edits).notes[0], /no flat face/);
  assert.match(applyEdits(c, normalizeEdits([{ name: 'X', op: 'round', face: '+z', at: 60, size: 6 }]).edits).notes[0], /tighter/);
});

test('stitching: what comes out is welded in 32-bit floats, and a closed mesh is left as it was', () => {
  const a = box(0, 0, 0, 10, 10, 10).subtract(cylinder(5, 5, 2, -1, 11)).watertight();
  assert.equal(openEdgesIn(a), 0);
  const again = fromTriangles(a).watertight();
  assert.equal(openEdgesIn(again), 0);
  assert.ok(Math.abs(meshVolume(again) - meshVolume(a)) < 1e-6);
});

test('model edits: rounded corners are found and squared off; parts stretch and shorten where only walls cross', () => {
  const c = roundedBox(0, 0, 32, 39, 3, 0, 60).watertight();
  const cs = corners(c);
  assert.equal(cs.length, 4);
  assert.deepEqual(cs.find((x) => x.toward === '+x+y'), { axis: 'z', at: [16, 19.5], toward: '+x+y', radius: 3, from: 0, to: 60 });
  const sq = applyEdits(c, normalizeEdits(cs.map((x) => ({ op: 'square', ...x, size: 3.3 }))).edits);
  const added = meshVolume(sq.positions) - meshVolume(c), ideal = 4 * (1 - Math.PI / 4) * 9 * 60;
  assert.ok(added > ideal * 0.95 && added < ideal * 1.1 && openEdgesIn(sq.positions) === 0, `${added} vs ${ideal}`);
  const b = meshBounds(sq.positions);
  assert.ok(Math.abs(b.max[0] - 16) < 1e-4 && Math.abs(b.max[1] - 19.5) < 1e-4, 'flush with the walls');
  assert.deepEqual(edges(sq.positions).filter((e) => e.axis === 'z').map((e) => e.at).sort(), [[-16, -19.5], [-16, 19.5], [16, -19.5], [16, 19.5]], 'its new sharp edges are where the walls meet');
  // A hollow case with a boss on one wall: shortened and lengthened across its plain middle, refused across the boss.
  const shell = roundedBox(0, 0, 32, 39, 3, 0, 60).subtract(roundedBox(0, 0, 28, 35, 1.5, 2, 58)).union(cylinder(0, 0, 4, 0, 4).rotateX(-90).translate(0, 15.5, 30)).watertight();
  for (const [axis, at, by, size] of [['z', 40, -10, 50], ['y', 0, -8, 31], ['y', 0, 6, 45], ['z', 10, 5, 65]]) {
    const out = applyEdits(shell, normalizeEdits([{ name: 'S', op: 'stretch', part: 0, axis, at, by }]).edits);
    const bb = meshBounds(out.positions), k = 'xyz'.indexOf(axis);
    assert.ok(Math.abs(bb.max[k] - bb.min[k] - size) < 1e-3 && openEdgesIn(out.positions) === 0 && out.notes.length === 0, `${axis} ${at} ${by}: ${out.notes}`);
  }
  const blocked = applyEdits(shell, normalizeEdits([{ name: 'S', op: 'stretch', part: 0, axis: 'z', at: 28, by: -4 }]).edits);
  assert.match(blocked.notes[0], /isn't a wall along z/);
  assert.equal(blocked.positions, shell);
  assert.match(applyEdits(shell, normalizeEdits([{ name: 'S', op: 'stretch', part: 0, axis: 'z', at: 70, by: 5 }]).edits).notes[0], /doesn't cross the part/);
});

test('model edits: flat surfaces and sections say where the part is', () => {
  const pos = box(-10, -5, 0, 10, 5, 4).subtract(box(-2, -2, 3, 2, 2, 5)).watertight();
  const f = flats(pos);
  const bottom = f.find((x) => x.facing === '-z');
  assert.deepEqual([bottom.at, bottom.area], [0, 200]);
  assert.ok(f.some((x) => x.facing === '+z' && x.at === 3), 'the pocket floor');
  const segs = section(pos, 'x', 0);
  const ys = segs.flatMap((s) => [s[0], s[2]]), zs = segs.flatMap((s) => [s[1], s[3]]);
  assert.deepEqual([Math.min(...ys), Math.max(...ys), Math.min(...zs), Math.max(...zs)], [-5, 5, 0, 4]);
});

test('builds: a recipe is checked, with what was changed said', () => {
  const { build, problems } = normalizeBuild({ detail: 'huge', parts: [
    { name: 'A', color: '#AABBCC', shapes: [{ shape: 'sphere' }, { shape: 'blob' }, { shape: 'lathe', profile: [[1, 2]] }, { shape: 'text', text: '~~' }, { shape: 'box', size: [10, 10, 10], round: 99, op: 'weld' }] },
    { name: 'Empty', shapes: [] },
    { name: 'Cut first', shapes: [{ shape: 'cylinder', r: 2, h: 3, op: 'cut' }] },
  ] });
  assert.equal(build.detail, 'normal');
  assert.deepEqual(build.parts.map((p) => p.name), ['A', 'Cut first']);
  assert.equal(build.parts[0].color, '#aabbcc');
  assert.deepEqual(build.parts[0].shapes.map((n) => n.shape), ['sphere', 'box']);
  assert.equal(build.parts[0].shapes[1].round, 5, 'a box rounds at most half its smallest side');
  for (const want of [/sphere needs r/, /"blob" isn't a shape/, /lathe needs a profile/, /text needs letters/, /op is add, cut or intersect/, /Empty: no shapes/, /first shape cuts from nothing/])
    assert.ok(problems.some((p) => want.test(p)), String(want));
  assert.match(normalizeBuild({}).problems[0], /no parts/);
  assert.match(normalizeBuild({ parts: [{ shapes: [{ shape: 'sphere', r: 1, repeat: { count: [50, 50, 1], step: [1, 1, 1] } }] }] }).problems[0], /too many copies/);
});

test('builds: every shape and way of joining them makes a closed mesh of the right size', () => {
  const made = makeBuild(normalizeBuild({ detail: 'draft', parts: [
    { name: 'Sphere', shapes: [{ shape: 'sphere', r: 10 }] },
    { name: 'Mix', shapes: [
      { shape: 'box', size: [30, 20, 10], round: 2 },
      { shape: 'cylinder', r: 4, h: 12, at: [8, 0, 0], op: 'cut' },
      { shape: 'capsule', from: [-10, 0, 5], to: [-10, 0, 15], r: 3, r2: 2, blend: 1 },
      { shape: 'cone', r1: 3, r2: 0, h: 6, at: [0, 6, 8] },
      { shape: 'torus', R: 5, r: 1, at: [0, 0, -5], turn: [90, 0, 0] },
      { shape: 'ellipsoid', size: [3, 2, 1], at: [12, 8, 5], mirror: 'x' },
      { shape: 'extrude', outline: [[0, 0], [6, 0], [3, 5]], h: 2, at: [0, -10, 5], turn: [90, 0, 0] },
      { shape: 'text', text: 'XE', size: 6, depth: 1, at: [-2, 0, 5], op: 'cut' },
      { shape: 'group', at: [0, 0, 5], repeat: { count: 6, around: 'z' }, shapes: [{ shape: 'sphere', r: 1, at: [9, 0, 0] }] },
      { shape: 'lathe', profile: [[0, 0], [4, 0], [2, 8]], at: [0, 0, -12] },
    ] },
    { name: 'Lens', shapes: [{ shape: 'sphere', r: 6, at: [0, 0, -3] }, { shape: 'sphere', r: 6, at: [0, 0, 3], op: 'intersect' }] },
    { name: 'Gone', shapes: [{ shape: 'sphere', r: 2 }, { shape: 'box', size: [9, 9, 9], op: 'cut' }] },
  ] }).build);
  for (const p of made.parts.slice(0, 3)) assert.equal(openEdgesIn(p.positions), 0, p.name + ' is closed');
  const sphere = made.parts[0].positions, b = meshBounds(sphere);
  assert.ok(Math.abs(meshVolume(sphere) - (4 / 3) * Math.PI * 1000) < 40 && Math.abs(b.max[2] - 10) < 0.05, 'a sphere the size it says: ' + meshVolume(sphere));
  const lens = meshBounds(made.parts[2].positions);
  assert.ok(Math.abs(lens.max[2] - lens.min[2] - 6) < 0.1 && Math.abs(lens.max[0] - Math.sqrt(27)) < 0.1, 'an intersect keeps only the overlap');
  assert.equal(made.parts[3].positions.length, 0);
  assert.ok(made.notes.some((n) => /Gone: nothing is left/.test(n)), made.notes.join(' / '));
  assert.ok(made.parts[0].positions.length / 9 < 20000, 'simplified: ' + made.parts[0].positions.length / 9);
});

test('builds: thin sheets still close, and simplifying keeps the shape', () => {
  const sheet = surface((x, y, z) => Math.max(Math.abs(z) - 0.02, Math.abs(x) - 5, Math.abs(y) - 5), [[-5, -5, -0.02], [5, 5, 0.02]], 0.25);
  assert.equal(openEdgesIn(new Float32Array([...sheet.tris].flatMap((v) => [sheet.verts[v * 3], sheet.verts[v * 3 + 1], sheet.verts[v * 3 + 2]]))), 0, 'a sheet thinner than the grid');
  const ball = surface((x, y, z) => Math.hypot(x, y, z) - 5, [[-5, -5, -5], [5, 5, 5]], 0.2);
  const few = simplify(ball, 0.02);
  assert.ok(few.length / 9 < ball.tris.length / 6, 'far fewer triangles');
  assert.equal(openEdgesIn(few), 0);
  assert.ok(Math.abs(meshVolume(few) - (4 / 3) * Math.PI * 125) < 314 * 0.03, 'within the tolerance all over: ' + meshVolume(few));
  const piece = makeBuild(normalizeBuild(presetBuild('piece')).build, 'draft').parts[0].positions;
  assert.equal(openEdgesIn(piece), 0, 'the starting piece');
});

test('builds: parts in pieces, overlapping or touching are said; distances stay true past a cut', () => {
  const made = makeBuild(normalizeBuild({ detail: 'draft', parts: [
    { name: 'A', shapes: [{ shape: 'sphere', r: 5 }, { shape: 'sphere', r: 2, at: [10, 0, 0] }] },
    { name: 'B', shapes: [{ shape: 'box', size: [4, 4, 4], at: [0, 0, 5] }] },
    { name: 'C', shapes: [{ shape: 'box', size: [4, 4, 4], at: [0, 0, -9] }] },
    { name: 'D', shapes: [{ shape: 'box', size: [4, 4, 4], at: [0, 0, -13] }] },
  ] }).build);
  assert.match(made.notes[0], /^A comes out as 2 separate pieces/);
  assert.ok(made.notes.some((n) => /^A and B overlap \(by up to 1\.\d\d mm/.test(n)));
  assert.ok(made.notes.some((n) => /^C and D touch/.test(n)));
  assert.ok(!made.notes.some((n) => /A and C/.test(n)), 'apart by 2 mm: nothing to say');
  assert.equal(piecesOf(made.parts[1].positions), 1);
  // A ball's hollow with an opening: inside the opening, the distance is to the opening's wall, not the hollow's.
  const f = distanceOf(normalizeBuild({ parts: [{ shapes: [{ shape: 'sphere', r: 5 }, { shape: 'sphere', r: 3.5, op: 'cut' }, { shape: 'capsule', from: [0, 0, 0], to: [0, 0, -8], r: 2.5, op: 'cut' }] }] }).build.parts[0]);
  assert.ok(Math.abs(f(1.6, 0, -3.1) - 0.9) < 0.05, 'in the opening: ' + f(1.6, 0, -3.1));
});

test('builds: the mesh lies on the shapes, wide blends included (skipped shapes may not drop a blend)', () => {
  const part = { name: 'Blob', shapes: [{ shape: 'ellipsoid', size: [10, 6, 11], at: [0, 0, 20] }, { shape: 'capsule', from: [0, 0, 0], to: [0, 0, 10], r: 6, r2: 8, blend: 4.5 },
    { shape: 'sphere', r: 5, at: [0, 0, -3], blend: 2 }, { shape: 'sphere', r: 3, at: [0, 0, -3], op: 'cut' }] };
  const { build } = normalizeBuild({ detail: 'draft', parts: [part] });
  const f = distanceOf(build.parts[0]), p = makeBuild(build).parts[0].positions;
  let worst = 0;
  for (let i = 0; i < p.length; i += 3) worst = Math.max(worst, Math.abs(f(p[i], p[i + 1], p[i + 2])));
  assert.ok(worst < 0.15, 'every point on the surface: ' + worst);
});

test('builds: creases land on the true edge, curves shade smooth, and the shading is the shape\'s own', () => {
  const { build } = normalizeBuild({ parts: [{ name: 'Block', shapes: [
    { shape: 'box', size: [20, 14, 9], turn: [20, 30, 10] }, { shape: 'cylinder', r: 3, h: 30, turn: [20, 30, 10], op: 'cut' },
  ] }] });
  const { parts: [{ positions: p, normals: n }] } = makeBuild(build, 'draft'), f = distanceOf(build.parts[0]);
  assert.equal(openEdgesIn(p), 0);
  assert.equal(n.length, p.length);
  let off = 0, wrong = 0, area = 0;
  for (let t = 0; t < p.length; t += 9) {
    const at = (a, b, c, L) => [0, 1, 2].map((k) => L[t + k] * a + L[t + 3 + k] * b + L[t + 6 + k] * c);
    const u = [0, 1, 2].map((k) => p[t + 3 + k] - p[t + k]), v = [0, 1, 2].map((k) => p[t + 6 + k] - p[t + k]);
    const own = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], A = Math.hypot(...own);
    for (const w of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) off = Math.max(off, Math.abs(f(...at(...w, p))));
    const s = at(1 / 3, 1 / 3, 1 / 3, n);
    if ((s[0] * own[0] + s[1] * own[1] + s[2] * own[2]) / (A * Math.hypot(...s) || 1) < 0.94) wrong += A;
    area += A;
  }
  assert.ok(off < 0.08, `edges are on the shape: ${off} mm off`); // (marching alone cuts them by about half a cell: 0.1)
  assert.ok(wrong / area < 0.02, `${(100 * wrong) / area} % of it is shaded wrong`);
});

test('builds: ellipsoids and lofts have true distances, lofts go through their sections, a part can ask for more detail', () => {
  const { build, problems } = normalizeBuild({ parts: [
    { name: 'Egg', shapes: [{ shape: 'ellipsoid', size: [10, 4, 2] }] },
    { name: 'Body', detail: 'fine', shapes: [{ shape: 'loft', round: 1, sections: [{ at: [0, 0, 30], size: [9, 6] }, { at: [0, 1, 0], size: [8, 5, 7] }, { at: [0, 0, 15], size: [5, 4] }] }] },
  ] });
  assert.deepEqual(problems, []);
  const egg = distanceOf(build.parts[0]), body = distanceOf(build.parts[1]);
  for (const [q, d] of [[[13, 0, 0], 3], [[0, 0, 7], 5], [[0, 0, 0], -2], [[0, 5, 0], 1]]) assert.ok(Math.abs(egg(...q) - d) < 1e-3, `${q}: ${egg(...q)}`);
  assert.deepEqual(build.parts[1].shapes[0].sections.map((q) => q.at[2]), [0, 15, 30]);
  for (const q of [[5, 0, 15], [0, -4, 15], [0, 4, 15]]) assert.ok(Math.abs(body(...q)) < 1e-3, `${q} is on the outline`);
  // Never more than the true distance: from any point, nothing of the surface is nearer than it says.
  const made = makeBuild(build, 'preview'), p = made.parts[1].positions;
  for (const q of [[14, 0, 15], [12, 3, 5], [0, -12, 22], [2, 1, 12], [0, 0, 27], [9, 9, 33]]) {
    let near = Infinity;
    for (let i = 0; i < p.length; i += 3) near = Math.min(near, Math.hypot(p[i] - q[0], p[i + 1] - q[1], p[i + 2] - q[2]));
    assert.ok(Math.abs(body(...q)) <= near + 0.08, `${q}: says ${body(...q)}, it's ${near}`);
  }
  assert.equal(openEdgesIn(p), 0);
  const pair = (detail) => makeBuild(normalizeBuild({ parts: [{ name: 'Big', shapes: [{ shape: 'box', size: [150, 20, 20] }] }, { name: 'Hand', detail, shapes: [{ shape: 'sphere', r: 3, at: [0, 0, 20] }] }] }).build, 'preview').parts.map((q) => q.positions.length);
  const plain = pair(undefined), finer = pair('fine');
  assert.ok(finer[1] > plain[1] * 1.5, `a small part with its own detail is finer: ${finer[1]} against ${plain[1]}`);
  assert.equal(finer[0], plain[0], 'the others stay as they are');
  assert.match(normalizeBuild({ parts: [{ shapes: [{ shape: 'loft', sections: [{ at: [0, 0, 0], size: [1, 1] }] }] }] }).problems.join(), /two sections/);
});

test('page: every preset has its picture, and questions are asked in the page', () => {
  const root = new URL('../public/', import.meta.url);
  for (const { key } of PRESETS) assert.ok(readFileSync(new URL(`img/presets/${key}.webp`, root)).length > 1000, key);
  // The launcher's own message box locks the window up.
  for (const f of readdirSync(new URL('js/', root)).filter((n) => n.endsWith('.js'))) assert.doesNotMatch(readFileSync(new URL(`js/${f}`, root), 'utf8'), /dialog\.message\(|\bconfirm\(/, f);
});

test('assistant: a request sent while the conversation loads stays in it', () => {
  const sent = { id: 'pending', text: 'A gardener robot' };
  assert.deepEqual(joined([], [sent]), [sent]);
  assert.deepEqual(joined([{ id: 'a' }], [{ id: 'a' }, sent]), [{ id: 'a' }, sent]);
  assert.deepEqual(joined([{ id: 'b', role: 'user', text: 'A gardener robot' }], [sent]).length, 1, 'saved meanwhile: not twice');
  assert.equal(elapsed(7400), '0:07');
  assert.equal(elapsed(135000), '2:15');
});

test('builds: the presets fit together at any height, for each process', () => {
  assert.deepEqual(PRESETS.map((p) => p.key), ['character', 'piece', 'kit', 'doll', 'fashion', 'joints']);
  for (const [key, height, process] of [['piece', 30, 'nylon'], ['kit', 80, 'fdm'], ['kit', 120, 'nylon'], ['kit', 160, 'resin'], ['doll', 90, 'resin'], ['doll', 140, 'nylon'], ['doll', 220, 'fdm']]) {
    const { build, problems } = normalizeBuild(presetBuild(key, { height, process }));
    assert.deepEqual(problems, [], key);
    const made = makeBuild(build, 'preview');
    assert.deepEqual(made.notes, [], `${key} ${height} ${process}`);
    for (const p of made.parts) assert.equal(openEdgesIn(p.positions), 0, `${key}: ${p.name} is closed`);
    const all = meshBounds(concatAll(made.parts.map((p) => p.positions)));
    assert.ok(Math.abs(all.max[2] - all.min[2] - height) < height * 0.05, `${key} is ${height} mm tall: ${all.max[2] - all.min[2]}`);
    if (key !== 'piece') {
      assert.equal(made.parts.length, 13);
      const torso = build.parts.find((p) => p.name === 'Torso').shapes;
      const gap = { nylon: 0.25, resin: 0.2, fdm: 0.35 }[process];
      const ball = build.parts.find((p) => p.name === 'Left thigh').shapes.find((n) => n.name === 'Left hip ball');
      const socket = build.parts.find((p) => p.name === 'Hips').shapes.find((n) => n.name === 'Left hip socket');
      assert.ok(Math.abs(socket.r - ball.r - gap) < 0.011 && socket.at.join() === ball.at.join(), 'the ball sits in its socket with the gap');
      assert.ok(torso.some((n) => n.name === 'Left shoulder slot' && n.op === 'cut'));
    }
  }
  assert.equal(presetBuild('nothing'), null);
  // A gap from a joint test goes into every socket.
  const tuned = presetBuild('doll', { process: 'nylon', gap: 0.3 });
  const knee = (b, part, n) => b.parts.find((p) => p.name === part).shapes.find((s) => s.name === n).r;
  assert.ok(Math.abs(knee(tuned, 'Left thigh', 'Left knee socket') - knee(tuned, 'Left shin', 'Left knee ball') - 0.3) < 0.011);
});

for (const [height, process] of [[200, 'resin'], [290, 'nylon'], [400, 'fdm']]) test(`builds: the fashion doll fits together, ${height} mm in ${process}`, () => {
  const { build, problems } = normalizeBuild(presetBuild('fashion', { height, process }));
  assert.deepEqual(problems, []);
  assert.deepEqual(build.parts.map((p) => p.name), ['Torso', 'Left thigh', 'Right thigh', 'Left shin', 'Right shin', 'Left foot', 'Right foot', 'Left upper arm', 'Right upper arm', 'Left forearm', 'Right forearm', 'Left hand', 'Right hand', 'Head']);
  const made = makeBuild(build, 'draft');
  assert.deepEqual(made.notes, []);
  for (const p of made.parts) assert.equal(openEdgesIn(p.positions), 0, `${p.name} is closed`);
  const all = meshBounds(concatAll(made.parts.map((p) => p.positions)));
  assert.ok(Math.abs(all.max[2] - height) < height * 0.005 && Math.abs(all.min[2]) < 0.1, `from ${all.min[2]} to ${all.max[2]}`);
  // Knees and elbows bend 60° without meeting: the outer part turned about its ball, against the inner part's shapes.
  for (const [outer, joint, inner, way] of [['Left shin', 'Left knee', 'Left thigh', 1], ['Right forearm', 'Right elbow', 'Right upper arm', -1]]) {
    const part = build.parts.find((p) => p.name === outer), f = distanceOf(build.parts.find((p) => p.name === inner));
    const o = part.shapes.find((n) => n.name === `${joint} ball`).at, q = made.parts.find((p) => p.name === outer).positions;
    for (const deg of [30, 60]) {
      const c = Math.cos((deg * Math.PI) / 180), s = way * Math.sin((deg * Math.PI) / 180);
      let least = Infinity;
      for (let i = 0; i < q.length; i += 3) { const y = q[i + 1] - o[1], z = q[i + 2] - o[2]; least = Math.min(least, f(q[i], o[1] + y * c - z * s, o[2] + y * s + z * c)); }
      assert.ok(least > -0.12, `${joint} at ${deg}°: ${least}`);
    }
  }
  // Arms swing both ways about their slanted seams without catching the ribs; hands and feet turn and tilt. A joint turns
  // about its own axis (tilt null), or tilts so that its neck goes toward `tilt`.
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (v) => v.map((n) => n / Math.hypot(...v));
  for (const [outer, joint, inner, tilt, angles] of [
    ['Left upper arm', 'Left shoulder', 'Torso', null, [-30, 30, 90]],
    ['Left hand', 'Left wrist', 'Left forearm', null, [60, 180]], ['Left hand', 'Left wrist', 'Left forearm', [-1, 0, 0], [40]],
    ['Left foot', 'Left ankle', 'Left shin', null, [60, 180]], ['Left foot', 'Left ankle', 'Left shin', [0, 1, 0], [30]],
  ]) {
    const part = build.parts.find((p) => p.name === outer), f = distanceOf(build.parts.find((p) => p.name === inner)), q = made.parts.find((p) => p.name === outer).positions;
    const o = part.shapes.find((n) => n.name === `${joint} ball`).at, neck = part.shapes.find((n) => n.name === `${joint} neck`), axis = norm(neck.to.map((v, i) => v - neck.from[i])), u = tilt ? norm(cross(axis, tilt)) : axis;
    for (const deg of angles) {
      const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
      let least = Infinity;
      for (let i = 0; i < q.length; i += 3) {
        const v = [q[i] - o[0], q[i + 1] - o[1], q[i + 2] - o[2]], d = v[0] * u[0] + v[1] * u[1] + v[2] * u[2], x = cross(u, v);
        least = Math.min(least, f(...o.map((w, k) => w + v[k] * c + x[k] * s + u[k] * d * (1 - c))));
      }
      assert.ok(least > -0.12, `${joint}${tilt ? ' tilted' : ''} at ${deg}°: ${least}`);
    }
  }
});

test('builds: the joint test has a row of five sockets for each joint size, a ball for each, and clean fits', () => {
  for (const [height, process, gap, rows] of [[140, 'nylon', undefined, 'SML'], [80, 'nylon', undefined, 'SL'], [90, 'resin', undefined, 'SML'], [300, 'fdm', 0.4, 'SML']]) {
    const { build, problems } = normalizeBuild(presetBuild('joints', { height, process, gap }));
    assert.deepEqual(problems, [], `${height} ${process}`);
    assert.deepEqual(build.parts.map((p) => p.name), ['Socket plate', ...[...rows].map((r) => 'Ball ' + r)]);
    const plate = build.parts[0].shapes, mid = Math.round((gap || { nylon: 0.25, resin: 0.2, fdm: 0.35 }[process]) * 100);
    const sizes = [];
    for (const [k, row] of [...rows].entries()) {
      const ball = build.parts[k + 1].shapes.find((s) => s.name === 'Ball');
      sizes.push(ball.r);
      const gaps = plate.filter((s) => s.name.startsWith('Socket ' + row)).map((s) => Math.round((s.r - ball.r) * 100));
      assert.deepEqual(gaps, [mid - 10, mid - 5, mid, mid + 5, mid + 10], `row ${row}`);
      assert.equal(build.parts[k + 1].shapes.find((s) => s.name === 'Size').text, row, 'the handle says its size');
    }
    assert.ok(sizes.every((r, i) => !i || r > sizes[i - 1]), 'smaller to bigger');
    assert.deepEqual(plate.filter((s) => s.name.startsWith('Gap ')).map((s) => s.text), [-10, -5, 0, 5, 10].map((d) => String(mid + d)), 'the gaps are engraved');
    const made = makeBuild(build, 'preview');
    assert.deepEqual(made.notes, [], `${height} ${process}`);
    for (const p of made.parts) assert.equal(openEdgesIn(p.positions), 0, p.name + ' closed');
  }
  assert.match(presetNotes('joints', { height: 140, process: 'resin' }), /S: 6\.0 mm balls, for the elbows and ankles; M: 6\.9 mm balls.*10 = 0\.10 mm, 15 = 0\.15 mm, 20 = 0\.20 mm, 25 = 0\.25 mm, 30 = 0\.30 mm/);
  assert.match(presetNotes('doll', { process: 'nylon', gap: 0.3 }), /gap of 0\.30 mm/);
});

test('builds: a part moved or turned (at, turn) is the same mesh in a new place, and the cell stays', async () => {
  const shape = { name: 'Arm', shapes: [{ shape: 'box', size: [20, 6, 4], at: [10, 0, 2] }, { shape: 'sphere', r: 3, at: [20, 0, 2], blend: 1 }] };
  const base = normalizeBuild({ detail: 'draft', parts: [shape, { name: 'Body', shapes: [{ shape: 'box', size: [8, 8, 8], at: [-12, 0, 4] }] }] }).build;
  const a = await makeBuildAsync(base, 'draft');
  // Turned 30° about z through (5, 1, 0), then moved: each point goes where the same turn and move take it.
  const about = [5, 1, 0];
  let part = movedPart(base.parts[0], { axis: 'z', angle: 30, about });
  part = movedPart(part, { by: [0, 0, 3] });
  part = movedPart(part, { axis: 'x', angle: -20, about: [0, 0, 5] });
  const moved = normalizeBuild({ ...base, parts: [part, base.parts[1]] }).build;
  assert.equal(cellFor(moved, 'draft'), cellFor(base, 'draft'));
  const b = await makeBuildAsync(moved, 'preview', 'draft');
  assert.ok(b.whole, 'every part comes from the kept meshes');
  const R1 = placing.rot('z', 30), R2 = placing.rot('x', -20), P = a.parts[0].positions, Q = b.parts[0].positions;
  assert.equal(P.length, Q.length);
  let worst = 0;
  for (let i = 0; i < P.length; i += 3) {
    let p = [P[i] - about[0], P[i + 1] - about[1], P[i + 2] - about[2]];
    p = placing.apply(R1, ...p).map((v, k) => v + about[k]);
    p[2] += 3;
    p = placing.apply(R2, p[0], p[1], p[2] - 5); p[2] += 5;
    worst = Math.max(worst, Math.hypot(p[0] - Q[i], p[1] - Q[i + 1], p[2] - Q[i + 2]));
  }
  assert.ok(worst < 0.05, 'off by ' + worst);
  assert.deepEqual(b.parts[1].positions, a.parts[1].positions);
  // Moved back to where it was: no at or turn left.
  assert.deepEqual(movedPart({ name: 'x', shapes: [], at: [1, 2, 3] }, { by: [-1, -2, -3] }), { name: 'x', shapes: [] });
});

test('builds: brush strokes stand out of (or sink into) the surface by their height, and close', () => {
  const part = { name: 'Block', at: [5, 0, 0], turn: [0, 0, 90], shapes: [{ shape: 'box', size: [20, 20, 10], at: [0, 0, 5] }] };
  // Across the top (z = 10 in the build), from the build's own coordinates.
  const hits = [-6, -3, 0, 3, 6].map((x) => ({ point: [5 + x, 2, 10], normal: [0, 0, 1] }));
  const clay = strokeShape(part, hits, { r: 1.5, strength: 0.5 });
  const carve = strokeShape({ ...part, shapes: [...part.shapes, clay] }, hits, { r: 1.5, strength: 0.6, carve: true, mirror: true });
  assert.equal(clay.name, 'Clay 1');
  assert.equal(carve.name, 'Carve 2');
  assert.equal(carve.op, 'cut');
  assert.equal(carve.mirror, 'x');
  for (const [node, top] of [[clay, 10.75], [carve, 10 - 0.9]]) {
    const b = normalizeBuild({ detail: 'normal', parts: [{ ...part, shapes: [...part.shapes, { ...node, blend: 0 }] }] }).build;
    const d = distanceOf(b.parts[0]);
    // Straight above the stroke's middle, the surface is `top` high.
    const z0 = node.op === 'cut' ? 8 : 10.2;
    let lo = z0, hi = 13;
    for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (d(5, 2, m) < 0) lo = m; else hi = m; }
    assert.ok(Math.abs(lo - top) < 0.02, `${node.name}: top at ${lo}`);
    const made = makeBuild(b, 'draft');
    assert.equal(openEdgesIn(made.parts[0].positions), 0);
  }
});

// ---- The library ---------------------------------------------------------------------------------------------------

// Every number in a list of shapes is a number, and there is something in it.
const sound = (shapes, what) => { assert.ok(shapes.length, `${what}: nothing made`); JSON.stringify(shapes, (k, v) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${what}: ${k} is ${v}`); return v; }); };
const asset = (name, key, more = {}) => ({ name, shape: 'asset', asset: key, ...more });
const body = (set = {}) => asset('Body', 'people/body', { set: { height: 60, ...set } });
const head = asset('Head', 'people/head', { on: 'Body/neck' });
const pathPoints = (list, out = []) => { for (const n of list) { for (const p of n.paths || []) out.push(...p); if (n.shapes) pathPoints(n.shapes, out); } return out; };
const resolved = async (parts) => { const build = { format: 1, parts }; await readyFor(build); return resolveBuild(build); };

test('library: every asset makes something with every one of its choices', async () => {
  await readyFor({ parts: [{ shapes: [head] }] });
  const hosts = { body: { asset: 'people/body', set: fullSettings(assetOf('people/body'), { height: 60 }), others: [] }, head: { asset: 'people/head', set: fullSettings(assetOf('people/head'), { size: 9 }), others: [] } };
  for (const a of assets()) {
    const sets = [{}];
    for (const [k, s] of Object.entries(a.settings)) if (s.choice) sets.push(...Object.keys(s.choice).map((c) => ({ [k]: c }))); else if (s.flag) sets.push({ [k]: !s.default }); else if (s.list) sets.push(...s.list.map((c) => ({ [k]: [c] })));
    for (const set of sets) {
      const problems = [], got = a.make(fullSettings(a, checkSettings(a, set, a.name, problems)), { of: a.of ? hosts[a.of] : null, size: null, op: 'add' }), what = `${a.key} ${JSON.stringify(set)}`;
      assert.deepEqual(problems, [], what);
      if (!/"none"/.test(what)) sound(got.shapes, what);
    }
  }
});
test('library: every garment follows every pose', () => {
  const clothes = assetOf('people/clothes'), of = (pose) => ({ asset: 'people/body', set: fullSettings(assetOf('people/body'), { height: 60, pose }), others: [] });
  const made = Object.keys(POSES).map((pose) => { const got = clothes.make(fullSettings(clothes, { wear: CLOTHES }), { of: of(pose) }); sound(got.shapes, pose); return JSON.stringify(got.shapes); });
  assert.equal(new Set(made).size, Object.keys(POSES).length); // each its own
});
test('library: clothes in parts of their own know what else is worn', async () => {
  const over = async (wear, on = 'belt') => { const belt = asset('Belt', 'people/clothes', { of: 'Body', set: { wear: [on] } }); const { build } = await resolved([{ name: 'A', shapes: [body()] }, { name: 'B', shapes: [asset('W', 'people/clothes', { of: 'Body', set: { wear } })] }, { name: 'C', shapes: [belt] }]); let g = 0; JSON.stringify(build.parts[2], (k, v) => { if (k === 'grow') g = Math.max(g, v); return v; }); return g; };
  assert.ok(await over(['tunic']) > await over(['trousers']));
  assert.ok(await over(['breastplate']) > await over(['tunic']));
  assert.ok(await over(['robe'], 'vest') > await over(['shirt'], 'vest')); // (a robe once came through the vest over it)
});
test('library: necklaces hang on what is worn, in any pose', async () => {
  for (const [pose, wear] of [['stand', ['tunic', 'belt']], ['cast', ['robe', 'wide sleeves']], ['crouch', ['shirt', 'vest', 'trousers']], ['kneel', ['shirt', 'long coat']]]) {
    const { build } = await resolved([{ name: 'A', shapes: [body({ pose })] }, { name: 'B', shapes: [asset('W', 'people/clothes', { of: 'Body', set: { wear, texture: 0 } })] }, { name: 'C', shapes: [asset('J', 'people/jewellery', { of: 'Body', set: { wear: ['amulet'] } })] }]);
    const under = distanceOf({ name: 'U', shapes: [...build.parts[0].shapes, ...build.parts[1].shapes] }, 0.7), cord = pathPoints(build.parts[2].shapes.filter((n) => n.name === 'Cord' || n.shapes?.some((q) => q.name === 'Cord')));
    assert.ok(cord.length > 40, pose);
    const d = cord.map(([x, y, z, r]) => under(x, y, z) - r), touching = d.filter((v) => v < 0.15).length;
    assert.ok(Math.min(...d) > -0.45, `${pose}: sunk ${Math.min(...d).toFixed(2)}`);
    assert.ok(touching > d.length * 0.35, `${pose}: only ${touching} of ${d.length} touch`);
  }
});
test('library: jewellery and the open clothes come out closed', async () => {
  const made = await makeBuildAsync({ format: 1, detail: 'draft', parts: [{ name: 'Skin', shapes: [body({ pose: 'cast' }), head] }, { name: 'Coat', shapes: [asset('C', 'people/clothes', { of: 'Body', set: { wear: ['shirt', 'wide sleeves', 'long coat', 'sandals'] } })] },
    { name: 'Gold', shapes: [asset('J', 'people/jewellery', { of: 'Body', set: { wear: ['beads', 'torc', 'brooch', 'bangles', 'key ring'] } }), asset('E', 'people/earrings', { of: 'Head', set: { style: 'hoops' } })] }, { name: 'Hat', shapes: [asset('H', 'people/headwear', { of: 'Head', set: { style: 'flower crown' } })] }] });
  for (const p of made.parts) { assert.equal(openEdgesIn(p.positions), 0, p.name); assert.ok(p.positions.length > 900, p.name); }
});
test('library: a grip hand opens to what it holds, and lets it in from the side when ajar', async () => {
  for (const [length, holds, ajar] of [[24, 5, false], [12, 2, true], [12, 3.5, false]]) {
    const { build } = await resolved([{ name: 'Hand', shapes: [asset('Hand', 'people/hand', { set: { length, pose: 'grip', grip_holds: holds, grip_ajar: ajar } })] }]);
    const P = makePart(build.parts[0], length / 70).positions, [cx, , cz] = assetOf('people/hand').make(fullSettings(assetOf('people/hand'), { length, pose: 'grip', grip_holds: holds, grip_ajar: ajar })).anchors.grip.at;
    let near = Infinity, way = 0;
    for (let i = 0; i < P.length; i += 3) near = Math.min(near, Math.hypot(P[i] - cx, P[i + 2] - cz));
    for (let a = 0; a < 6.28; a += 0.06) { let w = Infinity; for (let i = 0; i < P.length; i += 3) { const x = P[i] - cx, z = P[i + 2] - cz; if (x * Math.cos(a) + z * Math.sin(a) > 0) w = Math.min(w, Math.abs(x * Math.sin(a) - z * Math.cos(a))); } way = Math.max(way, 2 * w); }
    assert.ok(Math.abs(2 * near - holds - 0.3) < 0.08, `${holds} mm: opens ${(2 * near).toFixed(2)}`);
    assert.equal(way > holds, ajar, `${holds} mm: ${way.toFixed(2)} from the side`);
  }
});
test('library: a dressed figure with a hat and a lantern comes out closed', async () => {
  const at = { left_arm: 'hold up', left_hand: 'grip' }, made = await makeBuildAsync({ format: 1, detail: 'draft', parts: [
    { name: 'Skin', shapes: [body(at), head] }, { name: 'Clothes', shapes: [asset('C', 'people/clothes', { of: 'Body', set: { wear: ['tunic', 'boots'] } })] }, { name: 'Plate', shapes: [asset('P', 'people/clothes', { of: 'Body', set: { wear: ['breastplate', 'shoulder pads'] } })] },
    { name: 'Hat', shapes: [asset('H', 'people/headwear', { of: 'Head', set: { style: 'wizard hat' } })] }, { name: 'Lantern', shapes: [asset('L', 'props/lantern', { on: 'Body/left hand' })] }] });
  assert.equal(made.parts.length, 5);
  for (const p of made.parts) assert.equal(openEdgesIn(p.positions), 0, p.name);
});
test('library: a staff held up stands upright, down to the ground', async () => {
  for (const pose of ['stand', 'walk', 'heroic']) {
    const { build } = await resolved([{ name: 'A', shapes: [body({ pose, right_arm: 'hold up', right_hand: 'grip' })] }, { name: 'Staff', shapes: [asset('S', 'props/staff', { on: 'Body/right hand', set: { style: 'plain' } })] }]), [staff] = build.parts[1].shapes, m = staff.m;
    assert.ok(m[10] > 0.98, `${pose}: leans, ${m[10].toFixed(3)}`);
    const low = Math.min(...pathPoints(build.parts[1].shapes).map(([x, y, z, r]) => m[8] * x + m[9] * y + m[10] * z + m[11] - r));
    assert.ok(Math.abs(low) < 0.6, `${pose}: ends at ${low.toFixed(2)}`);
  }
});
test('library: hair stays inside the hat over it', async () => {
  for (const [size, figure] of [[14, 'masculine'], [4.3, 'feminine']]) for (const hat of ['wizard hat', 'wide hat', 'knit cap', 'open helmet']) for (const style of ['long', 'curly', 'ponytail']) {
    const { build } = await resolved([{ name: 'S', shapes: [asset('Head', 'people/head', { set: { size, figure } })] }, { name: 'R', shapes: [asset('R', 'people/hair', { of: 'Head', set: { style } })] }, { name: 'W', shapes: [asset('W', 'people/headwear', { of: 'Head', set: { style: hat } })] }]);
    const f = distanceOf(build.parts[2]), eye = 0.62; let most = 0;
    for (const [x, y, z, r] of pathPoints(build.parts[1].shapes)) if (z / size > eye + 0.2) most = Math.max(most, f(x, y, z) + r);
    assert.ok(most < 0.15, `${style} under a ${hat}, head ${size} mm: ${most.toFixed(2)} mm outside`);
  }
});
test('library: a cloak is one piece and reaches the shoulders, however far they lean', async () => {
  for (const pose of ['stand', 'crouch', 'lunge']) {
    const { build } = await resolved([{ name: 'A', shapes: [body({ height: 110, pose })] }, { name: 'C', shapes: [asset('C', 'people/clothes', { of: 'Body', set: { wear: ['cloak'] } })] }]);
    assert.equal(piecesOf(makePart(build.parts[1], 0.9).positions), 1, pose);
    const f = distanceOf(build.parts[1]), { anchors } = assetOf('people/body').make(fullSettings(assetOf('people/body'), { height: 110, pose }));
    for (const side of ['left shoulder', 'right shoulder']) { const m = anchors[side].m; assert.ok(f(m[3], m[7] + 1, m[11]) < 3, `${pose}: ${side}`); }
  }
});
test('shapes: overlapping ones are as deep as the deepest, so what is cut from them is cut clean', () => {
  const box = (at, size) => ({ name: 'b', shape: 'box', size, at, round: 0 }), f = distanceOf({ name: 'p', shapes: [{ name: 'g', shape: 'group', shapes: [box([4.9, 0, 0], [10, 10, 10]), box([0, 0, 0], [30, 30, 30])] }] });
  assert.ok(Math.abs(f(0, 0, 0) + 15) < 0.01, String(f(0, 0, 0)));
});
test('library: a figure in several parts is one thing; only what floats loose is said', async () => {
  const of = (list, piece) => list.filter((n) => n.startsWith(piece));
  const notes = async (off, more = {}) => { const { build } = normalizeBuild({ detail: 'draft', parts: [{ name: 'Skin', shapes: [body({ height: 32, ...more })] }, { name: 'Shirt', shapes: [asset('Shirt', 'people/clothes', { of: 'Body', set: { wear: ['shirt', 'trousers'] } })] }, { name: 'Badge', shapes: [{ name: 'Badge', shape: 'sphere', r: 1, on: 'Body/chest', at: [0, off, 0] }] }, { name: 'Mug', shapes: [asset('Mug', 'props/mug', { on: 'Body/left hand' })] }] }); return makeBuild(build, 'draft').notes; };
  const near = await notes(0), away = await notes(-20);
  assert.deepEqual([...of(near, 'Badge'), ...of(near, 'Shirt'), ...of(near, 'Skin')], []);
  assert.match(of(away, 'Badge').join(), /touches nothing else/);
  // A hand sized for something made apart: the two need their gap again.
  assert.match((await notes(0, { left_hand: 'grip', grip_holds: 3 })).join(), /Skin and Mug (overlap|touch)/);
});
test('library: a small cloak has nothing under the ground', async () => {
  for (const wear of ['cloak', 'cape']) { const { build } = await resolved([{ name: 'A', shapes: [body({ height: 32 })] }, { name: 'C', shapes: [asset('C', 'people/clothes', { of: 'Body', set: { wear: [wear] } })] }]), p = makePart(build.parts[1], 0.45).positions; let low = 99; for (let i = 2; i < p.length; i += 3) low = Math.min(low, p[i]); assert.ok(low > -0.1, `${wear}: ${low.toFixed(1)}`); }
});
test('assistant: the figure in its instructions is made as written', async () => {
  const words = readFileSync(new URL('../src/Assistant.php', import.meta.url), 'utf8'), from = words.indexOf('An example, a forest ranger'), raw = JSON.parse(words.slice(words.indexOf('{', from), words.indexOf('TXT;', from)));
  await readyFor(raw);
  const { build, problems } = normalizeBuild(raw), { build: plain, notes } = resolveBuild(build);
  assert.deepEqual([...problems, ...notes], []);
  assert.deepEqual(plain.parts.map((p) => p.figure), raw.parts.map(() => plain.parts[0].figure));
  assert.ok(plain.parts[0].figure && libraryGuide().length < 60000);
});
test("library: the head's neck runs into the body's without a step, whoever it is and wherever they look", async () => {
  for (const [set, face] of [[{ figure: 'feminine' }, { figure: 'feminine' }], [{ figure: 'masculine', build: 'muscular' }, { figure: 'masculine' }], [{ age: 'old' }, { years: 80 }], [{ age: 'child' }, { years: 9 }], [{ figure: 'feminine', look: 45, nod: -18 }, {}]]) {
    const { build } = await resolved([{ name: 'A', shapes: [body({ pose: 'stand', height: 100, ...set }), asset('Head', 'people/head', { on: 'Body/neck', set: face })] }]), f = distanceOf(build.parts[0], 0.2);
    let head; (function find(l) { for (const n of l) { if (n.shape === 'group' && n.shapes?.some((q) => q.shape === 'face')) head = { m: n.m, s: n.shapes.find((q) => q.shape === 'face').size }; else if (n.shape === 'face') head = { m: n.m, s: n.size }; else if (n.shapes) find(n.shapes); } })(build.parts[0].shapes);
    const { m, s } = head, W = (x, y, z) => f(...[0, 4, 8].map((o) => m[o] * x * s + m[o + 1] * y * s + m[o + 2] * z * s + m[o + 3]));
    let worst = 0; // how far out the skin is, down the front and the front's sides, from under the jaw to the collarbone.
    for (const a of [-0.7, 0, 0.7]) { const out = []; for (let z = -0.08; z > -0.34; z -= 0.02) { let r = 0.02; while (r < 0.6 && W(Math.sin(a) * r, -Math.cos(a) * r, z) < 0) r += 0.002; out.push(r); }
      const drop = out.slice(1).map((r, i) => out[i] - r), sudden = Math.max(...drop.slice(1, -1).map((d, i) => d - (drop[i] + drop[i + 2]) / 2)); worst = Math.max(worst, sudden); }
    assert.ok(worst < 0.012, `${JSON.stringify(set)}: in by ${worst.toFixed(3)} of a head at once`);
  }
});
test('library: the hairline is one even line, not teeth', async () => {
  for (const style of ['ponytail', 'swept back', 'short']) {
    const { build } = await resolved([{ name: 'A', shapes: [asset('Head', 'people/head', { set: { size: 30 } })] }, { name: 'B', shapes: [asset('Hair', 'people/hair', { of: 'Head', set: { style } })] }]);
    const skin = distanceOf(build.parts[0], 0.3), hair = distanceOf(build.parts[1], 0.3), low = [];
    // Round the forehead and temples: how far down the hair comes there, on the skin.
    for (let a = -0.85; a <= 0.85; a += 0.05) { let z = 27; for (; z > 12; z -= 0.1) { let y = 14; while (y > 0 && skin(Math.sin(a) * y, 0.9 - Math.cos(a) * y, z) > 0) y -= 0.1; if (hair(Math.sin(a) * (y + 0.12), 0.9 - Math.cos(a) * (y + 0.12), z) > 0) break; } low.push(z); }
    const jag = low.slice(1, -1).map((z, i) => Math.abs(z - (low[i] + low[i + 2]) / 2)).reduce((n, v, _, l) => n + v / l.length, 0);
    assert.ok(jag < 0.3, `${style}: ${jag.toFixed(2)} mm up and down on a 30 mm head`); if (process.env.SHOW) console.log(style, jag);
  }
});
test("library: a big body has a belly that hangs ahead, not a tyre; an ogre's head goes with him", async () => {
  const of = async (set) => { const { build } = await resolved([{ name: 'A', shapes: [body({ height: 100, pose: 'stand', figure: 'masculine', ...set })] }]), f = distanceOf(build.parts[0], 0.3); return (z) => { const out = (dx, dy) => { let r = 0; for (let q = 0; q < 24; q += 0.1) if (f(dx * q, dy * q, z) < 0) r = q; return r; }; return { ahead: out(0, -1), side: out(1, 0) }; }; };
  const slim = await of({}), big = await of({ build: 'heavy' });
  assert.ok(big(58).ahead - slim(58).ahead > 3); assert.ok(big(58).ahead - slim(58).ahead > 1.1 * (big(58).side - slim(58).side));
  const ahead = [...Array(15)].map((_, i) => big(52 + i).ahead), sharp = Math.max(...ahead.slice(1, -1).map((v, i) => v - (ahead[i] + ahead[i + 2]) / 2));
  assert.ok(sharp < 0.3, `it comes to an edge: ${sharp}`);
  const { build } = await resolved([{ name: 'A', shapes: [body({ height: 100, folk: 'ogre' }), asset('Head', 'people/head', { on: 'Body/neck' })] }]); let size = 0; JSON.stringify(build, (k, v) => { if (v?.shape === 'face') size = v.size; return v; });
  assert.ok(size > 13.5, `${size}`);
});
test('library: folds are round everywhere: no crease along them, at their ends or where they meet', () => {
  const line = (y, r) => [...Array(9)].map((_, i) => [i - 4, y + 0.3 * Math.sin(i), 0, r * (0.25 + 0.75 * Math.sin((Math.PI * i) / 8))]);
  const { f, most } = reliefOf([{ kind: 'folds', paths: [line(0, 1), line(1.9, 0.7), line(-0.8, 0.5)], ease: 0.5, r: 1, depth: 0.6 }]), h = 0.1; // (about a third of a grid cell for folds this size)
  let top = 0, bend = 0;
  for (const [ax, ay] of [[0, 1], [1, 0], [0.7, 0.7]]) for (let k = -5; k <= 5; k++) for (let u = -7; u < 7; u += 0.03) {
    const g = (v) => f(ax * v + (ax ? 0 : k * 0.7) + 0.013, ay * v + (ay ? 0 : k * 0.5) + 0.007, 0), a = g(u - h), b = g(u), c = g(u + h);
    top = Math.max(top, b); bend = Math.max(bend, Math.abs(a - 2 * b + c) / h);
  }
  assert.ok(top > 0.4 && top <= most, `${top}`);
  assert.ok(bend < 0.3, `the slope changes by ${bend} in ${h} mm`);
});
test('library: steep reliefs (fur, folds) leave no hole, nor does one that stands out of its box', async () => {
  const { build } = await resolved([{ name: 'A', shapes: [body({ height: 60 })] }, { name: 'Fur', shapes: [asset('F', 'people/clothes', { of: 'Body', set: { wear: ['fur collar'] } })] }, { name: 'Sack', shapes: [asset('S', 'props/sack', { set: { height: 20 } })] }, { name: 'Tray', shapes: [asset('T', 'props/tray', { set: { hand: 14 } })] }]);
  for (const p of build.parts.slice(1)) assert.equal(openEdgesIn(makePart(p, 0.4).positions), 0, p.name);
});
test('library: folk have builds of their own; a lute lies across its player', async () => {
  const at = async (set) => (await resolved([{ name: 'A', shapes: [body(set)] }, { name: 'N', shapes: ['neck', 'hips', 'left hand', 'right hand'].map((n) => ({ name: n, shape: 'sphere', r: 0.5, on: `Body/${n}` })) }])).build.parts[1].shapes.map((n) => (n.m ? [n.m[3], n.m[7], n.m[11]] : n.at));
  const man = await at({}), dwarf = await at({ folk: 'dwarf' }), elf = await at({ folk: 'elf' });
  assert.ok(dwarf[1][2] < man[1][2] * 0.85 && dwarf[0][2] < man[0][2] && elf[1][2] > man[1][2], 'hips and chin');
  const [, hips, left, right] = await at({ pose: 'play' });
  assert.ok(left[0] > 2 && left[1] < hips[1] - 5 && Math.abs(right[0]) < 6 && right[1] < hips[1] - 5, 'both hands before the belly');
});
test('library: an open mouth is hollow, a shut one is not', async () => {
  await readyFor({ parts: [{ shapes: [head] }] });
  const deep = async (expression) => { const { build } = await resolved([{ name: 'H', shapes: [asset('Head', 'people/head', { set: { size: 1, expression } })] }]), f = distanceOf(build.parts[0]); let hit = -9; for (let z = 0.08; z < 0.27; z += 0.005) { let y = -0.7; while (y < 0 && f(0, y, z) > 0) y += 0.004; hit = Math.max(hit, y); } return hit; };
  assert.ok((await deep('surprised')) > (await deep('neutral')) + 0.08);
});
test('library: what goes round the neck shows, on bare shoulders and over clothes', async () => {
  for (const under of [[], ['shirt'], ['robe']]) for (const wear of ['scarf', 'hood', 'neck guard']) {
    const raw = { format: 1, parts: [{ name: 'Person', shapes: [{ name: 'Body', shape: 'asset', asset: 'people/body', set: { height: 75 } }, { name: 'Head', shape: 'asset', asset: 'people/head', on: 'Body/neck' }] }, ...(under.length ? [{ name: 'Under', shapes: [{ name: 'Under', shape: 'asset', asset: 'people/clothes', of: 'Body', set: { wear: under } }] }] : []), { name: 'It', shapes: [{ name: 'It', shape: 'asset', asset: 'people/clothes', of: 'Body', set: { wear: [wear] } }] }] };
    const { build } = normalizeBuild(raw); await readyFor(build);
    const { parts } = resolveBuild(build).build, it = makePart(parts.at(-1), 0.7).positions, rest = parts.slice(0, -1).map((p) => distanceOf(p, 0.4));
    let seen = 0, all = 0; for (let i = 0; i < it.length; i += 9) { all++; if (rest.every((d) => d(it[i], it[i + 1], it[i + 2]) > 0.05)) seen++; }
    assert.ok(seen / all > (wear === 'neck guard' ? 0.4 : 0.6), `${wear} over ${under.join() || 'nothing'}: ${Math.round((100 * seen) / all)}% shows`);
  }
});
test('library: what rests on a hand lies on its palm, turned up; a choker is close round the neck', () => {
  const body = (set) => bodyShapes(fullSettings(assetOf('people/body'), { height: 100, ...set }));
  for (const side of ['left', 'right']) for (const hand of ['open', 'flat']) {
    const b = body({ [`${side}_arm`]: 'offer', [`${side}_hand`]: hand }), { m } = b.anchors[`${side} hand`], d = distanceOf({ name: 'Body', shapes: b.shapes.map(whole) }, 0.25);
    assert.ok(m[10] > 0.9, `${side}: up`);
    const at = (z) => d(m[3] + m[2] * z, m[7] + m[6] * z, m[11] + m[10] * z);
    assert.ok(Math.abs(at(0)) < 0.5 && at(6) > 4, `${side} ${hand}: ${at(0)}, ${at(6)}`);
  }
  for (const figure of ['feminine', 'masculine']) for (const folk of ['human', 'dwarf', 'ogre']) {
    const set = fullSettings(assetOf('people/body'), { height: 100, figure, folk }), b = bodyShapes(set), d = distanceOf({ name: 'Body', shapes: b.shapes.map(whole) }, 0.25);
    for (const [x, y, z] of jewelleryShapes(set, ['choker'], []).find((n) => n.name === 'Choker').paths[1]) assert.ok(Math.abs(d(x, y, z)) < 0.9, `${figure} ${folk}: ${d(x, y, z)}`);
  }
});
test('library: every shelf has things, each with a picture, and nothing on them is a weapon', () => {
  assert.equal(new Set(THINGS.map((t) => t.id)).size, THINGS.length);
  for (const s of SHELVES) assert.ok(THINGS.some((t) => t.shelf === s.name), s.name);
  for (const t of THINGS) {
    assert.ok(readFileSync(new URL('../public' + pictureOf(t), import.meta.url)).length > 500, t.id);
    const wrong = []; checkSettings(assetOf(t.asset), t.set, t.name, wrong); assert.deepEqual(wrong, [], t.id);
    assert.ok(t.name === 'Bow tie' || !/sword|dagger|knife|\bbow\b|arrow|axe|spear|gun|rifle|pistol|mace|crossbow/i.test(t.name), t.name);
  }
  assert.ok(found('hat').length > 3 && found('zzz').length === 0);
});
test('library: every thing goes into an empty recipe and beside a dressed figure', async () => {
  const check = async (raw, what) => { const { build, problems } = normalizeBuild(raw); await readyFor(build); const { notes } = resolveBuild(build); assert.deepEqual([...problems, ...notes], [], what); };
  for (const t of THINGS) for (const from of [{ format: 1, parts: [] }, presetBuild('character')]) {
    if (t.cuts && !from.parts.length) continue;
    const before = JSON.stringify(from), made = addThing(from, t);
    assert.equal(JSON.stringify(from), before, 'the recipe it was given stays as it was');
    assert.ok(made.name, `${t.id}: ${made.also}`);
    assert.ok(piecesIn(made.build).some((q) => q.name === made.name), t.id);
    await check(made.build, t.id);
    const people = piecesIn(made.build).filter((q) => q.asset === 'people/body');
    for (const b of people) assert.ok(piecesIn(made.build).some((q) => q.asset === 'people/clothes' && q.of === b.name), `${t.id}: whoever comes with it is dressed`);
  }
});
test('library: a piece is changed and taken out, with what is on it', () => {
  const thing = (name) => THINGS.find((t) => t.name === name), start = presetBuild('character', { height: 60 });
  assert.equal(figureHeight(start), 60);
  // Dungarees take the trousers' place, a T-shirt the shirt's; what goes over them leaves them on.
  const wearing = (b) => piecesIn(b).filter((q) => q.asset === 'people/clothes').flatMap((q) => q.set.wear), man = addThing({ format: 1, parts: [] }, thing('Man')).build;
  assert.ok(wearing(man).includes('trousers') && wearing(man).includes('shirt'));
  const farm = addThing(man, thing('Dungarees')); assert.ok(!wearing(farm.build).includes('trousers') && wearing(farm.build).includes('dungarees') && wearing(farm.build).includes('shirt')); assert.match(farm.also.join(), /trousers taken off/);
  const tee = addThing(man, thing('T-shirt')).build; assert.ok(!wearing(tee).includes('shirt') && wearing(tee).includes('trousers'));
  const vest = addThing(man, thing('Vest')); assert.ok(wearing(vest.build).includes('shirt') && !vest.also.length);
  const held = addThing(start, thing('Gnarled staff')), body = () => piecesIn(held.build).find((q) => q.name === 'Body').set;
  assert.equal(body().right_hand, 'grip');
  assert.equal(placesFor(start, thing('Gnarled staff'))[0].value, 'Body/right hand');
  assert.equal(placesFor(held.build, thing('Gnarled staff'))[0].value, 'Body/left hand', 'the other hand, when that one is full');
  assert.equal(piecesIn(addThing(held.build, thing('Lantern')).build).find((q) => q.name === 'Body').set.left_hand, 'grip');
  const walks = changePiece(held.build, 'Body', { set: { pose: 'walk' } });
  assert.equal(piecesIn(walks).find((q) => q.name === 'Body').set.pose, 'walk');
  assert.equal(body().pose, 'relaxed');
  assert.ok(goesWith(held.build, 'Body').length >= 6);
  assert.deepEqual(piecesIn(removePiece(held.build, 'Body')), []);
  assert.equal(piecesIn(removePiece(held.build, 'Shirt')).length, piecesIn(held.build).length - 1);
});
test('library: no weapon is a piece of its own', () => {
  // (not the head's: a mouth may be a cupid's bow)
  const names = assets().filter((a) => a.key !== 'people/head').flatMap((a) => [a.id, a.name, ...Object.values(a.settings).flatMap((s) => (s.choice ? Object.keys(s.choice) : s.list || []))]).concat(Object.keys(HEADWEAR), Object.keys(HANDS), Object.keys(ARMS));
  // (a bow tie is a necktie)
  assert.deepEqual(names.filter((n) => n !== 'bow tie' && /\b(sword|dagger|knife|axe|bow|crossbow|spear|lance|mace|hammer|gun|pistol|rifle|cannon|blade|arrow|bullet)s?\b/i.test(n)), []);
});

function concatAll(list) {
  const out = new Float32Array(list.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of list) { out.set(p, o); o += p.length; }
  return out;
}

const [shard, shards] = (process.env.JS_SHARD || '1/1').split('/').map(Number);
for (const [i, run] of pending.entries()) if (i % shards === shard - 1) await run();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
