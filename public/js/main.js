// xe-fab's page: the library (left), the 3D view (middle) and the project's tabs (right). A case project is rebuilt
// from its design on every change and saved a moment later; a model project shows the file it was made from, with
// its edits (model-edits.js) made; a build project (figures, game pieces, kit parts) is made from its recipe of shapes
// (sculpt.js; presets.js gives starting recipes), a coarse first look and then the recipe's own detail, and shown and
// exported like a model's parts. Around the view: the tool rail (tools.js: select, move and turn with the gizmo,
// brushes, measuring), the view cube (navigator.js), the panes (workspace.js), undo and redo of every change.

import { api, get, post, remove } from './api.js';
import { assistantPanel } from './assistant.js';
import { BOARDS } from './boards.js';
import { newDesign, normalize } from './design.js';
import { designForm } from './design-form.js';
import { $, $$, ask, el, store, tabs } from './dom.js';
import { build, lidForPrinting } from './enclosure.js';
import { meshBounds, meshVolume, write3mf, writeStl } from './files.js';
import { concat, formatOf, readModel } from './import.js';
import { editsPanel } from './edits-panel.js';
import { applyEditsAsync, boundsOf, corners, edges, flats, normalizeEdits } from './model-edits.js';
import { partsPanel } from './parts-panel.js';
import { loadImage, sectionTile, sheet } from './pictures.js';
import { STATUSES, orderForm } from './order-form.js';
import { recipePanel } from './recipe-panel.js';
import { libraryPanel } from './library-panel.js';
import { PRESETS, PROCESSES, presetBuild, presetNotes, usualGap } from './presets.js';
import { libraryGuide } from './library/index.js';
import { makeBuildAsync, movedPart, normalizeBuild, strokeShape } from './sculpt.js';
import { tools, typing } from './tools.js';
import { navigator } from './navigator.js';
import { Viewer } from './viewer.js';
import { workspace } from './workspace.js';

const DESKTOP = document.body.dataset.desktop === 'yes';
const COLORS = { base: [0.33, 0.58, 0.86, 1], lid: [0.93, 0.6, 0.27, 1], board: [0.18, 0.55, 0.33, 1], model: [0.72, 0.74, 0.8, 1] };
const SAVE_AFTER = 600;
const MODEL_LABEL = { stl: 'STL model', '3mf': '3MF model', obj: 'OBJ model', step: 'STEP model', zip: 'Zip of models' };
const isParts = (p) => p?.kind === 'model' || p?.kind === 'build'; // shown as parts (a file's, or a recipe's)

let projects = [];
let current = null;      // the open project, with its design
let shapes = null;       // what the view shows: {parts: [{name, positions, printPositions?}], board?, size, notes}
let layout = store.get('xefab.layout', 'closed');
let model = null;        // a model project's file: {file, format, bytes, offset, parts: [{name, color, orig, raw, shown, center}], notes}
                         // (orig = as in the file, raw = with the edits made, both in the file's coordinates; shown = placed in the view)
let modelEdits = { edits: [], problems: [], notes: [] }; // the edits checked, and what checking and making them noticed
let editRun = 0;
let spread = false;      // a model's parts drawn apart
let caseNotes = [];      // what normalize() changed and the builder noted, for the assistant
let buildNotes = [];     // a build's: what normalizeBuild() changed and making it noticed
let buildRun = 0;
let opening = Promise.resolve(); // settles when the project being opened is shown (the assistant's first request waits for it)
let buildReady = Promise.resolve(); // settles when the recipe's own detail is made (exports wait for it)

const ws = workspace();
const viewer = new Viewer($('#view'));
const form = designForm($('#design-panel'), { onChange: (d) => { remember('form'); current.design = clone(normalize(d).design); rebuild(d); queueSave({ design: current.design }); } });
const order = orderForm($('#order-panel'), {
  onChange: (part) => { queueSave(part); if (part.status) drawList(); },
  onCopy: async (text) => { await copy(text); toast('Order summary copied.'); },
});
const edits = editsPanel({ onChange: (list) => { remember(); setEdits(list); } });
const recipe = recipePanel({ onChange: (raw) => { remember(); useBuild(raw); } });
const partsList = partsPanel($('#design-panel'), {
  onChange: (settings) => { if (current) { remember('parts'); current.parts = settings; queueSave({ parts: settings }); drawModel(); } },
  onHighlight: (i) => viewer.hovered(i >= 0 ? 'part:' + i : null),
  onSelect: (i) => tool.select(i),
  onExport: (i, kind) => exportParts([i], kind),
  footer: el('div', {}, edits.root, recipe.root),
});
const shelves = libraryPanel($('#library-panel'), {
  build: () => (current?.kind === 'build' ? current.design : null),
  apply: (raw, key) => { remember(key); return useBuild(raw); },
  start: () => openNewSheet('character'),
  ask: (question, yes) => ask(question, yes),
  tell: (text) => toast(text),
  picked: (i) => { partsList.select(i); tool.select(i); },
});
const showTab = tabs($('#tabs'), $('#panel'), 'xefab.tab');
const assistant = assistantPanel($('#assistant-panel'), {
  desktop: DESKTOP,
  project: () => current,
  facts: () => current?.kind === 'case' ? { design: normalize(form.get()).design, problems: caseNotes } : current?.kind === 'build' ? buildFacts() : modelFacts(),
  boards: () => Object.entries(BOARDS).filter(([key]) => key !== 'custom').map(([key, b]) => ({ key, ...b })),
  // What a reply changes ({design}, or {edits?, parts?: settings to change} for a model, or {edits, settings} from
  // state()), made → what checking it changed. state() is what Undo goes back to.
  apply: async (change) => { remember(); const problems = await applyState(change); viewer.fit(true); return problems; },
  state: () => stateNow(),
  // Pictures of the project as it is now, sent with each message (and to check a change): data: URLs.
  views: () => current?.kind === 'case' ? renders().then((r) => (r ? [r] : [])) : modelViews(),
  sections: (list) => modelSections(list),
  ready: () => opening,
  working: (now) => {
    $('#agent-chip').hidden = !now;
    $('[data-tab=assistant]').classList.toggle('working', !!now);
    if (!now) return;
    $('#agent-chip-text').textContent = now.text.replace(/ \(.*\)$/, '');
    $('#agent-chip-time').textContent = now.time;
  },
  toast: (text, kind) => toast(text, kind),
});
$('#agent-chip').addEventListener('click', () => { ws.toggle('panel', true); showTab('assistant'); });

const tool = tools(viewer, ws, {
  kind: () => current?.kind || null,
  count: () => (isParts(current) && model ? model.parts.length : 0),
  mesh: (i) => 'part:' + i,
  visible: (i) => !partsList.hidden(i),
  nameOf: (i) => partsList.nameOf(i),
  size: (i) => model?.parts[i]?.info.size || [0, 0, 0],
  select: (i) => partsList.select(i),
  moved: (i, change, matrix) => movePart(i, change, matrix),
  painted: (i, stroke) => paintPart(i, stroke),
  mirrorX: (i) => mirrorX(i),
});
const cube = navigator(viewer);
cube.enable(false);

// What a change made by the assistant, an undo or a redo puts back: {design} (a case), {build, settings?, parts?}, or
// {edits?, settings?, parts?} (a model). → what checking it changed.
async function applyState(change) {
  if (change.design) return useDesign(change.design);
  if (change.build) return useBuild(change.build, change.settings || null, change.parts);
  if (change.settings || change.parts) setParts(change.settings, change.parts);
  if (change.edits) await setEdits(change.edits);
  return change.edits ? modelEdits.problems : [];
}

// The open project as it is now, for undo (and the assistant's Undo).
function stateNow() {
  if (current?.kind === 'case') return { design: JSON.parse(JSON.stringify(current.design)) };
  const settings = (current?.parts || []).map((s) => ({ ...s }));
  if (current?.kind === 'build') return { build: JSON.parse(JSON.stringify(current.design)), settings };
  return { edits: (current?.edits || []).map((e) => JSON.parse(JSON.stringify(e))), settings };
}

// ---- Undo and redo: what the project was before each change (a burst of the same kind, such as typing in the
// form or dragging a colour, counts once).
const history = { past: [], future: [], key: '', at: 0 };

function remember(key = '') {
  if (!current) return;
  const now = Date.now();
  if (key && key === history.key && now - history.at < 1500) { history.at = now; return; }
  history.key = key;
  history.at = now;
  history.past.push(stateNow());
  if (history.past.length > 100) history.past.shift();
  history.future = [];
  undoButtons();
}

async function undo(back = true) {
  const from = back ? history.past : history.future, to = back ? history.future : history.past;
  if (!current || !from.length) return;
  const state = from.pop();
  to.push(stateNow());
  history.key = '';
  undoButtons();
  await applyState(state);
  ws.hint(back ? 'Undone.' : 'Done again.');
}

function undoButtons() {
  $('#undo').disabled = !history.past.length;
  $('#redo').disabled = !history.future.length;
}
$('#undo').addEventListener('click', () => undo(true));
$('#redo').addEventListener('click', () => undo(false));

// ---- The tools' changes

const r2 = (v) => Math.round(v * 100) / 100;
const clone = (v) => JSON.parse(JSON.stringify(v));

// A part moved or turned with the gizmo (change in the view's coordinates; about = the point turned round): a build's
// part gets a new at/turn (no shape changes, so nothing is made again), a model a move edit. Shown at once by `matrix`
// until it's made.
async function movePart(i, change, matrix) {
  if (!model || !model.parts[i]) return;
  remember();
  model.parts[i].preview = matrix;
  viewer.place('part:' + i, matrix);
  const about = change.about && change.about.map((v, k) => v - model.offset[k]);
  if (current.kind === 'build') {
    const b = JSON.parse(JSON.stringify(current.design));
    b.parts[i] = movedPart(b.parts[i], change.by ? change : { ...change, about });
    await useBuild(b);
  } else if (current.kind === 'model') {
    const list = (current.edits || []).map((e) => ({ ...e }));
    const last = list[list.length - 1], name = partsList.nameOf(i);
    if (change.by && last && last.op === 'move' && last.part === i && !last.turn && !last.off) last.by = last.by.map((v, k) => r2(v + change.by[k]));
    else if (change.by) list.push({ name: `Move ${name}`, op: 'move', part: i, by: change.by });
    else list.push({ name: `Turn ${name}`, op: 'move', part: i, by: [0, 0, 0], turn: { axis: change.axis, angle: change.angle, about: about.map(r2) } });
    await setEdits(list);
  }
}

// A brush stroke on a build's part: a chain of balls along the surface (in the part's own frame), added and blended in,
// or cut away; the balls sit `strength` of their size out of (or into) the surface.
async function paintPart(i, s) {
  if (current?.kind !== 'build' || !model) return;
  const b = JSON.parse(JSON.stringify(current.design)), p = b.parts[i];
  if (!p) return;
  const o = model.offset;
  const hits = s.points.map((q) => ({ point: q.local.map((v, k) => v - o[k]), normal: q.normal }));
  const node = strokeShape(p, hits, s);
  p.shapes.push(node);
  remember();
  ws.hint(`${node.name} added to ${p.name}; making it…`);
  await useBuild(b);
}

// A build's part's mirror plane (its own x = 0) in the view, for the brush's second ring; null when it's turned.
function mirrorX(i) {
  const p = current?.kind === 'build' && current.design.parts[i];
  if (!p || (p.turn && (p.turn[1] || p.turn[2]))) return null;
  const away = viewer.meshes.get('part:' + i)?.offset || [0, 0, 0];
  return (p.at ? p.at[0] : 0) + model.offset[0] + away[0];
}

// A build's facts for the assistant: the recipe, what checking and making it noticed, each part's bounds as made.
function buildFacts() {
  return {
    design: current.design,
    library: libraryGuide(),
    problems: buildNotes,
    parts: model ? model.parts.map((p, i) => {
      const b = boundsOf(p.raw);
      return { name: partsList.nameOf(i), min: b.min, max: b.max, size: p.info.size, volume: p.info.volume, hidden: partsList.hidden(i), triangles: p.info.triangles };
    }) : [],
  };
}

// A model's facts for the assistant: each part's bounds and flat surfaces in the file's coordinates, the edits.
function modelFacts() {
  if (!model) return { parts: [], edits: current?.edits || [], problems: [] };
  return {
    parts: model.parts.map((p, i) => {
      const b = boundsOf(p.raw);
      return { name: partsList.nameOf(i), min: b.min, max: b.max, size: p.info.size, volume: p.info.volume, hidden: partsList.hidden(i), flats: i < 8 ? flats(p.raw, 14) : [], edges: i < 8 ? edges(p.raw, 24) : [], corners: i < 8 ? corners(p.raw, 12) : [] };
    }),
    edits: current.edits || [],
    problems: [...modelEdits.problems, ...modelEdits.notes],
  };
}

// Parts' settings from the assistant: all of them (an undo) or some changed ([{part, hidden?, name?, color?}]).
function setParts(all, changes) {
  if (!isParts(current) || !model) return;
  const settings = all ? all.map((s) => ({ ...s })) : model.parts.map((_, i) => ({ ...((current.parts || [])[i] || {}) }));
  for (const c of changes || []) {
    if (!Number.isInteger(c.part) || c.part < 0 || c.part >= model.parts.length) continue;
    const s = settings[c.part];
    if (c.hidden === true) s.hidden = true; else if (c.hidden === false) delete s.hidden;
    if (typeof c.name === 'string') { if (c.name.trim()) s.name = c.name.trim().slice(0, 120); else delete s.name; }
    if (typeof c.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color)) s.color = c.color.toLowerCase();
  }
  current.parts = settings;
  queueSave({ parts: settings });
  partsList.set(model.parts.map((part) => ({ name: part.name, color: part.color, ...part.info })), settings);
  drawModel();
}

// The model's edits changed (by the panel, the assistant or an undo): saved, and made again. → when they're made.
async function setEdits(list) {
  if (!current || current.kind !== 'model') return;
  current.edits = normalizeEdits(list, model ? model.parts.length : 1).edits;
  queueSave({ edits: current.edits });
  await makeEdits();
}

// Every part with its edits made (in a worker), placed in the view, measured and drawn again.
async function makeEdits() {
  if (!model) return;
  const run = ++editRun;
  const { edits: list, problems } = normalizeEdits(current.edits || [], model.parts.length);
  modelEdits = { edits: list, problems, notes: [] };
  const many = model.parts.length > 1;
  edits.set(list, problems, (i) => partsList.nameOf(i), model.parts.length);
  edits.busy(true);
  busy('Making the changes…');
  const notes = [];
  await Promise.all(model.parts.map(async (part, i) => {
    const mine = list.filter((e) => e.part === i);
    try {
      const r = await applyEditsAsync(part.orig, mine);
      if (run !== editRun) return;
      part.raw = r.positions;
      part.preview = null;
      notes.push(...r.notes.map((n) => (many ? partsList.nameOf(i) + ': ' : '') + n));
    } catch (err) {
      if (run !== editRun) return;
      part.raw = part.orig;
      part.preview = null;
      notes.push(`${many ? partsList.nameOf(i) + ': ' : ''}the changes couldn't be made (${err.message}).`);
    }
    place(part);
  }));
  if (run !== editRun || !model) return;
  modelEdits.notes = notes;
  edits.busy(false);
  busy('');
  edits.set(list, [...problems, ...notes], (i) => partsList.nameOf(i), model.parts.length);
  partsList.set(model.parts.map((part) => ({ name: part.name, color: part.color, ...part.info })), current.parts);
  drawModel();
}

// A part's edited triangles placed in the view (the whole model as it came: centred, standing on the grid).
function place(part) {
  const shown = new Float32Array(part.raw.length), o = model.offset;
  for (let i = 0; i < shown.length; i += 3) { shown[i] = part.raw[i] + o[0]; shown[i + 1] = part.raw[i + 1] + o[1]; shown[i + 2] = part.raw[i + 2] + o[2]; }
  const b = meshBounds(shown);
  part.shown = shown;
  part.center = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2);
  part.info = describe(part.name, part.raw);
}

// Pictures of a model for the assistant: views from six sides, and sections through the middle with rulers.
async function modelViews() {
  if (current?.kind === 'build') await buildReady; // the finished mesh, not the first look
  if (!model) return [];
  const saved = { ...viewer.camera, target: [...viewer.camera.target] }, wasSpread = spread;
  if (spread) { spread = false; drawModel(); }
  viewer.fovDegrees = 14;
  const kinds = [
    ['iso', '3D'], ['front', 'From the front (-y): x to the right, z up'], ['back', 'From the back (+y): x to the LEFT, z up'],
    ['left', 'From the left (-x): y to the LEFT, z up'], ['right', 'From the right (+x): y to the right, z up'], ['bottom', 'From below (-z): x to the right, the front (-y) at the top'],
  ];
  const shots = [];
  for (const [kind, label] of kinds) { viewer.look(kind); shots.push({ src: viewer.snapshot(), label }); }
  viewer.fovDegrees = 0;
  if (wasSpread) { spread = true; drawModel(); }
  Object.assign(viewer.camera, saved);
  viewer.draw();
  const tiles = await Promise.all(shots.map(async (s) => ({ image: await loadImage(s.src), label: s.label })));
  const b = shownBounds();
  const middle = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2);
  return [sheet(tiles, 3, 'Views of the model'), await modelSections(['x', 'y', 'z'].map((axis, k) => ({ axis, at: Math.round(middle[k] * 100) / 100 })))];
}

// Sections of the shown parts, in the file's coordinates: [{axis, at}] → one picture.
async function modelSections(list) {
  if (!model) return null;
  const parts = model.parts.map((p, i) => ({ positions: p.raw, color: partsList.colorOf(i) })).filter((_, i) => !partsList.hidden(i));
  if (!parts.length) return null;
  const b = shownBounds();
  const tiles = list.slice(0, 4).map((s) => ({ image: sectionTile(parts, b, s.axis, s.at) }));
  return sheet(tiles, Math.min(2, tiles.length), 'Sections (file coordinates, mm)');
}

function shownBounds() {
  const shown = model.parts.filter((_, i) => !partsList.hidden(i));
  return boundsOf(concat((shown.length ? shown : model.parts).map((p) => p.raw)));
}

// A design from the assistant (or an undo): checked, shown in the form, built and saved. → what normalize() changed.
function useDesign(raw) {
  if (!current || current.kind !== 'case') return [];
  const { design, problems } = normalize(raw);
  current.design = design;
  form.set(clone(design)); // the form changes its design in place; current.design is what undo goes back from
  rebuild(design, problems);
  queueSave({ design });
  return problems;
}

// A recipe from the assistant, the panel or an undo (with the parts' settings: all of them, or some changed): checked,
// saved, and made: a coarse first look at once, then the recipe's own detail. → what checking it changed, once the draft shows.
let buildDraft = Promise.resolve();
async function useBuild(raw, settings = null, changes = null, save = true) {
  if (!current || current.kind !== 'build') return [];
  const { build, problems } = normalizeBuild(raw);
  current.design = build;
  if (save) queueSave({ design: build });
  recipe.set(build, problems);
  shelves.refresh();
  const run = ++buildRun;
  const id = current.id;
  buildNotes = problems;
  if (!build.parts.length) {
    model = null;
    viewer.clear();
    showInfo([], problems);
    return problems;
  }
  const show = (made, final) => {
    if (run !== buildRun || !current || current.id !== id) return;
    const all = meshBounds(concat(made.parts.map((p) => p.positions).filter((x) => x.length)));
    const fresh = !model || model.parts.length !== made.parts.length;
    // Centred on the grid when opened; after that it stays put, so a part moved doesn't move the others.
    const same = model && model.format === 'build' && model.project === id;
    const offset = same ? model.offset : all.min[0] === Infinity ? [0, 0, 0] : [-(all.min[0] + all.max[0]) / 2, -(all.min[1] + all.max[1]) / 2, -all.min[2]];
    const middle = same ? model.middle : [0, 0, all.min[2] === Infinity ? 0 : (all.max[2] - all.min[2]) / 2];
    model = { file: current.name, format: 'build', project: id, bytes: null, offset, parts: [], notes: [], middle, final };
    model.parts = made.parts.map((p) => ({ name: p.name, color: p.color || null, orig: p.positions, raw: p.positions, normals: p.normals }));
    model.parts.forEach((part) => place(part));
    buildNotes = [...problems, ...made.notes];
    let next = settings || current.parts || [];
    if (changes) {
      current.parts = next;
      setParts(null, changes);
      next = current.parts;
      changes = null;
    } else if (settings) {
      current.parts = settings.map((s) => ({ ...s }));
      queueSave({ parts: current.parts });
    }
    partsList.set(model.parts.map((part) => ({ name: part.name, color: part.color, ...part.info })), current.parts);
    drawModel();
    tool.refresh();
    if (fresh) viewer.fit();
  };
  const detail = build.detail || 'normal';
  busy('Making a first look…');
  let finished;
  buildReady = new Promise((ok) => { finished = ok; });
  // The parts not changed come at their finished detail straight away; only what changed has a coarse first look.
  buildDraft = makeBuildAsync(build, 'preview', detail).then((made) => {
    show(made, made.whole);
    if (run !== buildRun) return;
    if (made.whole) { busy(''); finished(); return; }
    busy(`Making the ${detail} mesh…`);
    makeBuildAsync(build, detail).then((fine) => {
      show(fine, true);
      if (run === buildRun) busy('');
      finished();
    }, (err) => { if (run === buildRun) { busy(''); toast('The ' + detail + ' mesh could not be made: ' + err.message, 'error'); } finished(); });
  }, (err) => {
    if (run !== buildRun) return;
    busy('');
    showInfo([], ['It could not be made: ' + err.message]);
    finished();
  });
  await buildDraft;
  return buildNotes;
}

// Four views of the case in one picture, for the assistant to check: 3D closed, 3D open, top, front.
async function renders() {
  if (!shapes || current?.kind !== 'case') return null;
  const saved = { ...viewer.camera, target: [...viewer.camera.target] }, savedLayout = layout;
  const lid = $('#show-lid').checked, board = $('#show-board').checked;
  $('#show-lid').checked = true; $('#show-board').checked = true;
  const shots = [];
  for (const [lay, look] of [['closed', 'iso'], ['open', 'iso'], ['closed', 'top'], ['closed', 'front']]) {
    layout = lay;
    showShapes();
    viewer.look(look);
    shots.push(viewer.snapshot());
  }
  layout = savedLayout;
  $('#show-lid').checked = lid; $('#show-board').checked = board;
  showShapes();
  Object.assign(viewer.camera, saved);
  viewer.draw();
  const images = await Promise.all(shots.map((src) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; })));
  const tw = 640, th = Math.round(tw * images[0].height / images[0].width);
  const canvas = document.createElement('canvas');
  canvas.width = tw * 2; canvas.height = th * 2;
  const g = canvas.getContext('2d');
  g.fillStyle = '#16181d';
  g.fillRect(0, 0, canvas.width, canvas.height);
  images.forEach((img, k) => g.drawImage(img, (k % 2) * tw, Math.floor(k / 2) * th, tw, th));
  g.fillStyle = '#9aa3b2';
  g.font = '16px sans-serif';
  ['3D, lid on', '3D, lid off', 'From above', 'Front'].forEach((t, k) => g.fillText(t, (k % 2) * tw + 10, Math.floor(k / 2) * th + 22));
  return canvas.toDataURL('image/jpeg', 0.85);
}

// ---- The library --------------------------------------------------------------------------------------------------

async function loadList() {
  projects = await get('/projects', 'The library could not be read.');
  drawList();
}

function drawList() {
  const q = $('#search').value.trim().toLowerCase();
  const f = $('#filter').value;
  const list = projects.filter((p) => (f ? p.status === f : p.status !== 'archived') && (!q || p.name.toLowerCase().includes(q)));
  const label = Object.fromEntries(STATUSES);
  $('#projects').replaceChildren(...list.map((p) => el('li', {},
    el('button', { type: 'button', class: 'project' + (current && current.id === p.id ? ' on' : ''), onclick: () => openProject(p.id) },
      el('span', { class: 'project-name' }, p.name),
      el('span', { class: 'project-meta' },
        el('span', { class: 'badge ' + p.status }, label[p.status] || p.status),
        el('span', { class: 'muted' }, p.kind === 'model' ? MODEL_LABEL[p.model?.format] || 'Model' : p.kind === 'build' ? 'Made from shapes' : 'Case'))))));
  $('#library-empty').hidden = projects.length > 0;
}

$('#search').addEventListener('input', drawList);
$('#filter').addEventListener('change', drawList);

// request: what to ask the assistant about it straight away (New…'s description).
function openProject(id, request = '') {
  return (opening = opened(id, request).catch((err) => toast(err.message, 'error')));
}

async function opened(id, request) {
  await flushSave();
  let p;
  try {
    p = await get('/projects/' + id, 'The project could not be opened.');
  } catch (err) {
    toast(err.message, 'error');
    return;
  }
  current = p;
  store.set('xefab.last', p.id);
  $('#project-name').value = p.name;
  $('#notes').value = p.notes || '';
  document.body.classList.add('has-project');
  document.body.classList.toggle('is-model', isParts(p));
  document.body.classList.toggle('is-build', p.kind === 'build');
  $('[data-tab=design]').lastChild.textContent = isParts(p) ? 'Parts' : 'Design';
  history.past = []; history.future = []; history.key = '';
  shelves.refresh(true);
  undoButtons();
  tool.reset();
  order.set(p);
  viewer.clear();
  model = null;
  modelEdits = { edits: [], problems: [], notes: [] };
  editRun++;
  buildRun++;
  busy(''); // the last project's making, if it was still going, no longer says when it's done
  buildNotes = [];
  // Before it's made, so the request shows at once; it goes out when there's something to show the assistant.
  assistant.open(p);
  if (request) {
    showTab('assistant');
    assistant.ask(request);
  }
  if (p.kind === 'case') {
    partsList.clear();
    const { design, problems } = normalize(p.design);
    current.design = design;
    form.set(clone(design));
    rebuild(design, problems);
  } else if (p.kind === 'build') {
    form.set(null);
    partsList.clear();
    shapes = null;
    $('#stage-empty').hidden = true; // (the view is empty till it's made, but this isn't the start any more)
    showInfo([], ['Making it…']);
    await useBuild(p.design, null, null, false);
  } else {
    form.set(null);
    await showModel(p);
  }
  if (current !== p) return; // deleted, or another opened, while it was being made
  viewer.fit();
  drawList();
  setTitle();
  cube.enable(true);
  tool.refresh();
}

// ---- Building and showing ----------------------------------------------------------------------------------------

function rebuild(rawDesign, problems = null) {
  const { design, problems: found } = normalize(rawDesign);
  let made;
  try {
    made = build(design);
  } catch (err) {
    showInfo([], ['The case could not be built: ' + err.message]);
    return;
  }
  const basePos = made.base.watertight();
  const lidPos = made.lid.watertight();
  const printLid = lidForPrinting(made.lid, made.size).watertight();
  shapes = {
    parts: [
      { name: 'base', positions: basePos, printPositions: basePos },
      { name: 'lid', positions: lidPos, printPositions: printLid },
    ],
    board: made.board.triangles().positions,
  };
  showShapes();
  const parts = shapes.parts.map((part) => describe(part.name === 'base' ? 'Base' : 'Lid', part.printPositions));
  order.measure(parts);
  caseNotes = [...(problems || found), ...made.notes];
  showInfo(parts, caseNotes);
}

// A model project: its file read into parts (import.js), shown standing on the grid and centred as a whole. The file
// itself stays as it came; exports use the parts in the file's own coordinates.
async function showModel(p) {
  shapes = null;
  partsList.clear();
  if (!p.model) { showInfo([], ['This model has no file.']); return; }
  showInfo([], ['Reading ' + p.model.file + '…']);
  try {
    const res = await fetch('/projects/' + p.id + '/model');
    if (!res.ok) throw new Error('The model file is missing.');
    const bytes = new Uint8Array(await res.arrayBuffer());
    const read = await readModel(p.model.file, bytes);
    if (!current || current.id !== p.id) return; // another project was opened meanwhile
    const all = meshBounds(concat(read.parts.map((part) => part.positions)));
    const offset = [-(all.min[0] + all.max[0]) / 2, -(all.min[1] + all.max[1]) / 2, -all.min[2]];
    model = { file: p.model.file, format: read.format, bytes, offset, parts: [], notes: read.notes, middle: [0, 0, (all.max[2] - all.min[2]) / 2] };
    model.parts = read.parts.map((part) => ({ name: part.name, color: part.color || null, orig: part.positions, raw: part.positions }));
    model.parts.forEach(place);
    partsList.set(model.parts.map((part) => ({ name: part.name, color: part.color, ...part.info })), p.parts);
    drawModel();
    viewer.fit();
    await makeEdits();
  } catch (err) {
    showInfo([], [err.message]);
  }
}

// The model's parts in the view: colours, shown or hidden, together or apart; and their sizes in the corner.
function drawModel() {
  if (!model) return;
  if (model.parts.length !== partsList.count()) return; // a recipe's parts changed: drawn once the list is set
  model.parts.forEach((part, i) => {
    const away = spread ? part.center.map((c, k) => (c - model.middle[k]) * 0.6) : [0, 0, 0];
    viewer.set('part:' + i, part.shown, rgba(partsList.colorOf(i)), away, part.normals);
    viewer.place('part:' + i, part.preview || null);
    viewer.show('part:' + i, !partsList.hidden(i));
  });
  meshStatus();
  for (const b of $$('[data-spread]')) b.setAttribute('aria-pressed', String((b.dataset.spread === 'apart') === spread));
  $('#stage-empty').hidden = true;
  const shown = model.parts.filter((_, i) => !partsList.hidden(i));
  const visible = model.parts.map((part, i) => ({ ...part.info, name: partsList.nameOf(i) })).filter((_, i) => !partsList.hidden(i));
  order.measure(visible);
  const total = {
    name: shown.length === model.parts.length ? model.file : `${shown.length} of ${model.parts.length} parts`,
    size: shown.length ? sizeOf(shown.map((p) => p.raw)) : [0, 0, 0],
    volume: visible.reduce((n, p) => n + p.volume, 0),
  };
  showInfo([total], [...model.notes, ...modelEdits.problems, ...modelEdits.notes]);
}

// Triangles in the view, in the status bar.
function meshStatus() {
  let n = 0;
  for (const m of viewer.meshes.values()) if (m.visible) n += m.count / 3;
  ws.status('mesh', n ? `${Math.round(n).toLocaleString()} triangles` : '');
}

// Something being made: a chip in the view's corner (and the recipe's line).
function busy(text) {
  recipe.busy(text);
  $('#busy').hidden = !text;
  $('#busy-text').textContent = text || '';
}

function sizeOf(arrays) {
  const b = meshBounds(concat(arrays));
  return [0, 1, 2].map((k) => b.max[k] - b.min[k]);
}

function rgba(hex, alpha = 1) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha];
}

for (const b of $$('[data-spread]')) b.addEventListener('click', () => { spread = b.dataset.spread === 'apart'; drawModel(); viewer.fit(); });

function showShapes() {
  if (!shapes) return;
  const print = layout === 'print';
  for (const part of shapes.parts) {
    const color = part.name === 'lid' && layout === 'closed' ? [...COLORS.lid.slice(0, 3), 0.45] : COLORS[part.name];
    viewer.set(part.name, print ? part.printPositions : part.positions, color, part.name === 'lid' && layout === 'open' ? [0, 0, 25] : [0, 0, 0]);
  }
  viewer.set('board', shapes.board, COLORS.board);
  viewer.show('board', !print && $('#show-board').checked);
  viewer.show('lid', $('#show-lid').checked);
  meshStatus();
  for (const b of $$('[data-layout]')) b.setAttribute('aria-pressed', String(b.dataset.layout === layout));
  $('#stage-empty').hidden = true;
}

function describe(name, positions) {
  const b = meshBounds(positions);
  return { name, size: [0, 1, 2].map((k) => b.max[k] - b.min[k]), volume: meshVolume(positions), triangles: positions.length / 9 };
}

function showInfo(parts, notes) {
  $('#stage-info').replaceChildren(
    ...parts.map((p) => el('div', {}, el('strong', {}, p.name), ` ${p.size.map((n) => n.toFixed(1)).join(' × ')} mm · ${(p.volume / 1000).toFixed(1)} cm³`)),
    ...notes.map((n) => el('div', { class: 'note' }, n)),
  );
}

// ---- The view bar: display, orthographic, grid, framing
function setMode(mode) {
  viewer.setMode(mode);
  store.set('xefab.mode', mode);
  for (const b of $$('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
}
function setOrtho(on) {
  viewer.setOrtho(on);
  store.set('xefab.ortho', on ? '1' : '0');
  $('#ortho').setAttribute('aria-pressed', String(on));
  ws.status('camera', on ? 'Orthographic' : 'Perspective');
}
function setGrid(on) {
  viewer.setGridShown(on);
  store.set('xefab.grid', on ? '1' : '0');
  $('#grid').setAttribute('aria-pressed', String(on));
}
function frame() {
  const i = tool.selected();
  viewer.fit(true, i >= 0 && !partsList.hidden(i) ? (n) => n === 'part:' + i : null);
}
for (const b of $$('[data-mode]')) b.addEventListener('click', () => setMode(b.dataset.mode));
$('#ortho').addEventListener('click', () => setOrtho(!viewer.ortho));
$('#grid').addEventListener('click', () => setGrid(!viewer.showGrid));
$('#fit').addEventListener('click', frame);
setMode(store.get('xefab.mode', 'shaded'));
setOrtho(store.get('xefab.ortho', '0') === '1');
setGrid(store.get('xefab.grid', '1') === '1');
for (const b of $$('[data-layout]')) b.addEventListener('click', () => {
  layout = b.dataset.layout;
  store.set('xefab.layout', layout);
  showShapes();
  viewer.fit();
});
$('#show-board').addEventListener('change', showShapes);
$('#show-lid').addEventListener('change', showShapes);

// ---- Saving ---------------------------------------------------------------------------------------------------------

let pending = null;
let timer = 0;

function queueSave(part) {
  if (!current) return;
  pending = { ...(pending || {}), ...part, order: { ...(pending?.order || {}), ...(part.order || {}) } };
  if (!Object.keys(pending.order).length) delete pending.order;
  saveState('Unsaved changes');
  clearTimeout(timer);
  timer = setTimeout(flushSave, SAVE_AFTER);
}

async function flushSave() {
  clearTimeout(timer);
  if (!pending || !current) return;
  const part = pending, id = current.id;
  pending = null;
  try {
    const saved = await post('/projects/' + id, part, 'The project could not be saved.');
    const i = projects.findIndex((p) => p.id === id);
    const summary = { ...saved };
    delete summary.design;
    if (i >= 0) projects[i] = summary;
    projects.sort((a, b) => b.updated.localeCompare(a.updated));
    if (current && current.id === id) { current.updated = saved.updated; current.name = saved.name; }
    saveState('Saved');
    if (part.name !== undefined) drawList();
  } catch (err) {
    saveState('Not saved', 'error');
    toast(err.message, 'error');
  }
}

window.addEventListener('beforeunload', () => { if (pending) flushSave(); });

function saveState(text, kind = '') {
  const node = $('#save-state');
  node.textContent = text;
  node.dataset.kind = kind;
}

$('#project-name').addEventListener('input', (e) => { if (current) { current.name = e.target.value; queueSave({ name: e.target.value }); setTitle(); } });
$('#notes').addEventListener('input', (e) => queueSave({ notes: e.target.value }));

function setTitle() {
  const t = current ? `${current.name} — xe-fab` : 'xe-fab';
  document.title = t;
  $('#doc-title').textContent = current ? current.name : '';
  if (window.phpxe) window.phpxe.window.setTitle(t).catch(() => {});
}

// ---- New, duplicate, delete -----------------------------------------------------------------------------------------

// `preset`: the start screen's choice, already made in the sheet.
function openNewSheet(preset = '') {
  const box = $('#board-choices'), f = $('#new-form');
  if (!box.querySelector('input')) {
    let first = true;
    for (const [key, b] of Object.entries(BOARDS)) {
      box.append(el('label', { class: 'board-choice' },
        el('input', { type: 'radio', name: 'board', value: key, defaultChecked: first }),
        el('span', {}, el('strong', {}, b.name), el('span', { class: 'muted small' }, ` ${b.width} × ${b.depth} mm`))));
      first = false;
    }
  }
  $('#describe-field').hidden = assistant.status().state !== 'on';
  if (preset) f.elements.kind.value = 'build';
  newKind();
  if (preset) f.elements.preset.value = preset;
  presetSize();
  $('#new-sheet').hidden = false;
  f.elements.name.focus();
}

const presetPicture = (p) => el('img', { src: `/img/presets/${p.key}.webp`, alt: '', width: 400, height: 500 });
for (const p of PRESETS) {
  $('#start-presets').append(el('button', { type: 'button', class: 'preset-card', title: p.note, onclick: () => openNewSheet(p.key) }, presetPicture(p), el('strong', {}, p.name)));
}

// The sheet asks for a board for a case; for something made from shapes, a preset, its size and how it's made.
function newKind() {
  const f = $('#new-form'), build = f.elements.kind.value === 'build';
  const box = $('#preset-cards');
  if (!box.querySelector('input')) {
    for (const [i, p] of PRESETS.entries()) {
      box.append(el('label', { class: 'preset-card' },
        el('input', { type: 'radio', name: 'preset', value: p.key, defaultChecked: i === 0, onchange: presetSize }), presetPicture(p), el('strong', {}, p.name)));
    }
    const proc = f.elements.process;
    for (const [key, p] of Object.entries(PROCESSES)) proc.append(el('option', { value: key }, p.name));
    proc.addEventListener('change', processNote);
    presetSize();
  }
  $('#board-choices').hidden = build;
  $('#preset-choices').hidden = !build;
  $('#preset-sizes').hidden = !build;
  processNote();
  $('#new-title').textContent = build ? 'New part made from shapes' : 'New case';
  f.elements.name.placeholder = build ? 'Knight for the chess set' : 'Weather station';
  f.elements.describe.placeholder = build
    ? 'A chess knight in a low-poly style, 45 mm tall on a 25 mm base, with a 6 x 2 mm magnet pocket underneath.'
    : 'An outdoor weather station with a temperature sensor poking out, mounted on a fence post. Rugged look, vents, my initials on the lid.';
}
for (const r of $$('#new-form input[name=kind]')) r.addEventListener('change', newKind);

// What the chosen process is good for, and what its gaps are, under the choice (the joints only matter for figures).
function processNote() {
  const f = $('#new-form'), p = PROCESSES[f.elements.process.value], note = $('#process-note');
  const preset = PRESETS.find((x) => x.key === f.elements.preset.value), joints = preset && (preset.joints || preset.figure);
  note.hidden = f.elements.kind.value !== 'build' || !p || !joints;
  $('#gap-field').hidden = !joints;
  $('#gap-label').textContent = preset?.figure ? 'Middle gap (mm)' : 'Joint gap (mm)';
  f.elements.gap.placeholder = `${usualGap(f.elements.process.value).toFixed(2)} usual`;
  if (p) note.textContent = preset?.figure
    ? `${p.name}: ${p.note}. The sockets' gaps go 0.1 mm either side of the middle one; leave it empty for the usual.`
    : `${p.name}: ${p.note}. The joints' gaps are made for it; put in a gap only if a joint test showed a better one.`;
}

// A preset's usual height, and the heights it can be made at.
function presetSize() {
  const f = $('#new-form'), p = PRESETS.find((x) => x.key === f.elements.preset.value) || PRESETS[0];
  Object.assign(f.elements.height, { min: p.height[0], max: p.height[1], value: p.height[2] });
  $('#preset-note').textContent = p.note;
  $('#height-label').textContent = p.figure ? 'For a figure (mm tall)' : 'Height (mm)';
  processNote();
}

$('#new-case').addEventListener('click', () => openNewSheet());
$('#new-case-2').addEventListener('click', () => openNewSheet());
$('#open-file-2').addEventListener('click', () => openFile());
$('#new-cancel').addEventListener('click', () => { $('#new-sheet').hidden = true; });
$('#new-sheet').addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#new-sheet').hidden = true; });
$('#new-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const key = f.elements.board.value, build = f.elements.kind.value === 'build';
  const name = f.elements.name.value.trim() || (build ? PRESETS.find((x) => x.key === f.elements.preset.value)?.name || 'New part' : `${BOARDS[key].name} case`);
  try {
    const describe = f.elements.describe.value.trim();
    const browse = build && f.elements.preset.value === 'character' && !describe;
    const process = f.elements.process.value;
    const chosen = { height: f.elements.height.value, process, gap: f.elements.gap.value };
    const start = build && presetBuild(f.elements.preset.value, chosen);
    const p = await post('/projects', build ? { name, kind: 'build', design: normalizeBuild(start).build } : { name, kind: 'case', design: newDesign(key) }, 'The project could not be made.');
    // The process chosen is the order's material, so the quote text says it.
    // And what the preset was made for (the joint test's numbers, the gap), in its notes.
    if (build && PROCESSES[process]) await post('/projects/' + p.id, { order: { material: PROCESSES[process].material }, notes: presetNotes(f.elements.preset.value, chosen) }, 'The material could not be saved.');
    $('#new-sheet').hidden = true;
    f.reset();
    await loadList();
    if (browse) showTab('library');
    await openProject(p.id, describe); // with a description, the assistant designs the first version straight away
  } catch (err) {
    toast(err.message, 'error');
  }
});

$('#duplicate').addEventListener('click', async () => {
  if (!current) return;
  await flushSave();
  try {
    const p = await post('/projects/' + current.id + '/duplicate', {}, 'The copy could not be made.');
    await loadList();
    await openProject(p.id);
    toast('Copied.');
  } catch (err) {
    toast(err.message, 'error');
  }
});

$('#delete').addEventListener('click', async () => {
  if (!current) return;
  if (!await ask(`Delete “${current.name}”? Its design and order notes go too.`, 'Delete', { danger: true })) return;
  pending = null;
  try {
    await remove('/projects/' + current.id, 'The project could not be deleted.');
  } catch (err) {
    toast(err.message, 'error');
    return;
  }
  current = null;
  buildRun++; editRun++; // what's still being made isn't wanted
  busy('');
  shapes = null;
  model = null;
  viewer.clear();
  tool.reset();
  cube.enable(false);
  meshStatus();
  document.body.classList.remove('has-project', 'is-model', 'is-build');
  assistant.open(null);
  $('#stage-empty').hidden = false;
  $('#stage-info').replaceChildren();
  await loadList();
  setTitle();
});

// ---- Opening files --------------------------------------------------------------------------------------------------

async function openFile() {
  if (!DESKTOP) { $('#file-input').click(); return; }
  try {
    const r = await post('/files/open', {}, 'The file could not be opened.');
    if (!r.cancelled) await importFile(r.name, r.kind, base64Bytes(r.data));
  } catch (err) {
    toast(err.message, 'error');
  }
}

$('#open-file').addEventListener('click', openFile);
$('#file-input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const kind = formatOf(file.name) || 'xefab';
  await importFile(file.name, kind, new Uint8Array(await file.arrayBuffer()));
});

// An .xefab file becomes a case project; a model (STL, 3MF, OBJ, STEP, or a zip of them) a model project.
async function importFile(name, kind, bytes) {
  try {
    let p;
    if (kind !== 'xefab') {
      toast(`Reading ${name}…`);
      const read = await readModel(name, bytes); // a file that can't be read is refused before it's kept
      if (!read.parts.length) throw new Error('The file has nothing to show.');
      p = await post('/projects', { name: name.replace(/\.[^.]+$/, ''), kind: 'model' }, 'The model could not be added.');
      try {
        await api('/projects/' + p.id + '/model?name=' + encodeURIComponent(name), { method: 'POST', raw: bytes, failure: 'The model could not be kept.' });
      } catch (err) {
        await remove('/projects/' + p.id).catch(() => {});
        throw err;
      }
    } else {
      let data;
      try { data = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Error('That is not an xe-fab design.'); }
      if (!data || !data.xefab || !(data.design || data.build)) throw new Error('That is not an xe-fab design.');
      const title = data.name || name.replace(/\.xefab$/i, '');
      if (data.build) p = await post('/projects', { name: title, kind: 'build', design: normalizeBuild(data.build).build }, 'The design could not be added.');
      else p = await post('/projects', { name: title, kind: 'case', design: normalize(data.design).design }, 'The design could not be added.');
      if (data.notes || data.order || Array.isArray(data.parts)) await post('/projects/' + p.id, { notes: String(data.notes || ''), order: data.order || {}, ...(Array.isArray(data.parts) ? { parts: data.parts } : {}) });
    }
    await loadList();
    await openProject(p.id);
    toast(`Opened ${name}.`);
  } catch (err) {
    toast(err.message, 'error');
  }
}

// A file opened with xe-fab from the file manager (install openUrl → /open?path=…): brought into the library.
async function openFromFileManager(path) {
  history.replaceState(null, '', '/');
  const name = path.split('/').pop();
  try {
    const r = await post('/files/import', { path }, 'The file could not be read.');
    await importFile(r.name, r.kind, base64Bytes(r.data));
  } catch (err) {
    toast(`${name}: ${err.message}`, 'error');
  }
}

// ---- Exporting ------------------------------------------------------------------------------------------------------

function fileBase() {
  return (current?.name || 'xe-fab').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').trim() || 'xe-fab';
}

async function saveBytes(kind, name, bytes) {
  if (!DESKTOP) {
    const a = el('a', { href: URL.createObjectURL(new Blob([bytes])), download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    return name;
  }
  const r = await api(`/files/save?kind=${kind}&name=${encodeURIComponent(name)}`, { method: 'POST', raw: bytes, failure: 'The file could not be saved.' });
  return r.cancelled ? null : r.path;
}

// Some of a model's parts (by index), as one STL or as a 3MF with each part named and coloured.
async function exportParts(indexes, kind) {
  if (current?.kind === 'build' && model && !model.final) { toast('Making the finished mesh first…'); await buildReady; }
  if (!model || !indexes.length) { toast('Show at least one part to export.'); return null; }
  const parts = indexes.map((i) => ({ name: partsList.nameOf(i), positions: model.parts[i].raw, color: partsList.colorOf(i) }));
  const base = indexes.length === 1 && model.parts.length > 1
    ? `${fileBase()} - ${parts[0].name}`.replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ')
    : fileBase();
  let path;
  try {
    if (kind === 'stl') {
      // An STL exported whole goes out exactly as it came.
      const whole = model.format === 'stl' && indexes.length === model.parts.length && !modelEdits.edits.some((e) => !e.off);
      path = await saveBytes('stl', base + '.stl', whole ? model.bytes : writeStl(concat(parts.map((p) => p.positions)), base));
    } else {
      path = await saveBytes('3mf', base + '.3mf', write3mf(parts));
    }
  } catch (err) {
    toast(err.message, 'error');
    return null;
  }
  if (path && indexes.length === 1) toast('Saved ' + path.split('/').pop() + '.');
  return path;
}

async function exportAs(kind) {
  if (!current || (!shapes && !model)) { toast('Open a project first.'); return; }
  await flushSave();
  try {
    const base = fileBase();
    const saved = [];
    if (kind === 'xefab') {
      if (current.kind === 'model') { toast('A model has no design to save: export it as STL or 3MF.'); return; }
      const data = { xefab: 1, name: current.name, notes: $('#notes').value, order: { material: current.order.material, color: current.order.color, quantity: current.order.quantity } };
      if (current.kind === 'build') Object.assign(data, { kind: 'build', build: current.design, parts: current.parts || [] });
      else data.design = normalize(form.get()).design;
      saved.push(await saveBytes('xefab', base + '.xefab', new TextEncoder().encode(JSON.stringify(data, null, 2))));
    } else if (isParts(current)) {
      const shown = model.parts.map((_, i) => i).filter((i) => !partsList.hidden(i));
      const path = await exportParts(shown, kind);
      if (path) toast('Saved ' + path.split('/').pop() + (shown.length < model.parts.length ? ` (${shown.length} of ${model.parts.length} parts: the hidden ones are left out).` : '.'));
      saved.push(path);
    } else if (kind === 'stl') {
      for (const part of shapes.parts) {
        const path = await saveBytes('stl', `${base} - ${part.name}.stl`, writeStl(part.printPositions, `${base} ${part.name}`));
        if (path === null) break;
        saved.push(path);
      }
    } else {
      const parts = shapes.parts.map((part) => ({ name: `${base} ${part.name}`, positions: part.printPositions }));
      saved.push(await saveBytes('3mf', base + '.3mf', write3mf(parts)));
    }
    const done = saved.filter(Boolean);
    if (done.length) {
      if (!isParts(current) || kind === 'xefab') toast('Saved ' + done.map((p) => p.split('/').pop()).join(', ') + '.');
      if (current.status === 'draft' && kind !== 'xefab') {
        current.status = 'ready';
        order.set(current);
        queueSave({ status: 'ready' });
        drawList();
      }
    }
  } catch (err) {
    toast(err.message, 'error');
  }
}

$('#export-stl').addEventListener('click', () => exportAs('stl'));
$('#export-3mf').addEventListener('click', () => exportAs('3mf'));
$('#export-xefab').addEventListener('click', () => exportAs('xefab'));

// ---- Little things --------------------------------------------------------------------------------------------------

let toastTimer = 0;
function toast(text, kind = '') {
  const t = $('#toast');
  t.textContent = text;
  t.dataset.kind = kind;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, kind === 'error' ? 7000 : 3500);
}

async function copy(text) {
  if (window.phpxe) await window.phpxe.clipboard.write(text);
  else await navigator.clipboard.writeText(text);
}

function base64Bytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const sheetOpen = () => !$('#new-sheet').hidden || !$('#help-sheet').hidden;
document.addEventListener('keydown', (e) => {
  if (e.altKey) return;
  const k = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (k === 'n') { e.preventDefault(); openNewSheet(); }
    else if (k === 'o') { e.preventDefault(); openFile(); }
    else if (k === 's') { e.preventDefault(); flushSave(); }
    else if (k === 'e') { e.preventDefault(); exportAs(e.shiftKey ? 'stl' : '3mf'); }
    else if (k === '[') { e.preventDefault(); ws.toggle('library'); }
    else if (k === ']') { e.preventDefault(); ws.toggle('panel'); }
    else if (!typing(e) && !sheetOpen() && (k === 'z' || k === 'y')) { e.preventDefault(); undo(k === 'z' && !e.shiftKey); }
    else if (!typing(e) && ['1', '3', '7'].includes(k)) { e.preventDefault(); viewer.look({ 1: 'back', 3: 'left', 7: 'bottom' }[k], true); }
    return;
  }
  if (typing(e) || sheetOpen()) return;
  if (e.key === '?') { e.preventDefault(); ws.help(true); }
  else if (e.key === 'Tab' && document.activeElement === document.body) { e.preventDefault(); ws.focusMode(); }
  else if (!current) return;
  else if (k === 'f') frame();
  else if (k === 'g') setGrid(!viewer.showGrid);
  else if (k === 'o' || k === '5') setOrtho(!viewer.ortho);
  else if (k === 'z') setMode({ shaded: 'wire', wire: 'xray', xray: 'shaded' }[viewer.mode]);
  else if (k === '0') { viewer.look('iso', true); viewer.fit(true); }
  else if (['1', '3', '7'].includes(k)) viewer.look({ 1: 'front', 3: 'right', 7: 'top' }[k], true);
});

// ---- Start ------------------------------------------------------------------------------------------------------------

(async () => {
  try {
    await loadList();
  } catch (err) {
    toast(err.message, 'error');
  }
  const last = store.get('xefab.last');
  const first = projects.find((p) => p.id === last) || projects.find((p) => p.status !== 'archived');
  if (first) await openProject(first.id);
  const opening = document.body.dataset.opening;
  if (opening) await openFromFileManager(opening);
})();

