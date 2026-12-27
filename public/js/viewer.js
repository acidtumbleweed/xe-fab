// The 3D view: WebGL 1, Z up (as printers and CAD use), millimetres. Meshes are triangle soups with a colour, an opacity
// and a place (an offset and a matrix); a grid with its axes lies on z = 0. Display: shaded, shaded with the mesh's
// edges (wire), or see-through (x-ray); perspective or orthographic. Drag = orbit, right/middle drag or Shift+drag =
// pan, wheel = zoom toward the pointer, double-click = fit. A 2D layer over the view (`overlay`) is drawn after every
// frame by whatever registered for it (gizmos, the view cube, the brush's ring), and tools can take the pointer first
// (`tools`: each {down(e) → true to take the drag, move(e), up(e), hover(e)}). Picking casts a ray against the meshes on
// the page (they're kept). Draws only when something changed.

const VERTEX = `
attribute vec3 position;
attribute vec3 normal;
attribute vec3 bary;
uniform mat4 view, projection, model;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec3 vBary;
void main() {
  vec4 w = model * vec4(position, 1.0);
  vNormal = mat3(model[0].xyz, model[1].xyz, model[2].xyz) * normal;
  vWorld = w.xyz;
  vBary = bary;
  gl_Position = projection * view * w;
}`;

const FRAGMENT = (derivatives) => `
${derivatives ? '#extension GL_OES_standard_derivatives : enable' : ''}
precision mediump float;
uniform vec4 color;
uniform vec3 eye;
uniform vec3 forward;
uniform float lit, wire, sel, hover, ortho;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec3 vBary;
void main() {
  vec3 n = normalize(vNormal);
  vec3 toEye = ortho > 0.5 ? -forward : normalize(eye - vWorld);
  if (dot(n, toEye) < 0.0) n = -n;
  vec3 key = normalize(vec3(0.45, -0.6, 0.85));
  vec3 fill = normalize(vec3(-0.7, 0.35, 0.25));
  float hemi = 0.5 + 0.5 * n.z;
  vec3 ambient = mix(vec3(0.16, 0.15, 0.14), vec3(0.30, 0.32, 0.36), hemi);
  float d = max(dot(n, key), 0.0) * 0.72 + max(dot(n, fill), 0.0) * 0.2;
  vec3 h = normalize(key + toEye);
  float spec = pow(max(dot(n, h), 0.0), 48.0) * 0.22;
  float ndv = max(dot(n, toEye), 0.0);
  float rim = pow(1.0 - ndv, 3.0);
  vec3 c = color.rgb * (ambient + d) + spec + rim * 0.12;
  c = mix(color.rgb, c, lit);
  vec3 accent = vec3(0.43, 0.69, 1.0);
  c += accent * (rim * 0.85 + 0.06) * sel + vec3(0.06) * hover;
  ${derivatives ? `
  if (wire > 0.0) {
    vec3 fw = fwidth(vBary);
    vec3 a = smoothstep(vec3(0.0), fw * 1.1, vBary);
    float edge = 1.0 - min(min(a.x, a.y), a.z);
    c = mix(c, mix(vec3(0.05, 0.06, 0.08), accent, sel), edge * wire);
  }` : ''}
  gl_FragColor = vec4(c, color.a);
}`;

// A screen-filling gradient behind everything.
const BACK_VERTEX = `attribute vec2 p; varying vec2 v; void main() { v = p; gl_Position = vec4(p, 0.999, 1.0); }`;
const BACK_FRAGMENT = `precision mediump float; varying vec2 v; uniform vec3 top, bottom;
void main() { float t = clamp(v.y * 0.5 + 0.5, 0.0, 1.0); float r = length(v * vec2(0.7, 1.0)); gl_FragColor = vec4(mix(bottom, top, t) * (1.04 - 0.1 * r), 1.0); }`;

const VIEWS = { iso: [-0.6, 0.55], top: [0, Math.PI / 2], front: [0, 0], right: [Math.PI / 2, 0], back: [Math.PI, 0], left: [-Math.PI / 2, 0], bottom: [0, -Math.PI / 2] };

export class Viewer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This computer could not start WebGL, so nothing can be drawn.');
    this.gl = gl;
    this.derivatives = !!gl.getExtension('OES_standard_derivatives');
    this.program = program(gl, VERTEX, FRAGMENT(this.derivatives));
    this.loc = Object.fromEntries(['position', 'normal', 'bary'].map((a) => [a, gl.getAttribLocation(this.program, a)]));
    for (const u of ['view', 'projection', 'model', 'color', 'eye', 'forward', 'lit', 'wire', 'sel', 'hover', 'ortho']) this.loc[u] = gl.getUniformLocation(this.program, u);
    this.back = program(gl, BACK_VERTEX, BACK_FRAGMENT);
    this.backBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.backBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.meshes = new Map();
    this.camera = { yaw: -0.6, pitch: 0.55, distance: 200, target: [0, 0, 10] };
    this.mode = 'shaded';    // shaded | wire | xray
    this.ortho = false;
    this.showGrid = true;
    this.grid = null;
    this.gridSize = 0;
    this.baryBuf = null;
    this.baryCount = 0;
    this.queued = false;
    this.overlays = [];      // (ctx, viewer) → draws on the 2D layer
    this.tools = [];         // take the pointer before orbiting, in order
    this.onClick = null;     // (e) → a click that wasn't a drag
    this.onCamera = null;    // after the camera moves
    this.anim = null;
    this.layer = document.createElement('canvas');
    this.layer.className = 'view-overlay';
    canvas.after(this.layer);
    this.ctx = this.layer.getContext('2d');
    this.listen();
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  // name → {positions, normals?, color: [r, g, b, a]}. Normals are made per face when not given.
  set(name, positions, color, offset = [0, 0, 0], given = null) {
    const gl = this.gl;
    const old = this.meshes.get(name);
    if (old) { gl.deleteBuffer(old.pos); gl.deleteBuffer(old.nrm); }
    if (!positions || !positions.length) { this.meshes.delete(name); this.draw(); return; }
    const normals = given && given.length === positions.length ? given : faceNormals(positions);
    const pos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pos);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    const nrm = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nrm);
    gl.bufferData(gl.ARRAY_BUFFER, normals, gl.STATIC_DRAW);
    this.meshes.set(name, {
      pos, nrm, positions, count: positions.length / 3, color, offset, matrix: null,
      visible: old ? old.visible : true, selected: old ? old.selected : false, hover: old ? old.hover : false, pickable: old ? old.pickable : true, bounds: bounds(positions),
    });
    this.ensureBary(positions.length / 3);
    this.draw();
  }

  show(name, on) { const m = this.meshes.get(name); if (m) { m.visible = on; this.draw(); } }
  color(name, color) { const m = this.meshes.get(name); if (m) { m.color = color; this.draw(); } }
  move(name, offset) { const m = this.meshes.get(name); if (m) { m.offset = offset; this.draw(); } }
  // A 3 × 4 matrix (rotation and move, row by row) applied before the offset; null for none.
  place(name, matrix) { const m = this.meshes.get(name); if (m) { m.matrix = matrix; this.draw(); } }
  select(names) { for (const [k, m] of this.meshes) m.selected = names.includes(k); this.draw(); }
  hovered(name) { for (const [k, m] of this.meshes) m.hover = k === name; this.draw(); }
  pickable(name, on) { const m = this.meshes.get(name); if (m) m.pickable = on; }
  has(name) { return this.meshes.has(name); }

  clear() {
    for (const name of [...this.meshes.keys()]) this.set(name, null);
  }

  setMode(mode) { this.mode = mode; this.draw(); }
  setOrtho(on) { this.ortho = on; this.draw(); }
  setGridShown(on) { this.showGrid = on; this.draw(); }

  // The visible meshes' box in the view (with their places).
  box(filter = null) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const [name, m] of this.meshes) {
      if (!m.visible || (filter && !filter(name))) continue;
      for (let i = 0; i < 8; i++) {
        const p = this.toWorld(m, [i & 1 ? m.bounds.max[0] : m.bounds.min[0], i & 2 ? m.bounds.max[1] : m.bounds.min[1], i & 4 ? m.bounds.max[2] : m.bounds.min[2]]);
        for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); }
      }
    }
    return Number.isFinite(min[0]) ? { min, max } : null;
  }

  // Frames the visible meshes (or those `filter` keeps). animate: glide there.
  fit(animate = false, filter = null) {
    const b = this.box(filter);
    if (!b) return;
    const target = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2);
    const r = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2;
    const distance = Math.max(20, (r / Math.tan(this.fov() / 2)) * 1.15);
    const all = filter ? this.box() : b;
    this.setGrid(Math.max(all.max[0] - all.min[0], all.max[1] - all.min[1], Math.abs(all.min[0]) * 2, Math.abs(all.max[0]) * 2, Math.abs(all.min[1]) * 2, Math.abs(all.max[1]) * 2));
    this.goTo({ target, distance }, animate);
  }

  // Field of view; narrow (nearly orthographic) for the pictures the assistant measures from.
  fov() { return ((this.fovDegrees || 40) * Math.PI) / 180; }

  // A grid on z = 0: 1 mm, 10 mm and 50 mm lines as the view comes closer, and the x (red) and y (green) axes.
  setGrid(size) {
    const half = Math.max(50, Math.ceil(size / 20) * 10 + 20);
    if (half === this.gridSize) return;
    this.gridSize = half;
    const gl = this.gl, sets = {};
    for (const [key, step] of [['fine', 1], ['minor', 10], ['major', 50]]) {
      const lines = [];
      for (let v = -half; v <= half + 1e-6; v += step) {
        if (key === 'fine' && v % 10 === 0) continue;
        if (key === 'minor' && v % 50 === 0) continue;
        if (v === 0) continue;
        lines.push(-half, v, 0, half, v, 0, v, -half, 0, v, half, 0);
      }
      sets[key] = lines;
    }
    sets.x = [-half, 0, 0, half, 0, 0];
    sets.y = [0, -half, 0, 0, half, 0];
    if (this.grid) for (const g of Object.values(this.grid)) gl.deleteBuffer(g.buf);
    this.grid = {};
    for (const [key, lines] of Object.entries(sets)) {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lines), gl.STATIC_DRAW);
      this.grid[key] = { buf, count: lines.length / 3 };
    }
  }

  // Barycentric corners (1,0,0), (0,1,0), (0,0,1) for every triangle: the wire display's edges.
  ensureBary(count) {
    if (count <= this.baryCount) return;
    const n = Math.ceil(count / 3) * 3, b = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) b[i * 3 + (i % 3)] = 1;
    const gl = this.gl;
    if (this.baryBuf) gl.deleteBuffer(this.baryBuf);
    this.baryBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.baryBuf);
    gl.bufferData(gl.ARRAY_BUFFER, b, gl.STATIC_DRAW);
    this.baryCount = n;
  }

  // A PNG of what's on screen (a data URL), without the 2D layer: always shaded, in perspective, with the grid, and
  // nothing selected (the assistant's pictures look the same whatever the view is set to).
  snapshot() {
    const keep = { mode: this.mode, ortho: this.ortho, showGrid: this.showGrid }, marks = [];
    for (const m of this.meshes.values()) { marks.push([m, m.selected, m.hover]); m.selected = false; m.hover = false; }
    Object.assign(this, { mode: 'shaded', ortho: false, showGrid: true });
    this.render();
    const url = this.canvas.toDataURL('image/png');
    Object.assign(this, keep);
    for (const [m, sel, hov] of marks) { m.selected = sel; m.hover = hov; }
    this.draw();
    return url;
  }

  draw() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; this.step(); this.render(); this.drawLayer(); });
  }

  // A camera glide in progress: one step per frame.
  step() {
    const a = this.anim;
    if (!a) return;
    const t = Math.min(1, (performance.now() - a.start) / a.time), e = 1 - Math.pow(1 - t, 3);
    const c = this.camera;
    c.yaw = a.from.yaw + (a.to.yaw - a.from.yaw) * e;
    c.pitch = a.from.pitch + (a.to.pitch - a.from.pitch) * e;
    c.distance = a.from.distance + (a.to.distance - a.from.distance) * e;
    c.target = a.from.target.map((v, k) => v + (a.to.target[k] - v) * e);
    if (t < 1) this.draw(); else this.anim = null;
    this.onCamera?.();
  }

  goTo(to, animate) {
    const c = this.camera, full = { yaw: to.yaw ?? c.yaw, pitch: to.pitch ?? c.pitch, distance: to.distance ?? c.distance, target: to.target ?? c.target };
    if (!animate) { this.anim = null; Object.assign(c, { ...full, target: [...full.target] }); this.draw(); this.onCamera?.(); return; }
    // The short way round.
    let dy = (full.yaw - c.yaw) % (Math.PI * 2);
    if (dy > Math.PI) dy -= Math.PI * 2;
    if (dy < -Math.PI) dy += Math.PI * 2;
    full.yaw = c.yaw + dy;
    this.anim = { start: performance.now(), time: 280, from: { ...c, target: [...c.target] }, to: full };
    this.draw();
  }

  matrices(w, h) {
    const { eye, view } = this.viewMatrix();
    const near = Math.max(0.5, this.camera.distance / 500), far = this.camera.distance * 20;
    const projection = this.ortho
      ? orthographic(this.camera.distance * Math.tan(this.fov() / 2), w / h, -far, far)
      : perspective(this.fov(), w / h, near, far);
    return { eye, view, projection };
  }

  render() {
    const gl = this.gl, c = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.08, 0.085, 0.1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // The gradient behind.
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.back);
    gl.uniform3fv(gl.getUniformLocation(this.back, 'top'), [0.155, 0.165, 0.19]);
    gl.uniform3fv(gl.getUniformLocation(this.back, 'bottom'), [0.06, 0.065, 0.075]);
    const pl = gl.getAttribLocation(this.back, 'p');
    gl.bindBuffer(gl.ARRAY_BUFFER, this.backBuf);
    gl.enableVertexAttribArray(pl);
    gl.vertexAttribPointer(pl, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(pl);

    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.program);
    const { eye, view, projection } = this.matrices(w, h);
    const fwd = norm(this.camera.target.map((v, k) => v - eye[k]));
    gl.uniformMatrix4fv(this.loc.projection, false, projection);
    gl.uniformMatrix4fv(this.loc.view, false, view);
    gl.uniform3fv(this.loc.eye, eye);
    gl.uniform3fv(this.loc.forward, fwd);
    gl.uniform1f(this.loc.ortho, this.ortho ? 1 : 0);
    gl.uniform1f(this.loc.wire, 0);
    gl.uniform1f(this.loc.sel, 0);
    gl.uniform1f(this.loc.hover, 0);
    gl.uniformMatrix4fv(this.loc.model, false, IDENTITY);
    gl.disableVertexAttribArray(this.loc.bary);
    gl.vertexAttrib3f(this.loc.bary, 1, 1, 1);

    if (this.grid && this.showGrid) {
      gl.uniform1f(this.loc.lit, 0);
      gl.disableVertexAttribArray(this.loc.normal);
      gl.vertexAttrib3f(this.loc.normal, 0, 0, 1);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      // Finer lines only once they're far enough apart on screen.
      const mmPerPixel = (this.camera.distance * Math.tan(this.fov() / 2) * 2) / Math.max(1, c.clientHeight);
      const sets = [['fine', [0.5, 0.55, 0.62, Math.max(0, Math.min(0.12, (0.25 - mmPerPixel) * 0.6))]], ['minor', [0.5, 0.55, 0.62, 0.22]], ['major', [0.6, 0.65, 0.72, 0.34]], ['x', [0.86, 0.33, 0.33, 0.8]], ['y', [0.4, 0.75, 0.38, 0.8]]];
      for (const [key, color] of sets) {
        if (color[3] <= 0) continue;
        const g = this.grid[key];
        gl.uniform4fv(this.loc.color, color);
        gl.bindBuffer(gl.ARRAY_BUFFER, g.buf);
        gl.enableVertexAttribArray(this.loc.position);
        gl.vertexAttribPointer(this.loc.position, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.LINES, 0, g.count);
      }
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }

    gl.uniform1f(this.loc.lit, 1);
    const xray = this.mode === 'xray';
    const solid = [], clear = [];
    for (const m of this.meshes.values()) if (m.visible) (m.color[3] < 1 || xray ? clear : solid).push(m);
    for (const m of [...solid, ...clear]) {
      const transparent = m.color[3] < 1 || xray;
      if (transparent) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
      gl.uniformMatrix4fv(this.loc.model, false, this.modelMatrix(m));
      gl.uniform4fv(this.loc.color, xray ? [...m.color.slice(0, 3), Math.min(m.color[3], m.selected ? 0.55 : 0.28)] : m.color);
      gl.uniform1f(this.loc.wire, this.derivatives && (this.mode === 'wire' || (m.selected && this.mode !== 'xray' && this.selectionWire)) ? (this.mode === 'wire' ? 0.75 : 0.35) : 0);
      gl.uniform1f(this.loc.sel, m.selected ? 1 : 0);
      gl.uniform1f(this.loc.hover, m.hover && !m.selected ? 1 : 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.pos);
      gl.enableVertexAttribArray(this.loc.position);
      gl.vertexAttribPointer(this.loc.position, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.nrm);
      gl.enableVertexAttribArray(this.loc.normal);
      gl.vertexAttribPointer(this.loc.normal, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.baryBuf);
      gl.enableVertexAttribArray(this.loc.bary);
      gl.vertexAttribPointer(this.loc.bary, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, m.count);
      gl.disableVertexAttribArray(this.loc.bary);
      if (transparent) { gl.disable(gl.BLEND); gl.depthMask(true); }
    }
  }

  // The 2D layer: cleared, sized to the view, and handed to each overlay in CSS pixels.
  drawLayer() {
    const L = this.layer, dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (L.width !== Math.round(w * dpr) || L.height !== Math.round(h * dpr)) { L.width = Math.round(w * dpr); L.height = Math.round(h * dpr); }
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, L.width, L.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const o of this.overlays) { ctx.save(); o(ctx, this); ctx.restore(); }
  }

  modelMatrix(m) {
    const t = m.offset || [0, 0, 0], r = m.matrix;
    if (!r) return translation(t);
    return new Float32Array([r[0], r[4], r[8], 0, r[1], r[5], r[9], 0, r[2], r[6], r[10], 0, r[3] + t[0], r[7] + t[1], r[11] + t[2], 1]);
  }

  toWorld(m, p) {
    const t = m.offset || [0, 0, 0], r = m.matrix;
    if (!r) return [p[0] + t[0], p[1] + t[1], p[2] + t[2]];
    return [r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + r[3] + t[0], r[4] * p[0] + r[5] * p[1] + r[6] * p[2] + r[7] + t[1], r[8] * p[0] + r[9] * p[1] + r[10] * p[2] + r[11] + t[2]];
  }

  viewMatrix() {
    const { yaw, pitch, distance, target } = this.camera;
    const p = Math.max(-1.5699, Math.min(1.5699, pitch));
    const eye = [
      target[0] + distance * Math.cos(p) * Math.sin(yaw),
      target[1] - distance * Math.cos(p) * Math.cos(yaw),
      target[2] + distance * Math.sin(p),
    ];
    return { eye, view: lookAt(eye, target, [0, 0, 1]) };
  }

  // The camera's frame: forward, right, up (unit), and the eye.
  basis() {
    const { eye } = this.viewMatrix();
    const f = norm(this.camera.target.map((v, k) => v - eye[k]));
    const r = norm(cross(f, [0, 0, 1]));
    const u = cross(r, f);
    return { eye, f, r, u };
  }

  // A world point → [x, y] in CSS pixels on the view, and its depth along the view (null when behind the eye).
  project(p) {
    const { eye, f, r, u } = this.basis();
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
    const z = dot(d, f);
    const half = Math.tan(this.fov() / 2);
    let sx, sy;
    if (this.ortho) { const hh = this.camera.distance * half; sx = dot(d, r) / (hh * w / h); sy = dot(d, u) / hh; }
    else { if (z <= 1e-6) return null; sx = dot(d, r) / (z * half * w / h); sy = dot(d, u) / (z * half); }
    return [(sx * 0.5 + 0.5) * w, (0.5 - sy * 0.5) * h, z];
  }

  // The ray under a point of the view (CSS pixels from its corner): {origin, dir}.
  ray(x, y) {
    const { eye, f, r, u } = this.basis();
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const sx = (x / w) * 2 - 1, sy = 1 - (y / h) * 2, half = Math.tan(this.fov() / 2);
    if (this.ortho) {
      const hh = this.camera.distance * half, back = this.camera.distance * 10;
      return { origin: [0, 1, 2].map((k) => eye[k] - f[k] * back + r[k] * sx * hh * (w / h) + u[k] * sy * hh), dir: f };
    }
    return { origin: eye, dir: norm([0, 1, 2].map((k) => f[k] + r[k] * sx * half * (w / h) + u[k] * sy * half)) };
  }

  // Millimetres per CSS pixel at a world point.
  scaleAt(p) {
    const h = this.canvas.clientHeight, half = Math.tan(this.fov() / 2);
    if (this.ortho) return (this.camera.distance * half * 2) / h;
    const { eye, f } = this.basis();
    return (Math.max(1e-3, dot([p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], f)) * half * 2) / h;
  }

  // The nearest visible, pickable mesh under a point of the view: {name, point, normal, t} or null. only: names to try.
  pick(x, y, only = null) {
    const { origin, dir } = this.ray(x, y);
    let best = null;
    for (const [name, m] of this.meshes) {
      if (!m.visible || !m.pickable || (only && !only.includes(name))) continue;
      // Into the mesh's own frame: subtract the offset, then the inverse of its matrix.
      const t0 = m.offset || [0, 0, 0], R = m.matrix;
      let o = [origin[0] - t0[0], origin[1] - t0[1], origin[2] - t0[2]], d = dir;
      if (R) {
        const q = [o[0] - R[3], o[1] - R[7], o[2] - R[11]];
        o = [R[0] * q[0] + R[4] * q[1] + R[8] * q[2], R[1] * q[0] + R[5] * q[1] + R[9] * q[2], R[2] * q[0] + R[6] * q[1] + R[10] * q[2]];
        d = [R[0] * d[0] + R[4] * d[1] + R[8] * d[2], R[1] * d[0] + R[5] * d[1] + R[9] * d[2], R[2] * d[0] + R[6] * d[1] + R[10] * d[2]];
      }
      if (!hitsBox(o, d, m.bounds)) continue;
      const hit = castMesh(m.positions, o, d, best ? best.t : Infinity);
      if (hit) {
        let n = hit.normal;
        if (R) n = [R[0] * n[0] + R[1] * n[1] + R[2] * n[2], R[4] * n[0] + R[5] * n[1] + R[6] * n[2], R[8] * n[0] + R[9] * n[1] + R[10] * n[2]];
        if (dot(n, dir) > 0) n = n.map((v) => -v);
        best = { name, t: hit.t, point: [0, 1, 2].map((k) => origin[k] + dir[k] * hit.t), normal: n, local: [0, 1, 2].map((k) => o[k] + d[k] * hit.t) };
      }
    }
    return best;
  }

  local(e) {
    const r = this.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  listen() {
    const c = this.canvas;
    let drag = null;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      this.anim = null;
      c.setPointerCapture(e.pointerId);
      // A tool first (the left button, without Alt: Alt+drag always orbits).
      if (e.button === 0 && !e.altKey) for (const t of this.tools) {
        if (t.down?.(e)) { drag = { tool: t, x: e.clientX, y: e.clientY }; return; }
      }
      drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, pan: e.button !== 0 || e.shiftKey, moved: false };
    });
    c.addEventListener('pointermove', (e) => {
      if (!drag) { for (const t of this.tools) if (t.hover?.(e)) return; return; }
      if (drag.tool) { drag.tool.move?.(e); return; }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 3) drag.moved = true;
      drag.x = e.clientX; drag.y = e.clientY;
      const cam = this.camera;
      if (drag.pan) {
        const s = (cam.distance * Math.tan(this.fov() / 2) * 2) / Math.max(1, c.clientHeight);
        const { r, u } = this.basis();
        for (let k = 0; k < 3; k++) cam.target[k] += (-dx * r[k] + dy * u[k]) * s;
      } else {
        cam.yaw -= dx * 0.008;
        cam.pitch = Math.max(-1.5699, Math.min(1.5699, cam.pitch + dy * 0.008));
      }
      this.draw();
      this.onCamera?.();
    });
    const end = (e) => {
      if (drag?.tool) drag.tool.up?.(e);
      else if (drag && !drag.moved && e.type === 'pointerup' && e.button === 0) this.onClick?.(e);
      drag = null;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => { if (!drag) for (const t of this.tools) t.leave?.(); });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.anim = null;
      const cam = this.camera, k = Math.exp(e.deltaY * 0.0012);
      const next = Math.max(2, Math.min(5000, cam.distance * k));
      // Toward the point under the pointer, on the plane through the target facing the view.
      const [x, y] = this.local(e), { origin, dir } = this.ray(x, y), { f } = this.basis();
      const denom = dot(dir, f);
      if (Math.abs(denom) > 1e-6) {
        const t = dot([0, 1, 2].map((i) => cam.target[i] - origin[i]), f) / denom;
        const p = [0, 1, 2].map((i) => origin[i] + dir[i] * t);
        const s = 1 - next / cam.distance;
        cam.target = cam.target.map((v, i) => v + (p[i] - v) * s);
      }
      cam.distance = next;
      this.draw();
      this.onCamera?.();
    }, { passive: false });
    c.addEventListener('dblclick', () => this.fit(true));
  }

  // Named views: iso, top, front, right, back, left, bottom. animate: glide there (the page); not for pictures.
  look(kind, animate = false) {
    const [yaw, pitch] = VIEWS[kind] || VIEWS.iso;
    if (!animate) { this.camera.yaw = yaw; this.camera.pitch = pitch; this.fit(); return; }
    this.goTo({ yaw, pitch }, true);
  }
}

// ---- Picking ----------------------------------------------------------------------------------------------------

function hitsBox(o, d, b) {
  let t0 = -Infinity, t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-12) { if (o[k] < b.min[k] || o[k] > b.max[k]) return false; continue; }
    let a = (b.min[k] - o[k]) / d[k], c = (b.max[k] - o[k]) / d[k];
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, c);
  }
  return t1 >= Math.max(t0, 0);
}

// The nearest triangle a ray meets (Möller–Trumbore), nearer than `limit`: {t, normal} or null.
export function castMesh(p, o, d, limit = Infinity) {
  let best = limit, normal = null;
  for (let i = 0; i < p.length; i += 9) {
    const e1x = p[i + 3] - p[i], e1y = p[i + 4] - p[i + 1], e1z = p[i + 5] - p[i + 2];
    const e2x = p[i + 6] - p[i], e2y = p[i + 7] - p[i + 1], e2z = p[i + 8] - p[i + 2];
    const hx = d[1] * e2z - d[2] * e2y, hy = d[2] * e2x - d[0] * e2z, hz = d[0] * e2y - d[1] * e2x;
    const a = e1x * hx + e1y * hy + e1z * hz;
    if (Math.abs(a) < 1e-12) continue;
    const f = 1 / a, sx = o[0] - p[i], sy = o[1] - p[i + 1], sz = o[2] - p[i + 2];
    const u = f * (sx * hx + sy * hy + sz * hz);
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = f * (d[0] * qx + d[1] * qy + d[2] * qz);
    if (v < 0 || u + v > 1) continue;
    const t = f * (e2x * qx + e2y * qy + e2z * qz);
    if (t > 1e-6 && t < best) { best = t; normal = norm([e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x]); }
  }
  return normal ? { t: best, normal } : null;
}

// ---- WebGL and matrix helpers -------------------------------------------------------------------------------------

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

function program(gl, vs, fs) {
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader error');
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link error');
  return p;
}

export function faceNormals(p) {
  const n = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 9) {
    const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2];
    const vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const l = Math.hypot(x, y, z) || 1;
    x /= l; y /= l; z /= l;
    for (let k = 0; k < 9; k += 3) { n[i + k] = x; n[i + k + 1] = y; n[i + k + 2] = z; }
  }
  return n;
}

function bounds(p) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) {
    if (p[i + k] < min[k]) min[k] = p[i + k];
    if (p[i + k] > max[k]) max[k] = p[i + k];
  }
  return { min, max };
}

function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}

function orthographic(halfHeight, aspect, near, far) {
  const hw = halfHeight * aspect, nf = 1 / (near - far);
  return new Float32Array([1 / hw, 0, 0, 0, 0, 1 / halfHeight, 0, 0, 0, 0, 2 * nf, 0, 0, 0, (far + near) * nf, 1]);
}

function lookAt(eye, target, up) {
  const z = norm([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  let x = cross(up, z);
  if (Math.hypot(...x) < 1e-6) x = [1, 0, 0];
  x = norm(x);
  const y = cross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
  ]);
}

function translation([x, y, z]) {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Normals for smooth shading: each corner gets the mean of the faces round its point (weighted by angle) that bend less
// than `crease` degrees from its own face, so curved surfaces look smooth and sharp edges stay sharp.
export function smoothNormals(p, crease = 40) {
  const face = faceNormals(p), n = p.length / 9, cos = Math.cos((crease * Math.PI) / 180);
  const at = new Map();
  const key = (i) => p[i] + ',' + p[i + 1] + ',' + p[i + 2];
  const weight = new Float32Array(n * 3);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const i = t * 9 + k * 3, j = t * 9 + ((k + 1) % 3) * 3, l = t * 9 + ((k + 2) % 3) * 3;
    const ux = p[j] - p[i], uy = p[j + 1] - p[i + 1], uz = p[j + 2] - p[i + 2], vx = p[l] - p[i], vy = p[l + 1] - p[i + 1], vz = p[l + 2] - p[i + 2];
    const d = Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz);
    weight[t * 3 + k] = d > 0 ? Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / d))) : 0;
    const kk = key(i);
    let list = at.get(kk);
    if (!list) at.set(kk, (list = []));
    list.push(t * 3 + k);
  }
  const out = new Float32Array(p.length);
  for (const list of at.values()) for (const c of list) {
    const t = (c / 3) | 0, fx = face[t * 9], fy = face[t * 9 + 1], fz = face[t * 9 + 2];
    let x = 0, y = 0, z = 0;
    for (const o of list) {
      const u = (o / 3) | 0, gx = face[u * 9], gy = face[u * 9 + 1], gz = face[u * 9 + 2];
      if (fx * gx + fy * gy + fz * gz < cos) continue;
      x += gx * weight[o]; y += gy * weight[o]; z += gz * weight[o];
    }
    const l = Math.hypot(x, y, z) || 1;
    out[c * 3] = x / l; out[c * 3 + 1] = y / l; out[c * 3 + 2] = z / l;
  }
  return out;
}
