// The tools of the rail and what they do in the 3D view: Select (click a part), Move and Turn (the gizmo on the
// selected part, shown moving at once; the page then changes the recipe or adds a move edit), the Clay and Carve
// brushes (strokes on a part made from shapes), and Measure (two points, the distance between). The page says what's
// open through `host`:
//   kind() → 'case' | 'model' | 'build' | null
//   count() → parts; mesh(i) → the view's mesh name; visible(i); nameOf(i); size(i) → [x, y, z] mm
//   select(i) (i = -1: none), moved(i, change, matrix) with change {by} or {axis, angle, about}, painted(i, stroke)
//   with stroke {points: [{local, normal}], carve, r, strength, mirror}
// The view's meshes for parts are 'part:<i>'.

import { $, $$, el, store } from './dom.js';
import { brush } from './brush.js';
import { gizmo, roundRect } from './gizmo.js';
import { icon } from './icons.js';

const TOOLS = {
  select: { key: 'q', name: 'Select', hint: 'Click a part to select it. Drag to orbit, right-drag to pan, wheel to zoom.' },
  move: { key: 'w', name: 'Move', hint: 'Drag an arrow to move along it, a square to move in its plane, the middle in the view’s plane. Ctrl snaps to 1 mm. Esc puts it back.' },
  turn: { key: 'e', name: 'Turn', hint: 'Drag a ring to turn the part about that axis, through its middle. Ctrl snaps to 15°.' },
  clay: { key: 'b', name: 'Clay brush', hint: 'Paint on a part to add material along the stroke; hold Ctrl to carve. [ and ] change the size.' },
  carve: { key: 'c', name: 'Carve brush', hint: 'Paint on a part to cut a groove along the stroke; hold Ctrl to add. [ and ] change the size.' },
  measure: { key: 'm', name: 'Measure', hint: 'Click two points on the parts to measure between them. Esc clears.' },
};

export function tools(viewer, ws, host) {
  let tool = store.get('xefab.tool', 'select');
  let selected = -1;
  let dragCentre = null;
  const opts = {
    size: Number(store.get('xefab.brush.size', 2)) || 2,
    strength: Number(store.get('xefab.brush.strength', 0.5)) || 0.5,
    mirror: store.get('xefab.brush.mirror', '0') === '1',
  };
  const measure = { points: [], hover: null };

  // Which tools make sense for what's open.
  const usable = (t) => {
    const k = host.kind();
    if (t === 'select' || t === 'measure') return true;
    if (t === 'move' || t === 'turn') return k === 'model' || k === 'build';
    return k === 'build';
  };

  // ---- The rail and its options bar
  for (const b of $$('[data-tool]')) {
    b.dataset.key = TOOLS[b.dataset.tool].key.toUpperCase();
    b.setAttribute('role', 'radio');
    b.addEventListener('click', () => use(b.dataset.tool));
  }

  function use(t) {
    if (!TOOLS[t] || !usable(t)) t = 'select';
    tool = t;
    store.set('xefab.tool', t);
    for (const b of $$('[data-tool]')) {
      b.setAttribute('aria-checked', String(b.dataset.tool === t));
      b.disabled = !usable(b.dataset.tool);
    }
    document.body.classList.remove(...Object.keys(TOOLS).map((k) => 'tool-' + k));
    document.body.classList.add('tool-' + t);
    if (t !== 'measure') { measure.points = []; measure.hover = null; }
    options();
    hint();
    viewer.draw();
  }

  function hint() {
    let text = TOOLS[tool].hint;
    if ((tool === 'move' || tool === 'turn') && selected < 0) text = 'Select a part first: click it in the view or in the parts list.';
    if (!host.kind()) text = 'Start with New (Ctrl+N), or open a model (Ctrl+O). Press ? for the keys.';
    if (host.kind() === 'case' && tool === 'select') text = 'A case is changed in the Design tab. Drag to orbit, right-drag to pan, wheel to zoom.';
    ws.hint(text);
  }

  function options() {
    const bar = $('#tool-options');
    if (tool !== 'clay' && tool !== 'carve') { bar.hidden = true; return; }
    const range = (label, key, min, max, step, fmt) => {
      const out = el('output', {}, fmt(opts[key]));
      return el('label', { class: 'opt' }, label,
        el('input', { type: 'range', min, max, step, value: opts[key], 'aria-label': label,
          oninput: (e) => { opts[key] = Number(e.target.value); out.textContent = fmt(opts[key]); store.set('xefab.brush.' + key, opts[key]); viewer.draw(); } }), out);
    };
    bar.replaceChildren(
      el('span', { class: 'tool-name' }, icon(tool === 'clay' ? 'brush' : 'carve', 16), TOOLS[tool].name),
      range('Size', 'size', 0.2, 15, 0.1, (v) => `${v.toFixed(1)} mm`),
      range(tool === 'clay' ? 'Height' : 'Depth', 'strength', 0.1, 1, 0.05, (v) => `${Math.round(v * 100)} %`),
      el('label', { class: 'opt' }, el('input', { type: 'checkbox', checked: opts.mirror, onchange: (e) => { opts.mirror = e.target.checked; store.set('xefab.brush.mirror', opts.mirror ? '1' : '0'); viewer.draw(); } }), icon('mirror', 15), 'Mirror in x'),
      el('span', { class: 'hint' }, selected >= 0 ? `On ${host.nameOf(selected)}` : 'On any part'));
    bar.hidden = false;
  }

  // ---- Selecting
  function select(i, fromList = false) {
    if (i >= host.count()) i = -1;
    selected = i;
    viewer.select(i >= 0 ? [host.mesh(i)] : []);
    if (!fromList) host.select(i);
    status();
    hint();
    if (tool === 'clay' || tool === 'carve') options();
  }

  function status() {
    if (selected < 0) { ws.status('selection', ''); ws.status('size', ''); return; }
    ws.status('selection', host.nameOf(selected));
    ws.status('size', host.size(selected).map((n) => n.toFixed(1)).join(' × ') + ' mm');
  }

  const partOf = (name) => (name && name.startsWith('part:') ? Number(name.slice(5)) : -1);
  const partMeshes = () => Array.from({ length: host.count() }, (_, i) => i).filter((i) => host.visible(i)).map((i) => host.mesh(i));

  viewer.onClick = (e) => {
    if (tool === 'measure' || tool === 'clay' || tool === 'carve') return;
    const k = host.kind();
    if (k !== 'model' && k !== 'build') return;
    const [x, y] = viewer.local(e);
    const hit = viewer.pick(x, y, partMeshes());
    select(hit ? partOf(hit.name) : -1);
  };

  // ---- Move and turn
  const centre = (i) => {
    const b = viewer.box((n) => n === host.mesh(i));
    return b ? [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2) : null;
  };
  const offsetOf = (i) => viewer.meshes.get(host.mesh(i))?.offset || [0, 0, 0];

  // The matrix that shows a change at once (before the part is made again): world = M · shown + offset.
  function preview(i, change, c) {
    const away = offsetOf(i);
    if (change.by) return [1, 0, 0, change.by[0], 0, 1, 0, change.by[1], 0, 0, 1, change.by[2]];
    const R = turnMatrix(change.axis, change.angle);
    const d = [away[0] - c[0], away[1] - c[1], away[2] - c[2]];
    const t = [0, 1, 2].map((r) => R[r * 4] * d[0] + R[r * 4 + 1] * d[1] + R[r * 4 + 2] * d[2] + c[r] - away[r]);
    return [R[0], R[1], R[2], t[0], R[4], R[5], R[6], t[1], R[8], R[9], R[10], t[2]];
  }

  gizmo(viewer, {
    mode: () => ((tool === 'move' || tool === 'turn') && selected >= 0 && host.visible(selected) ? tool : null),
    at: () => (selected >= 0 ? dragCentre || centre(selected) : null),
    start() { dragCentre = centre(selected); },
    change(d) { viewer.place(host.mesh(selected), preview(selected, d, dragCentre)); },
    end(d) {
      const c = dragCentre, i = selected;
      dragCentre = null;
      const moved = d.by ? d.by.some((v) => v) : d.angle;
      if (!moved) { viewer.place(host.mesh(i), null); return; }
      const away = offsetOf(i);
      host.moved(i, d.by ? { by: d.by } : { axis: d.axis, angle: d.angle, about: [0, 1, 2].map((k) => c[k] - away[k]) }, preview(i, d, c));
    },
    cancel() { if (selected >= 0) viewer.place(host.mesh(selected), null); dragCentre = null; },
  });

  // ---- The brushes
  brush(viewer, {
    on: () => (tool === 'clay' || tool === 'carve') && host.kind() === 'build',
    size: () => opts.size,
    targets: () => (selected >= 0 && host.visible(selected) ? [host.mesh(selected)] : partMeshes()),
    plane: (name) => (opts.mirror ? host.mirrorX?.(partOf(name)) ?? null : null),
    stroke: (s) => {
      const i = partOf(s.name);
      if (i < 0) return;
      host.painted(i, { points: s.points, carve: (tool === 'carve') !== s.carve, r: opts.size, strength: opts.strength, mirror: opts.mirror });
    },
  });

  // ---- Measuring
  viewer.tools.push({
    down(e) {
      if (tool !== 'measure') return false;
      const [x, y] = viewer.local(e);
      const hit = viewer.pick(x, y);
      if (!hit) return false;
      if (measure.points.length >= 2) measure.points = [];
      measure.points.push(hit.point);
      viewer.draw();
      return true;
    },
    hover(e) {
      if (tool !== 'measure') return false;
      const [x, y] = viewer.local(e);
      measure.hover = viewer.pick(x, y)?.point || null;
      viewer.draw();
      return Boolean(measure.hover);
    },
    leave() { if (measure.hover) { measure.hover = null; viewer.draw(); } },
  });
  viewer.overlays.push((ctx) => {
    if (tool !== 'measure') return;
    const pts = [...measure.points];
    if (pts.length === 1 && measure.hover) pts.push(measure.hover);
    const dot = (p, color) => { const q = viewer.project(p); if (!q) return; ctx.fillStyle = color; ctx.beginPath(); ctx.arc(q[0], q[1], 4, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#0b0d10'; ctx.lineWidth = 1.5; ctx.stroke(); };
    if (measure.hover && measure.points.length !== 1) dot(measure.hover, 'rgba(255, 210, 90, 0.7)');
    if (pts.length === 2) {
      const a = viewer.project(pts[0]), b = viewer.project(pts[1]);
      if (a && b) {
        ctx.strokeStyle = '#ffd25a'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]);
        const d = pts[1].map((v, k) => v - pts[0][k]), len = Math.hypot(...d);
        const label = `${len.toFixed(2)} mm`, sub = `Δx ${d[0].toFixed(1)}  Δy ${d[1].toFixed(1)}  Δz ${d[2].toFixed(1)}`;
        ctx.font = '600 12px system-ui, sans-serif';
        const w = Math.max(ctx.measureText(label).width, ctx.measureText(sub).width * 0.92) + 16;
        const mx = (a[0] + b[0]) / 2 + 10, my = (a[1] + b[1]) / 2 - 20;
        ctx.fillStyle = 'rgba(12, 14, 18, 0.92)'; roundRect(ctx, mx, my, w, 36, 6); ctx.fill();
        ctx.fillStyle = '#ffe7a3'; ctx.textBaseline = 'top'; ctx.fillText(label, mx + 8, my + 4);
        ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = '#aab3c2'; ctx.fillText(sub, mx + 8, my + 20);
      }
    }
    for (const p of measure.points) dot(p, '#ffd25a');
  });

  // ---- Keys (not while typing)
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
    const k = e.key.toLowerCase();
    const t = Object.keys(TOOLS).find((name) => TOOLS[name].key === k);
    if (t) { e.preventDefault(); use(t); return; }
    if ((tool === 'clay' || tool === 'carve') && (e.key === '[' || e.key === ']')) {
      e.preventDefault();
      opts.size = Math.max(0.2, Math.min(15, Math.round(opts.size * (e.key === ']' ? 1.2 : 1 / 1.2) * 10) / 10));
      store.set('xefab.brush.size', opts.size);
      options();
      viewer.draw();
      return;
    }
    if (e.key === 'Escape') {
      if (measure.points.length) { measure.points = []; viewer.draw(); }
      else if (selected >= 0) select(-1);
    }
  });

  use(tool);

  return {
    use,
    // The page opened something else, or the parts changed.
    refresh() {
      if (selected >= host.count()) selected = -1;
      viewer.select(selected >= 0 ? [host.mesh(selected)] : []);
      use(tool);
      status();
    },
    select: (i) => select(i, true),
    selected: () => selected,
    reset() { selected = -1; measure.points = []; viewer.select([]); use(tool); status(); },
  };
}

export function typing(e) {
  const t = e.target;
  return t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) && !(t.type === 'checkbox' || t.type === 'radio' || t.type === 'range');
}

// A turn about x, y or z (degrees, right-handed) as a 3 × 4 matrix.
export function turnMatrix(axis, deg) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  if (axis === 'x') return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0];
  if (axis === 'y') return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0];
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0];
}
