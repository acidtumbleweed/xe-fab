// Starting recipes for parts made from shapes (sculpt.js): a game piece, a model kit (an original little robot) and a
// posable doll. The kit and the doll share one skeleton of ball joints: the part further from the body carries a ball
// on a neck, the part nearer it a socket (a rounded housing with a hollow for the ball plus a gap, an opening the neck
// swings in, and a slot so it flexes to snap in). Gaps and walls follow how it's made (the process a print service
// offers), not the size, so a bigger or smaller figure still fits together; every body starts clear of the joint housing
// above it. The values are the services' usual tolerances for separate parts that fit together, not tuned on a print.

import { DOLL_HEIGHT, fashionDoll } from './fashion-doll.js';

export const PRESETS = [
  { key: 'character', name: 'Character', note: 'A dressed figure from the library, to change piece by piece: hair, clothes, pose, things to hold.', height: [28, 300, 75] },
  { key: 'piece', name: 'Game piece', note: 'One piece on a round base: a pawn to reshape.', height: [20, 120, 30] },
  { key: 'kit', name: 'Model kit', note: 'An original robot in 13 parts on ball joints.', height: [80, 300, 120] },
  { key: 'doll', name: 'Posable doll', note: 'A doll in 13 parts on ball joints, like an artist\'s mannequin.', height: [90, 300, 140] },
  { key: 'fashion', name: 'Fashion doll', note: 'A realistic woman to dress, one colour all over, with a sculpted face and a bald head for a wig: 14 parts on ball joints, hands and feet too.', height: [200, 400, DOLL_HEIGHT] },
  { key: 'joints', name: 'Joint test', note: 'Sockets at five gaps for the figure\'s small, middle and large joints, with a ball for each: order it with the figure, or first.', height: [80, 300, 140], figure: true },
];
for (const p of PRESETS) if (['kit', 'doll', 'fashion'].includes(p.key)) p.joints = true;

// How a print service can make it: the order's material (order-form.js MATERIALS) and a line for the New sheet.
export const PROCESSES = {
  nylon: { name: 'Nylon (MJF or SLS)', material: 'Nylon PA12 (MJF/SLS)', note: 'tough and a little springy: the best for joints that snap together and get moved a lot' },
  resin: { name: 'Resin (SLA)', material: 'Resin (SLA)', note: 'the finest detail; ask for a tough resin, as standard resin can crack when a socket flexes' },
  fdm: { name: 'Filament (FDM)', material: 'PLA', note: 'the cheapest; layer lines show and small parts are weaker' },
};

const r2 = (n) => Math.round(n * 100) / 100;
const P = (v) => v.map(r2);

// What a process needs: the gap round a ball, the housing's wall, the space between parts, the least ball and neck, the
// flex slot's width.
const FITS = {
  nylon: { gap: 0.25, wall: 1.2, clear: 0.6, ball: 2, neck: 1, slot: 0.6 },
  resin: { gap: 0.2, wall: 1.2, clear: 0.5, ball: 1.6, neck: 0.8, slot: 0.5 },
  fdm: { gap: 0.35, wall: 1.6, clear: 0.8, ball: 2.2, neck: 1, slot: 0.8 },
};

export const usualGap = (process) => (FITS[process] || FITS.nylon).gap;

// The settings a preset is made with: height in range, the process, and the joints' gap (a figure's, or the joint
// test's middle one: the person's own, from a test, or the process's usual).
function settings(key, { height, process = 'nylon', gap } = {}) {
  const preset = PRESETS.find((p) => p.key === key);
  if (!preset) return null;
  const [lo, hi, dflt] = preset.height;
  const proc = FITS[process] ? process : 'nylon';
  const g = Number(gap) > 0 ? Math.min(0.6, Math.max(0.05, Math.round(Number(gap) * 100) / 100)) : FITS[proc].gap;
  return { preset, h: Math.min(hi, Math.max(lo, Number(height) || dflt)), process: proc, fit: { ...FITS[proc], gap: g } };
}

// → a recipe, or null for an unknown preset. height: the whole figure's (or piece's) in mm; for the joint test, the
// figure's it is for.
export function presetBuild(key, options = {}) {
  const set = settings(key, options);
  if (!set) return null;
  if (key === 'piece') return piece(set.h);
  if (key === 'character') return character(set.h);
  if (key === 'joints') return jointTest(set.h, set.fit);
  if (key === 'fashion') return fashionDoll(set.h, set.fit);
  return figure(key, set.h, set.fit);
}

// The project's notes for a preset: what it was made for and how to use it.
export function presetNotes(key, options = {}) {
  const set = settings(key, options);
  if (!set || key === 'piece') return '';
  if (key === 'character') return `A figure from the library, ${set.h} mm tall, made in ${PROCESSES[set.process].name}. It prints as one piece${set.h < 60 && set.process !== 'resin' ? '; at this size, resin keeps its face and folds best' : ''}.`;
  const how = PROCESSES[set.process].name, g = set.fit.gap;
  if (key === 'joints') {
    const gaps = testGaps(g).map((v) => `${Math.round(v * 100)} = ${v.toFixed(2)} mm`).join(', ');
    const rows = testRows(set.h, set.fit).map((r) => `${r.label}: ${(2 * r.r).toFixed(1)} mm balls, for the ${r.joints}`).join('; ');
    return `Joint test for a ${set.h} mm figure made in ${how}. A row of sockets for each size of joint the figure has (${rows}), with a ball for each, its letter on the handle. ` +
      `The numbers in front are the gap round the ball in hundredths of a millimetre, the same in every row (${gaps}). ` +
      'Push each ball into every socket of its row and turn it: choose the socket it snaps into and that holds a pose without being hard to move. ' +
      'If one gap suits every row, make the figure with it (Joint gap in New…). If the small joints want a different gap from the big ones, ask the assistant to set the gaps joint by joint.';
  }
  if (key === 'fashion') {
    const s = set.h / DOLL_HEIGHT;
    return `Fashion doll for ${how}, ${set.h} mm tall, on ball joints with a gap of ${g.toFixed(2)} mm. In the model, knees and elbows bend about 70° before parts meet, the arms and legs turn on their slanted seams (she sits with her knees apart), the head turns all the way and nods a little, hands turn and bend about 50° toward the palm, and feet turn and point about 40°; not tried on a print. The wrist's pins are the thinnest part: don't force them. ` +
      `The head is bald for a wig: about ${Math.round(81 * s)} mm round (${(81 * s / 25.4).toFixed(1)} in), above the ears. Eyes are smooth for painting irises; brows and lips are for paint too. ` +
      'Small parts and paint: not for children under 3, and a toy to sell needs its own safety testing.';
  }
  return `Made for ${how}, ${set.h} mm tall. Ball joints with a gap of ${g.toFixed(2)} mm round each ball${g === FITS[set.process].gap ? ' (the usual for it)' : ''}. ` +
    'Order each part as it is; the balls snap into the sockets (warm nylon or tough resin first if one is tight).';
}

// Someone to begin with: everything on them is a library piece of its own.
function character(h) {
  const piece = (name, asset, more) => ({ name, shape: 'asset', asset, ...more }), worn = (name, color, wear) => ({ name, color, shapes: [piece(name, 'people/clothes', { of: 'Body', set: { wear } })] });
  return { format: 1, detail: 'normal', parts: [
    { name: 'Person', color: '#d9ad90', shapes: [piece('Body', 'people/body', { set: { height: h, figure: 'feminine', pose: 'relaxed' } }), piece('Head', 'people/head', { on: 'Body/neck', set: { figure: 'feminine' } })] },
    { name: 'Hair', color: '#4a2f1c', shapes: [piece('Hair', 'people/hair', { of: 'Head', set: { style: 'shoulder' } })] },
    worn('Shirt', '#ece6d8', ['shirt']), worn('Trousers', '#4e4a45', ['trousers']), worn('Boots', '#5b3b22', ['boots']),
  ] };
}

const testGaps = (g) => [-0.1, -0.05, 0, 0.05, 0.1].map((d) => Math.max(0.05, Math.round((g + d) * 100) / 100));

// The joint sizes a figure has (ball radius at 122 mm tall, before the process's least): S for elbows and ankles, M for
// shoulders and knees, L for the waist (the neck and hips are between M and L).
const JOINT_SIZES = [['S', 2.6, 'elbows and ankles'], ['M', 3, 'shoulders and knees'], ['L', 3.6, 'waist (the neck and hips are a little smaller)']];

// The rows a joint test has at this height: a size whose ball comes out the same as the one before (the process's
// least ball, on a small figure) is left out.
function testRows(height, fit) {
  const s = height / 122, rows = [];
  for (const [label, r0, joints] of JOINT_SIZES) {
    const r = r2(Math.max(fit.ball, r0 * s));
    if (!rows.length || r > rows[rows.length - 1].r + 0.04) rows.push({ label, r, joints });
    else rows[rows.length - 1].joints += ', ' + joints;
  }
  return rows;
}

// A plate with a row of five sockets for each joint size (S, M, L, front to back), the gaps engraved in front of the
// first row (hundredths of a mm, the same in every row) and each row's letter at its left; a ball on a handle for each
// size, its letter on top, sitting in the middle socket of its row.
function jointTest(height, fit) {
  const gaps = testGaps(fit.gap), gmax = Math.max(...gaps), rows = testRows(height, fit);
  for (const row of rows) { row.neck = Math.max(fit.neck, row.r * 0.5); row.R = row.r + gmax + fit.wall; }
  const big = rows[rows.length - 1].R, t = 2.5, pitch = 2 * big + 3, size = fit.wall >= 1.6 ? 4 : 3; // FDM: bigger numbers
  const xs = gaps.map((_, i) => (i - 2) * pitch);
  let y = 0;
  rows.forEach((row, k) => { if (k) y += rows[k - 1].R + row.R + 3; row.y = y; row.zc = t + row.R - 0.8; });
  const front = -(rows[0].R + 2 + size + 1.5), back = y + big + 1.5, left = xs[0] - big - size - 3, right = xs[4] + big + 1.5;
  const shapes = [{ name: 'Plate', shape: 'box', size: P([right - left, back - front, t]), round: 0.8, at: P([(left + right) / 2, (front + back) / 2, t / 2]) }];
  gaps.forEach((g, i) => shapes.push({ name: `Gap ${i + 1}`, shape: 'text', text: String(Math.round(g * 100)), size, stroke: size === 4 ? 0.8 : 0.6, depth: 1.2, at: P([xs[i], -(rows[0].R + 1.5 + size / 2), t]), op: 'cut' }));
  for (const row of rows) {
    shapes.push({ name: `Row ${row.label}`, shape: 'text', text: row.label, size, stroke: size === 4 ? 0.8 : 0.6, depth: 1.2, at: P([xs[0] - row.R - 1.5 - size / 2, row.y, t]), op: 'cut' });
    gaps.forEach((g, i) => {
      const R = row.r + g + fit.wall, open = Math.min(0.85 * row.r, row.neck + g + 0.6), at = [xs[i], row.y, row.zc], n = `${row.label}${i + 1}`;
      shapes.push(
        { name: `Housing ${n}`, shape: 'sphere', r: r2(R), at: P(at), blend: 0.8 },
        { name: `Socket ${n}`, shape: 'sphere', r: r2(row.r + g), at: P(at), op: 'cut' },
        { name: `Opening ${n}`, shape: 'capsule', from: P(at), to: P([at[0], at[1], row.zc + R + 2]), r: r2(open), op: 'cut' },
        { name: `Slot ${n}`, shape: 'box', size: P([fit.slot, 2 * R + 1, R + 0.5]), at: P([at[0], at[1], row.zc + (R + 0.5) / 2]), op: 'cut' },
      );
    });
  }
  const balls = rows.map((row) => {
    const R = row.r + gaps[2] + fit.wall, at = [xs[2], row.y, row.zc], start = row.zc + R + fit.clear, hr = r2(Math.max(3, 1.2 * row.r)), hs = Math.min(size, hr * 1.1);
    return { name: `Ball ${row.label}`, color: '#3d6fb6', shapes: [
      { name: 'Ball', shape: 'sphere', r: row.r, at: P(at) },
      { name: 'Neck', shape: 'capsule', from: P(at), to: P([at[0], at[1], start + 0.5]), r: r2(row.neck), blend: 0.5 },
      { name: 'Handle', shape: 'cylinder', r: hr, h: 3, round: 0.6, at: P([at[0], at[1], start + 1.5]) },
      { name: 'Size', shape: 'text', text: row.label, size: r2(hs), stroke: r2(Math.max(0.6, hs / 6)), depth: 1.2, at: P([at[0], at[1], start + 3]), op: 'cut' },
    ] };
  });
  return { format: 1, detail: 'fine', parts: [{ name: 'Socket plate', color: '#b8b8c0', shapes }, ...balls] };
}

function piece(h) {
  const s = h / 30;
  return { format: 1, detail: 'normal', parts: [{ name: 'Piece', color: '#b8b8c0', shapes: [
    { name: 'Base', shape: 'cylinder', r: r2(12.5 * s), h: r2(3 * s), round: r2(0.8 * s), at: [0, 0, r2(1.5 * s)] },
    { name: 'Body', shape: 'lathe', profile: [[7, 3], [6, 6], [3.5, 14], [3, 18], [5, 20], [3, 21.5]].map(([r, z]) => [r2(r * s), r2(z * s)]), blend: r2(1 * s) },
    { name: 'Head', shape: 'sphere', r: r2(4.5 * s), at: [0, 0, r2(25 * s)], blend: r2(1.2 * s) },
  ] }] };
}

// ---- The kit and the doll ------------------------------------------------------------------------------------------

// The skeleton at 122 mm tall (feet on z = 0, facing -y): joints {at, r (ball), up (the outer part is above it)}.
// x of the shoulders and elbows differs: the kit's chest is wider.
function skeleton(kit) {
  const sx = kit ? 15.5 : 13, ex = kit ? 16 : 13.5;
  return {
    neck: { at: [0, 0, 96], r: 3.2, up: true },
    waist: { at: [0, 0, 68], r: 3.6 },
    shoulder: { at: [sx, 0, 90], r: 3 },
    elbow: { at: [ex, 0, 67], r: 2.6 },
    hip: { at: [5.2, 0, 52], r: 3.2 },
    knee: { at: [5.5, 0, 30], r: 3 },
    ankle: { at: [5.6, 0, 9.5], r: 2.6 },
  };
}

function figure(key, height, fit) {
  const kit = key === 'kit';
  const s = height / 122;
  const sk = skeleton(kit);
  // Joints at this size: the centre, ball, housing and neck radii, and which way the outer part goes (+1 up, -1 down).
  const J = {};
  for (const [name, j] of Object.entries(sk)) {
    const r = Math.max(fit.ball, j.r * s);
    const R = r + fit.gap + fit.wall, at = j.at.map((v) => v * s);
    // A pair (left and right) keeps its housings apart at the middle, however small the figure.
    if (at[0]) at[0] = Math.max(at[0], R + fit.clear / 2 + 0.1);
    J[name] = { at, r, R, neck: Math.max(fit.neck, r * 0.5), dir: j.up ? 1 : -1 };
  }
  // Small figures: the arms hang clear of the hip housings, and the shoulders stay over the elbows.
  {
    const arm = (kit ? 3.6 : 2.2) * s, least = J.hip.at[0] + J.hip.R + fit.clear + arm + 0.2;
    if (J.elbow.at[0] < least) { const d = least - J.elbow.at[0]; J.elbow.at[0] += d; J.shoulder.at[0] += d; }
  }
  const side = (j, x) => ({ ...j, at: [x * Math.abs(j.at[0]) || j.at[0], j.at[1], j.at[2]] });
  // Where the outer part's body may start: clear of the housing by the space between parts, plus its own end radius.
  const start = (j, end = 0) => j.at[2] + j.dir * (j.R + fit.clear + end);

  // The ball and its neck, on the outer part, reaching to its body at z = to.
  const ball = (name, j, to) => [
    { name: name + ' ball', shape: 'sphere', r: r2(j.r), at: P(j.at) },
    { name: name + ' neck', shape: 'capsule', from: P(j.at), to: P([j.at[0], j.at[1], to]), r: r2(j.neck), blend: 0.5 },
  ];
  // The housing on the inner part (added with the body), and the hollow, opening and slot (cut after it).
  const housing = (name, j) => ({ name: name + ' housing', shape: 'sphere', r: r2(j.R), at: P(j.at), blend: r2(kit ? 0.6 : Math.max(1.2, 0.3 * j.R)) });
  const socket = (name, j) => {
    const open = Math.min(0.85 * j.r, j.neck + fit.gap + 0.6);
    const away = [j.at[0], j.at[1], j.at[2] + j.dir * (j.R + 2)];
    return [
      { name: name + ' socket', shape: 'sphere', r: r2(j.r + fit.gap), at: P(j.at), op: 'cut' },
      { name: name + ' opening', shape: 'capsule', from: P(j.at), to: P(away), r: r2(open), op: 'cut' },
      { name: name + ' slot', shape: 'box', size: P([fit.slot, 2 * j.R + 1, j.R + 0.5]), at: P([j.at[0], j.at[1], j.at[2] + j.dir * (j.R + 0.5) / 2]), op: 'cut' },
    ];
  };

  const C = kit
    ? { body: '#d9dde3', trim: '#3d6fb6', joint: '#5b6270', head: '#d9dde3' }
    : { body: '#e6c7a8', trim: '#e6c7a8', joint: '#d8b493', head: '#e6c7a8' };
  const parts = [];

  // Head (outer part of the neck).
  {
    const j = J.neck, bottom = start(j);
    const shapes = kit
      ? (() => {
        const hh = 13 * s, c = bottom + hh / 2;
        return [
          { name: 'Helmet', shape: 'box', size: P([12 * s, 13 * s, hh]), round: r2(2.2 * s), at: P([0, 0, c]) },
          { name: 'Visor', shape: 'box', size: P([9 * s, 3 * s, 2.4 * s]), round: r2(0.6 * s), at: P([0, -6.5 * s, c + 1.2 * s]), op: 'cut' },
          { name: 'Crest', shape: 'extrude', outline: [[-4, 0], [4, 0], [0, 6]].map(([x, y]) => P([x * s, y * s])), h: r2(Math.max(1.2, 1.4 * s)), turn: [90, 0, 0], at: P([0, -1 * s, c + hh / 2 - 0.5 * s]) },
          ...ball('Neck', j, bottom + 0.5),
        ];
      })()
      : (() => {
        const rz = 9 * s, c = bottom + rz;
        return [
          { name: 'Head', shape: 'ellipsoid', size: P([7.2 * s, 7.8 * s, rz]), at: P([0, 0.4 * s, c]) },
          { name: 'Hair', shape: 'ellipsoid', size: P([7.8 * s, 8.2 * s, 8 * s]), at: P([0, 1.4 * s, c + 1.6 * s]), blend: r2(1.2 * s) },
          { name: 'Nose', shape: 'ellipsoid', size: P([0.9 * s, 1 * s, 1.4 * s]), at: P([0, -7.2 * s, c - 0.6 * s]), blend: r2(0.8 * s) },
          ...ball('Neck', j, bottom + 1),
        ];
      })();
    parts.push({ name: 'Head', color: C.head, shapes });
  }

  // Torso: housings for the neck, both shoulders and the waist.
  {
    const L = side(J.shoulder, 1), Rt = side(J.shoulder, -1);
    const body = kit
      ? [
        { name: 'Chest', shape: 'box', size: P([22 * s, 13 * s, 18 * s]), round: r2(2.5 * s), at: P([0, 0, 85 * s]) },
        { name: 'Abdomen', shape: 'box', size: P([15 * s, 10 * s, 8 * s]), round: r2(2 * s), at: P([0, 0, 73 * s]) },
        { name: 'Collar', shape: 'cylinder', r: r2(5 * s), h: r2(3 * s), at: P([0, 0, 94.5 * s]) },
        { name: 'Backpack', shape: 'box', size: P([14 * s, 6 * s, 14 * s]), round: r2(2 * s), at: P([0, 8.5 * s, 86 * s]) },
        { name: 'Shoulder bridge', shape: 'box', size: P([2 * J.shoulder.at[0], 7 * s, 5 * s]), round: r2(1.5 * s), at: P([0, 0, J.shoulder.at[2] + 1 * s]) },
      ]
      : [
        { name: 'Chest', shape: 'ellipsoid', size: P([10 * s, 6 * s, 11 * s]), at: P([0, 0, 84 * s]) },
        { name: 'Waist', shape: 'capsule', from: P([0, 0, 70 * s]), to: P([0, 0, 80 * s]), r: r2(6.4 * s), r2: r2(8 * s), blend: r2(4 * s) },
        { name: 'Shoulders', shape: 'capsule', from: P([-J.shoulder.at[0], 0, J.shoulder.at[2] + 1.5 * s]), to: P([J.shoulder.at[0], 0, J.shoulder.at[2] + 1.5 * s]), r: r2(3.6 * s), blend: r2(2 * s) },
      ];
    const marks = kit
      ? [{ name: 'Vents', shape: 'box', size: P([5 * s, 2 * s, 1.2 * s]), at: P([0, -6.5 * s, 86 * s]), repeat: { count: [1, 1, 3], step: [0, 0, 2.4 * s] }, op: 'cut' }]
      : [];
    parts.push({ name: 'Torso', color: C.body, shapes: [
      ...body,
      housing('Neck', J.neck), housing('Left shoulder', L), housing('Right shoulder', Rt), housing('Waist', J.waist),
      ...socket('Neck', J.neck), ...socket('Left shoulder', L), ...socket('Right shoulder', Rt), ...socket('Waist', J.waist),
      ...marks,
    ] });
  }

  // Hips (outer part of the waist): housings for both hips.
  {
    const j = J.waist, top = start(j), L = side(J.hip, 1), Rt = side(J.hip, -1);
    const body = kit
      ? [
        { name: 'Hips', shape: 'box', size: P([18 * s, 11 * s, 8 * s]), round: r2(2 * s), at: P([0, 0, top - 4 * s]) },
        { name: 'Front plate', shape: 'box', size: P([7 * s, 2 * s, 8 * s]), round: r2(0.8 * s), at: P([0, -6 * s, top - 6 * s]), turn: [-12, 0, 0] },
      ]
      : [{ name: 'Hips', shape: 'ellipsoid', size: P([8.5 * s, 5.5 * s, 5.5 * s]), at: P([0, 0, top - 5.5 * s]) }];
    parts.push({ name: 'Hips', color: kit ? C.trim : C.body, shapes: [
      ...body, housing('Left hip', L), housing('Right hip', Rt),
      ...socket('Left hip', L), ...socket('Right hip', Rt),
      ...ball('Waist', j, top - 1),
    ] });
  }

  // A limb segment: from the joint above (its ball) down to the joint below (its housing), or to a hand or a foot.
  const limb = (name, color, from, to, wide, deep, extra = []) => {
    const r0 = Math.min(wide, deep) / 2;
    const top = start(from, kit ? 0 : r0 * 0.75);
    const bottom = to ? to.at[2] : top - 10 * s;
    const x0 = from.at[0], x1 = to ? to.at[0] : x0;
    const body = kit
      ? [{ name, shape: 'box', size: P([wide, deep, top - bottom]), round: r2(Math.min(wide, deep) * 0.22), at: P([(x0 + x1) / 2, 0, (top + bottom) / 2]) }]
      : [{ name, shape: 'capsule', from: P([x0, 0, top]), to: P([x1, 0, bottom]), r: r2(r0 * 0.75), r2: r2(r0 * 0.62), blend: 1 }];
    const name0 = name.replace(/ (upper arm|forearm|thigh|shin)$/, '');
    return { name, color, shapes: [
      ...body,
      ...(to ? [housing(name0 + ' ' + to.name, to)] : []),
      ...extra,
      ...(to ? socket(name0 + ' ' + to.name, to) : []),
      ...ball(name0 + ' ' + from.name, from, kit ? top + from.dir * 0.5 : top),
    ] };
  };

  for (const [sideName, x] of [['Left', 1], ['Right', -1]]) {
    const sh = { ...side(J.shoulder, x), name: 'shoulder' }, el = { ...side(J.elbow, x), name: 'elbow' };
    const hp = { ...side(J.hip, x), name: 'hip' }, kn = { ...side(J.knee, x), name: 'knee' }, an = { ...side(J.ankle, x), name: 'ankle' };
    parts.push(limb(`${sideName} upper arm`, C.body, sh, el, (kit ? 6.5 : 5.6) * s, (kit ? 6.5 : 5.6) * s,
      kit ? [{ name: 'Shoulder armour', shape: 'box', size: P([7.5 * s, 9 * s, 6 * s]), round: r2(2 * s), at: P([el.at[0] + x * 0.8 * s, 0, start(sh) - 3.5 * s]) }] : []));
    // Forearm with its hand.
    {
      const top = start(el, kit ? 0 : 2.3 * s * 0.75), wrist = top - 13 * s, hx = el.at[0] + x * 0.4 * s;
      const hand = kit
        ? [{ name: 'Fist', shape: 'box', size: P([5 * s, 6 * s, 6 * s]), round: r2(1.6 * s), at: P([hx, 0, wrist - 2.5 * s]) },
          { name: 'Forearm', shape: 'box', size: P([7 * s, 7.5 * s, top - wrist]), round: r2(1.6 * s), at: P([el.at[0], 0, (top + wrist) / 2]) }]
        : [{ name: 'Forearm', shape: 'capsule', from: P([el.at[0], 0, top]), to: P([hx, 0, wrist]), r: r2(2.2 * s), r2: r2(1.7 * s), blend: 1 },
          { name: 'Hand', shape: 'ellipsoid', size: P([1.9 * s, 1.3 * s, 3.6 * s]), at: P([hx, -0.3 * s, wrist - 3 * s]), blend: r2(1 * s) },
          { name: 'Thumb', shape: 'capsule', from: P([hx - x * 0.6 * s, -0.8 * s, wrist - 1.5 * s]), to: P([hx - x * 1 * s, -1.8 * s, wrist - 3.6 * s]), r: r2(Math.max(0.7, 0.65 * s)), blend: r2(0.5 * s) }];
      parts.push({ name: `${sideName} forearm`, color: kit ? C.trim : C.body, shapes: [...hand, ...ball(`${sideName} elbow`, el, kit ? top - 0.5 : top)] });
    }
    parts.push(limb(`${sideName} thigh`, kit ? C.joint : C.body, hp, kn, (kit ? 8 : 7.6) * s, (kit ? 8.5 : 7.6) * s));
    parts.push(limb(`${sideName} shin`, C.body, kn, an, (kit ? 8.5 : 6.4) * s, (kit ? 9.5 : 6.4) * s,
      kit ? [{ name: 'Knee guard', shape: 'box', size: P([7 * s, 3 * s, 8 * s]), round: r2(1.2 * s), at: P([kn.at[0], -5 * s, start(kn) - 5 * s]) }] : []));
    // Foot, standing on z = 0, toes toward -y.
    {
      const top = start(an);
      const foot = kit
        ? [{ name: 'Foot', shape: 'box', size: P([8.5 * s, 16 * s, top]), round: r2(Math.min(1.5 * s, top / 2.2)), at: P([an.at[0], -2.5 * s, top / 2]) }]
        : [{ name: 'Foot', shape: 'box', size: P([6.2 * s, 14 * s, top]), round: r2(Math.min(1.8 * s, top / 2.2)), at: P([an.at[0], -2.5 * s, top / 2]) }];
      parts.push({ name: `${sideName} foot`, color: kit ? C.trim : C.body, shapes: [...foot, ...ball(`${sideName} ankle`, an, top - 0.5)] });
    }
  }

  return { format: 1, detail: 'normal', parts };
}
