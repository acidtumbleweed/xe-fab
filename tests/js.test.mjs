// xe-fab's browser code, run in Node: node tests/js.test.mjs
import assert from 'node:assert/strict';
import { BOARDS } from '../public/js/boards.js';
import { box, cylinder } from '../public/js/csg.js';
import { newDesign, normalize, measure } from '../public/js/design.js';
import { build, lidForPrinting } from '../public/js/enclosure.js';
import { indexMesh, meshVolume, readStl, write3mf, writeStl, crc32 } from '../public/js/files.js';

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); }
}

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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
