// The transform gizmo, drawn on the viewer's 2D layer at a point in the view: arrows (and plane squares, and a centre
// square that moves in the view's plane) for moving, rings for turning about x, y or z. Dragging one reports how far
// from where the drag began: {by: [x, y, z]} in mm, or {axis, angle} in degrees; values snap to 0.1 mm and 1°, or with
// Ctrl held to 1 mm and 15°. Esc during a drag puts it back.
//
// gizmo(viewer, {mode: () => 'move' | 'turn' | null, at: () => [x, y, z] | null, start(), change(delta), end(delta),
// cancel()}) → {redraw()}

const COLORS = ['#e5534b', '#57ab5a', '#539bf5'];
const HOT = '#ffd25a';
const AXIS = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const NAMES = ['x', 'y', 'z'];
const LENGTH = 86;   // px, arrows
const RING = 70;     // px, rings

export function gizmo(viewer, { mode, at, start, change, end, cancel }) {
  let hot = null;     // {kind: 'axis' | 'plane' | 'view' | 'ring', k}
  let drag = null;

  // The handles on screen: arrows' ends, planes' squares, rings' points.
  function layout() {
    const m = mode(), c = at();
    if (!m || !c) return null;
    const p0 = viewer.project(c);
    if (!p0) return null;
    const mm = viewer.scaleAt(c);
    const out = { m, c, p0, mm, axes: [], planes: [], rings: [] };
    if (m === 'move') {
      for (let k = 0; k < 3; k++) {
        const e = viewer.project(c.map((v, i) => v + AXIS[k][i] * LENGTH * mm));
        if (e) out.axes.push({ k, e });
      }
      for (const [k, a, b] of [[2, 0, 1], [0, 1, 2], [1, 0, 2]]) {
        const s = 0.28 * LENGTH * mm, t = 0.5 * LENGTH * mm;
        const q = [[s, s], [t, s], [t, t], [s, t]].map(([u, v]) => viewer.project(c.map((val, i) => val + AXIS[a][i] * u + AXIS[b][i] * v)));
        if (q.every(Boolean)) out.planes.push({ k, q });
      }
    } else {
      const { f } = viewer.basis();
      for (let k = 0; k < 3; k++) {
        const a = AXIS[(k + 1) % 3], b = AXIS[(k + 2) % 3], pts = [];
        for (let i = 0; i <= 64; i++) {
          const t = (i / 64) * Math.PI * 2, w = c.map((v, j) => v + (a[j] * Math.cos(t) + b[j] * Math.sin(t)) * RING * mm);
          const p = viewer.project(w);
          // The near half solid, the far half faint.
          const front = ((w[0] - c[0]) * f[0] + (w[1] - c[1]) * f[1] + (w[2] - c[2]) * f[2]) < 0.0001 * mm;
          if (p) pts.push([p[0], p[1], front]);
        }
        out.rings.push({ k, pts });
      }
    }
    return out;
  }

  viewer.overlays.push((ctx) => {
    const L = layout();
    if (!L) return;
    const isHot = (kind, k) => (drag ? drag.hot : hot)?.kind === kind && (drag ? drag.hot : hot)?.k === k;
    ctx.lineCap = 'round';
    if (L.m === 'move') {
      for (const { k, q } of L.planes) {
        ctx.beginPath();
        q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = isHot('plane', k) ? 'rgba(255, 210, 90, 0.45)' : hexA(COLORS[k], 0.22);
        ctx.fill();
        ctx.strokeStyle = isHot('plane', k) ? HOT : hexA(COLORS[k], 0.8);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      for (const { k, e } of L.axes) {
        const color = isHot('axis', k) ? HOT : COLORS[k];
        const dx = e[0] - L.p0[0], dy = e[1] - L.p0[1], len = Math.hypot(dx, dy);
        if (len < 8) continue; // pointing at the eye: not draggable
        ctx.strokeStyle = color;
        ctx.lineWidth = isHot('axis', k) ? 3.5 : 2.5;
        ctx.beginPath(); ctx.moveTo(L.p0[0] + dx * 0.12, L.p0[1] + dy * 0.12); ctx.lineTo(e[0], e[1]); ctx.stroke();
        const ux = dx / len, uy = dy / len;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(e[0] + ux * 12, e[1] + uy * 12);
        ctx.lineTo(e[0] - uy * 5.5, e[1] + ux * 5.5);
        ctx.lineTo(e[0] + uy * 5.5, e[1] - ux * 5.5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = isHot('view', 0) ? HOT : 'rgba(230, 235, 245, 0.9)';
      ctx.fillRect(L.p0[0] - 5, L.p0[1] - 5, 10, 10);
    } else {
      for (const { k, pts } of L.rings) {
        const hotRing = isHot('ring', k);
        for (const front of [false, true]) {
          ctx.strokeStyle = hotRing ? HOT : hexA(COLORS[k], front ? 1 : 0.28);
          ctx.lineWidth = hotRing ? 3.5 : front ? 2.5 : 1.5;
          ctx.beginPath();
          let pen = false;
          for (const [x, y, f] of pts) {
            if (f === front) { if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; } } else pen = false;
          }
          ctx.stroke();
        }
      }
      ctx.strokeStyle = 'rgba(230, 235, 245, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(L.p0[0], L.p0[1], RING + 12, 0, Math.PI * 2); ctx.stroke();
    }
    if (drag && drag.label) {
      ctx.font = '600 12px system-ui, sans-serif';
      const w = ctx.measureText(drag.label).width + 14;
      const x = drag.mx + 16, y = drag.my + 18;
      ctx.fillStyle = 'rgba(12, 14, 18, 0.9)';
      roundRect(ctx, x, y, w, 22, 5);
      ctx.fill();
      ctx.fillStyle = '#e6edf7';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(drag.label, x + 7, y + 11);
    }
  });

  function hitTest(x, y) {
    const L = layout();
    if (!L) return null;
    if (L.m === 'move') {
      if (Math.abs(x - L.p0[0]) <= 7 && Math.abs(y - L.p0[1]) <= 7) return { kind: 'view', k: 0 };
      let best = null;
      for (const { k, e } of L.axes) {
        if (Math.hypot(e[0] - L.p0[0], e[1] - L.p0[1]) < 8) continue;
        const d = segDist(x, y, L.p0[0], L.p0[1], e[0] + (e[0] - L.p0[0]) * 0.14, e[1] + (e[1] - L.p0[1]) * 0.14);
        if (d < 8 && (!best || d < best.d)) best = { kind: 'axis', k, d };
      }
      if (best) return best;
      for (const { k, q } of L.planes) if (inPoly(q, x, y)) return { kind: 'plane', k };
      return null;
    }
    let best = null;
    for (const { k, pts } of L.rings) for (let i = 1; i < pts.length; i++) {
      const d = segDist(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) - (pts[i][2] ? 1.5 : 0);
      if (d < 8 && (!best || d < best.d)) best = { kind: 'ring', k, d };
    }
    return best;
  }

  // Where the pointer's ray meets the drag's line or plane, in the view's world.
  function grab(e, h, c) {
    const [x, y] = viewer.local(e), ray = viewer.ray(x, y);
    if (h.kind === 'axis') return closestOnLine(ray, c, AXIS[h.k]);
    const n = h.kind === 'view' ? viewer.basis().f : AXIS[h.k];
    return onPlane(ray, c, n);
  }

  viewer.tools.push({
    down(e) {
      const [x, y] = viewer.local(e);
      const h = hitTest(x, y);
      if (!h) return false;
      const c = at();
      const p = grab(e, h, c);
      if (!p) return false;
      drag = { hot: h, c: [...c], p, mx: x, my: y, delta: null, label: '' };
      start?.();
      const esc = (k) => { if (k.key === 'Escape' && drag) { drag = null; cancel?.(); viewer.draw(); } };
      drag.esc = esc;
      addEventListener('keydown', esc);
      return true;
    },
    move(e) {
      if (!drag) return;
      const [x, y] = viewer.local(e);
      drag.mx = x; drag.my = y;
      const p = grab(e, drag.hot, drag.c);
      if (!p) return;
      const fine = !(e.ctrlKey || e.metaKey);
      if (drag.hot.kind === 'ring') {
        const n = AXIS[drag.hot.k], a = sub(drag.p, drag.c), b = sub(p, drag.c);
        let angle = (Math.atan2(dot(cross(a, b), n), dot(a, b)) * 180) / Math.PI;
        angle = fine ? Math.round(angle) : Math.round(angle / 15) * 15;
        drag.delta = { axis: NAMES[drag.hot.k], angle };
        drag.label = `${NAMES[drag.hot.k].toUpperCase()} ${angle > 0 ? '+' : ''}${angle}°`;
      } else {
        const step = fine ? 0.1 : 1;
        const by = sub(p, drag.p).map((v) => Math.round(v / step) * step);
        if (drag.hot.kind === 'axis') for (let k = 0; k < 3; k++) if (k !== drag.hot.k) by[k] = 0;
        if (drag.hot.kind === 'plane') by[drag.hot.k] = 0;
        drag.delta = { by: by.map((v) => Math.round(v * 1000) / 1000) };
        const parts = NAMES.map((n, k) => (Math.abs(by[k]) > 1e-9 || drag.hot.kind === 'axis' && k === drag.hot.k ? `${n.toUpperCase()} ${by[k] >= 0 ? '+' : ''}${by[k].toFixed(fine ? 1 : 0)}` : null)).filter(Boolean);
        drag.label = (parts.join('  ') || '0') + ' mm';
      }
      change?.(drag.delta);
      viewer.draw();
    },
    up() {
      if (!drag) return;
      removeEventListener('keydown', drag.esc);
      const d = drag.delta;
      drag = null;
      if (d) end?.(d); else cancel?.();
      viewer.draw();
    },
    hover(e) {
      const [x, y] = viewer.local(e);
      const h = hitTest(x, y);
      const same = h && hot && h.kind === hot.kind && h.k === hot.k;
      if (!same && (h || hot)) { hot = h; viewer.draw(); }
      viewer.canvas.classList.toggle('on-handle', Boolean(h));
      return Boolean(h);
    },
    leave() { if (hot) { hot = null; viewer.draw(); } },
  });

  return { redraw: () => viewer.draw(), dragging: () => Boolean(drag) };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function closestOnLine(ray, c, d) {
  // The point on the line c + s·d nearest the ray.
  const w = sub(ray.origin, c), a = dot(d, d), b = dot(d, ray.dir), cc = dot(ray.dir, ray.dir), dd = dot(d, w), e = dot(ray.dir, w);
  const den = a * cc - b * b;
  if (Math.abs(den) < 1e-9) return null;
  const s = (dd * cc - b * e) / den;
  return [c[0] + d[0] * s, c[1] + d[1] * s, c[2] + d[2] * s];
}

function onPlane(ray, c, n) {
  const den = dot(ray.dir, n);
  if (Math.abs(den) < 1e-6) return null;
  const t = dot(sub(c, ray.origin), n) / den;
  return [0, 1, 2].map((k) => ray.origin[k] + ray.dir[k] * t);
}

function segDist(x, y, ax, ay, bx, by) {
  const ux = bx - ax, uy = by - ay, l = ux * ux + uy * uy;
  const t = l ? Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / l)) : 0;
  return Math.hypot(x - ax - ux * t, y - ay - uy * t);
}

function inPoly(q, x, y) {
  let c = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    if ((q[i][1] > y) !== (q[j][1] > y) && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) c = !c;
  }
  return c;
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
