// The 3D view: WebGL 1, Z up (as printers and CAD use), millimetres. Meshes are flat-shaded triangle soups with a
// colour and an opacity; a grid lies on z = 0. Drag = orbit, right/middle drag or Shift+drag = pan, wheel = zoom,
// double-click = fit everything in view. Draws only when something changed.

const VERTEX = `
attribute vec3 position;
attribute vec3 normal;
uniform mat4 view, projection;
varying vec3 vNormal;
varying vec3 vWorld;
void main() {
  vNormal = normal;
  vWorld = position;
  gl_Position = projection * view * vec4(position, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
uniform vec4 color;
uniform vec3 eye;
uniform float lit;
varying vec3 vNormal;
varying vec3 vWorld;
void main() {
  vec3 n = normalize(vNormal);
  vec3 toEye = normalize(eye - vWorld);
  if (dot(n, toEye) < 0.0) n = -n;
  vec3 key = normalize(vec3(0.5, -0.7, 0.9));
  vec3 fill = normalize(vec3(-0.6, 0.4, 0.3));
  float d = max(dot(n, key), 0.0) * 0.75 + max(dot(n, fill), 0.0) * 0.25 + 0.22;
  float rim = pow(1.0 - max(dot(n, toEye), 0.0), 3.0) * 0.18;
  vec3 c = mix(color.rgb, color.rgb * d + rim, lit);
  gl_FragColor = vec4(c, color.a);
}`;

export class Viewer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This computer could not start WebGL, so nothing can be drawn.');
    this.gl = gl;
    this.program = program(gl, VERTEX, FRAGMENT);
    this.loc = {
      position: gl.getAttribLocation(this.program, 'position'),
      normal: gl.getAttribLocation(this.program, 'normal'),
      view: gl.getUniformLocation(this.program, 'view'),
      projection: gl.getUniformLocation(this.program, 'projection'),
      color: gl.getUniformLocation(this.program, 'color'),
      eye: gl.getUniformLocation(this.program, 'eye'),
      lit: gl.getUniformLocation(this.program, 'lit'),
    };
    this.meshes = new Map();
    this.camera = { yaw: -0.6, pitch: 0.55, distance: 200, target: [0, 0, 10] };
    this.grid = null;
    this.gridSize = 0;
    this.queued = false;
    this.background = [0.09, 0.1, 0.12];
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
    this.meshes.set(name, { pos, nrm, count: positions.length / 3, color, offset, visible: old ? old.visible : true, bounds: bounds(positions) });
    this.draw();
  }

  show(name, on) {
    const m = this.meshes.get(name);
    if (m) { m.visible = on; this.draw(); }
  }

  color(name, color) {
    const m = this.meshes.get(name);
    if (m) { m.color = color; this.draw(); }
  }

  move(name, offset) {
    const m = this.meshes.get(name);
    if (m) { m.offset = offset; this.draw(); }
  }

  clear() {
    for (const name of [...this.meshes.keys()]) this.set(name, null);
  }

  // Frames the visible meshes.
  fit() {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const m of this.meshes.values()) {
      if (!m.visible) continue;
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], m.bounds.min[k] + m.offset[k]);
        max[k] = Math.max(max[k], m.bounds.max[k] + m.offset[k]);
      }
    }
    if (!Number.isFinite(min[0])) return;
    this.camera.target = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const r = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2;
    this.camera.distance = Math.max(20, r / Math.tan((this.fov() / 2)) * 1.15);
    this.setGrid(Math.max(max[0] - min[0], max[1] - min[1]));
    this.draw();
  }

  // Field of view; narrow (nearly orthographic) for the pictures the assistant measures from.
  fov() { return ((this.fovDegrees || 40) * Math.PI) / 180; }

  // A grid on z = 0 of 10 mm squares, big enough for `size` mm.
  setGrid(size) {
    const half = Math.max(50, Math.ceil(size / 20) * 10 + 20);
    if (half === this.gridSize) return;
    this.gridSize = half;
    const lines = [];
    for (let v = -half; v <= half; v += 10) lines.push(-half, v, 0, half, v, 0, v, -half, 0, v, half, 0);
    const gl = this.gl;
    if (this.grid) gl.deleteBuffer(this.grid.buf);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lines), gl.STATIC_DRAW);
    this.grid = { buf, count: lines.length / 3 };
  }

  // A PNG of what's on screen (a data URL).
  snapshot() {
    this.render();
    return this.canvas.toDataURL('image/png');
  }

  draw() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; this.render(); });
  }

  render() {
    const gl = this.gl, c = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(...this.background, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.program);

    const { eye, view } = this.viewMatrix();
    const projection = perspective(this.fov(), w / h, Math.max(0.5, this.camera.distance / 500), this.camera.distance * 20);
    gl.uniformMatrix4fv(this.loc.projection, false, projection);
    gl.uniform3fv(this.loc.eye, eye);

    if (this.grid) {
      gl.uniformMatrix4fv(this.loc.view, false, view);
      gl.uniform1f(this.loc.lit, 0);
      gl.uniform4fv(this.loc.color, [0.22, 0.24, 0.28, 1]);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.grid.buf);
      gl.enableVertexAttribArray(this.loc.position);
      gl.vertexAttribPointer(this.loc.position, 3, gl.FLOAT, false, 0, 0);
      gl.disableVertexAttribArray(this.loc.normal);
      gl.vertexAttrib3f(this.loc.normal, 0, 0, 1);
      gl.drawArrays(gl.LINES, 0, this.grid.count);
    }

    gl.uniform1f(this.loc.lit, 1);
    const solid = [], clear = [];
    for (const m of this.meshes.values()) if (m.visible) (m.color[3] < 1 ? clear : solid).push(m);
    for (const m of [...solid, ...clear]) {
      const transparent = m.color[3] < 1;
      if (transparent) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
      gl.uniformMatrix4fv(this.loc.view, false, multiply(view, translation(m.offset)));
      gl.uniform4fv(this.loc.color, m.color);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.pos);
      gl.enableVertexAttribArray(this.loc.position);
      gl.vertexAttribPointer(this.loc.position, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.nrm);
      gl.enableVertexAttribArray(this.loc.normal);
      gl.vertexAttribPointer(this.loc.normal, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, m.count);
      if (transparent) { gl.disable(gl.BLEND); gl.depthMask(true); }
    }
  }

  viewMatrix() {
    const { yaw, pitch, distance, target } = this.camera;
    const eye = [
      target[0] + distance * Math.cos(pitch) * Math.sin(yaw),
      target[1] - distance * Math.cos(pitch) * Math.cos(yaw),
      target[2] + distance * Math.sin(pitch),
    ];
    return { eye, view: lookAt(eye, target, [0, 0, 1]) };
  }

  listen() {
    const c = this.canvas;
    let drag = null;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY, pan: e.button !== 0 || e.shiftKey };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      const cam = this.camera;
      if (drag.pan) {
        const s = (cam.distance * Math.tan(this.fov() / 2) * 2) / Math.max(1, c.clientHeight);
        const right = [Math.cos(cam.yaw), Math.sin(cam.yaw), 0];
        const up = [-Math.sin(cam.pitch) * Math.sin(cam.yaw), Math.sin(cam.pitch) * Math.cos(cam.yaw), Math.cos(cam.pitch)];
        for (let k = 0; k < 3; k++) cam.target[k] += (-dx * right[k] + dy * up[k]) * s;
      } else {
        cam.yaw -= dx * 0.008;
        cam.pitch = Math.max(-1.5, Math.min(1.5, cam.pitch + dy * 0.008));
      }
      this.draw();
    });
    const end = () => { drag = null; };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.camera.distance = Math.max(5, Math.min(5000, this.camera.distance * Math.exp(e.deltaY * 0.0012)));
      this.draw();
    }, { passive: false });
    c.addEventListener('dblclick', () => this.fit());
  }

  // Named views: iso, top, front, right.
  look(kind) {
    const views = { iso: [-0.6, 0.55], top: [0, 1.5], front: [0, 0.05], right: [Math.PI / 2, 0.05], back: [Math.PI, 0.05], left: [-Math.PI / 2, 0.05], bottom: [0, -1.5] };
    const [yaw, pitch] = views[kind] || views.iso;
    this.camera.yaw = yaw;
    this.camera.pitch = pitch;
    this.fit();
  }
}

// ---- WebGL and matrix helpers -------------------------------------------------------------------------------------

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

function lookAt(eye, target, up) {
  const z = norm([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  const x = norm(cross(up, z));
  const y = cross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
  ]);
}

function translation([x, y, z]) {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
}

function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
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
