// The pictures on the library's shelves (public/img/library/<id>.webp): every thing worn, held or standing as it would
// be, drawn by the app's own viewer. Needs Playwright with a Chromium; not part of the app.
//
//   node bin/library-pictures.mjs            the ones missing
//   node bin/library-pictures.mjs all        every one again
//   node bin/library-pictures.mjs hat bowl   those whose id has one of these in it

import fs from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const ROOT = new URL('..', import.meta.url).pathname, OUT = ROOT + 'public/img/library/', SIZE = 320;
const S = await import(ROOT + 'public/js/sculpt.js');

if (!isMainThread) {
  parentPort.on('message', async ({ i, part, cell, recipe }) => {
    await S.readyFor(recipe);
    const m = S.makePart(part, cell);
    parentPort.postMessage({ i, positions: m.positions, normals: m.normals });
  });
} else {
  const { THINGS } = await import(ROOT + 'public/js/library/shelf.js');
  const DOLL = '#8e939c', CLOTH = '#a9adb5', a = (name, asset, more = {}) => ({ name, shape: 'asset', asset, ...more });
  // What else is worn, so a thing is seen as it's meant.
  const WITH = { 'Wide sleeves': ['robe'], 'Puffed sleeves': ['dress'], Necktie: ['shirt'], 'Bow tie': ['shirt'], Bodice: ['dress'], 'Waist apron': ['dress'], Apron: ['dress'], Tabard: ['tunic'], Pouch: ['tunic'], Belt: ['tunic'], Sash: ['robe'], Strap: ['shirt'], Braces: ['shirt', 'trousers'], Dungarees: ['shirt'], Jacket: ['shirt', 'trousers'], 'Long coat': ['shirt', 'trousers'], 'Key ring': ['trousers', 'belt'], Brooch: ['tunic'], Chain: ['tunic'], Vest: ['shirt'], Cloak: ['tunic', 'trousers', 'boots'], Cape: ['tunic', 'trousers', 'boots'] };
  Object.assign(WITH, { 'Forearm guards': ['shirt', 'trousers'], Bracers: ['shirt', 'trousers'], Cuffs: ['shirt', 'trousers'], Gloves: ['shirt', 'trousers'] });
  const BEHIND = /wings|tail|Backpack/, NEAR = { 'people/hair': 0.95, 'people/beard': 0.92, 'people/headwear': 0.9, 'people/earrings': 0.85 };

  function recipe(t) {
    const asset = t.asset, parts = [], own = (n, more = {}) => parts.push({ name: 'It', color: t.color, shapes: [n], ...more }), doll = (body = {}, head = {}, more = []) => parts.push({ name: 'Doll', color: DOLL, shapes: [a('Body', 'people/body', { set: { height: 100, pose: 'relaxed', figure: 'neutral', ...body } }), a('Head', 'people/head', { on: 'Body/neck', set: head }), ...more] });
    const worn = (list) => list && parts.push({ name: 'Worn', color: CLOTH, shapes: [a('Worn', 'people/clothes', { of: 'Body', set: { wear: list } })] });
    // (nobody is drawn undressed)
    const dressed = (list) => list.map(([w, c], i) => ({ name: `Worn ${i}`, color: c, shapes: [a(`Worn ${i}`, 'people/clothes', { of: 'Body', set: { wear: w.split(',') } })] }));
    if (t.person) return { all: true, near: 0.98, parts: [{ name: 'It', color: t.color, shapes: [a('Body', 'people/body', { set: { height: 100, pose: 'relaxed', ...t.set } }), a('Head', 'people/head', { on: 'Body/neck', set: t.person })] }, ...(t.hair ? [{ name: 'Hair', color: t.hair[1], shapes: [a('Hair', 'people/hair', { of: 'Head', set: { style: t.hair[0] } })] }] : []), ...dressed(t.dressed)], look: [-22, 7] };
    if (asset === 'people/clothes' || asset === 'people/jewellery') {
      doll({ pose: /Wide sleeves|Cloak|Cape/.test(t.name) ? 'cast' : 'relaxed', ...(t.name === 'Pouch' ? { left_arm: 'chin' } : t.name === 'Rings' ? { left_arm: 'crossed', right_arm: 'crossed', left_hand: 'flat', right_hand: 'flat' } : {}) }); worn(WITH[t.name] ? [...WITH[t.name], ...(t.name === 'Dungarees' || WITH[t.name].some((q) => /robe|dress|trousers/.test(q)) ? [] : ['trousers'])] : [...(/shirt/i.test(t.name) ? [] : ['shirt']), ...(/^(Trousers|Shorts)$/.test(t.name) ? [] : ['trousers'])]); own(a('It', asset, { of: 'Body', set: t.set }));
      return { parts, look: t.name === 'Cloak' || t.name === 'Hood' ? [150, 12] : t.name === 'Pouch' ? [48, 10] : [-24, 8], near: t.name === 'Rings' ? 1.1 : asset === 'people/jewellery' ? 1.35 : /Scarf|Hood|Neck guard|Bow tie|Necktie/.test(t.name) ? 2 : 1.12 };
    }
    if (NEAR[asset]) { parts.push({ name: 'Doll', color: DOLL, shapes: [a('Head', 'people/head', { set: { size: 30, figure: asset === 'people/beard' ? 'masculine' : 'neutral' } })] }); own(a('It', asset, { of: 'Head', set: t.set })); return { parts, look: [-32, 8], near: NEAR[asset], all: asset !== 'people/hair' }; }
    if (t.on && asset !== 'people/head') {
      const body = t.hold ? { ...(t.pose ? { pose: t.pose } : { [`${t.on.split(' ')[0]}_arm`]: t.hold.arm }), [`${t.on.split(' ')[0]}_hand`]: t.hold.hand } : {};
      doll(body); if (t.on === 'hips' && !/tail/.test(t.name)) worn(['trousers', 'shirt', 'strap', 'belt']); else worn(['shirt', 'trousers']);
      own(a('It', asset, { on: `Body/${t.on}`, set: t.set }));
      return { parts, look: BEHIND.test(t.name) ? [152, 10] : t.on === 'left hand' ? [-8, 6] : [-26, 8], up: /staff/.test(asset) ? 26 : 0, near: /staff/.test(asset) ? 0.5 : /banner/.test(asset) ? 0.8 : t.hold ? 1.5 : /wings/.test(asset) ? 0.82 : 1.1 };
    }
    if (t.cuts) { parts.push({ name: 'It', color: t.color, shapes: [{ name: 'Block', shape: 'box', size: [30, 30, 12], at: [0, 0, -6], round: 1.5 }, a('It', asset, { set: t.set })] }); return { parts, look: [-30, 38] }; }
    own(a('It', asset, { set: { ...t.set, ...(asset === 'people/head' ? { size: 30 } : {}) } }));
    return { parts, look: /base|Books|Candles|Tray/.test(t.name) ? [-25, 30] : [-28, 18] };
  }

  fs.mkdirSync(OUT, { recursive: true });
  const args = process.argv.slice(2), want = THINGS.filter((t) => (args[0] === 'all' ? true : args.length ? args.some((q) => t.id.includes(q)) : !fs.existsSync(`${OUT}${t.id}.webp`)));
  const free = [...Array(Math.max(1, Math.min(6, availableParallelism())))].map(() => new Worker(new URL(import.meta.url))), waiting = [], jobs = new Map(); let next = 0;
  const run = () => { while (free.length && waiting.length) { const w = free.pop(), job = waiting.shift(); w.once('message', (m) => { free.push(w); job.ok(m); run(); }); w.postMessage(job.what); } };
  const meshes = new Map(); // (the doll is made once, not for every garment)
  const mesh = (part, cell, build) => { const key = cell + JSON.stringify(part.shapes); if (!meshes.has(key)) meshes.set(key, new Promise((ok) => { waiting.push({ what: { i: next++, part, cell, recipe: build }, ok }); run(); })); return meshes.get(key); };

  const { chromium } = await import('playwright').catch(() => createRequire('/opt/node22/lib/node_modules/')('playwright'));
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 2 }), sent = new Map();
  await page.route('**/*', (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === '/') return r.fulfill({ contentType: 'text/html', body: `<body style="margin:0"><div style="position:relative;width:${SIZE}px;height:${SIZE}px"><canvas id="c" style="width:100%;height:100%;display:block"></canvas></div>` });
    if (sent.has(path)) return r.fulfill({ contentType: 'application/octet-stream', body: sent.get(path) });
    return r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(ROOT + 'public' + path) });
  });
  page.on('pageerror', (e) => console.log(String(e)));
  await page.goto('http://pictures.test/');
  let drawing = Promise.resolve(), n = 0;
  await Promise.all(want.map(async (t) => {
    const { parts, look, near = 1, up = 0, all = false } = recipe(t), raw = S.normalizeBuild({ format: 1, detail: 'normal', parts });
    await S.readyFor(raw.build);
    const { build, notes } = S.resolveBuild(raw.build), cell = S.cellFor(build, 'normal') * (t.name === 'Rings' || /tray|book|map|scroll|satchel|rope/.test(t.asset) ? 0.75 : t.asset === 'people/clothes' || t.on ? 1.5 : 1.15);
    for (const p of [...raw.problems, ...notes]) console.log(`${t.id}: ${p}`);
    const made = await Promise.all(build.parts.map((p) => mesh(p, p.name === 'It' ? S.cellOf(p, cell, 'normal') : NEAR[t.asset] ? 0.3 : 0.75, raw.build)));
    drawing = drawing.then(async () => {
      sent.clear();
      const meta = build.parts.map((p, i) => { sent.set(`/p${i}`, Buffer.from(S.placed(made[i].positions, p).buffer.slice(0))); sent.set(`/n${i}`, Buffer.from(S.turned(made[i].normals, p).buffer.slice(0))); return { name: p.name, color: p.color }; });
      const url = await page.evaluate(async ({ meta, look, near, up, all, size }) => {
        const { Viewer } = await import('/js/viewer.js'), get = async (u) => new Float32Array(await (await fetch(u, { cache: 'no-store' })).arrayBuffer());
        const v = (window.viewer ||= new Viewer(document.getElementById('c'))); v.clear(); v.showGrid = false; v.fovDegrees = 22; v.mode = 'shaded';
        for (const [i, p] of meta.entries()) { const c = parseInt((p.color || '#b8bac4').slice(1), 16); v.set(p.name, await get('/p' + i), [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255, 1], [0, 0, 0], await get('/n' + i)); }
        v.look('front'); v.camera.yaw = look[0] * Math.PI / 180; v.camera.pitch = look[1] * Math.PI / 180; v.fit(false, all ? null : (k) => k === 'It'); v.camera.distance *= near * 0.9; v.camera.target[2] += up; v.render();
        const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(v.canvas, 0, 0, size, size); return c.toDataURL('image/webp', 0.82);
      }, { meta, look, near, up, all, size: SIZE });
      fs.writeFileSync(`${OUT}${t.id}.webp`, Buffer.from(url.split(',')[1], 'base64'));
      console.log(`${++n}/${want.length} ${t.id}`);
    });
    await drawing;
  }));
  await browser.close();
  for (const w of free) w.terminate();
}
