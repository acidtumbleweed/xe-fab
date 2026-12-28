// Hardware: fasteners to ISO sizes, the holes they go in, and common mechanical pieces. Everything stands on z = 0 (a
// fastener's head rests on z = 0, its shank going down), so it can be put on a surface as it is.

const TURN = 2 * Math.PI, r3 = (n) => Math.round(n * 1000) / 1000;

// Nominal millimetres. flats/head: ISO 4014/4017; cap: ISO 4762; button: ISO 7380; sink: ISO 7046 (90°); nut: ISO 4032;
// lock: ISO 7040; washer: ISO 7089 [hole, across, thick]; clear: ISO 273 medium; tap: the drill for a cut thread;
// insert: a common heat-set insert's hole [across, deep].
const row = (d, pitch, flats, head, cap, key, button, sink, nut, lock, washer, clear, tap, insert) => ({ d, pitch, flats, head, cap, key, button, sink, nut, lock, washer, clear, tap, insert });
export const SIZES = {
  M2: row(2, 0.4, 4, 1.4, 3.8, 1.5, [3.5, 1.3, 1.3], 3.8, 1.6, 2.8, [2.2, 5, 0.3], 2.4, 1.6, [3.2, 4]),
  'M2.5': row(2.5, 0.45, 5, 1.7, 4.5, 2, [4.7, 1.5, 1.5], 4.7, 2, 3.5, [2.7, 6, 0.5], 2.9, 2.05, [3.6, 5]),
  M3: row(3, 0.5, 5.5, 2, 5.5, 2.5, [5.7, 1.65, 2], 5.5, 2.4, 4, [3.2, 7, 0.5], 3.4, 2.5, [4, 5.7]),
  M4: row(4, 0.7, 7, 2.8, 7, 3, [7.6, 2.2, 2.5], 8.4, 3.2, 5, [4.3, 9, 0.8], 4.5, 3.3, [5.6, 8.1]),
  M5: row(5, 0.8, 8, 3.5, 8.5, 4, [9.5, 2.75, 3], 9.3, 4.7, 5.8, [5.3, 10, 1], 5.5, 4.2, [6.4, 9.5]),
  M6: row(6, 1, 10, 4, 10, 5, [10.5, 3.3, 4], 11.3, 5.2, 7, [6.4, 12, 1.6], 6.6, 5, [8, 12.7]),
  M8: row(8, 1.25, 13, 5.3, 13, 6, [14, 4.4, 5], 15.8, 6.8, 9, [8.4, 16, 1.6], 9, 6.8, [9.7, 12.7]),
  M10: row(10, 1.5, 16, 6.4, 16, 8, [17.5, 5.5, 6], 18.3, 8.4, 11, [10.5, 20, 2], 11, 8.5, [12, 12.7]),
  M12: row(12, 1.75, 18, 7.5, 18, 10, [21, 6.6, 8], 22, 10.8, 13.5, [13, 24, 2.5], 13.5, 10.2, [14, 15]),
};
const size = (dflt = 'M5') => ({ about: 'metric thread size', choice: SIZES, default: dflt });
const threads = { about: 'real: a helix that turns (print it M6 or bigger, M4 in resin); plain: a smooth shank', choice: { real: 1, plain: 1 }, default: 'real' };
const gap = { about: 'extra room all round, for printed fits: 0.1 resin, 0.2 nylon, 0.3 FDM', number: [0, 1], default: 0, unit: 'mm' };

const cyl = (name, r, z0, z1, more = {}) => ({ name, shape: 'cylinder', r: r3(r), h: r3(z1 - z0), at: [0, 0, r3((z0 + z1) / 2)], ...more });
const cone = (name, r0, r1, z0, z1, more = {}) => ({ name, shape: 'cone', r1: r3(r0), r2: r3(r1), h: r3(z1 - z0), at: [0, 0, r3((z0 + z1) / 2)], ...more });
const ngon = (n, flats, at = 0) => [...Array(n)].map((_, i) => { const a = at + (TURN * (i + 0.5)) / n, r = flats / 2 / Math.cos(Math.PI / n); return [r3(r * Math.cos(a)), r3(r * Math.sin(a))]; });
const prism = (name, outline, z0, z1, more = {}) => ({ name, shape: 'extrude', outline, h: r3(z1 - z0), at: [0, 0, r3((z0 + z1) / 2)], ...more });
// The corners a turned chamfer takes off a hexagon, at its top (and bottom).
const turned = (name, flats, z0, z1, ends) => {
  const R = flats / 2 / Math.cos(Math.PI / 6), c = (R - flats * 0.475) * Math.tan(Math.PI / 6), r = flats * 0.475, m = 0.5;
  return { name, shape: 'lathe', op: 'intersect', profile: [[0, z0 - (ends.includes('-') ? 0 : m)], [ends.includes('-') ? r : R + m, z0 - (ends.includes('-') ? 0 : m)], ...(ends.includes('-') ? [[R + 0.01, z0 + c]] : []), ...(ends.includes('+') ? [[R + 0.01, z1 - c]] : []), [ends.includes('+') ? r : R + m, z1 + (ends.includes('+') ? 0 : m)], [0, z1 + (ends.includes('+') ? 0 : m)]].map((p) => p.map(r3)) };
};
// A threaded rod from z0 up to z1, its ends chamfered so it starts.
const rod = (name, S, z0, z1, { grow = 0, real = true, ends = '-+' } = {}) => {
  const r = S.d / 2 + grow, c = Math.min(S.pitch * 0.65, (z1 - z0) / 3);
  if (!real) return { name, shape: 'lathe', profile: [[0, z0], [ends.includes('-') ? r - c : r, z0], [r, ends.includes('-') ? z0 + c : z0], [r, ends.includes('+') ? z1 - c : z1], [ends.includes('+') ? r - c : r, z1], [0, z1]].map((p) => p.map(r3)) };
  return { name, shape: 'group', shapes: [
    { name: `${name} helix`, shape: 'thread', r: r3(r), pitch: S.pitch, h: r3(z1 - z0), at: [0, 0, r3((z0 + z1) / 2)] },
    ...(ends.includes('-') ? [{ name: `${name} start`, shape: 'lathe', op: 'intersect', profile: [[0, z0], [r - c, z0], [r + 1, z0 + c + 1], [r + 1, z1 + 1], [0, z1 + 1]].map((p) => p.map(r3)) }] : []),
    ...(ends.includes('+') ? [{ name: `${name} end`, shape: 'lathe', op: 'intersect', profile: [[0, z0 - 1], [r + 1, z0 - 1], [r + 1, z1 - c - 1], [r - c, z1], [0, z1]].map((p) => p.map(r3)) }] : []),
  ] };
};
const cross = (r, deep, top) => [0, 90].map((a) => ({ name: 'Cross', shape: 'extrude', outline: [[-r, -r * 0.2], [r, -r * 0.2], [r * 0.45, -deep], [-r * 0.45, -deep]].map(([x, y]) => [r3(x), r3(y + r * 0.2)]), h: r3(r * 0.34), at: [0, 0, r3(top)], turn: [90, 0, a], op: 'cut' }));
const small = (S, real) => (real && S.d < 4 ? [`${Object.keys(SIZES).find((k) => SIZES[k] === S)} threads are too fine to print well: "plain", and a bought screw or a heat-set insert, holds better.`] : []);

const HEADS = { hex: 1, socket: 1, button: 1, countersunk: 1, pan: 1, thumb: 1, none: 1 };
function head(kind, S) {
  const [bd, bh, bk] = S.button, d = S.d;
  switch (kind) {
    case 'hex': return [prism('Head', ngon(6, S.flats), 0, S.head), turned('Head chamfer', S.flats, 0, S.head, '+')];
    case 'socket': return [cyl('Head', S.cap / 2, 0, d, { round: r3(d * 0.06) }), prism('Key', ngon(6, S.key), d * 0.45, d + 1, { op: 'cut' })];
    case 'button': { const r = bd / 2, R = (r * r + bh * bh) / (2 * bh), n = 10, a = Math.asin(Math.min(1, r / R)); return [{ name: 'Head', shape: 'lathe', profile: [[0, 0], ...[...Array(n + 1)].map((_, i) => { const w = a * (1 - i / n); return [r3(R * Math.sin(w)), r3(Math.max(0, bh - R + R * Math.cos(w)))]; })] }, prism('Key', ngon(6, bk), bh * 0.4, bh + 1, { op: 'cut' })]; }
    case 'countersunk': { const r = S.sink / 2, h = r - d / 2; return [{ name: 'Head', shape: 'lathe', profile: [[0, -h], [d / 2, -h], [r, -0.05 * d], [r, 0], [0, 0]].map((p) => p.map(r3)) }, ...cross(d * 0.48, d * 0.55, 0)]; }
    case 'pan': { const r = d, h = d * 0.65; return [{ name: 'Head', shape: 'lathe', profile: [[0, 0], [r, 0], [r, h * 0.45], [r * 0.93, h * 0.72], [r * 0.75, h * 0.9], [r * 0.45, h], [0, h]].map((p) => p.map(r3)) }, ...cross(d * 0.48, d * 0.45, h)]; }
    case 'thumb': { const r = d * 1.7, h = d * 1.4, n = 16; return [cyl('Head', r, 0, h, { round: r3(d * 0.12) }), { name: 'Grip', shape: 'cylinder', r: r3(r * 0.13), h: r3(h + 2), at: [r3(r * 1.04), 0, r3(h / 2)], repeat: { count: n }, op: 'cut', blend: r3(d * 0.05) }]; }
    default: return [];
  }
}

// An involute spur gear's outline.
function gearOutline(teeth, module, press = 20, back = 0) {
  const a = (press * Math.PI) / 180, rp = (module * teeth) / 2, rb = rp * Math.cos(a), ro = rp + module, rf = Math.max(rp - 1.25 * module, module * 0.6);
  const inv = (r) => { const c = Math.acos(Math.min(1, rb / r)); return Math.tan(c) - c; };
  const half = Math.PI / (2 * teeth) - back / (2 * rp) + inv(rp), r0 = Math.max(rb, rf), n = 7, out = [];
  for (let t = 0; t < teeth; t++) {
    const mid = (TURN * t) / teeth, side = [...Array(n)].map((_, i) => { const r = r0 + ((ro - r0) * i) / (n - 1); return [r, half - inv(Math.max(r, rb))]; });
    const pts = [[rf, side[0][1] + 0.12 * (Math.PI / teeth)], ...side];
    for (const [r, w] of pts) out.push([r, mid - w]);
    for (const [r, w] of pts.slice().reverse()) out.push([r, mid + w]);
  }
  return out.map(([r, w]) => [r3(r * Math.cos(w)), r3(r * Math.sin(w))]);
}

const BEARINGS = { 623: [3, 10, 4], 624: [4, 13, 5], 625: [5, 16, 5], 688: [8, 16, 5], 608: [8, 22, 7], 6000: [10, 26, 8], 6001: [12, 28, 8], 6200: [10, 30, 9] };

export const hardware = {
  id: 'hardware', name: 'Hardware', about: 'Fasteners to ISO sizes, the holes for them, and common mechanical pieces. A fastener\'s seat is z = 0, its shank going down -z: put it on the surface it goes into.',
  assets: [
    {
      id: 'bolt', name: 'Bolt or machine screw', group: 'Fasteners', about: 'a metric bolt or screw. length is measured as when buying (under the head; a countersunk one with its head).', anchors: ['tip', 'top'],
      settings: { size: size(), length: { about: '', number: [2, 200], default: 20, unit: 'mm' }, head: { about: 'none: a grub screw or stud', choice: HEADS, default: 'hex' }, thread: threads, plain_part: { about: 'length without thread, under the head', number: [0, 190], default: 0, unit: 'mm' } },
      make(p) {
        const S = SIZES[p.size], real = p.thread === 'real', plain = Math.min(p.plain_part, p.length - S.pitch * 2), over = p.head === 'none' ? 0 : p.head === 'countersunk' ? -(S.sink - S.d) / 2 + 0.1 : 0.2;
        const top = head(p.head, S), shapes = top.filter((n) => n.op !== 'cut');
        if (plain > 0) shapes.push(cyl('Shank', S.d / 2, -plain - 0.1, over));
        shapes.push(rod('Thread', S, -p.length, plain > 0 ? -plain : over, { real, ends: p.head === 'none' ? '-+' : '-' }), ...top.filter((n) => n.op === 'cut'));
        return { shapes, notes: small(S, real), anchors: { tip: { at: [0, 0, -p.length] }, top: { at: [0, 0, { hex: S.head, socket: S.d, button: S.button[1], pan: S.d * 0.65, thumb: S.d * 1.4 }[p.head] || 0] } } };
      },
    },
    {
      id: 'nut', name: 'Nut', group: 'Fasteners', about: 'a metric nut, standing on z = 0.', anchors: ['top'],
      settings: { size: size(), kind: { about: '', choice: { hex: 1, lock: 1, square: 1, wing: 1, knurled: 1, cap: 1, flange: 1 }, default: 'hex' }, thread: threads, gap: { ...gap, default: 0.1 } },
      make(p) {
        const S = SIZES[p.size], real = p.thread === 'real', d = S.d, h = { lock: S.lock, wing: d * 1.1, knurled: d * 1.2, cap: S.nut * 0.85, square: S.nut }[p.kind] || S.nut, shapes = [], hole = [-0.5, h + 0.5];
        if (['hex', 'lock', 'cap', 'flange'].includes(p.kind)) { const top = p.kind === 'lock' ? S.nut * 0.95 : h; shapes.push(prism('Body', ngon(6, S.flats), 0, top), turned('Chamfer', S.flats, 0, top, p.kind === 'hex' ? '-+' : '+')); }
        if (p.kind === 'lock') shapes.push(cyl('Collar', S.flats * 0.45, top0(S), h, { round: r3(d * 0.1) }));
        if (p.kind === 'cap') { shapes.push({ name: 'Dome', shape: 'sphere', r: r3(S.flats * 0.46), at: [0, 0, r3(h)] }, { name: 'Under', shape: 'box', size: [S.flats * 2, S.flats * 2, S.flats], at: [0, 0, r3(-S.flats / 2)], op: 'cut' }); hole[1] = h + S.flats * 0.2; }
        if (p.kind === 'flange') shapes.push(cone('Flange', S.flats * 0.95, S.flats * 0.6, d * 0.12, d * 0.4), cyl('Flange rim', S.flats * 0.95, 0, d * 0.13));
        if (p.kind === 'square') shapes.push(prism('Body', ngon(4, S.flats), 0, h, { round: r3(d * 0.05) }));
        if (p.kind === 'knurled') shapes.push(cyl('Body', d * 1.25, 0, h, { round: r3(d * 0.1) }), { name: 'Grip', shape: 'cylinder', r: r3(d * 0.14), h: r3(h + 2), at: [r3(d * 1.29), 0, r3(h / 2)], repeat: { count: 18 }, op: 'cut' });
        if (p.kind === 'wing') shapes.push(cone('Body', d, d * 0.8, 0, h), { name: 'Wing', shape: 'loft', sections: [{ at: [d * 0.9, 0, d * 0.1], size: [d * 0.5, d * 0.28] }, { at: [d * 1.45, 0, d * 0.9], size: [d * 0.62, d * 0.25] }, { at: [d * 1.95, 0, d * 1.75], size: [d * 0.55, d * 0.22] }], round: r3(d * 0.2), mirror: 'x', blend: r3(d * 0.15) });
        shapes.push({ ...rod('Thread', S, hole[0], hole[1], { real, grow: p.gap, ends: '' }), op: 'cut' }, ...[[0, 1], ...(p.kind === 'cap' ? [] : [[h, -1]])].map(([z, s]) => cone('Lead-in', s > 0 ? d / 2 + p.gap + 0.25 : d / 2 - S.pitch, s > 0 ? d / 2 - S.pitch : d / 2 + p.gap + 0.25, s > 0 ? z - 0.01 : z - S.pitch - 0.24, s > 0 ? z + S.pitch + 0.24 : z + 0.01, { op: 'cut' })));
        return { shapes, notes: small(S, real), anchors: { top: { at: [0, 0, r3(h)] } } };
      },
    },
    {
      id: 'washer', name: 'Washer', group: 'Fasteners', about: 'a washer lying on z = 0.', anchors: ['top'],
      settings: { size: size(), kind: { about: '', choice: { flat: 1, wide: 1, spring: 1 }, default: 'flat' }, thick: { about: 'its own thickness unless set', number: [0.3, 20], default: null, unit: 'mm' } },
      make(p) {
        const S = SIZES[p.size], [hole, across, t0] = S.washer, wide = p.kind === 'wide' ? S.d * 3 : p.kind === 'spring' ? hole + S.d * 0.9 : across, t = p.thick ?? (p.kind === 'spring' ? S.d * 0.25 : t0);
        return { shapes: [cyl('Ring', wide / 2, 0, t), cyl('Hole', hole / 2, -1, t + 1, { op: 'cut' }), ...(p.kind === 'spring' ? [{ name: 'Split', shape: 'box', size: [r3(S.d * 0.18), wide, t * 4], at: [0, r3(wide / 2), r3(t / 2)], turn: [0, 30, 0], op: 'cut' }] : [])], anchors: { top: { at: [0, 0, r3(t)] } } };
      },
    },
    {
      id: 'hole', name: 'Hole for a screw', group: 'Holes', op: 'cut', about: 'cuts what a screw needs into the surface at z = 0, going down -z. clearance: the screw slides through; tap: cut or form a thread in it; threaded: the thread itself; insert: for a heat-set insert.', 
      settings: { size: size('M3'), kind: { about: '', choice: { clearance: 1, tap: 1, threaded: 1, insert: 1 }, default: 'clearance' }, depth: { about: '', number: [0.5, 300], default: 10, unit: 'mm' }, head: { about: 'room for the head: a cone, or a flat-bottomed pocket', choice: { none: 1, countersunk: 1, counterbore: 1, 'hex pocket': 1 }, default: 'none' }, nut: { about: 'a nut trap at the far end', flag: true, default: false }, gap: { ...gap, default: 0.1 } },
      make(p) {
        const S = SIZES[p.size], g = p.gap, up = 1, D = p.depth, shapes = [];
        if (p.kind === 'threaded') shapes.push(rod('Hole', S, -D, up, { grow: g, ends: '' }), cone('Lead-in', S.d / 2 - S.pitch, S.d / 2 + g + 0.3, -S.pitch - 0.3, 0.01), cyl('Mouth', S.d / 2 + g + 0.3, 0, up));
        else shapes.push(cyl('Hole', (p.kind === 'tap' ? S.tap : p.kind === 'insert' ? S.insert[0] : S.clear) / 2 + (p.kind === 'clearance' ? g : 0), -(p.kind === 'insert' ? Math.max(D, S.insert[1] + 1) : D), up));
        if (p.kind === 'insert') shapes.push(cone('Lead-in', S.insert[0] / 2 - 0.1, S.insert[0] / 2 + 0.4, -0.5, 0.01));
        if (p.head === 'countersunk') { const r = S.sink / 2 + g + 0.1; shapes.push(cone('Countersink', S.d / 2, r, -(r - S.d / 2), 0), cyl('Countersink mouth', r, -0.01, up)); }
        if (p.head === 'counterbore') shapes.push(cyl('Counterbore', S.cap / 2 + g + 0.25, -S.d - 0.3, up));
        if (p.head === 'hex pocket') shapes.push(prism('Pocket', ngon(6, S.flats + 2 * g + 0.2), -S.head - 0.3, up));
        if (p.nut) shapes.push(prism('Nut trap', ngon(6, S.flats + 2 * g + 0.2), -D - up, -D + S.nut + 0.3));
        return { shapes, notes: p.kind === 'threaded' ? small(S, true) : p.kind === 'insert' ? [`Heat-set inserts differ: check the maker's hole for ${p.size} (${S.insert[0]} mm here).`] : [] };
      },
    },
    {
      id: 'wood-screw', name: 'Wood or self-tapping screw', group: 'Fasteners', about: 'a pointed screw with a coarse thread, for looks or light use (buy real ones to hold wood).', anchors: ['tip'],
      settings: { width: { about: 'over the thread', number: [2, 12], default: 4, unit: 'mm' }, length: { about: '', number: [6, 150], default: 30, unit: 'mm' }, head: { about: '', choice: { countersunk: 1, pan: 1, hex: 1 }, default: 'countersunk' } },
      make(p) {
        const d = p.width, S = { d, flats: d * 1.7, head: d * 0.65, sink: d * 1.95, button: [0, 0, 0] }, tipL = d * 1.6, z = p.head === 'countersunk' ? -(S.sink - d) / 2 + 0.1 : 0.2;
        const top = head(p.head, S);
        return { shapes: [...top.filter((n) => n.op !== 'cut'), { name: 'Screw', shape: 'group', shapes: [
          { name: 'Helix', shape: 'thread', r: r3(d / 2), pitch: r3(d * 0.42), depth: r3(d * 0.17), h: r3(p.length + z), at: [0, 0, r3((z - p.length) / 2)] },
          { name: 'Point', shape: 'lathe', op: 'intersect', profile: [[0, -p.length], [d * 0.05, -p.length], [d / 2 + 0.05, -p.length + tipL], [d / 2 + 0.05, z + 1], [0, z + 1]].map((q) => q.map(r3)) }] }, ...top.filter((n) => n.op === 'cut')], anchors: { tip: { at: [0, 0, -p.length] } } };
      },
    },
    {
      id: 'standoff', name: 'Standoff or spacer', group: 'Mounting', about: 'holds a board or a panel off a surface, from z = 0 up.', anchors: ['top'],
      settings: { size: size('M3'), height: { about: '', number: [2, 120], default: 10, unit: 'mm' }, body: { about: '', choice: { round: 1, hex: 1 }, default: 'round' }, wall: { about: 'round the hole', number: [1, 10], default: 1.8, unit: 'mm' }, hole: { about: '', choice: { tap: 1, clearance: 1, insert: 1, none: 1 }, default: 'tap' }, foot: { about: 'a fillet where it meets the surface', number: [0, 6], default: 1, unit: 'mm' } },
      make(p) {
        const S = SIZES[p.size], hr = { tap: S.tap, clearance: S.clear, insert: S.insert[0], none: 0 }[p.hole] / 2, r = Math.max(hr, S.d / 2) + p.wall, h = p.height, f = Math.min(p.foot, h / 2);
        const arc = [...Array(7)].map((_, i) => { const a = (Math.PI / 2) * (i / 6); return [r3(r + f - f * Math.sin(a)), r3(f - f * 0.85 * Math.cos(a))]; }); // (its edge isn't knife-thin)
        return { shapes: [p.body === 'hex' ? prism('Body', ngon(6, 2 * r), 0, h) : cyl('Body', r, 0, h), ...(f > 0.05 ? [{ name: 'Foot', shape: 'lathe', profile: [[0, 0], [r3(r + f), 0], ...arc, [0, f]] }] : []), ...(hr ? [cyl('Hole', hr, p.hole === 'clearance' ? -1 : Math.min(h * 0.3, 1), h + 1, { op: 'cut' })] : [])], anchors: { top: { at: [0, 0, h] } } };
      },
    },
    {
      id: 'gear', name: 'Gear', group: 'Motion', about: 'an involute spur gear on z = 0. Two gears mesh when module and pressure angle are the same, their centres module x (teeth1 + teeth2) / 2 apart.', anchors: ['top'],
      settings: { teeth: { about: '', number: [8, 90], default: 20 }, module: { about: 'tooth size: 1 or more on FDM, 0.6 in resin or nylon', number: [0.4, 6], default: 1.5, unit: 'mm' }, thick: { about: '', number: [1, 60], default: 6, unit: 'mm' }, bore: { about: 'the hole for its shaft', number: [0, 100], default: 5, unit: 'mm' }, shaft: { about: '', choice: { round: 1, d: 1, hex: 1 }, default: 'round' }, hub: { about: 'height of a collar above it', number: [0, 40], default: 0, unit: 'mm' }, play: { about: 'taken off the teeth so they turn', number: [0, 0.6], default: 0.15, unit: 'mm' }, spokes: { about: 'windows, 0 for a solid disc', number: [0, 8], default: 0 } },
      make(p) {
        const n = Math.round(p.teeth), m = p.module, rf = (m * n) / 2 - 1.25 * m, b = p.bore / 2, top = p.thick + p.hub, hub = Math.min(rf, b + Math.max(2, m * 2)), shapes = [prism('Teeth', gearOutline(n, m, 20, p.play), 0, p.thick)];
        const s = Math.round(p.spokes), rim = rf - Math.max(1.5, 1.5 * m), w = rim - hub;
        if (s >= 3 && w > 2) shapes.push({ name: 'Window', shape: 'extrude', outline: (() => { const a = Math.PI / s, o = Math.min(a * 0.8, a - Math.max(1.2, m) / ((rim + hub) / 2) / 1.2), k = 8, at = (r, t) => [r3(r * Math.cos(t)), r3(r * Math.sin(t))]; return [...[...Array(k + 1)].map((_, i) => at(hub, -o * 0.8 + (1.6 * o * i) / k)), ...[...Array(k + 1)].map((_, i) => at(rim, o - (2 * o * i) / k))]; })(), h: p.thick + 2, at: [0, 0, p.thick / 2], repeat: { count: s }, op: 'cut' });
        if (p.hub) shapes.push(cyl('Hub', hub, 0, top));
        if (b) shapes.push(p.shaft === 'hex' ? prism('Bore', ngon(6, p.bore), -1, top + 1, { op: 'cut' }) : p.shaft === 'd' ? { name: 'Bore', shape: 'group', op: 'cut', shapes: [cyl('Shaft', b, -1, top + 1), { name: 'Flat', shape: 'box', size: [p.bore * 2, p.bore, top + 4], at: [0, r3(b * 0.6 + p.bore / 2), top / 2], op: 'cut' }] } : cyl('Bore', b, -1, top + 1, { op: 'cut' }));
        return { shapes, anchors: { top: { at: [0, 0, top] } }, notes: b && b > rf - 1 ? ['The gear\'s bore leaves too little under its teeth: more teeth, a bigger module or a smaller bore.'] : [] };
      },
    },
    {
      id: 'knob', name: 'Knob', group: 'Handles', about: 'a grip with a nut or a shaft pressed in from below, on z = 0.', anchors: ['top'],
      settings: { style: { about: '', choice: { fluted: 1, star: 1, round: 1, pointer: 1 }, default: 'fluted' }, width: { about: '', number: [8, 100], default: 30, unit: 'mm' }, height: { about: '', number: [5, 60], default: 14, unit: 'mm' }, fits: { about: 'nut: a hex pocket and a hole for size; shaft: a 6 mm D shaft (a potentiometer)', choice: { nut: 1, shaft: 1, none: 1 }, default: 'nut' }, size: size() },
      make(p) {
        const r = p.width / 2, h = p.height, S = SIZES[p.size], shapes = [{ name: 'Body', shape: 'lathe', profile: [[0, 0], [r * 0.94, 0], [r, h * 0.08], ...[...Array(17)].map((_, i) => { const a = (Math.PI / 2) * (i / 16); return [r * (0.78 + 0.2 * Math.cos(a)), h * (0.78 + 0.22 * Math.sin(a))]; }), [0, h]].map((q) => q.map(r3)) }];
        if (p.style === 'fluted') shapes.push({ name: 'Flute', shape: 'cylinder', r: r3(r * 0.13), h: h * 3, at: [r3(r * 1.03), 0, 0], repeat: { count: 14 }, op: 'cut', blend: r3(r * 0.05) });
        if (p.style === 'star') shapes.push({ name: 'Lobe room', shape: 'cylinder', r: r3(r * 0.42), h: h * 3, at: [r3(r * 1.18), 0, 0], repeat: { count: 5 }, op: 'cut', blend: r3(r * 0.1) });
        if (p.style === 'pointer') shapes.push({ name: 'Line', shape: 'box', size: [r3(r * 0.12), r3(r * 0.8), r3(h * 0.2)], at: [0, r3(-r * 0.55), h], op: 'cut' });
        if (p.fits === 'nut') shapes.push(prism('Nut pocket', ngon(6, S.flats + 0.3), -1, S.nut + 0.4, { op: 'cut' }), cyl('Screw hole', S.clear / 2, -1, Math.max(S.nut + 1, h * 0.75), { op: 'cut' }));
        if (p.fits === 'shaft') shapes.push({ name: 'Shaft hole', shape: 'group', op: 'cut', shapes: [cyl('Shaft', 3.1, -1, Math.min(h * 0.75, 12)), { name: 'Flat', shape: 'box', size: [10, 6, 40], at: [0, 4.6, 0], op: 'cut' }] });
        return { shapes, anchors: { top: { at: [0, 0, h] } } };
      },
    },
    {
      id: 'bearing', name: 'Ball bearing', group: 'Motion', about: 'a common bearing on z = 0; with op "cut" and a gap, the pocket it presses into.', anchors: ['top'],
      settings: { type: { about: '608: skateboards; 625: 5 mm shafts', choice: BEARINGS, default: '608' }, gap },
      make(p, ctx) {
        const [d, D, w] = BEARINGS[p.type], g = p.gap, ring = (D - d) * 0.13;
        if (ctx.op === 'cut') return { shapes: [cyl('Pocket', D / 2 + g, 0, w + 1)] };
        return { shapes: [cyl('Rings', D / 2 + g, 0, w, { round: 0.3 }), cyl('Bore', d / 2, -1, w + 1, { op: 'cut' }), ...[-1, w - 0.6].map((z) => ({ name: 'Groove', shape: 'lathe', profile: [[d / 2 + ring, z], [D / 2 - ring, z], [D / 2 - ring, z + 1.6], [d / 2 + ring, z + 1.6]], op: 'cut' })).map((n) => ({ ...n, shape: 'group', shapes: [cyl('Out', D / 2 - ring, n.profile[0][1], n.profile[2][1]), cyl('In', d / 2 + ring, n.profile[0][1] - 1, n.profile[2][1] + 1, { op: 'cut' })], profile: undefined }))], anchors: { top: { at: [0, 0, w] } } };
      },
    },
    {
      id: 'magnet-hole', name: 'Hole for a magnet', group: 'Holes', op: 'cut', about: 'a round pocket in the surface at z = 0 for a disc magnet.',
      settings: { width: { about: '', number: [2, 40], default: 6, unit: 'mm' }, height: { about: '', number: [0.5, 20], default: 2, unit: 'mm' }, gap: { ...gap, default: 0.1 } },
      make: (p) => ({ shapes: [cyl('Pocket', p.width / 2 + p.gap, -p.height - 0.2, 1)] }),
    },
    {
      id: 'spring', name: 'Coil spring', group: 'Motion', about: 'a coil standing on z = 0 (prints as one piece in nylon or resin; it gives a little).', anchors: ['top'],
      settings: { width: { about: '', number: [4, 80], default: 16, unit: 'mm' }, height: { about: '', number: [4, 150], default: 30, unit: 'mm' }, wire: { about: '', number: [0.8, 10], default: 2, unit: 'mm' }, turns: { about: '', number: [2, 14], default: 6 } },
      make(p) {
        const R = (p.width - p.wire) / 2, r = p.wire / 2, n = Math.min(256, Math.round(p.turns * 18)), H = p.height - p.wire, e = 0.8; // the ends lie flat
        const z = (t) => { const u = t * p.turns; return u < e ? 0 : u > p.turns - e ? H : (H * (u - e)) / (p.turns - 2 * e); };
        return { shapes: [{ name: 'Coil', shape: 'stroke', r, points: [...Array(n)].map((_, i) => { const t = i / (n - 1), a = TURN * p.turns * t; return [r3(R * Math.cos(a)), r3(R * Math.sin(a)), r3(r + z(t))]; }) }], anchors: { top: { at: [0, 0, p.height] } } };
      },
    },
    {
      id: 'eyelet', name: 'Eyelet', group: 'Mounting', about: 'a ring to hang something by, standing up from z = 0.', anchors: ['ring'],
      settings: { hole: { about: 'the opening', number: [1, 40], default: 4, unit: 'mm' }, wire: { about: '', number: [0.8, 12], default: 1.6, unit: 'mm' } },
      make: (p) => ({ shapes: [{ name: 'Ring', shape: 'torus', R: r3(p.hole / 2 + p.wire / 2), r: p.wire / 2, at: [0, 0, r3(p.hole / 2 + p.wire * 0.6)], turn: [90, 0, 0] }], anchors: { ring: { at: [0, 0, r3(p.hole / 2 + p.wire * 0.6)] } } }),
    },
    {
      id: 'bracket', name: 'Angle bracket', group: 'Mounting', about: 'an L with screw holes and a rib: one leg on z = 0 toward -y, the other up at y = 0.',
      settings: { width: { about: '', number: [8, 120], default: 20, unit: 'mm' }, leg: { about: '', number: [10, 150], default: 30, unit: 'mm' }, up: { about: 'the other leg', number: [10, 150], default: 30, unit: 'mm' }, thick: { about: '', number: [1.5, 15], default: 3, unit: 'mm' }, size: size('M4'), rib: { about: '', flag: true, default: true } },
      make(p) {
        const t = p.thick, S = SIZES[p.size], hr = r3(S.clear / 2 + 0.1), w = p.width, shapes = [
          { name: 'Leg', shape: 'box', size: [w, p.leg, t], round: r3(Math.min(1, t / 3)), at: [0, -p.leg / 2, t / 2] }, { name: 'Upright', shape: 'box', size: [w, t, p.up], round: r3(Math.min(1, t / 3)), at: [0, -t / 2, p.up / 2], blend: r3(t * 0.8) }];
        if (p.rib) { const a = Math.min(p.leg, p.up) * 0.42; shapes.push({ name: 'Rib', shape: 'extrude', outline: [[-t * 0.6, t * 0.6], [-t - a, t * 0.6], [-t * 0.6, t + a]].map((q) => q.map(r3)), h: r3(Math.max(1.5, t * 0.7)), turn: [90, 0, 90], at: [0, 0, 0] }); }
        shapes.push({ name: 'Leg hole', shape: 'cylinder', r: hr, h: t * 4, at: [0, r3(-p.leg * 0.72), 0], op: 'cut' }, { name: 'Upright hole', shape: 'cylinder', r: hr, h: t * 6, at: [0, 0, r3(p.up * 0.72)], turn: [90, 0, 0], op: 'cut' });
        return { shapes };
      },
    },
    {
      id: 'hook', name: 'Hook', group: 'Handles', about: 'a wall hook: its plate\'s back on y = 0, standing on z = 0, the hook toward -y.',
      settings: { height: { about: '', number: [15, 150], default: 50, unit: 'mm' }, reach: { about: '', number: [8, 80], default: 25, unit: 'mm' }, thick: { about: '', number: [3, 20], default: 6, unit: 'mm' }, size: size('M4') },
      make(p) {
        const h = p.height, t = p.thick, R = p.reach / 2, z = R + t / 2, y0 = -t * 0.6, arc = [...Array(13)].map((_, i) => { const a = Math.PI * (i / 12); return [0, r3(y0 - R + R * Math.cos(a)), r3(z - R * Math.sin(a))]; }), hr = r3(SIZES[p.size].clear / 2 + 0.1);
        return { shapes: [{ name: 'Plate', shape: 'box', size: [t * 2.4, t * 0.7, h], round: r3(t * 0.25), at: [0, -t * 0.35, h / 2] }, { name: 'Hook', shape: 'stroke', r: t / 2, points: [[0, y0, r3(z + h * 0.15)], ...arc, [0, r3(y0 - 2 * R), r3(z + h * 0.14)]], blend: r3(t * 0.3) }, { name: 'Tip', shape: 'sphere', r: r3(t * 0.62), at: [0, r3(y0 - 2 * R), r3(z + h * 0.15)], blend: r3(t * 0.2) },
          { name: 'Back', shape: 'box', size: [t * 6, t * 4, h * 3], at: [0, t * 2, 0], op: 'cut' }, ...[0.62, 0.88].map((k) => ({ name: 'Screw hole', shape: 'cylinder', r: hr, h: t * 6, at: [0, 0, r3(h * k)], turn: [90, 0, 0], op: 'cut' }))] };
      },
    },
  ],
};
function top0(S) { return r3(S.nut * 0.9); }
