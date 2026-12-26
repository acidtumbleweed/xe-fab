// 3D files: STL in (binary or ASCII) and out (binary), and 3MF out (what most print services prefer: millimetres
// are written in it, and a base and lid stay separate objects). Triangles are flat Float32Arrays, 9 numbers each.

// ---- STL ----------------------------------------------------------------------------------------------------------

export function writeStl(positions, name = 'xe-fab') {
  const count = positions.length / 9;
  const buf = new ArrayBuffer(84 + count * 50);
  const view = new DataView(buf);
  const header = ('binary STL from xe-fab: ' + name).slice(0, 80);
  for (let i = 0; i < header.length; i++) view.setUint8(i, header.charCodeAt(i) & 0x7f);
  view.setUint32(80, count, true);
  let o = 84;
  for (let t = 0; t < count; t++) {
    const p = positions.subarray(t * 9, t * 9 + 9);
    const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2];
    const vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    view.setFloat32(o, nx / l, true); view.setFloat32(o + 4, ny / l, true); view.setFloat32(o + 8, nz / l, true);
    for (let k = 0; k < 9; k++) view.setFloat32(o + 12 + k * 4, p[k], true);
    view.setUint16(o + 48, 0, true);
    o += 50;
  }
  return new Uint8Array(buf);
}

// → Float32Array of positions. Throws an Error with a readable message on a file that isn't STL.
export function readStl(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (data.length < 15) throw new Error('The file is too small to be an STL file.');
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = data.length >= 84 ? view.getUint32(80, true) : -1;
  if (count >= 0 && 84 + count * 50 === data.length) {
    const out = new Float32Array(count * 9);
    for (let t = 0; t < count; t++) {
      for (let k = 0; k < 9; k++) out[t * 9 + k] = view.getFloat32(84 + t * 50 + 12 + k * 4, true);
    }
    return out;
  }
  const text = new TextDecoder().decode(data);
  if (!/^\s*solid/i.test(text) || !/vertex/i.test(text)) throw new Error('This is not an STL file (neither binary nor text).');
  const nums = [];
  const re = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g;
  for (let m; (m = re.exec(text));) nums.push(Number(m[1]), Number(m[2]), Number(m[3]));
  if (nums.length < 9 || nums.length % 9 !== 0 || nums.some((n) => !Number.isFinite(n))) throw new Error('The STL text has broken triangles.');
  return new Float32Array(nums);
}

// ---- 3MF ----------------------------------------------------------------------------------------------------------

// parts: [{name, positions, color?: '#rrggbb'}] → the bytes of a .3mf file (a zip with the model in millimetres; colours
// as base materials, which slicers show).
export function write3mf(parts) {
  const objects = [];
  const items = [];
  const colors = [...new Set(parts.map((p) => p.color).filter((c) => /^#[0-9a-f]{6}$/i.test(c || '')))];
  const materials = colors.length
    ? `<basematerials id="${parts.length + 1}">${colors.map((c, i) => `<base name="Colour ${i + 1}" displaycolor="${c.toUpperCase()}FF"/>`).join('')}</basematerials>`
    : '';
  parts.forEach((part, i) => {
    const id = i + 1;
    const color = colors.indexOf(part.color);
    const { vertices, triangles } = indexMesh(part.positions);
    const vs = [];
    for (let k = 0; k < vertices.length; k += 3) vs.push(`<vertex x="${fmt(vertices[k])}" y="${fmt(vertices[k + 1])}" z="${fmt(vertices[k + 2])}"/>`);
    const ts = [];
    for (let k = 0; k < triangles.length; k += 3) ts.push(`<triangle v1="${triangles[k]}" v2="${triangles[k + 1]}" v3="${triangles[k + 2]}"/>`);
    const pid = color >= 0 ? ` pid="${parts.length + 1}" pindex="${color}"` : '';
    objects.push(`<object id="${id}" name="${xml(part.name)}" type="model"${pid}><mesh><vertices>${vs.join('')}</vertices><triangles>${ts.join('')}</triangles></mesh></object>`);
    items.push(`<item objectid="${id}"/>`);
  });
  const model = '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
    + '<metadata name="Application">xe-fab</metadata>'
    + `<resources>${materials}${objects.join('')}</resources><build>${items.join('')}</build></model>`;
  const types = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
  const rels = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
  return zip([
    { name: '[Content_Types].xml', data: utf8(types) },
    { name: '_rels/.rels', data: utf8(rels) },
    { name: '3D/3dmodel.model', data: utf8(model) },
  ]);
}

// Shared vertices for a triangle soup (3MF wants indexed meshes): positions rounded to 1/10000 mm are the same vertex.
export function indexMesh(positions) {
  const map = new Map();
  const vertices = [];
  const triangles = [];
  const at = (k) => {
    const x = Math.round(positions[k] * 1e4), y = Math.round(positions[k + 1] * 1e4), z = Math.round(positions[k + 2] * 1e4);
    const key = x + ',' + y + ',' + z;
    let i = map.get(key);
    if (i === undefined) {
      i = vertices.length / 3;
      map.set(key, i);
      vertices.push(x / 1e4, y / 1e4, z / 1e4);
    }
    return i;
  };
  for (let t = 0; t < positions.length; t += 9) {
    const a = at(t), b = at(t + 3), c = at(t + 6);
    if (a !== b && b !== c && a !== c) triangles.push(a, b, c);
  }
  return { vertices, triangles };
}

const fmt = (n) => String(Math.round(n * 1e4) / 1e4);
const xml = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
const utf8 = (s) => new TextEncoder().encode(s);

// ---- A zip of stored (uncompressed) entries: all a 3MF needs. --------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    const name = utf8(e.name);
    const crc = crc32(e.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint32(14, crc, true);
    local.setUint32(18, e.data.length, true);
    local.setUint32(22, e.data.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, e.data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, e.data.length, true);
    cd.setUint32(24, e.data.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + e.data.length;
  }
  const cdSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of all) { out.set(c, o); o += c.length; }
  return out;
}

// Volume (mm³) of a closed triangle soup.
export function meshVolume(positions) {
  let v = 0;
  for (let t = 0; t < positions.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = positions.subarray(t, t + 9);
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return Math.abs(v / 6);
}

export function meshBounds(positions) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = positions[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  }
  return { min, max };
}
