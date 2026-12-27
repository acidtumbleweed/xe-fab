// A fashion doll (an original character, not a copy of any brand's): a grown woman about eight heads tall in a moulded-on
// high-necked bodysuit, with a sculpted face, a smooth bald head for a wig, hands and bare feet, in 10 parts. The body is one
// continuous form (lofts and ellipsoids) divided at the joints, so its surface runs on across every seam.
//
// Written in millimetres for a doll 284 mm tall, facing -y, feet on z = 0; k() scales it. Joints follow the process
// (`fit`, presets.js FITS) and don't scale below what it can make:
//   neck, shoulders and hips: the ball turns in its socket about the seam's own axis, the seam a plane through the joint;
//   elbows and knees: a cup round the socket's housing, cut back on the inside of the bend, and a slot the neck swings in.

import { distanceOf } from './sculpt.js';

export const DOLL_HEIGHT = 290;
const FORM = 284; // the crown's height in the shapes below

const r2 = (n) => Math.round(n * 100) / 100;
const add = (a, b, f = 1) => a.map((v, i) => v + b[i] * f);
const unit = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };

// A shape mirrored left to right.
function flip(n) {
  const x = (v) => [-v[0], v[1], v[2]], o = { ...n, name: n.name.replace('Left', 'Right') };
  if (n.at) o.at = x(n.at);
  if (n.turn) o.turn = [n.turn[0], -n.turn[1], -n.turn[2]];
  if (n.from) { o.from = x(n.from); o.to = x(n.to); }
  if (n.points) o.points = n.points.map(x);
  if (n.sections) o.sections = n.sections.map((s) => ({ ...s, at: x(s.at) }));
  if (n.outline) o.outline = n.outline.map(([a, b]) => [-a, b]);
  if (n.shapes) o.shapes = n.shapes.map(flip);
  return o;
}
const flipPart = (p) => ({ ...p, name: p.name.replace('Left', 'Right'), shapes: p.shapes.map(flip) });

export function fashionDoll(height, fit, colors = {}) {
  const s = height / FORM, k = (v) => r2(v * s);
  const K = (v) => v.map(k), R = (v) => v.map(r2);
  const C = { skin: '#e3b795', suit: '#2f7f86', ...colors };

  // Shapes, in the 284 mm doll's millimetres.
  const egg = (name, size, at, more = {}) => ({ name, shape: 'ellipsoid', size: K(size), at: K(at), ...more });
  const limb = (name, from, to, r, rEnd, more = {}) => ({ name, shape: 'capsule', from: K(from), to: K(to), r: k(r), r2: k(rEnd), ...more });
  const line = (name, points, r, more = {}) => ({ name, shape: 'stroke', points: points.map(K), r: k(r), ...more });
  const body = (name, rows, more = {}) => ({ name, shape: 'loft', sections: rows.map(([z, rx, front, back, cx = 0, cy = 0]) => ({ at: K([cx, cy, z]), size: K([rx, front, back]) })), ...more });
  const bl = (v) => ({ blend: k(v) });

  // ---- Joints ----------------------------------------------------------------------------------------------------
  // at: the centre; r: the ball; axis: which way the outer part goes from it. R: the housing round the socket.
  const joint = (at, r, axis) => {
    const ball = Math.max(fit.ball, r * s), house = ball + fit.gap + fit.wall;
    return { at: at.map((v) => v * s), r: ball, R: house, cup: house + fit.clear, neck: Math.max(fit.neck, ball * 0.52), axis: unit(axis) };
  };
  const J = {
    neck: joint([0, 1.2, 236], 3.8, [0, 0, 1]),
    shoulder: joint([24, 0.8, 228.4], 4, [Math.sin(1.13), 0, -Math.cos(1.13)]),
    elbow: joint([33, 1.4, 181], 2.8, [0.09, 0, -1]),
    hip: joint([14.2, 0.6, 149.5], 6, [Math.sin(0.87), 0, -Math.cos(0.87)]),
    knee: joint([11.8, 0, 79], 4.4, [0, 0, -1]),
  };
  // Everything beyond a plane (through the joint, `off` along d) in a block `wide` across and `deep`.
  const beyond = (name, j, d, off, wide, deep) => {
    const u = unit(d);
    // z of the block along d: a turn about x, then y.
    const rx = -Math.asin(Math.max(-1, Math.min(1, u[1]))), ry = Math.atan2(u[0], u[2]);
    return { name, shape: 'box', size: R([wide, wide, deep]), at: R(add(j.at, u, off + deep / 2)), turn: R([(rx * 180) / Math.PI, (ry * 180) / Math.PI, 0]), op: 'cut' };
  };
  const ball = (name, j, reach, d = j.axis) => [
    { name: `${name} ball`, shape: 'sphere', r: r2(j.r), at: R(j.at) },
    { name: `${name} neck`, shape: 'capsule', from: R(j.at), to: R(add(j.at, d, reach)), r: r2(j.neck), blend: 0.6 },
  ];
  const housing = (name, j) => ({ name: `${name} housing`, shape: 'sphere', r: r2(j.R), at: R(j.at) });
  const socket = (name, j, wide = false) => { // wide: room to tilt as well as turn
    const open = wide ? 0.85 * j.r : Math.min(0.85 * j.r, j.neck + fit.gap + 0.5), u = j.axis, ry = (Math.atan2(u[0], u[2]) * 180) / Math.PI;
    return [
      { name: `${name} socket`, shape: 'sphere', r: r2(j.r + fit.gap), at: R(j.at), op: 'cut' },
      { name: `${name} opening`, shape: 'capsule', from: R(j.at), to: R(add(j.at, u, j.R + 2)), r: r2(open), op: 'cut' },
      { name: `${name} slot`, shape: 'box', size: R([fit.slot, 2 * j.R + 1, j.R + 0.5]), at: R(add(j.at, u, (j.R + 0.5) / 2)), turn: R([0, ry, 0]), op: 'cut' },
    ];
  };
  // A bend's slot: the neck's way from straight on round to the inside (side: +1 toward +y, -1 toward -y), in the plane
  // the limb hangs in.
  const bend = (name, j, side) => {
    const w = j.neck + fit.gap + 0.1, L = j.R + 1.5;
    return [0.3, 0.6, 0.9, 1.2, 1.5].map((a, i) => ({ name: `${name} bend ${i + 1}`, shape: 'capsule', from: R(j.at), to: R(add(j.at, [j.axis[0], -side * j.axis[2] * Math.sin(a), j.axis[2] * Math.cos(a)], L)), r: r2(w), op: 'cut' }));
  };

  // ---- The body ---------------------------------------------------------------------------------------------------
  const pair = (list) => [...list, ...list.map(flip)];
  const seat = pair([egg('Left seat', [12, 10.6, 11.6], [10.8, 9.2, 150.5], bl(5))]);
  // The upper chest slopes forward from the collarbone, all across, so the bust's top runs into it without an edge.
  const trunk = [
    body('Trunk', [
      [136, 10, 9, 12.4, 0, 0.8], [142, 20, 11.4, 15], [148, 26.6, 12.4, 16.8, 0, 0.5], [154, 28.6, 12.6, 17.2, 0, 0.6], [161, 27.4, 12.3, 16, 0, 0.1], [170, 22.6, 11.2, 13, 0, -0.8], [178, 19.2, 10.5, 11, 0, -1.4],
      [185, 17.5, 10, 10.2, 0, -1.4], [193, 18.3, 10.3, 10.5, 0, -0.9], [203, 20.6, 11.6, 11.4, 0, 0], [212, 22.6, 12.6, 12.3, 0, 0.7], [219, 22.8, 13.1, 12.3, 0, 1], [225, 21.8, 11.6, 11.8, 0, 0.9], [231, 19, 9.2, 10.4, 0, 0.8], [236, 13.2, 7, 8.8], [240.5, 8.6, 6.9, 7.6, 0, 0.8], [243, 7.6, 6.9, 7.2, 0, 1],
    ], { round: k(1.2) }),
    egg('Bust bridge', [6, 4.2, 7], [0, -7.4, 211], bl(6)),
    ...pair([
      egg('Left bust', [8.8, 8.6, 10], [9.4, -7.4, 210], { turn: [-14, 0, 0], ...bl(8) }),
      limb('Left shoulder line', [8, 1, 233.4], [23.6, 0.8, 228.8], 5.8, 6.6, bl(5)),
    ]),
    ...seat,
  ];
  const thigh = body('Left thigh', [
    [79, 7.4, 7.9, 7.5, 11.8, 0], [86, 8.1, 8.7, 8, 12, -0.2], [97, 9.9, 10.2, 9.6, 12.3, -0.3], [112, 12, 12.1, 12, 12.9, -0.2], [126, 13.3, 13.1, 13.8, 13.7, 0], [138, 14, 13.5, 15.6, 14.4, 0.4], [150, 14, 13, 16.4, 14.8, 0.6], [159, 12.6, 12, 15.4, 15, 0.6], [167, 9.6, 10, 11.6, 15, 0.6],
  ], { round: k(4), ...bl(4) });
  const upperArm = body('Left upper arm', [
    [180, 5.2, 5.3, 5.3, 33, 1.4], [188, 5.4, 5.6, 5.5, 32, 1.3], [200, 6, 6.4, 6.4, 30.3, 1.1], [212, 6.6, 7, 7, 28.4, 0.9], [221, 7, 7.2, 7.2, 26.4, 0.8], [228.6, 6.9, 7.1, 7.1, 24.8, 0.8], [233.4, 4.8, 4.9, 4.9, 23.7, 0.8],
  ], { round: k(3), ...bl(3) });
  const shoulderCap = { name: 'Left shoulder cap', shape: 'sphere', r: r2(Math.max(7.4 * s, J.shoulder.cup + 1.1)), at: R(J.shoulder.at), blend: k(2) };

  // A loft without what's under a height (the torso needs only the tops of the limbs).
  const above = (n, z) => ({ ...n, sections: n.sections.filter((q) => q.at[2] >= z * s) });
  const half = fit.clear / 2, parts = [];
  // Torso: the trunk with the tops of the limbs, as far as the seams; then the housings, the sockets last.
  parts.push({ name: 'Torso', color: C.suit, shapes: [
    ...trunk, ...pair([shoulderCap, above(thigh, 116)]),
    { name: 'Collar', shape: 'torus', R: k(7.2), r: k(0.75), at: K([0, 1, 242.2]), blend: k(0.3) },
    ...pair([
      beyond('Left hip seam', J.hip, J.hip.axis, -half, 90 * s, 60 * s),
      // (Only round the shoulder: the ribs under it reach further out than the seam.)
      { name: 'Left shoulder seam', shape: 'group', op: 'cut', shapes: [
        { name: 'Left arm room', shape: 'sphere', r: r2(shoulderCap.r + fit.clear + 3.5 * s), at: shoulderCap.at },
        { ...beyond('Left arm side', J.shoulder, J.shoulder.axis, -half, 4 * shoulderCap.r, 3 * shoulderCap.r), op: 'intersect' },
      ] },
      housing('Left hip', J.hip), housing('Left shoulder', J.shoulder),
    ]),
    ...socket('Neck', J.neck, true),
    ...pair([...socket('Left hip', J.hip), ...socket('Left shoulder', J.shoulder)]),
  ] });

  // The seam's far side: what the torso keeps cut away, and room for its housing.
  const far = (name, j, wide, deep) => [
    beyond(`${name} seam`, j, j.axis.map((v) => -v), -half, wide, deep),
    { name: `${name} cup`, shape: 'sphere', r: r2(j.cup), at: R(j.at), op: 'cut' },
  ];
  // The top of a forearm or shin: a cup round the housing with a level rim, falling away on the inside of the bend
  // (side); and where the skin of the limb above ends: just clear of the rim, rising on the inside.
  const RIM = 0.1, outer = (j, least) => Math.max(least * s, j.cup + 1.1);
  const cup = (name, j, side) => [
    { name: `${name} cup`, shape: 'sphere', r: r2(j.cup), at: R(j.at), op: 'cut' },
    beyond(`${name} rim`, j, [0, 0, 1], RIM * j.cup, 5 * j.cup, 4 * j.cup),
    beyond(`${name} bend room`, j, [0, side * Math.sin(0.78), Math.cos(0.78)], RIM * j.cup * Math.cos(0.78), 5 * j.cup, 4 * j.cup),
  ];
  const skinEnd = (name, j, side) => {
    const h = RIM * j.cup + fit.clear;
    return [beyond(`${name} end`, j, [0, 0, -1], -h, 5 * j.cup, 5 * j.cup), beyond(`${name} end inside`, j, [0, side * Math.sin(0.38), -Math.cos(0.38)], -h * Math.cos(0.38), 5 * j.cup, 5 * j.cup)];
  };
  const kneeOut = outer(J.knee, 7.8), elbowOut = outer(J.elbow, 5.5);

  // Thigh, with the knee's housing.
  const hipSkin = [
    { ...trunk[0], sections: trunk[0].sections.filter((q) => q.at[2] <= 186 * s && q.at[2] >= 147 * s) }, ...seat, thigh,
  ];
  const thighPart = { name: 'Left thigh', color: C.skin, shapes: [
    ...hipSkin,
    egg('Left knee front', [5, 3.8, 5.4], [11.8, -4.8, 82.5], bl(3)),
    { name: 'Left inside', shape: 'box', size: R([80 * s, 80 * s, 120 * s]), at: R([-40 * s + Math.max(0.35, 0.4 * s), 0, 130 * s]), op: 'cut' },
    ...skinEnd('Left knee skin', J.knee, 1),
    ...far('Left hip', J.hip, 110 * s, 60 * s),
    housing('Left knee', J.knee),
    ...ball('Left hip', J.hip, J.hip.cup + 1.5),
    ...socket('Left knee', J.knee), ...bend('Left knee', J.knee, 1),
  ] };
  parts.push(thighPart, flipPart(thighPart));

  // Shin and foot.
  const kn = J.knee;
  const shin = { name: 'Left shin', color: C.skin, shapes: [
    { name: 'Left knee round', shape: 'sphere', r: r2(kneeOut), at: R(kn.at) },
    body('Left shin', [
      [9, 4, 4.3, 5, 11.2, 1.6], [14, 3.9, 4.2, 4.8, 11.2, 1.2], [22, 4.2, 4.3, 4.6, 11.3, 0.9], [34, 5.6, 5.1, 6.4, 11.5, 0.8], [47, 7.8, 6.4, 9.6, 11.7, 0.8], [58, 8.7, 7, 10.8, 11.8, 0.6], [68, 8.2, 7.3, 9.2, 11.8, 0.2], [78, 7.6, 7.9, 7.2, 11.8, 0],
    ], { round: k(2), ...bl(3) }),
    egg('Left kneecap', [3.7, 2.6, 4.2], [11.8, -6.6, 75.4], bl(2.5)),
    egg('Left ankle outside', [1.7, 1.9, 1.9], [14.4, 1.6, 11.4], bl(1.6)),
    egg('Left ankle inside', [1.7, 1.9, 1.9], [8.2, 1, 12.4], bl(1.6)),
    egg('Left heel', [4.1, 4.8, 4.6], [11.2, 3.6, 4.3], bl(2.5)),
    limb('Left instep', [11.2, -1.5, 9], [11.8, -17, 4.2], 4, 3.1, bl(3)),
    limb('Left outer edge', [12.6, 2, 3.2], [14.4, -17, 2.7], 2.9, 2.6, bl(2.5)),
    egg('Left ball of the foot', [5.4, 6, 2.9], [11.9, -18, 2.8], bl(2.5)),
    ...[[7.1, -25.4, 2.05, 3.7, 2], [9.9, -25.6, 1.5, 3.4, 1.7], [12.2, -24.6, 1.4, 3.2, 1.6], [14.2, -23, 1.3, 3, 1.5], [15.9, -20.9, 1.25, 2.8, 1.4]]
      .map(([x, y, rx, ry, rz], i) => egg(`Left toe ${i + 1}`, [rx, ry, rz], [x + 1, y, rz], { ...bl(0.7), turn: [0, 0, -4 - i * 2] })),
    { name: 'Left sole', shape: 'box', size: R([40 * s, 70 * s, 10 * s]), at: R([10.5 * s, -8 * s, -5 * s]), op: 'cut' },
    ...cup('Left knee', kn, 1),
    ...ball('Left knee', kn, kn.cup + 1.5),
  ] };
  parts.push(shin, flipPart(shin));

  // Upper arm, with the elbow's housing.
  const el = J.elbow;
  const arm = { name: 'Left upper arm', color: C.skin, shapes: [
    { ...upperArm, blend: 0 }, shoulderCap, trunk.find((n) => n.name === 'Left shoulder line'),
    { ...trunk[0], name: 'Rib room', blend: 0, sections: trunk[0].sections.map((q) => ({ at: q.at, size: q.size.map((v) => r2(v + fit.clear + 2.4 * s)) })), op: 'cut' },
    ...skinEnd('Left elbow skin', el, -1),
    ...far('Left shoulder', J.shoulder, 40 * s, 40 * s),
    housing('Left elbow', el),
    ...ball('Left shoulder', J.shoulder, J.shoulder.cup + 0.6),
    ...socket('Left elbow', el), ...bend('Left elbow', el, -1),
  ] };
  parts.push(arm, flipPart(arm));

  // Forearm and hand, the palm toward the thigh.
  const finger = (name, y, z, len, r, lean) => {
    return [line(`Left ${name}`, [[37.7, y, z + 1], [37.8, y + lean * 0.3, z - len * 0.35], [37.4, y + lean * 0.7, z - len * 0.7], [36.6, y + lean, z - len]], r, bl(0.5))];
  };
  const forearm = { name: 'Left forearm', color: C.skin, detail: 'normal', shapes: [
    { name: 'Left elbow round', shape: 'sphere', r: r2(elbowOut), at: R(el.at) },
    body('Left forearm', [
      [129, 1.8, 3.4, 3.1, 37.6, -1.7], [134, 2.3, 3.2, 3.2, 37.4, -1.6], [140, 2.6, 3.4, 3.3, 37, -1.2], [148, 3.3, 3.9, 3.9, 36.3, -0.6], [160, 4.6, 5.1, 5.1, 35.1, 0.4], [170, 5.4, 5.8, 5.7, 34, 1.1], [180, 5.3, 5.5, 5.5, 33, 1.4],
    ], { round: k(1), ...bl(2) }),
    body('Left palm', [[124.6, 1.6, 4.2, 3.7, 37.6, -1.7], [128, 1.9, 4.4, 3.8, 37.7, -1.7], [132, 2.1, 4, 3.6, 37.6, -1.6], [136, 2.3, 3.3, 3.3, 37.3, -1.5]], { round: k(1.2), ...bl(1.6) }),
    ...finger('index', -4.7, 126, 10.2, 1.08, -0.5), ...finger('middle', -2.6, 125.6, 11.4, 1.1, -0.1), ...finger('ring', -0.5, 125.8, 10.5, 1.06, 0.3), ...finger('little', 1.4, 126.6, 8.4, 0.98, 0.8),
    limb('Left thumb', [37.1, -4, 132.4], [35.9, -7, 127.4], 1.55, 1.25, bl(1.4)), limb('Left thumb tip', [35.9, -7, 127.4], [35.5, -7.6, 122.8], 1.25, 0.95, bl(0.4)),
    ...cup('Left elbow', el, -1),
    ...ball('Left elbow', el, el.cup + 1.3),
  ] };
  parts.push(forearm, flipPart(forearm));

  // ---- Head and neck ------------------------------------------------------------------------------------------------
  // Bald and smooth, for a wig. The features are soft swellings and hollows; brows, lashes, irises and lips are paint's.
  const eye = { at: [4.6, -6.75, 270.3], r: 2.9 };
  // An outline (x, z) rounded through its points, but for its corners (by index).
  const between = (p, b, u, c, corner) => { const w = corner ? 0.02 : 1 / 16; return [0, 1].map((q) => (0.5 + w) * (p[q] + b[q]) - w * (u[q] + c[q])); };
  const rounded = (pts, corners = []) => pts.flatMap((p, i) => { const n = pts.length; return [p, between(p, pts[(i + 1) % n], pts[(i + n - 1) % n], pts[(i + 2) % n], corners.includes(i) || corners.includes((i + 1) % n))]; });
  // A line through its points as a curve.
  const curve = (pts) => pts.flatMap((p, i) => { if (i === pts.length - 1) return [p]; const a = pts[Math.max(0, i - 1)], b = pts[i + 1], c = pts[Math.min(pts.length - 1, i + 2)]; return [0, 0.25, 0.5, 0.75].map((t) => p.map((v, q) => 0.5 * (2 * v + (b[q] - a[q]) * t + (2 * a[q] - 5 * v + 4 * b[q] - c[q]) * t * t + (3 * v - a[q] - 3 * b[q] + c[q]) * t ** 3))); });
  // Cut or kept straight back (along y) through an outline.
  const prism = (name, outline, y, z, more) => ({ name, shape: 'extrude', outline: outline.map(([u, v]) => K([u, v])), h: k(8), turn: [90, 0, 0], at: K([0, y, z]), ...more });
  const lids = rounded([[-2.4, -0.5], [-1.7, 0.34], [-0.7, 0.9], [0.5, 0.98], [1.6, 0.66], [2.45, 0.16], [1.8, -0.56], [0.8, -0.96], [-0.4, -1.04], [-1.6, -0.86]], [0, 5]);
  // The head's own form, by its profile: a round forehead, a dip at the bridge, the nose well out, lips and chin
  // stepping back from it, the eyes set back and round the side, the jaw running up to the ear.
  const form = [
    egg('Skull', [11.3, 13.2, 12.6], [0, 1.9, 274.3]),
    body('Face', [
      [254.6, 2.4, 4.4, 3, 0, -6], [256.2, 4, 6, 5, 0, -5], [259, 6.2, 7.2, 7, 0, -3.6], [262, 8, 8.9, 8.4, 0, -2.2], [266, 9.4, 9.9, 9.4, 0, -1], [270, 10.1, 10, 10, 0, -0.5], [274, 10.3, 10.6, 10, 0, 0], [278, 9.8, 10.3, 10, 0, 0], [282, 7.8, 8, 8, 0, 0], [285, 4, 3.6, 4, 0, 0],
    ], { round: k(1.6), ...bl(3) }),
    egg('Chin', [2.1, 2.1, 1.9], [0, -9.4, 256.5], bl(3)),
    ...pair([
      limb('Left jaw', [1.6, -8.2, 256.7], [5.3, -0.8, 260.6], 1.7, 2.1, bl(3.4)),
      egg('Left cheekbone', [2.6, 2.9, 2.6], [6.3, -5.4, 266.2], bl(4.4)),
      egg('Left cheek', [3, 2.6, 3.1], [4.5, -7.8, 263.6], bl(4)),
    ]),
    egg('Mouth', [3.7, 2.4, 3], [0, -8.95, 261.6], bl(3)),
    ...pair([egg('Left eye socket', [3.2, 1.6, 1.8], [4.7, -11.35, 270.2], { op: 'cut', ...bl(3.2) }), egg('Left brow bone', [2.6, 1, 0.9], [4.8, -7.7, 274.9], bl(3.4))]),
    limb('Nose', [0, -9.8, 272.8], [0, -13, 267.3], 0.8, 1, bl(2)),
    egg('Nose tip', [1.12, 1.15, 1.02], [0, -13.45, 266.85], bl(1.1)),
    ...pair([egg('Left nose wing', [0.6, 1.25, 0.78], [1.02, -12, 266.25], { turn: [10, 0, -14], ...bl(1.15) })]),
    limb('Nose base', [0, -11, 265.1], [0, -13, 266.1], 0.45, 0.45, bl(0.8)),
  ];
  // How far forward (y) the face is at x, z.
  const formD = distanceOf({ shapes: form.map((n) => ({ op: 'add', ...n })) });
  const skin = (x, z) => { let y = -24 * s; for (let i = 0; i < 80; i++) { const v = formD(x * s, y, z * s); y += v; if (v < 1e-3) break; } return y / s; };
  // A lip is a roll across the face, tapering to the corners: ovals along x, each from `low` to `high` where it leaves
  // the skin and standing `out` from it. Where the two rolls meet is the mouth's line.
  const mouthZ = (x) => 261.75 + 0.02 * x * x - 0.1 * Math.exp(-3 * x * x);
  const lip = (name, rows, more) => {
    const deep = 1, at = (x, low, high, out) => {
      const z = (low + high) / 2, up = ((high - low) / 2) / Math.sqrt(1 - (deep / (deep + Math.max(0.12, out))) ** 2);
      return { at: K([-z, skin(x, z) + deep, x]), size: [k(up), k(deep + out), k(0.8)] };
    };
    return { name, shape: 'loft', sections: [...rows.slice(1).reverse().map(([x, ...r]) => at(-x, ...r)), ...rows.map((r) => at(...r))], turn: [0, 90, 0], at: [0, 0, 0], ...more };
  };
  const upper = [[0, 1.24, 0.82], [0.45, 1.32, 0.84], [0.9, 1.38, 0.82], [1.5, 1.2, 0.72], [2.1, 0.88, 0.54], [2.7, 0.48, 0.3], [3.2, 0.14, 0.02]].map(([x, h, out]) => [x, mouthZ(x) - 0.13, mouthZ(x) + h, out]);
  const lower = [[0, 1.7, 0.96], [0.5, 1.7, 0.98], [1, 1.64, 0.95], [1.6, 1.42, 0.8], [2.2, 1.02, 0.55], [2.7, 0.58, 0.28], [3.1, 0.18, 0.02]].map(([x, h, out]) => [x, mouthZ(x) - h, mouthZ(x) + 0.13, out]);
  // An ear in its own frame: x out from the head, y back, z up.
  const ear = { name: 'Left ear', shape: 'group', at: K([10.5, 2, 268.8]), turn: [-10, 0, -24], ...bl(0.5), shapes: [
    { name: 'Left ear shape', shape: 'extrude', outline: rounded(rounded([[-1.2, -2.4], [-1.35, -0.6], [-1.2, 1.3], [-0.4, 2.9], [0.8, 3.45], [1.95, 2.9], [2.45, 1.5], [2.15, -0.3], [1.35, -1.9], [0.6, -3.1], [-0.4, -3.4]])).map(K), h: k(1.2), round: k(0.55), turn: [90, 0, 90], at: K([0.3, 0, 0]) },
    egg('Left ear root', [1.4, 1.1, 2], [-0.6, -0.4, 0], bl(0.8)),
    line('Left ear rim', curve([[0.75, -0.7, 0.35], [0.95, -1.05, 1.3], [1, -0.45, 2.55], [1.05, 0.75, 3.1], [1.05, 1.75, 2.6], [1.05, 2.15, 1.4], [0.95, 1.9, -0.2], [0.8, 1.2, -1.6], [0.6, 0.75, -2.4]]), 0.5, bl(0.55)),
    egg('Left ear bowl', [0.62, 0.85, 1.25], [1.05, 0.15, -0.55], { op: 'cut', ...bl(0.6) }),
    line('Left ear fold', curve([[0.85, 1.15, -1], [0.95, 1.3, 0.3], [0.9, 0.9, 1.4], [0.7, 0.45, 2]]), 0.36, bl(0.6)),
    egg('Left ear flap', [0.5, 0.48, 0.72], [0.8, -1.05, -0.75], bl(0.6)),
    egg('Left ear lobe', [0.65, 0.9, 1], [0.4, 0.2, -2.55], bl(0.8)),
  ] };
  // Roundings here are 0.3 mm or more (two cells of the mesh), or none where two forms meet: between those is ragged.
  const face = [
    ...form,
    ...pair([egg('Left nostril', [0.32, 0.54, 0.6], [0.66, -12.85, 265.45], { turn: [-14, 0, -18], op: 'cut', ...bl(0.45) })]),
    egg('Philtrum', [0.5, 0.9, 0.9], [0, skin(0, 264.2) - 0.83, 264.2], { op: 'cut', ...bl(0.6) }),
    lip('Lower lip', lower, bl(0.35)),
    lip('Upper lip', upper, bl(0.3)),
    ...pair([
      { name: 'Left eyelids', shape: 'sphere', r: k(eye.r + 0.5), at: K(eye.at), blend: k(1.3) },
      prism('Left eye opening', lids.map(([x, z]) => [x + eye.at[0] + 0.05, z]), eye.at[1] - 5.8, eye.at[2], { op: 'cut', blend: k(0.6) }),
      egg('Left eye corner', [0.6, 0.8, 0.6], [eye.at[0] - 2.45, eye.at[1] - 1.9, eye.at[2] - 0.35], bl(0.5)),
      egg('Left eyeball', [3.4, eye.r, 3.1], eye.at),
      line('Left lid crease', [-2.1, -1.3, -0.4, 0.5, 1.4, 2.2].map((x) => { const z = 1.72 - 0.17 * (x - 0.3) ** 2; return [eye.at[0] + x, eye.at[1] - Math.sqrt((eye.r + 0.6 + 0.1 * (x - 0.3) ** 2) ** 2 - x * x - z * z), eye.at[2] + z]; }), 0.12, { op: 'cut', ...bl(0.75) }),
      ear,
    ]),
  ];
  const DROP = 3; // the head sits this much lower than it's written, for the neck's length
  const nk = J.neck, seam = 243.7 + fit.clear / s;
  const neck = body('Neck', [[seam, 6.2, 5.7, 6.2, 0, 1.1], [247, 5.6, 5.2, 5.9, 0, 1.4], [252, 5.5, 5.2, 6.1, 0, 2.3], [259, 5.4, 5.6, 6.6, 0, 3], [265, 5.8, 6, 7.2, 0, 3.4]], { round: k(1.2), ...bl(2.4) });
  parts.push({ name: 'Head', color: C.skin, detail: 'fine', shapes: [...face.map((n) => ({ ...n, at: R(add(n.at || [0, 0, 0], [0, 0, -DROP * s])) })), neck, ...ball('Neck', nk, seam * s - nk.at[2] + 1.5 * s)] });

  return { format: 1, detail: 'normal', parts };
}
