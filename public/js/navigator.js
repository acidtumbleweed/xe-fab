// The view cube in the 3D view's top right corner: the camera's turn as a cube with labelled faces, an axis triad
// below it, and a home button. Click a face to look from that side (gliding there), drag on the cube to orbit.
// It draws on the viewer's 2D layer and takes the pointer first where it is.

const FACES = [
  { view: 'top', label: 'TOP', n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { view: 'bottom', label: 'BOTTOM', n: [0, 0, -1], u: [1, 0, 0], v: [0, -1, 0] },
  { view: 'front', label: 'FRONT', n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { view: 'back', label: 'BACK', n: [0, 1, 0], u: [-1, 0, 0], v: [0, 0, 1] },
  { view: 'right', label: 'RIGHT', n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] },
  { view: 'left', label: 'LEFT', n: [-1, 0, 0], u: [0, -1, 0], v: [0, 0, 1] },
];
const AXES = [['X', [1, 0, 0], '#e5534b'], ['Y', [0, 1, 0], '#57ab5a'], ['Z', [0, 0, 1], '#539bf5']];

export function navigator(viewer, { size = 92, margin = 12 } = {}) {
  let hover = null;   // a face, or 'home'
  let enabled = true;

  const frame = () => {
    const w = viewer.canvas.clientWidth;
    return { cx: w - margin - size / 2, cy: margin + size / 2, s: size * 0.3 };
  };
  // A direction → its place on the cube's screen square.
  const flat = (p, f) => {
    const { r, u } = viewer.basis();
    return [f.cx + (p[0] * r[0] + p[1] * r[1] + p[2] * r[2]) * f.s, f.cy - (p[0] * u[0] + p[1] * u[1] + p[2] * u[2]) * f.s];
  };
  const faceQuad = (face, f) => {
    const { n, u, v } = face;
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => flat([n[0] + u[0] * a + v[0] * b, n[1] + u[1] * a + v[1] * b, n[2] + u[2] * a + v[2] * b], f));
  };
  const facing = (face) => { const { f } = viewer.basis(); return -(face.n[0] * f[0] + face.n[1] * f[1] + face.n[2] * f[2]); };
  const home = (f) => ({ x: f.cx - size / 2 + 2, y: f.cy - size / 2 + 2, w: 18, h: 18 });

  function faceAt(x, y) {
    const f = frame();
    const h = home(f);
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return 'home';
    let best = null;
    for (const face of FACES) {
      const k = facing(face);
      if (k <= 0.02) continue;
      if (inside(faceQuad(face, f), x, y) && (!best || k > best.k)) best = { face, k };
    }
    return best ? best.face : null;
  }
  const near = (x, y) => { const f = frame(); return Math.hypot(x - f.cx, y - f.cy) < size * 0.62; };

  viewer.overlays.push((ctx) => {
    if (!enabled) return;
    const f = frame();
    // The faces, far ones first.
    const shown = FACES.map((face) => ({ face, k: facing(face) })).filter((x) => x.k > 0.02).sort((a, b) => a.k - b.k);
    ctx.font = '600 9.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const { face, k } of shown) {
      const q = faceQuad(face, f);
      ctx.beginPath();
      q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      const on = hover === face;
      ctx.fillStyle = on ? 'rgba(80, 140, 220, 0.92)' : `rgba(${40 + 30 * k}, ${45 + 32 * k}, ${54 + 36 * k}, 0.94)`;
      ctx.fill();
      ctx.strokeStyle = on ? '#9cc8ff' : 'rgba(150, 160, 175, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (k > 0.3) {
        const c = flat(face.n, f);
        ctx.fillStyle = `rgba(230, 236, 245, ${Math.min(1, (k - 0.3) * 1.8)})`;
        ctx.fillText(face.label, c[0], c[1]);
      }
    }
    // The axes, from the cube's corner nearest the ground's origin.
    const o = flat([-1.25, -1.25, -1.25], f);
    for (const [name, a, color] of AXES) {
      const e = flat([-1.25 + a[0] * 1.1, -1.25 + a[1] * 1.1, -1.25 + a[2] * 1.1], f);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(e[0], e[1]); ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = '700 9px system-ui, sans-serif';
      ctx.fillText(name, e[0] + (e[0] - o[0]) * 0.25, e[1] + (e[1] - o[1]) * 0.25);
    }
    // Home: the three-quarter view.
    const h = home(f);
    ctx.strokeStyle = hover === 'home' ? '#9cc8ff' : 'rgba(170, 180, 195, 0.8)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(h.x + 3, h.y + 9); ctx.lineTo(h.x + 9, h.y + 3.5); ctx.lineTo(h.x + 15, h.y + 9);
    ctx.moveTo(h.x + 5, h.y + 8); ctx.lineTo(h.x + 5, h.y + 15); ctx.lineTo(h.x + 13, h.y + 15); ctx.lineTo(h.x + 13, h.y + 8);
    ctx.stroke();
  });

  let drag = null;
  viewer.tools.unshift({
    down(e) {
      if (!enabled) return false;
      const [x, y] = viewer.local(e);
      if (!near(x, y)) return false;
      drag = { x: e.clientX, y: e.clientY, moved: false, face: faceAt(x, y) };
      return true;
    },
    move(e) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
      if (!drag.moved) return;
      drag.x = e.clientX; drag.y = e.clientY;
      const cam = viewer.camera;
      cam.yaw -= dx * 0.012;
      cam.pitch = Math.max(-1.5699, Math.min(1.5699, cam.pitch + dy * 0.012));
      viewer.draw();
      viewer.onCamera?.();
    },
    up() {
      if (drag && !drag.moved && drag.face) {
        if (drag.face === 'home') { viewer.look('iso', true); viewer.fit(true); }
        else viewer.look(drag.face.view, true);
      }
      drag = null;
    },
    hover(e) {
      if (!enabled) return false;
      const [x, y] = viewer.local(e);
      const next = near(x, y) ? faceAt(x, y) : null;
      if (next !== hover) { hover = next; viewer.draw(); viewer.canvas.style.cursor = next ? 'pointer' : ''; }
      return near(x, y);
    },
    leave() { if (hover) { hover = null; viewer.draw(); } },
  });

  return { enable(on) { enabled = on; viewer.draw(); } };
}

function inside(q, x, y) {
  let s = 0;
  for (let i = 0; i < q.length; i++) {
    const [ax, ay] = q[i], [bx, by] = q[(i + 1) % q.length];
    const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (c !== 0) { if (s === 0) s = Math.sign(c); else if (Math.sign(c) !== s) return false; }
  }
  return true;
}
