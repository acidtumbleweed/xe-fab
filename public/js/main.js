// xe-fab's page: the library (left), the 3D view (middle) and the project's tabs (right). A case project is rebuilt
// from its design on every change and saved a moment later; a model project shows the STL it was made from.

import { api, get, post, remove } from './api.js';
import { BOARDS } from './boards.js';
import { newDesign, normalize } from './design.js';
import { designForm } from './design-form.js';
import { $, $$, el, store, tabs } from './dom.js';
import { build, lidForPrinting } from './enclosure.js';
import { meshBounds, meshVolume, readStl, write3mf, writeStl } from './files.js';
import { STATUSES, orderForm } from './order-form.js';
import { Viewer } from './viewer.js';

const DESKTOP = document.body.dataset.desktop === 'yes';
const COLORS = { base: [0.33, 0.58, 0.86, 1], lid: [0.93, 0.6, 0.27, 1], board: [0.18, 0.55, 0.33, 1], model: [0.72, 0.74, 0.8, 1] };
const SAVE_AFTER = 600;

let projects = [];
let current = null;      // the open project, with its design
let shapes = null;       // what the view shows: {parts: [{name, positions, printPositions?}], board?, size, notes}
let layout = store.get('xefab.layout', 'closed');
let modelBytes = null;   // a model project's STL as it came

const viewer = new Viewer($('#view'));
const form = designForm($('#design-panel'), { onChange: (d) => { rebuild(d); queueSave({ design: normalize(d).design }); } });
const order = orderForm($('#order-panel'), {
  onChange: (part) => { queueSave(part); if (part.status) drawList(); },
  onCopy: async (text) => { await copy(text); toast('Order summary copied.'); },
});
tabs($('#tabs'), $('#panel'), 'xefab.tab');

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
        el('span', { class: 'muted' }, p.kind === 'model' ? 'STL model' : 'Case'))))));
  $('#library-empty').hidden = projects.length > 0;
}

$('#search').addEventListener('input', drawList);
$('#filter').addEventListener('change', drawList);

async function openProject(id) {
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
  document.body.classList.toggle('is-model', p.kind === 'model');
  order.set(p);
  if (p.kind === 'case') {
    const { design, problems } = normalize(p.design);
    form.set(design);
    rebuild(design, problems);
  } else {
    form.set(null);
    $('#design-panel').replaceChildren(el('p', { class: 'muted' }, 'An STL model: it can be viewed, measured, exported as 3MF and ordered, but not changed here.'));
    await showModel(p);
  }
  viewer.fit();
  drawList();
  setTitle();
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
  showInfo(parts, [...(problems || found), ...made.notes]);
}

async function showModel(p) {
  modelBytes = null;
  shapes = null;
  viewer.clear();
  if (!p.model) { showInfo([], ['This model has no STL file.']); return; }
  try {
    const res = await fetch('/projects/' + p.id + '/model');
    if (!res.ok) throw new Error('The STL file is missing.');
    modelBytes = new Uint8Array(await res.arrayBuffer());
    const raw = readStl(modelBytes);
    // Shown standing on the grid, centred: the file itself is exported as it came.
    const b = meshBounds(raw);
    const dx = -(b.min[0] + b.max[0]) / 2, dy = -(b.min[1] + b.max[1]) / 2, dz = -b.min[2];
    const shown = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i += 3) { shown[i] = raw[i] + dx; shown[i + 1] = raw[i + 1] + dy; shown[i + 2] = raw[i + 2] + dz; }
    shapes = { parts: [{ name: 'model', positions: shown, printPositions: shown }], board: null };
    showShapes();
    const parts = [describe(p.model.file, raw)];
    order.measure(parts);
    showInfo(parts, []);
  } catch (err) {
    showInfo([], [err.message]);
  }
}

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

for (const b of $$('[data-look]')) b.addEventListener('click', () => viewer.look(b.dataset.look));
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
  if (window.phpxe) window.phpxe.window.setTitle(t).catch(() => {});
}

// ---- New, duplicate, delete -----------------------------------------------------------------------------------------

function openNewSheet() {
  const box = $('#board-choices');
  if (!box.querySelector('input')) {
    let first = true;
    for (const [key, b] of Object.entries(BOARDS)) {
      box.append(el('label', { class: 'board-choice' },
        el('input', { type: 'radio', name: 'board', value: key, checked: first }),
        el('span', {}, el('strong', {}, b.name), el('span', { class: 'muted small' }, ` ${b.width} × ${b.depth} mm`))));
      first = false;
    }
  }
  $('#new-sheet').hidden = false;
  $('#new-form').elements.name.focus();
}

$('#new-case').addEventListener('click', openNewSheet);
$('#new-case-2').addEventListener('click', openNewSheet);
$('#new-cancel').addEventListener('click', () => { $('#new-sheet').hidden = true; });
$('#new-sheet').addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#new-sheet').hidden = true; });
$('#new-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const key = f.elements.board.value;
  const name = f.elements.name.value.trim() || `${BOARDS[key].name} case`;
  try {
    const p = await post('/projects', { name, kind: 'case', design: newDesign(key) }, 'The project could not be made.');
    $('#new-sheet').hidden = true;
    f.reset();
    await loadList();
    await openProject(p.id);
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
  const question = `Delete “${current.name}”? Its design and order notes go too.`;
  const yes = window.phpxe ? await window.phpxe.dialog.message(question, { buttons: 'yesno', kind: 'warning' }) : confirm(question);
  if (!yes) return;
  pending = null;
  try {
    await remove('/projects/' + current.id, 'The project could not be deleted.');
  } catch (err) {
    toast(err.message, 'error');
    return;
  }
  current = null;
  shapes = null;
  viewer.clear();
  document.body.classList.remove('has-project', 'is-model');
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
  const kind = file.name.toLowerCase().endsWith('.stl') ? 'stl' : 'xefab';
  await importFile(file.name, kind, new Uint8Array(await file.arrayBuffer()));
});

// An .xefab file becomes a case project, an STL file a model project.
async function importFile(name, kind, bytes) {
  try {
    let p;
    if (kind === 'stl') {
      const tri = readStl(bytes);
      if (!tri.length) throw new Error('The STL file has no triangles.');
      p = await post('/projects', { name: name.replace(/\.stl$/i, ''), kind: 'model' }, 'The model could not be added.');
      await api('/projects/' + p.id + '/model?name=' + encodeURIComponent(name), { method: 'POST', raw: bytes });
    } else {
      let data;
      try { data = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Error('That is not an xe-fab design.'); }
      if (!data || !data.xefab || !data.design) throw new Error('That is not an xe-fab design.');
      const { design } = normalize(data.design);
      p = await post('/projects', { name: data.name || name.replace(/\.xefab$/i, ''), kind: 'case', design }, 'The design could not be added.');
      if (data.notes || data.order) await post('/projects/' + p.id, { notes: String(data.notes || ''), order: data.order || {} });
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

async function exportAs(kind) {
  if (!current || !shapes) { toast('Open a project first.'); return; }
  await flushSave();
  try {
    const base = fileBase();
    const saved = [];
    if (kind === 'xefab') {
      const data = { xefab: 1, name: current.name, design: normalize(form.get()).design, notes: $('#notes').value, order: { material: current.order.material, color: current.order.color, quantity: current.order.quantity } };
      if (current.kind !== 'case') { toast('Only a case has a design to save: export it as STL or 3MF.'); return; }
      saved.push(await saveBytes('xefab', base + '.xefab', new TextEncoder().encode(JSON.stringify(data, null, 2))));
    } else if (kind === 'stl') {
      if (current.kind === 'model') saved.push(await saveBytes('stl', base + '.stl', modelBytes));
      else for (const part of shapes.parts) {
        const path = await saveBytes('stl', `${base} - ${part.name}.stl`, writeStl(part.printPositions, `${base} ${part.name}`));
        if (path === null) break;
        saved.push(path);
      }
    } else {
      const parts = current.kind === 'model'
        ? [{ name: current.name, positions: readStl(modelBytes) }]
        : shapes.parts.map((part) => ({ name: `${base} ${part.name}`, positions: part.printPositions }));
      saved.push(await saveBytes('3mf', base + '.3mf', write3mf(parts)));
    }
    const done = saved.filter(Boolean);
    if (done.length) {
      toast('Saved ' + done.map((p) => p.split('/').pop()).join(', ') + '.');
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

document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'n') { e.preventDefault(); openNewSheet(); }
  else if (k === 'o') { e.preventDefault(); openFile(); }
  else if (k === 's') { e.preventDefault(); flushSave(); }
  else if (k === 'e') { e.preventDefault(); exportAs('3mf'); }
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

