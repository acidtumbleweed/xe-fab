// Pictures of a project for the assistant: sections through a model drawn with millimetre rulers (filled where there
// is material), and sheets of several pictures with labels. 2D canvas only; the 3D views come from the viewer.

import { section } from './model-edits.js';

const BG = '#16181d', GRID = '#2a2f38', GRID_MAJOR = '#3b4250', TEXT = '#c9d0db', MUTED = '#8b92a0';

// Which way a section is seen, so it reads like the views: [across axis, up axis, seen from].
const SEEN = { x: [1, 2, 'seen from +x: y to the right, z up'], y: [0, 2, 'seen from -y (the front): x to the right, z up'], z: [0, 1, 'seen from above: x to the right, y up'] };

// One section as a canvas. parts: [{positions, color}] in the model's coordinates; bounds: {min, max} of them all.
export function sectionTile(parts, bounds, axis, at, w = 760, h = 560) {
  const [ka, kb, seen] = SEEN[axis];
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = BG;
  g.fillRect(0, 0, w, h);
  const L = 64, R = 18, T = 40, B = 46;
  const a0 = bounds.min[ka], a1 = bounds.max[ka], b0 = bounds.min[kb], b1 = bounds.max[kb];
  const pad = Math.max(a1 - a0, b1 - b0) * 0.06 + 1;
  const A0 = a0 - pad, A1 = a1 + pad, B0 = b0 - pad, B1 = b1 + pad;
  const s = Math.min((w - L - R) / (A1 - A0), (h - T - B) / (B1 - B0));
  const ox = L + ((w - L - R) - (A1 - A0) * s) / 2, oy = T + ((h - T - B) - (B1 - B0) * s) / 2;
  const X = (a) => ox + (a - A0) * s, Y = (b) => oy + (B1 - b) * s;

  // Grid and rulers: a labelled line every `step` mm, fainter ones between.
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((st) => st * s >= 48) || 1000;
  const minor = step / (step === 2 || step === 20 || step === 200 ? 4 : 5);
  g.lineWidth = 1;
  g.font = '13px sans-serif';
  for (const [lo, hi, vertical] of [[A0, A1, true], [B0, B1, false]]) {
    for (let v = Math.ceil(lo / minor) * minor; v <= hi + 1e-9; v += minor) {
      const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
      g.strokeStyle = major ? GRID_MAJOR : GRID;
      g.beginPath();
      if (vertical) { g.moveTo(X(v), Y(B1)); g.lineTo(X(v), Y(B0)); } else { g.moveTo(X(A0), Y(v)); g.lineTo(X(A1), Y(v)); }
      g.stroke();
      if (!major) continue;
      g.fillStyle = MUTED;
      const label = String(Math.round(v * 100) / 100);
      if (vertical) { g.textAlign = 'center'; g.fillText(label, X(v), h - B + 18); } else { g.textAlign = 'right'; g.fillText(label, L - 8, Y(v) + 4); }
    }
  }
  g.fillStyle = TEXT;
  g.textAlign = 'center';
  g.fillText('xyz'[ka] + ' (mm)', ox + ((A1 - A0) * s) / 2, h - 10);
  g.save();
  g.translate(16, oy + ((B1 - B0) * s) / 2);
  g.rotate(-Math.PI / 2);
  g.fillText('xyz'[kb] + ' (mm)', 0, 0);
  g.restore();
  g.textAlign = 'left';
  g.font = 'bold 15px sans-serif';
  g.fillText(`Section at ${axis} = ${Math.round(at * 100) / 100}`, 10, 22);
  g.font = '13px sans-serif';
  g.fillStyle = MUTED;
  g.fillText(seen + '. Filled = material.', 210, 22);

  // Material: each part's cut outlines chained into loops and filled even-odd, then outlined.
  let any = false;
  for (const part of parts) {
    const segs = section(part.positions, axis, at);
    if (!segs.length) continue;
    any = true;
    const loops = chain(segs);
    g.beginPath();
    for (const loop of loops) {
      g.moveTo(X(loop[0][0]), Y(loop[0][1]));
      for (let i = 1; i < loop.length; i++) g.lineTo(X(loop[i][0]), Y(loop[i][1]));
      g.closePath();
    }
    g.fillStyle = part.color + 'b0';
    g.fill('evenodd');
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.5;
    g.stroke();
  }
  if (!any) {
    g.fillStyle = MUTED;
    g.textAlign = 'center';
    g.font = '15px sans-serif';
    g.fillText('Nothing here: this plane misses the model.', w / 2, h / 2);
  }
  return c;
}

// Segments [a0, b0, a1, b1] → closed loops of points, joining ends that meet (to 0.1 µm).
function chain(segs) {
  const key = (a, b) => Math.round(a * 1e4) + ',' + Math.round(b * 1e4);
  const at = new Map();
  segs.forEach((s, i) => {
    for (const k of [key(s[0], s[1]), key(s[2], s[3])]) {
      if (!at.has(k)) at.set(k, []);
      at.get(k).push(i);
    }
  });
  const used = new Uint8Array(segs.length);
  const loops = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const loop = [[segs[i][0], segs[i][1]], [segs[i][2], segs[i][3]]];
    for (let guard = 0; guard < segs.length; guard++) {
      const [ea, eb] = loop[loop.length - 1];
      const next = (at.get(key(ea, eb)) || []).find((j) => !used[j]);
      if (next === undefined) break;
      used[next] = 1;
      const s = segs[next];
      loop.push(key(s[0], s[1]) === key(ea, eb) ? [s[2], s[3]] : [s[0], s[1]]);
    }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

export function loadImage(src) {
  return new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error('A picture could not be drawn.')); i.src = src; });
}

// Pictures (images or canvases) in a grid, each with a label in its corner → a JPEG data: URL at most 1568 wide.
export function sheet(tiles, cols, title = '') {
  const tw = Math.floor(1568 / cols);
  const th = Math.round(tw * Math.max(...tiles.map((t) => t.image.height / t.image.width)));
  const rows = Math.ceil(tiles.length / cols), head = title ? 30 : 0;
  const c = document.createElement('canvas');
  c.width = tw * cols; c.height = th * rows + head;
  const g = c.getContext('2d');
  g.fillStyle = BG;
  g.fillRect(0, 0, c.width, c.height);
  if (title) { g.fillStyle = TEXT; g.font = 'bold 16px sans-serif'; g.fillText(title, 10, 21); }
  tiles.forEach((t, k) => {
    const x = (k % cols) * tw, y = head + Math.floor(k / cols) * th;
    const sc = Math.min(tw / t.image.width, th / t.image.height);
    g.drawImage(t.image, x + (tw - t.image.width * sc) / 2, y + (th - t.image.height * sc) / 2, t.image.width * sc, t.image.height * sc);
    if (t.label) {
      g.font = '14px sans-serif';
      const wl = g.measureText(t.label).width + 12;
      g.fillStyle = 'rgba(22, 24, 29, 0.85)';
      g.fillRect(x + 4, y + 4, wl, 22);
      g.fillStyle = TEXT;
      g.fillText(t.label, x + 10, y + 20);
    }
    g.strokeStyle = GRID;
    g.strokeRect(x + 0.5, y + 0.5, tw - 1, th - 1);
  });
  return c.toDataURL('image/jpeg', 0.85);
}
