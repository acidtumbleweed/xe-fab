// The sculpting brush, for parts made from shapes: a ring on the surface under the pointer, and strokes painted on a
// part. A stroke is the points where the pointer's ray met the part (in the part's own frame, with the surface's
// normal there), a point every third of the brush's size; on release it goes to `stroke` and the page turns it into a
// shape of the recipe (a chain of balls added or cut, blended in), so it prints, undoes and saves like any other.
// Pressing where there's no part orbits as usual.
//
// brush(viewer, {on: () => bool, size: () => mm (radius), targets: () => [mesh names], stroke({name, points:
// [{local, normal, point}], carve}), plane: (name) => the view's x of the part's mirror plane, or null when not
// mirroring}) → {redraw(), clear()}

export function brush(viewer, { on, size, targets, stroke, plane }) {
  let under = null;   // the pick under the pointer (for the ring)
  let painting = null;

  const pick = (e, only) => {
    const [x, y] = viewer.local(e);
    return viewer.pick(x, y, only || targets());
  };

  viewer.overlays.push((ctx) => {
    if (!on()) return;
    const r = size();
    const ring = (p, n, alpha) => {
      const a = perpendicular(n), b = cross(n, a), pts = [];
      for (let i = 0; i <= 48; i++) {
        const t = (i / 48) * Math.PI * 2;
        const q = viewer.project(p.map((v, k) => v + (a[k] * Math.cos(t) + b[k] * Math.sin(t)) * r));
        if (q) pts.push(q);
      }
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      const c = viewer.project(p);
      if (c) { ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`; ctx.beginPath(); ctx.arc(c[0], c[1], 1.8, 0, Math.PI * 2); ctx.fill(); }
    };
    if (painting && painting.points.length) {
      // The stroke so far, as wide as the brush.
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = painting.carve ? 'rgba(255, 120, 90, 0.35)' : 'rgba(110, 175, 255, 0.35)';
      const px = plane(painting.name);
      for (const side of px !== null ? [1, -1] : [1]) {
        const pts = painting.points.map((p) => viewer.project(side === 1 ? p.point : mirrorPoint(p.point, px)));
        ctx.beginPath();
        let w = 0;
        pts.forEach((q, i) => { if (!q) return; if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
        w = (2 * r) / viewer.scaleAt(painting.points[0].point);
        ctx.lineWidth = Math.max(2, w);
        ctx.stroke();
      }
    }
    if (under) {
      ring(under.point, under.normal, 0.9);
      const px = plane(under.name);
      if (px !== null) ring(mirrorPoint(under.point, px), [-under.normal[0], under.normal[1], under.normal[2]], 0.45);
    }
  });

  const mirrorPoint = (p, x) => [2 * x - p[0], p[1], p[2]];

  viewer.tools.push({
    down(e) {
      if (!on()) return false;
      const hit = pick(e);
      if (!hit) return false;
      painting = { name: hit.name, points: [hit], carve: e.ctrlKey || e.metaKey };
      under = hit;
      viewer.draw();
      return true;
    },
    move(e) {
      if (!painting) return;
      const hit = pick(e, [painting.name]);
      under = hit;
      if (hit) {
        const last = painting.points[painting.points.length - 1];
        if (dist(hit.point, last.point) >= size() / 3 && painting.points.length < 256) painting.points.push(hit);
      }
      viewer.draw();
    },
    up() {
      if (!painting) return;
      const s = painting;
      painting = null;
      viewer.draw();
      stroke({ name: s.name, points: s.points, carve: s.carve });
    },
    hover(e) {
      if (!on()) { if (under) { under = null; viewer.draw(); } return false; }
      under = pick(e);
      viewer.draw();
      return Boolean(under);
    },
    leave() { if (under) { under = null; viewer.draw(); } },
  });

  return { redraw: () => viewer.draw(), clear: () => { under = null; viewer.draw(); } };
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function perpendicular(n) {
  const a = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const c = cross(n, a), l = Math.hypot(...c) || 1;
  return [c[0] / l, c[1] / l, c[2] / l];
}
