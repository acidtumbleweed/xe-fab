// People, below the head: a skeleton posed from settings, and the body and clothes made on it.
//
// The body faces -y with its feet on z = 0; the character's left is +x. Every length is a share of B, the height of the
// chin (what's under the head), so a head of any size goes on a body of any size. Each limb has its own frame: the joint
// at 0, the limb hanging down -z, its front -y; a right limb is a left one mirrored in its own frame.
// The feet are put where the pose wants them and the legs bent to reach (so both stand on the ground); the arms are
// turned at the joints.

import { apply, move, mul, own, rot } from '../places.js';
import { armFolds, bootFolds, legFolds, torsoFolds } from './cloth.js';

import { skinOf } from './onto.js';
const FLIP = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const chain = (...m) => m.reduce((a, b) => mul(a, b));
const turnAll = ([x, y, z]) => chain(rot('z', z), rot('y', y), rot('x', x));
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0), len = (v) => Math.hypot(...v);
const unit = (v) => { const l = len(v) || 1; return v.map((c) => c / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// ---- Styles as numbers (so they can be mixed) ----------------------------------------------------------------------

export const BUILDS = { // muscle, fat, bone (frame)
  average: { m: 0, f: 0, b: 0 }, slim: { m: -0.35, f: -0.6, b: -0.3 }, gaunt: { m: -0.7, f: -1, b: -0.1 }, athletic: { m: 0.55, f: -0.35, b: 0.15 },
  muscular: { m: 1.15, f: -0.15, b: 0.5 }, stocky: { m: 0.5, f: 0.5, b: 0.7 }, heavy: { m: 0.1, f: 1.05, b: 0.35 }, plump: { m: -0.1, f: 0.65, b: 0 },
};
export const FIGURES = { feminine: { s: 1 }, masculine: { s: 0 }, neutral: { s: 0.5 } };
// heads: how many heads tall; leg: the hips' height, as a share of the chin's; limb: thickness; hand; young: 1 = a child's softer form.
export const AGES = { child: { heads: 5.6, leg: 0.565, limb: 1.08, hand: 0.96, young: 1, stoop: 0 }, teen: { heads: 6.9, leg: 0.6, limb: 0.95, hand: 1, young: 0.5, stoop: 0 }, adult: { heads: 7.5, leg: 0.6, limb: 1, hand: 1, young: 0, stoop: 0 }, old: { heads: 7.2, leg: 0.59, limb: 0.93, hand: 1.04, young: 0, stoop: 1 } };
// Whose body: shares of a human's (heads tall, how thick the limbs, how wide the trunk, hands, arms, feet), leg added to the
// hips' height, and muscle, fat and stoop added.
export const FOLK = {
  human: { heads: 1, leg: 0, limb: 1, wide: 1, hand: 1, arm: 1, foot: 1, m: 0, f: 0, stoop: 0 }, elf: { heads: 1.04, leg: 0.014, limb: 0.9, wide: 0.93, hand: 1, arm: 1.02, foot: 1, m: 0, f: -0.15, stoop: 0 },
  dwarf: { heads: 0.7, leg: -0.105, limb: 1.3, wide: 1.36, hand: 1.2, arm: 1, foot: 1.1, m: 0.35, f: 0.25, stoop: 0 }, halfling: { heads: 0.74, leg: -0.045, limb: 1.06, wide: 1.1, hand: 1, arm: 0.98, foot: 1.25, m: 0, f: 0.3, stoop: 0 },
  gnome: { heads: 0.62, leg: -0.075, limb: 1.04, wide: 1.06, hand: 1.05, arm: 1, foot: 1.1, m: 0, f: 0.1, stoop: 0 }, goblin: { heads: 0.66, leg: -0.035, limb: 0.84, wide: 0.95, hand: 1.35, arm: 1.2, foot: 1.3, m: 0.1, f: -0.4, stoop: 0.8 },
  orc: { heads: 0.98, leg: -0.018, limb: 1.2, wide: 1.18, hand: 1.15, arm: 1.08, foot: 1.05, m: 0.6, f: 0, stoop: 0.35 }, ogre: { heads: 0.9, leg: -0.055, limb: 1.25, wide: 1.3, hand: 1.12, arm: 1.1, foot: 1.1, m: 0.3, f: 0.7, stoop: 0.3 },
  giant: { heads: 1.18, leg: 0.005, limb: 1.1, wide: 1.08, hand: 1.05, arm: 1.03, foot: 1.05, m: 0.3, f: 0, stoop: 0 },
};
// For how it will be seen: a miniature needs a bigger head and hands and thicker limbs to read (and survive).
export const STYLES = { realistic: { heads: 1, limb: 1, hand: 1, leg: 0 }, heroic: { heads: 0.84, limb: 1.2, hand: 1.32, leg: -0.012 }, cute: { heads: 0.44, limb: 1.45, hand: 1.45, leg: -0.1 } };

// forward, out, twist (inward), elbow, roll (palm down), wrist (toward the palm)
export const ARMS = {
  'hold up': [20, 17, 8, 70, 0, 0], // the forearm level ahead: what's in a grip hand stands upright (a staff, a torch, a lantern): the wrist turns until it does
 
  relaxed: [4, 13, 18, 20, 12, 4], down: [0, 8, 5, 6, 0, 0], hip: [-26, 44, 78, 96, 30, 38], raised: [158, 22, 0, 22, 0, 0], forward: [84, 6, 0, 8, 0, 0], side: [0, 86, 0, 6, 70, 0],
  offer: [16, 12, 4, 84, 88, 0], // (the palm up, for what rests on it)
  bent: [14, 14, 6, 88, 0, 0], guard: [38, 30, 26, 84, 0, 0], ready: [62, 34, 10, 62, 0, 0], 'swing back': [112, 62, -30, 78, 0, 0], low: [22, 30, 0, 34, 0, 0], crossed: [34, 10, 80, 104, 20, 0], behind: [-38, 16, 30, 40, 0, 0],
  chin: [48, 4, 38, 138, 0, 10], cast: [76, 20, 12, 26, 40, -48], wave: [18, 78, -92, 88, 60, 0], lap: [22, 12, 30, 62, 40, 0], pump: [-42, 14, 6, 84, 0, 0], reach: [128, 14, 0, 10, 0, 0],
};
// feet: [across, ahead (+ = in front), turned out, heel up (degrees)] for the left, then the right, in shares of B. pelvis, spine,
// neck: [lean ahead, lean to its left, turn to its left]. lower: how far the hips sink. seat: the hips' own height.
export const POSES = {
  stand: { feet: [[0.058, 0, 9, 0], [0.058, 0, 9, 0]], arms: ['relaxed', 'relaxed'] },
  relaxed: { feet: [[0.095, 0.05, 24, 0], [0.042, -0.01, 8, 0]], pelvis: [0, -5, 5], spine: [0, 6, -4], neck: [2, -3, 8], shift: -0.028, arms: ['relaxed', 'hip'] },
  heroic: { feet: [[0.12, 0.01, 16, 0], [0.12, 0.01, 16, 0]], spine: [-4, 0, 0], neck: [-3, 0, 12], arms: ['hip', 'hip'] },
  walk: { feet: [[0.04, 0.15, 6, 0], [0.04, -0.17, 6, 32]], pelvis: [2, 0, -7], spine: [2, 0, 12], neck: [0, 0, -4], arms: [[-24, 9, 5, 14, 0, 0], [26, 9, 5, 26, 0, 0]] },
  run: { feet: [[0.03, 0.17, 0, 0], [0.03, -0.36, 0, 82]], pelvis: [12, 0, -8], spine: [8, 0, 16], neck: [-12, 0, -4], lower: 0.03, arms: [[-48, 12, 5, 86, 0, 0], [46, 10, 12, 92, 0, 0]] },
  guard: { feet: [[0.075, 0.15, 6, 0], [0.105, -0.14, 48, 0]], pelvis: [2, 0, -22], spine: [7, 0, 4], neck: [-4, 0, 18], lower: 0.035, arms: ['guard', 'low'] },
  duel: { feet: [[0.085, 0.16, 8, 0], [0.12, -0.15, 52, 0]], pelvis: [3, 0, -20], spine: [6, 3, 6], neck: [-3, 0, 14], lower: 0.045, arms: ['ready', 'swing back'] },
  lunge: { feet: [[0.05, 0.31, 0, 0], [0.09, -0.27, 38, 22]], pelvis: [10, 0, -12], spine: [6, 0, 10], neck: [-10, 0, 0], arms: ['forward', 'behind'] },
  cast: { feet: [[0.07, 0.11, 8, 0], [0.09, -0.1, 34, 0]], pelvis: [0, 0, -8], spine: [-4, 0, 4], neck: [-4, 0, 4], lower: 0.012, arms: ['cast', 'cast'] },
  cheer: { feet: [[0.085, 0, 14, 0], [0.085, 0, 14, 0]], spine: [-6, 0, 0], neck: [-14, 0, 0], arms: [[158, 34, 0, 18, 0, 0], [158, 34, 0, 18, 0, 0]] },
  wave: { feet: [[0.07, 0.02, 12, 0], [0.05, 0, 8, 0]], pelvis: [0, 2, 0], spine: [0, -4, 0], neck: [0, 5, 0], arms: ['relaxed', 'wave'] },
  point: { feet: [[0.07, 0.07, 6, 0], [0.08, -0.07, 30, 0]], pelvis: [0, 0, -14], spine: [2, 0, 4], neck: [-2, 0, 8], arms: ['forward', 'relaxed'] },
  think: { feet: [[0.08, 0.04, 18, 0], [0.045, 0, 8, 0]], pelvis: [0, -3, 0], spine: [4, 3, 0], neck: [8, -4, 6], arms: ['crossed', 'chin'] },
  play: { feet: [[0.09, 0.05, 20, 0], [0.045, -0.01, 8, 0]], pelvis: [0, -4, 4], spine: [2, 4, -3], neck: [4, -4, 8], shift: -0.02, arms: [[-4, 22, -11, 78, 70, 39], [11, 6, 24, 61, -13, 1]] },
  sit: { feet: [[0.075, 0.27, 8, 0], [0.075, 0.27, 8, 0]], seat: 0.33, spine: [4, 0, 0], arms: ['lap', 'lap'] },
  kneel: { feet: [[0.07, 0.2, 4, 0], [0.065, -0.29, 0, 74]], pelvis: [4, 0, 0], spine: [6, 0, 0], neck: [6, 0, 0], seat: 0.335, arms: ['bent', 'relaxed'] },
  crouch: { feet: [[0.1, 0.09, 22, 0], [0.11, -0.05, 26, 26]], pelvis: [22, 0, 0], spine: [18, 0, 0], neck: [-26, 0, 0], seat: 0.33, arms: ['bent', 'low'] },
  A: { feet: [[0.07, 0, 6, 0], [0.07, 0, 6, 0]], arms: [[0, 42, 0, 4, 0, 0], [0, 42, 0, 4, 0, 0]] },
  T: { feet: [[0.07, 0, 6, 0], [0.07, 0, 6, 0]], arms: [[0, 90, 0, 0, 70, 0], [0, 90, 0, 0, 70, 0]] },
};

// A hand turned at the wrist until what it grips (along its -y) stands upright; no further than a wrist goes.
function upright(m) {
  const v = [-m[1], -m[5], -m[9]], c = v[2], a = Math.min(Math.acos(clamp(c, -1, 1)), 0.9), s = Math.hypot(v[0], v[1]);
  if (s < 1e-6) return m;
  const [x, y] = [v[1] / s, -v[0] / s], C = Math.cos(a), S = Math.sin(a), q = 1 - C; // round v x up
  return mul([C + x * x * q, x * y * q, y * S, 0, x * y * q, C + y * y * q, -x * S, 0, -y * S, x * S, C, 0], [m[0], m[1], m[2], 0, m[4], m[5], m[6], 0, m[8], m[9], m[10], 0]).map((e, i) => (i % 4 === 3 ? m[i] : e));
}

// ---- The skeleton ----------------------------------------------------------------------------------------------------

// dims: a real body's own lengths (human.js), else drawn from the settings.
export function skeleton(set, dims = null) {
  const H = set.height, age = AGES[set.age], look = STYLES[set.style], folk = set.folk || FOLK.human, S = set.figure.s, W = set.build;
  const heads = Math.max(2.4, (set.heads || age.heads * look.heads * folk.heads)), hh = H / heads, B = H - hh, k = (v) => v * B;
  const sex = lerp(0.5, S, 1 - 0.75 * age.young); // children's bodies hardly differ
  const pose = POSES[set.pose], up = age.leg + look.leg + folk.leg;
  // The least a limb may be: what every service can print and that doesn't snap at the table.
  const thin = H < 70 ? 0.62 : H < 120 ? 0.8 : 1;
  const limb = age.limb * look.limb * folk.limb, hand = k(0.118) * age.hand * look.hand * folk.hand;
  const D = {
    B, hh, H, S: sex, thin, limb, hand, m: W.m + folk.m, f: W.f + folk.f, b: W.b, young: age.young, old: Math.max(age.stoop, folk.stoop), wide: folk.wide,
    shoulder: k(lerp(0.134, 0.115, sex) * (1 + 0.07 * W.b + 0.06 * Math.max(0, W.m)) * lerp(1, 0.94, age.young)) * (look === STYLES.cute ? 0.92 : 1) * folk.wide,
    hip: k(lerp(0.05, 0.057, sex) * (1 + 0.05 * W.f)) * folk.wide, thigh: k(up * 0.452), shin: k(up * 0.462), ankle: k(up * 0.086),
    waist: k(0.112), chest: k(0.94 - up - 0.112), arm: k(0.192) * folk.arm, fore: k(0.163) * folk.arm, foot: k(0.158) * lerp(1, look.hand, 0.5) * folk.foot, ...(dims || {}),
  };

  // The feet first: an ankle over the ground, higher when the heel is up.
  const feet = [1, -1].map((side, i) => {
    const [x, ahead, out, heel] = pose.feet[i], a = (heel * Math.PI) / 180, ball = D.foot * 0.58;
    const z = Math.max(D.ankle * Math.cos(a) + ball * Math.sin(a), D.ankle * Math.cos(a) + 0.0 * ball);
    const wide = k(x) * folk.wide + (x > 0.02 ? D.thin * 0.25 : 0);
    return { at: [side * wide, -k(ahead), z], turn: side * out, heel, side };
  });
  const lean = pose.pelvis || [0, 0, 0], P0 = turnAll([lean[0], -lean[1], lean[2]]);
  const hipAt = (side) => apply(P0, side * D.hip, 0, 0), reach = (D.thigh + D.shin) * 0.992;
  const mid = [pose.shift ? k(pose.shift) : 0, pose.seat ? 0 : (feet[0].at[1] + feet[1].at[1]) * 0.42];
  let z = pose.seat ? k(pose.seat) : Infinity;
  if (!pose.seat) for (const f of feet) { const h = hipAt(f.side), dx = f.at[0] - h[0] - mid[0], dy = f.at[1] - h[1] - mid[1]; z = Math.min(z, f.at[2] + Math.sqrt(Math.max(0.05 * reach * reach, reach * reach - dx * dx - dy * dy)) - h[2]); }
  z -= k(pose.lower || 0);
  const pelvis = chain(move([mid[0], mid[1], z]), P0);

  // Each leg: the knee where thigh and shin meet, bent the way the foot points.
  const legs = feet.map((f) => {
    const hip = apply(pelvis, f.side * D.hip, 0, 0), way = sub(f.at, hip), far = Math.min(len(way), reach), u = unit(way);
    const a = Math.acos(clamp((D.thigh ** 2 + far ** 2 - D.shin ** 2) / (2 * D.thigh * far), -1, 1));
    const t = (f.turn * Math.PI) / 180, ahead = [Math.sin(t), -Math.cos(t), 0.15];
    const n = unit(sub(ahead, u.map((c) => c * dot(ahead, u))));
    const knee = hip.map((c, i) => c + D.thigh * (Math.cos(a) * u[i] + Math.sin(a) * n[i])), ankle = hip.map((c, i) => c + far * u[i]);
    const frame = (from, to) => { const zz = unit(sub(from, to)), yy = unit(sub(n.map((c) => -c), zz.map((c) => -c * dot(n, zz)))), xx = cross(yy, zz); return [xx[0], yy[0], zz[0], from[0], xx[1], yy[1], zz[1], from[1], xx[2], yy[2], zz[2], from[2]]; };
    return { side: f.side, hip, knee, ankle, thigh: frame(hip, knee), shin: frame(knee, ankle), foot: chain(move(ankle), rot('z', f.turn), rot('x', f.heel)) };
  });

  const more = [set.lean || 0, set.sway || 0, set.twist || 0], sp = (pose.spine || [0, 0, 0]).map((v, i) => v + more[i]);
  const chest = chain(pelvis, move([0, 0, D.waist]), turnAll([sp[0] + 10 * D.old, -sp[1], sp[2]]));
  const nk = (pose.neck || [0, 0, 0]).map((v, i) => v + [set.nod || 0, set.tilt || 0, set.look || 0][i]);
  const base = chain(chest, move([0, k(0.006), D.chest - k(0.004)]), rot('x', (sp[0] > 8 ? -sp[0] * 0.4 : 0) + 9 + 9 * D.old));
  const rise = B - k(0.94) + hh * 0.043 + k(0.004);
  const neck = chain(base, move([0, 0, rise]), turnAll([nk[0] - 9 - 9 * D.old - (sp[0] > 8 ? 0 : 0), -nk[1], nk[2]]));

  const arms = [1, -1].map((side, i) => {
    const said = set[i ? 'right_arm' : 'left_arm'], [f, o, t, e, roll, w] = (said && ARMS[said]) || (Array.isArray(pose.arms[i]) ? pose.arms[i] : ARMS[pose.arms[i]]);
    const lift = clamp((o * Math.cos((Math.min(f, 90) * Math.PI) / 180) + Math.max(0, f - 60) * 0.6) / 100, 0, 1); // the shoulder rises with the arm
    const upper = chain(chest, move([side * (D.shoulder - k(0.014) * lift), 0, D.chest - k(0.016) + k(0.022) * lift]), rot('x', -f), rot('y', -side * o), rot('z', -side * t));
    const fore = chain(upper, move([0, 0, -D.arm]), rot('x', -e));
    let hand = chain(fore, move([0, 0, -D.fore]), rot('z', side * roll), rot('y', side * w));
    if (said === 'hold up') hand = upright(hand);
    return { side, upper, fore, hand };
  });
  return { D, pelvis, chest, base, neck, rise, legs, arms, pose };
}

// ---- Skin and cloth ----------------------------------------------------------------------------------------------------

// The body's forms by name, each {m, side, rows} with rows [z, half width, front, back, across, back] in millimetres in
// the frame's own axes: the body lofts through them, clothes through the same grown a little.
function forms(sk) {
  const { D } = sk, k = (v) => v * D.B, S = D.S, m = D.m, f = D.f, mp = Math.max(0, m), fp = Math.max(0, f), old = D.old, y = D.young;
  const L = D.limb, slim = Math.min(0, m) * 0.13 + Math.min(0, f) * 0.1;
  const R = (v, extra = 0, least = 0.8) => Math.max(D.thin * least, k(v) * L * (1 + slim + extra));
  const hips = D.wide * k(lerp(0.094, 0.108, S)) * (1 + (f > 0 ? 0.23 : 0.16) * f + 0.05 * D.b + 0.03 * m) * lerp(1, 0.95, y), waist = D.wide * k(lerp(0.086, 0.073, S)) * (1 + 0.05 * m + 0.05 * D.b + (f > 0 ? 0.33 : 0.14) * f) * lerp(1, 1.09, y), rib = D.wide * k(lerp(0.104, 0.089, S)) * (1 + 0.1 * m + 0.09 * D.b + 0.13 * f) * lerp(1, 0.94, y);
  const thick = 1 + 0.08 * m + 0.14 * f + (L - 1) * 0.35 + (D.wide - 1) * 0.35, F = (v) => k(v) * thick, belly = k(0.042) * fp, C = D.chest, deep = clamp((thick - 1) * 3, 0, 1); // (a deep chest slopes back sooner)
  const trunk = [
    { name: 'Hips', m: sk.pelvis, round: k(0.012), rows: [
      [k(-0.05), hips * 0.4, F(0.03), F(0.046)], [k(-0.03), hips * 0.76, F(0.044), F(0.063)], [k(-0.004), hips * 0.98, F(0.052), F(lerp(0.066, 0.073, S))], [k(0.026), hips, F(0.052) + belly * 0.25, F(lerp(0.063, 0.07, S))],
      [k(0.062), lerp(hips, waist, 0.45), F(0.05) + belly * 0.5, F(0.055)], [D.waist * 0.84, waist * 1.01, F(0.0475) + belly * 0.6, F(0.046)], [D.waist * 1.12, waist * 0.9, F(0.041) + belly * 0.5, F(0.04)], [D.waist * 1.4, waist * 0.6, F(0.026), F(0.027)]] },
    { name: 'Chest', m: sk.chest, round: k(0.012), rows: [ // (its low end tucked into the hips', as theirs is into it, so the two make one waist)
      [-D.waist * 0.4, waist * 0.6, F(0.026), F(0.027)], [-D.waist * 0.12, waist * 0.9, F(0.041) + belly * 0.5, F(0.04)], [C * 0.12, waist * 1.01, F(0.0485) + belly * 0.6, F(0.0455)], [C * 0.36, lerp(waist, rib, 0.55), F(0.055) + belly * 0.4, F(0.052)], [C * 0.6, rib, F(lerp(0.062, 0.057, S)), F(0.06)],
      [C * 0.75, rib * 1.02, F(lerp(0.0585, 0.0525, S)) * (1 - 0.07 * deep), F(0.062) + k(0.006) * old], [C * 0.86, rib * 0.91, F(lerp(0.0515, 0.0475, S)) * (1 - 0.14 * deep), F(0.058) * (1 - 0.06 * deep) + k(0.008) * old], [C * 0.96, rib * 0.7, F(0.0425) * (1 - 0.18 * deep), F(0.05) * (1 - 0.1 * deep) + k(0.006) * old], [C * 1.05, k(0.046), F(0.033) * (1 - 0.16 * deep), F(0.038)], [C * 1.14, k(0.028), F(0.02), F(0.028)]] },
  ];
  const arm = { up: 0.0255 + 0.0015 * (1 - S), mid: 0.0258 };
  const limbs = [];
  for (const a of sk.arms) {
    const A = D.arm, E = D.fore, b = 0.3 * mp + 0.26 * fp, el = R(0.0192, 0.1 * mp + 0.12 * fp), wr = R(0.0122, 0.08 * mp + 0.1 * fp, 0.86);
    limbs.push({ name: 'Upper arm', part: 'arm', side: a.side, m: a.upper, round: k(0.006), rows: [
      [-A * 1.03, el, el, el], [-A * 0.86, R(0.0205, 0.6 * b), R(0.022, 0.6 * b), R(0.021, 0.6 * b)], [-A * 0.55, R(arm.mid, b), R(0.0285, 1.25 * b), R(0.0265, b)], [-A * 0.3, R(arm.mid, b), R(0.027, b), R(0.0275, 1.1 * b)], [-A * 0.08, R(0.029, b), R(0.0295, b), R(0.0295, b)], [k(0.012), R(0.024, b), R(0.024, b), R(0.024, b)]] });
    limbs.push({ name: 'Forearm', part: 'fore', side: a.side, m: a.fore, round: k(0.005), rows: [
      [-E * 1.02, wr * 0.86, wr * 1.1, wr * 1.1], [-E * 0.88, wr, wr * 1.15, wr * 1.12], [-E * 0.55, R(0.0178, 0.7 * b), R(0.0195, 0.7 * b), R(0.0195, 0.7 * b)], [-E * 0.24, R(0.0218, b), R(0.0225, b), R(0.0225, b)], [-E * 0.02, el, el * 1.02, el], [k(0.008), el * 0.86, el * 0.86, el * 0.86]] });
  }
  for (const g of sk.legs) {
    const T = D.thigh, N = D.shin, b = 0.16 * mp + 0.24 * fp, kn = R(0.0305, 0.08 * mp + 0.14 * fp), an = R(0.0172, 0.05 * mp + 0.12 * fp), w = lerp(1, 1.06, S), c = lerp(0, 0.05, S);
    limbs.push({ name: 'Thigh', part: 'thigh', side: g.side, m: g.thigh, round: k(0.012), rows: [
      [-T * 1.02, kn, kn * 1.04, kn * 0.98], [-T * 0.86, R(0.0335, 0.7 * b), R(0.036, 0.8 * b), R(0.034, 0.7 * b)], [-T * 0.55, R(0.043 * w, b), R(0.0455, 1.3 * b), R(0.0435, b)], [-T * 0.25, R(0.0495 * w, b + c), R(0.05, 1.1 * b), R(0.0545, b)], [-T * 0.04, R(0.0485 * w, b + c), R(0.047, b), R(0.058, b)], [k(0.035), R(0.036 * w, b), R(0.036, b), R(0.044, b)]] });
    limbs.push({ name: 'Shin', part: 'shin', side: g.side, m: g.shin, round: k(0.006), rows: [
      [-N * 1.02, an * 0.95, an * 1.05, an * 1.1], [-N * 0.85, an, an * 1.05, an * 1.18], [-N * 0.55, R(0.0265, b), R(0.0235, 0.5 * b), R(0.0325, 1.2 * b)], [-N * 0.28, R(0.0325, b), R(0.027, 0.6 * b), R(0.0425, 1.5 * b)], [-N * 0.1, R(0.0305, 0.5 * b), R(0.0295, 0.5 * b), R(0.0345, b)], [k(0.006), kn * 0.96, kn * 1.02, kn * 0.95]] });
  }
  return { trunk, limbs, F, R, k, waist, hips, rib, belly };
}
// A form's loft: grown by t, and only between two of its heights (shares: 0 its low end, 1 its high end).
const flipped = (m, side) => (side < 0 ? mul(m, FLIP) : m);
function rowsBetween(rows, from, to) {
  const lo = rows[0][0], hi = rows[rows.length - 1][0], at = (z) => { let i = 0; while (i < rows.length - 2 && z > rows[i + 1][0]) i++; const a = rows[i], b = rows[i + 1], t = (z - a[0]) / (b[0] - a[0]); return [0, 1, 2, 3, 4, 5].map((q) => (q ? lerp(a[q] || 0, b[q] || 0, t) : z)); };
  const z0 = lerp(lo, hi, from), z1 = lerp(lo, hi, to), gap = (z1 - z0) * 0.04;
  return [at(z0), ...rows.filter((r) => r[0] > z0 + gap && r[0] < z1 - gap), at(z1)];
}
export const loft = (form, { grow = 0, from = 0, to = 1, blend = 0, name = form.name, round = form.round, flare = 0 } = {}) => {
  const rows = rowsBetween(form.rows, from, to), z0 = rows[0][0], z1 = rows[rows.length - 1][0];
  return { name: form.side ? `${form.side > 0 ? 'Left' : 'Right'} ${name.toLowerCase()}` : name, shape: 'loft', m: flipped(form.m, form.side), blend, round, sections: rows.map(([z, a, f, b, x = 0, y = 0]) => { const g = grow + flare * (1 - (z - z0) / (z1 - z0)); return { at: [x, y, z], size: [a + g, f + g, b + g] }; }) };
};

// ---- Hands -------------------------------------------------------------------------------------------------------------

// curl: each finger's three joints (degrees), index to little; spread between fingers; thumb: [across the palm, its curl]
export const HANDS = {
  relaxed: { curl: [[14, 22, 14], [18, 26, 16], [22, 30, 18], [26, 32, 20]], spread: 3, thumb: [22, 16, 14] }, open: { curl: [[2, 4, 3], [0, 3, 3], [2, 4, 3], [5, 6, 4]], spread: 9, thumb: [42, 6, 6] },
  flat: { curl: [[2, 2, 2], [2, 2, 2], [2, 2, 2], [2, 2, 2]], spread: 0, thumb: [14, 4, 4] }, fist: { curl: [[82, 98, 56], [84, 98, 56], [86, 98, 56], [88, 98, 56]], spread: 0, thumb: [30, 46, 52], wrap: 1 },
  grip: { curl: [[58, 78, 52], [60, 80, 52], [62, 82, 52], [66, 84, 52]], spread: 0, thumb: [34, 34, 40], wrap: 1 }, point: { curl: [[2, 4, 2], [84, 98, 56], [86, 98, 56], [88, 98, 56]], spread: 0, thumb: [30, 46, 52], wrap: 1 },
  cupped: { curl: [[30, 34, 24], [32, 36, 24], [34, 38, 24], [36, 38, 24]], spread: 2, thumb: [44, 22, 20] }, claw: { curl: [[10, 62, 44], [8, 62, 44], [10, 62, 44], [14, 62, 44]], spread: 10, thumb: [50, 24, 40] },
};
// A left hand hanging from its wrist (0, 0, 0): fingers down -z, palm toward -x, thumb ahead (-y). L: its length.
// The grip closes round something `holds` mm thick, with FIT to spare when that's given; ajar: its fingers and thumb leave
// a way in from the side as wide as the opening (nothing has to bend: resin would snap), for a drop of glue.
// → {shapes, grip: where a thing held goes, its own up toward the thumb's side; opening: across it, mm}.
export const FIT = 0.3;
export function handShapes(L, kind, { thin = 0.5, wrist = 0.1 * L, holds = null, ajar = false } = {}) {
  const h = HANDS[kind], l = (v) => v * L, fr = (v) => Math.max(thin * 0.5, l(v)), shapes = [];
  const w = l(0.215), tk = Math.max(thin * 0.75, l(0.082));
  shapes.push({ name: 'Palm', shape: 'loft', round: Math.min(tk, l(0.06)) * 0.9, sections: [[-0.5, 0.8, 1, 0.94], [-0.42, 0.95, 1.02, 0.98], [-0.28, 1.08, 0.98, 0.95], [-0.12, 1.04, 0.78, 0.8], [0.03, 0, 0, 0]].map(([z, a, f, b]) => ({ at: [0, 0, l(z)], size: a ? [tk * a, w * f, w * b] : [wrist * 0.85, wrist * 1.05, wrist * 1.05] })) });
  shapes.push({ name: 'Thumb base', shape: 'ellipsoid', size: [Math.max(tk * 0.95, l(0.085)), l(0.1), l(0.17)], at: [-l(0.045), -l(0.12), -l(0.2)], turn: [-20, 0, 0], blend: l(0.08) });
  shapes.push({ name: 'Palm heel', shape: 'ellipsoid', size: [tk * 0.8, l(0.08), l(0.17)], at: [-l(0.045), l(0.11), -l(0.22)], blend: l(0.08) });
  const lens = [0.43, 0.48, 0.445, 0.35], rad = [0.049, 0.05, 0.048, 0.043];
  // The grip: round a rod along y. Never tighter than its fingers can close.
  const grip = kind === 'grip', R0 = Math.max(l(0.067), holds ? (holds + FIT) / 2 : l(0.079)), C = [-(tk * 0.96 + R0), -l(0.5)];
  const bent = (i) => { // each joint, as an angle round the rod: 0 the palm, on past the fingertips
    const Rf = R0 + fr(rad[i]) * 1.02, on = (a) => [C[0] + Rf * Math.cos(a), C[1] - Rf * Math.sin(a)], K = [0, -l([0.47, 0.49, 0.47, 0.43][i])], out = [K];
    let a = Math.max(0.15, Math.atan2(-(K[1] - C[1]), K[0] - C[0])), p = K; const as = [];
    for (const part of [0.45, 0.31, 0.24]) { const s = l(lens[i]) * part; let b = a; while (b < 5 && Math.hypot(on(b)[0] - p[0], on(b)[1] - p[1]) < s) b += 0.01; as.push(b); a = b; p = on(b); }
    const most = ajar ? 2.95 : 4.6, k = Math.min(1, most / as[2]); for (const b of as) out.push(on(b * k));
    return out;
  };
  h.curl.forEach((c, i) => {
    if (grip) { const y = l((i - 1.5) * 0.108), J = bent(i); for (let j = 0; j < 3; j++) shapes.push({ name: `Finger ${i + 1}.${j + 1}`, shape: 'capsule', from: [J[j][0], y, J[j][1]], to: [J[j + 1][0], y, J[j + 1][1]], r: fr(rad[i] * (1 - j * 0.06)), r2: fr(rad[i] * (0.94 - j * 0.08)), blend: j ? 0 : l(0.04) }); return; }
    const y = l((i - 1.5) * 0.108), z0 = -l([0.47, 0.49, 0.47, 0.43][i]), dy = (((i - 1.4) * h.spread) * Math.PI) / 180;
    let at = [0, y, z0], a = 0;
    [0.45, 0.31, 0.24].forEach((part, j) => {
      a += (c[j] * Math.PI) / 180;
      const s = l(lens[i]) * part, to = [at[0] - Math.sin(a) * s, at[1] + Math.sin(dy) * s * Math.cos(a), at[2] - Math.cos(a) * s * Math.cos(dy)];
      shapes.push({ name: `Finger ${i + 1}.${j + 1}`, shape: 'capsule', from: at, to, r: fr(rad[i] * (1 - j * 0.06)), r2: fr(rad[i] * (0.94 - j * 0.08)), blend: j ? 0 : l(0.04) });
      at = to;
    });
  });
  // The thumb: out ahead, then across the fingers when the hand is closed.
  const [out, c1, c2] = h.thumb, wrap = h.wrap || 0, th = [[-l(0.05), -l(0.15), -l(0.2)]];
  if (grip) { const Rt = R0 + fr(0.05), on = (a, y, more = 0) => [C[0] + (Rt + more) * Math.cos(a), y, C[1] + (Rt + more) * Math.sin(a)]; if (ajar) th.push([-l(0.055), -l(0.245), -l(0.35)], [-l(0.045), -l(0.275), -l(0.48)], [-l(0.03), -l(0.27), -l(0.59)]); else th.push(on(1.5, -l(0.235), l(0.02)), on(2.45, -l(0.2), l(0.03)), on(3.25, -l(0.11), l(0.075))); }
  else if (wrap) { const deep = 0.23; th.push([-l(0.13), -l(0.225), -l(0.36)], [-l(deep), -l(0.17), -l(0.5)], [-l(deep + 0.02), -l(0.03), -l(0.55)]); }
  else { const o = (out * Math.PI) / 180, b1 = (c1 * Math.PI) / 180, b2 = (c2 * Math.PI) / 180; let p = th[0]; for (const [s, q, x] of [[0.2, o, 0.35], [0.17, o - b1, 0.45], [0.13, o - b1 - b2, 0.5]]) { p = [p[0] - l(s) * x * Math.sin(0.5), p[1] - l(s) * Math.sin(q + 0.2), p[2] - l(s) * Math.cos(q + 0.2)]; th.push(p); } }
  for (let i = 0; i < 3; i++) shapes.push({ name: `Thumb ${i + 1}`, shape: 'capsule', from: th[i], to: th[i + 1], r: fr([0.066, 0.056, 0.051][i]), r2: fr([0.056, 0.051, 0.043][i]), blend: i ? 0 : l(0.05) });
  if (grip) {
    shapes.push({ name: 'Grip', shape: 'cylinder', r: R0, h: L * 2, at: [C[0], 0, C[1]], turn: [90, 0, 0], op: 'cut' });
    if (ajar) shapes.push({ name: 'Way in', shape: 'group', op: 'cut', at: [C[0], 0, C[1]], turn: [0, -38, 0], shapes: [{ name: 'Way in', shape: 'box', size: [R0 * 1.72, L * 2, L], at: [0, 0, L / 2] }] });
  }
  // rest: on the palm, z out of it and y toward the wrist, where an open hand has what lies on it.
  return { shapes, opening: 2 * R0, rest: kind === 'open' || kind === 'flat' ? [0, 0, -1, -tk, -1, 0, 0, 0, 0, 1, 0, -l(0.44)] : null, grip: { at: grip ? [C[0], 0, C[1]] : [-l(0.165), 0, -l(0.5)], turn: [90, 0, 0] }, palm: { at: [-tk, 0, -l(0.3)], turn: [0, -90, 0] } };
}

// ---- Feet ----------------------------------------------------------------------------------------------------------------

// A left foot under its ankle (0, 0, 0), its sole at -a. bare: toes; else a shoe grown by t.
export function footShapes(L, a, { bare = true, thin = 0.5, ankle = 0.12 * L, t = 0 } = {}) {
  const l = (v) => v * L, g = (v) => l(v) + t, low = -a - (bare ? 0 : t * 0.4), S = [];
  const e = (name, size, at, more = {}) => ({ name, shape: 'ellipsoid', size: size.map((v) => Math.max(thin * 0.6, v)), at, ...more });
  S.push({ name: 'Ankle', shape: 'capsule', from: [0, 0, a * 0.12], to: [0, l(0.02), -a * 0.5], r: ankle + t, r2: ankle * 1.1 + t });
  S.push(e('Heel', [g(0.125), g(0.15), Math.min(a * 0.62, l(0.16)) + t], [0, l(0.13), low + Math.min(a * 0.6, l(0.15)) + t * 0.6], { blend: l(0.08) }));
  S.push({ name: 'Instep', shape: 'capsule', from: [0, -l(0.06), -a * 0.42], to: [l(0.01), -l(0.5), low + l(0.105)], r: g(0.13), r2: g(0.1), blend: l(0.1) });
  S.push({ name: 'Outer edge', shape: 'capsule', from: [l(0.05), l(0.08), low + l(0.1)], to: [l(0.09), -l(0.5), low + l(0.085)], r: g(0.1), r2: g(0.085), blend: l(0.08) });
  S.push(e('Ball', [g(0.175), g(0.19), g(0.09)], [l(0.02), -l(0.53), low + l(0.085) + t * 0.5], { blend: l(0.08) }));
  if (bare && L > 9) for (const [i, [x, y, rx, ry, rz]] of [[-0.1, -0.75, 0.066, 0.12, 0.066], [-0.012, -0.755, 0.047, 0.108, 0.056], [0.06, -0.72, 0.044, 0.1, 0.052], [0.122, -0.675, 0.042, 0.094, 0.049], [0.178, -0.615, 0.04, 0.086, 0.046]].entries()) S.push(e(`Toe ${i + 1}`, [l(rx), l(ry), l(rz)], [l(x), l(y), low + l(rz)], { blend: l(0.022), turn: [0, 0, -3 - i * 3] }));
  else S.push(e('Toe', [g(0.185), g(0.25), g(0.1)], [l(0.025), -l(0.68), low + l(0.075) + t * 0.5], { blend: l(0.08) }));
  S.push({ name: 'Sole', shape: 'box', size: [L * 3, L * 3, L], at: [0, 0, low - L / 2], op: 'cut' });
  return S;
}

// ---- The body --------------------------------------------------------------------------------------------------------------

const at = (m, n) => ({ ...n, m });
// The body's shapes, all of it or some: {neck, arm, fore, thigh, shin: how far down (shares: 1 none .. 0 all of it)}. Clothes
// are the same shapes, blends and all, grown outward: a layer that covers what it's on.
function core(sk, F, set, some = { neck: true, arm: 0, fore: 0, thigh: 0, shin: 0 }) {
  const { D } = sk, k = F.k, S = D.S, mp = Math.max(0, D.m), shapes = [], L = D.limb;
  const both = (list) => list.flatMap((n) => [n, { ...n, name: n.name.replace('Left', 'Right'), at: [-n.at[0], n.at[1], n.at[2]], ...(n.turn ? { turn: [n.turn[0], -n.turn[1], -n.turn[2]] } : {}) }]);
  shapes.push(loft(F.trunk[0]), loft(F.trunk[1], { blend: k(0.05) }));
  const seat = both([{ name: 'Left seat', shape: 'ellipsoid', size: [k(0.05) * (1 + 0.15 * D.f), k(0.046) * (1 + 0.12 * D.f + 0.1 * mp) * lerp(0.92, 1.05, S), k(0.05)], at: [D.hip * 0.86, k(lerp(0.03, 0.036, S)), k(-0.016)], blend: k(0.025) }]).map((n) => ({ name: n.name, shape: 'group', m: sk.pelvis, blend: n.blend, shapes: [{ ...n, blend: 0 }] }));
  shapes.push(...seat);
  if (D.f > 0.15) { const y = k(0.018), far = F.F(0.0485) + F.belly * 1.2 - y; shapes.push({ name: 'Belly', shape: 'group', m: sk.pelvis, blend: k(0.045), shapes: [{ name: 'Belly', shape: 'ellipsoid', size: [F.waist * 0.86, far, k(0.092)], at: [0, -y, D.waist * 0.72] }] }); } // hangs ahead, over the belt
  const onChest = [], C = D.chest;
  if (S > 0.6 && D.young < 0.4 && set.bust > 0) { const q = 0.55 + 0.45 * set.bust, r = 1 + 0.18 * D.f; onChest.push({ name: 'Bust bridge', shape: 'ellipsoid', size: [k(0.026), k(0.017), k(0.03)], at: [0, -k(0.036), C * 0.62], blend: k(0.03) }, ...both([{ name: 'Left bust', shape: 'ellipsoid', size: [k(0.0365) * q * r, k(0.035) * q * r, k(0.04) * q * r], at: [k(0.038), -k(0.033 + 0.006 * q), C * 0.6 - k(0.006) * D.old], turn: [-14, 0, 0], blend: k(0.036) }])); }
  else if (mp > 0.2) onChest.push(...both([{ name: 'Left pec', shape: 'ellipsoid', size: [k(0.05), k(0.013 + 0.007 * mp), k(0.037)], at: [k(0.043), -k(0.052), C * 0.7], turn: [-12, 0, -10], blend: k(0.026) }]));
  if (mp > 0.3) onChest.push(...both([{ name: 'Left back muscle', shape: 'ellipsoid', size: [k(0.03) * mp, k(0.024), k(0.065)], at: [F.rib * 0.82, k(0.022), C * 0.62], turn: [0, 12, 0], blend: k(0.03) }]));
  onChest.push(...both([{ name: 'Left shoulder line', shape: 'capsule', from: [k(0.02), k(0.008), C * 1.05], to: [D.shoulder * 0.93, 0, C - k(0.012)], r: k(0.021 + 0.009 * mp) * L ** 0.5, r2: k(0.0245 + 0.004 * mp) * L ** 0.6, blend: k(0.034), at: [0, 0, 0] }, { name: 'Left neck slope', shape: 'capsule', from: [k(0.012), k(0.016), C + k(0.03 + 0.008 * mp)], to: [D.shoulder * 0.7, k(0.01), C + k(0.002)], r: k(0.017 + 0.009 * mp), r2: k(0.017 + 0.006 * mp), blend: k(0.03), at: [0, 0, 0] }]).map((n) => (n.name.startsWith('Right') ? { ...n, from: [-n.from[0], n.from[1], n.from[2]], to: [-n.to[0], n.to[1], n.to[2]] } : n)));
  shapes.push(...onChest.map((n) => ({ name: n.name, shape: 'group', m: sk.chest, blend: n.blend, shapes: [{ ...n, blend: 0 }] })));
  if (some.neck) {
  // The neck, from inside the chest up into the head: a little within the head's own (face.js), which runs down over it.
  const nr = D.hh * lerp(0.23, 0.2, S) * (1 + 0.12 * mp + 0.12 * Math.max(0, D.f)) * lerp(1, 0.96, D.young) * (set.style === 'cute' ? 0.8 : 1) * Math.sqrt(D.wide), top = apply(sk.neck, 0, -D.hh * lerp(0.03, 0.012, S), D.hh * 0.05), low = apply(sk.base, 0, 0, -k(0.02));
  shapes.push({ name: 'Neck', shape: 'capsule', from: low, to: top, r: Math.max(D.thin, nr * 1.1), r2: Math.max(D.thin, nr), blend: k(0.028) });
  }
  for (const f of F.limbs) if (some[f.part] < 1) shapes.push(loft(f, { from: some[f.part], blend: { arm: k(0.022), fore: k(0.006), thigh: k(0.018), shin: k(0.006) }[f.part] }));
  for (const a of sk.arms) {
    const n = a.side > 0 ? 'Left' : 'Right', M = flipped(a.upper, a.side), E = flipped(a.fore, a.side), dr = k(0.031 + 0.0075 * mp) * L * (1 + 0.1 * D.f);
    shapes.push(at(M, { name: `${n} shoulder`, shape: 'group', blend: k(0.028), shapes: [{ name: 'Cap', shape: 'ellipsoid', size: [dr, dr * 1.02, dr * 1.25], at: [0, 0, -k(0.014)] }] }));
    if (some.fore < 1) shapes.push(at(E, { name: `${n} elbow`, shape: 'group', blend: k(0.004), shapes: [{ name: 'Elbow', shape: 'sphere', r: F.R(0.0188, 0.1 * mp) }] }));
  }
  if (some.shin < 1) for (const g of sk.legs) shapes.push(at(flipped(g.shin, g.side), { name: `${g.side > 0 ? 'Left' : 'Right'} knee`, shape: 'group', blend: k(0.01), shapes: [{ name: 'Knee', shape: 'sphere', r: F.R(0.0302, 0.06 * mp) }, { name: 'Kneecap', shape: 'ellipsoid', size: [k(0.017) * L, k(0.013) * L, k(0.02) * L], at: [0, -F.R(0.0225), 0], blend: k(0.012) }] }));
  return shapes;
}
export function bodyShapes(set) {
  const sk = skeleton(set), F = forms(sk), { D } = sk, k = F.k, mp = Math.max(0, D.m), shapes = core(sk, F, set);
  for (const a of sk.arms) {
    const hand = handShapes(D.hand, set[a.side > 0 ? 'left_hand' : 'right_hand'] || (/guard|duel/.test(set.pose) || (set.pose === 'play' && a.side > 0) ? 'grip' : 'relaxed'), { holds: set.grip_holds, ajar: set.grip_ajar, thin: D.thin, wrist: F.R(0.0122, 0.08 * mp, 0.86) });
    if (set.hands) shapes.push(at(flipped(a.hand, a.side), { name: `${a.side > 0 ? 'Left' : 'Right'} hand`, shape: 'group', blend: k(0.004), shapes: hand.shapes }));
    const held = hand.rest || own(hand.grip); a.grip = mul(a.hand, a.side > 0 ? held : chain(FLIP, held, FLIP));
  }
  if (set.feet) for (const g of sk.legs) shapes.push(at(flipped(g.foot, g.side), { name: `${g.side > 0 ? 'Left' : 'Right'} foot`, shape: 'group', blend: k(0.006), shapes: footShapes(D.foot, D.ankle, { thin: D.thin, ankle: F.R(0.0172) }) }));
  // Dressed: a thin fitted top and shorts (a child or teenager always, whatever is asked).
  if (set.dressed || D.young > 0.4) shapes.push(layer(sk, 'Top and shorts', core(sk, F, set, { arm: 0.5, fore: 1, thigh: 0.42, shin: 1 }), D.H * 0.0022));
  return { shapes, anchors: anchorsOf(sk, F) };
}
// A layer over some of the body, open round the neck (and above or below a height of the hips).
function layer(sk, name, shapes, grow, { neck = 1, above = null, below = null, blend = 0, relief = null, edge = 0 } = {}) {
  const { D } = sk, big = D.H * 2, cuts = [];
  if (neck) cuts.push({ name: 'Neckline', shape: 'group', op: 'cut', blend: edge, m: sk.base, shapes: [{ name: 'Neck', shape: 'capsule', from: [0, -D.hh * 0.05, D.hh * 0.02], to: [0, -D.hh * 0.1, D.hh], r: D.hh * 0.27 * neck, r2: D.hh * 0.42 * neck }] });
  for (const [z, s] of [[above, -1], [below, 1]]) if (z !== null) cuts.push({ name: 'Edge', shape: 'group', op: 'cut', blend: edge, m: sk.pelvis, shapes: [{ name: 'Edge', shape: 'box', size: [big, big, big], at: [0, 0, z + (s * big) / 2] }] }); // (kept above `above`, below `below`)
  return { name, shape: 'group', blend, shapes: [{ name, shape: 'group', grow, ...(relief?.length ? { relief } : {}), shapes }, ...cuts] };
}

// A bow, about w to each side, in the x-z plane at y = 0 (its thickness d): behind on an apron, in front as a bow tie.
function bow(w, d, tie = false) {
  const loop = (s) => ({ name: 'Loop', shape: 'loft', round: d * 0.4, turn: [0, s * (tie ? 90 : 72), 0], at: [0, 0, 0], sections: [[0, 0.22, 0.8], [w * 0.55, 0.42, 1.1], [w, tie ? 0.52 : 0.3, 0.9]].map(([z, a, b]) => ({ at: [0, 0, z], size: [w * a, d * b] })) });
  return [loop(1), loop(-1), { name: 'Knot', shape: 'ellipsoid', size: [w * 0.24, d * 1.35, w * 0.27], at: [0, 0, 0] }, ...(tie ? [] : [1, -1].map((s) => ({ name: 'End', shape: 'loft', round: d * 0.4, turn: [0, 180 - s * 14, 0], at: [0, 0, 0], sections: [[0, 0.14], [w * 1.9, 0.3]].map(([z, a]) => ({ at: [0, 0, z], size: [w * a, d * 0.8] })) })))];
}
// Where, in front, a surface `grow` off some shapes is: (frame, x, z) → a point, or null.
function flat(shapes, grow) {
  let skin = null;
  return (m, x, z) => { skin ||= skinOf(shapes); const from = apply(m, x, -400, z), to = apply(m, x, 0, z); return skin.reach(from, to.map((v, i) => v - from[i]), grow, 420); };
}

function anchorsOf(sk, F) {
  const { D } = sk, k = (v) => v * D.B, a = {}, put = (name, m, size) => { a[name] = size === undefined ? { m } : { m, size }; };
  put('neck', sk.neck, D.hh);
  { const m = sk.neck, d = [3, 7, 11].map((i) => sk.base[i] - m[i]), l = [0, 1, 2].map((j) => m[j] * d[0] + m[4 + j] * d[1] + m[8 + j] * d[2]), q = Math.max(0.3 * D.hh, -l[2]); a.neck.down = [l[0] / q, l[1] / q]; } // (the way the neck goes down from the head: across, for each 1 down)
  for (const x of sk.arms) { const n = x.side > 0 ? 'left' : 'right'; if (x.grip) { put(`${n} hand`, x.grip, D.hand); if (x.grip[10] > 0.94) a[`${n} hand`].ground = x.grip[11] / x.grip[10]; } /* how far down the ground is, along what stands in it */ put(`${n} wrist`, x.hand, D.hand); put(`${n} shoulder`, chain(x.upper, move([x.side * k(0.02), 0, k(0.02)])), k(0.06)); }
  for (const g of sk.legs) put(`${g.side > 0 ? 'left' : 'right'} foot`, g.foot, D.foot);
  put('waist', chain(sk.pelvis, move([0, 0, D.waist * 0.9])), k(0.16)); put('hips', sk.pelvis, F.hips * 1.98); // (the hips' own width, so what hangs there is beside them)
  put('chest', chain(sk.chest, move([0, -F.F(0.06), D.chest * 0.62])), k(0.18)); put('back', chain(sk.chest, move([0, F.F(0.06), D.chest * 0.62])), k(0.18));
  put('ground', move([0, 0, 0]), D.H);
  return a;
}

// ---- Clothes -----------------------------------------------------------------------------------------------------------------

export const CLOTHES = ['t-shirt', 'shirt', 'tunic', 'vest', 'dress', 'robe', 'skirt', 'trousers', 'shorts', 'belt', 'boots', 'tall boots', 'shoes', 'gloves', 'cuffs', 'cloak', 'cape', 'mantle', 'hood', 'scarf', 'sash', 'apron', 'tabard', 'strap', 'pouch', 'fur collar',
  'jacket', 'long coat', 'long skirt', 'dungarees', 'braces', 'bodice', 'waist apron', 'wide sleeves', 'puffed sleeves', 'necktie', 'bow tie', 'bracers', 'socks', 'leg wraps', 'sandals',
  'padded jacket', 'mail shirt', 'scale shirt', 'leather armour', 'breastplate', 'shoulder pads', 'neck guard', 'hip plates', 'forearm guards', 'shin guards'];
// Worn over the shirt or tunic, in place of a vest.
const BODY_ARMOUR = ['padded jacket', 'mail shirt', 'scale shirt', 'leather armour', 'breastplate'];
// What a garment also is: dungarees have legs, a long skirt is a skirt to whatever goes over it.
// Worn round the shoulders and neck, so under a scarf, a hood or a neck guard.
const LOWER = ['trousers', 'shorts', 'skirt', 'long skirt', 'tabard'], UPPER = ['t-shirt', 'shirt', 'tunic', 'vest', 'dress', 'robe', 'jacket', 'long coat', 'padded jacket', 'leather armour', 'mail shirt', 'scale shirt', 'breastplate', 'bodice'], ALL = [...UPPER, ...LOWER];
const ALSO = { dungarees: 'trousers', 'long skirt': 'skirt' };
const inFull = (list, only) => [...list, ...Object.entries(ALSO).filter(([a, b]) => list.includes(a) && (!only || b === only)).map(([, b]) => b)];
export function clothesShapes(set, wear, made = null, thickness = null, { folds = 1, texture = 1, woven = false, worn = wear, seed = 1 } = {}) {
  wear = inFull(wear, 'trousers'); worn = inFull(worn);
  const sk = made?.sk || skeleton(set), F = made?.F || forms(sk), { D } = sk, k = F.k, has = (...n) => n.some((x) => wear.includes(x)), out = [];
  const t = thickness ?? Math.max(D.H < 70 ? 0.34 : 0.5, D.H * 0.0062), limb = (p) => F.limbs.filter((f) => f.part === p), side = (s) => (s > 0 ? 'Left' : 'Right');
  const [hips] = F.trunk;
  // How far off the skin each garment lies, so they go over each other in any mix of colours (parts): shirts 1, trousers
  // 1.6 (a shirt is tucked in), tunics, robes, skirts and vests 2.2; boots, cuffs and belts over whatever is worn under
  // them in any part (worn: everything on this body).
  const over = (...n) => n.some((x) => worn.includes(x)), gown = over('robe', 'dress', 'tunic'), armoured = over(...BODY_ARMOUR), coated = over('jacket', 'long coat'), cuffed = over('cuffs', 'gloves');
  // What the cloth does on top of that (cloth.js, relief.js): folds up to `deep` t, hems, and what it's made of.
  const bold = clamp(1.7 - D.H / 110, 1, 1.4), fr = k(0.0155) * bold, one = { width: k(0.02) * bold, depth: t * 0.45, stitch: D.H < 60 ? 0 : k(0.011) };
  const lay = (paths, deep) => (folds && paths.length ? [{ kind: 'folds', paths, ease: fr * 0.5, r: fr, depth: Math.min(t * deep, fr * 0.62) * folds }] : []);
  const grain = (kind, size, depth) => (texture && D.H >= 60 ? [{ kind, size, depth: depth * texture }] : []);
  const cloth = () => (woven ? grain('weave', Math.max(0.6, k(0.0075)), 0.09) : []), hide = () => [...grain('leather', Math.max(1.6, k(0.034)), t * 0.24), ...grain('dents', k(0.055), t * 0.25)];
  const collar = (neck = 1) => ({ kind: 'collar', m: sk.base, from: [0, -D.hh * 0.05, D.hh * 0.02], to: [0, -D.hh * 0.1, D.hh], r: D.hh * 0.27 * neck, r2: D.hh * 0.42 * neck, ...one });
  const hemOf = (part, from) => (from >= 1 ? [] : limb(part).map((f) => { const lo = f.rows[0][0], hi = f.rows[f.rows.length - 1][0]; return { kind: 'band', m: flipped(f.m, f.side), z: lerp(lo, hi, from) + one.width * 0.35, reach: k(0.06) * D.limb + 4 * t, ...one }; }));
  const top = (long, hem = null, off = 2.2) => out.push(layer(sk, 'Shirt', core(sk, F, set, { arm: long ? 0 : 0.42, fore: long ? 0.1 : 1, thigh: hem === null ? 0.7 : 0.95, shin: 1 }), t * off, { above: hem, relief: [
    ...lay(armFolds(sk, F, flipped, { r: fr, long, from: cuffed ? 0.35 : 0.13, seed }), off < 2 ? 1.2 : 1.6), ...lay(torsoFolds(sk, F, { r: fr, waist: true, seed }), armoured ? 0.2 : over('vest', 'bodice', 'jacket', 'long coat') ? 0.45 : off < 2 ? 1.1 : 1.25), collar(), ...(long ? (cuffed ? [] : hemOf('fore', 0.1)) : hemOf('arm', 0.42)), ...cloth()] }));
  // Cloth round both legs, from the waist down to a height: wide enough at every level for where the legs are.
  // A skirt's ovals from the waist to its hem: [z, half width, front, back, middle across, middle back].
  const skirtRows = (drop, flare, off = 2.2) => {
    const hipZ = sk.pelvis[11], z0 = Math.max(t, hipZ - drop), rows = [], pts = [], up = hipZ + D.waist * 0.72;
    for (const g of sk.legs) for (const [a, b, ra, rb] of [[g.hip, g.knee, k(0.056), k(0.036)], [g.knee, g.ankle, k(0.04), k(0.024)]]) for (let i = 0; i <= 8; i++) { const u = i / 8; pts.push([...a.map((c, q) => lerp(c, b[q], u)), lerp(ra, rb, u) * D.limb]); }
    const N = 6, W = apply(sk.pelvis, 0, 0, D.waist * 0.72);
    let last = null;
    for (let i = N; i >= 0; i--) {
      const z = lerp(z0, up, i / N), u = 1 - i / N; // from the waist down
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [x, y, zz, r] of pts) if (Math.abs(zz - z) < (up - z0) / N * 0.75) { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r); }
      const w = i === N ? [F.waist * 1.04, F.F(0.05) + F.belly, F.F(0.048), W[0], W[1]] : (() => { const cx = x1 > x0 ? (x0 + x1) / 2 : last[3], cy = x1 > x0 ? (y0 + y1) / 2 : last[4]; return [Math.max((x1 - x0) / 2 || 0, i === N - 1 ? F.hips * 0.98 : 0), Math.max((y1 - y0) / 2 || 0, F.F(0.055)), Math.max((y1 - y0) / 2 || 0, F.F(0.06)), cx, cy]; })();
      const ease = off * t + flare * k(0.05) * u, a = [w[0] + ease, w[1] + ease, w[2] + ease, w[3], w[4]];
      if (last) { a[0] = Math.max(a[0], last[0] * (flare ? 1.0 : 0.93)); a[1] = Math.max(a[1], last[1] * 0.96); a[2] = Math.max(a[2], last[2] * 0.96); }
      rows.push([z, ...a]); last = a;
    }
    // The legs' own corners too: wider until each is inside the oval, not only inside its sides; shared with the rows
    // round it, so the cloth stays one sweep.
    const need = rows.map(([z, a, f, b, cx, cy], i) => { let more = 1; if (i) for (const [x, y, zz, r] of pts) if (Math.abs(zz - z) < (up - z0) / N * 0.6) { const e = r + off * t * 0.7; more = Math.max(more, Math.hypot(Math.abs(x - cx) / Math.max(1, a - e), Math.abs(y - cy) / Math.max(1, (y < cy ? f : b) - e))); } return Math.min(more, 1.14); });
    rows.forEach((q, i) => { const m = i ? Math.max(need[i], (need[i - 1] + need[i] + (need[i + 1] ?? need[i])) / 3) : 1; q[1] *= m; q[2] *= m; q[3] *= m; });
    return { rows, z0 };
  };
  const skirt = (name, drop, flare, m = {}, { off = 2.2, keep = null } = {}) => {
    const { rows, z0 } = skirtRows(drop, flare, off);
    const all = { name, shape: 'loft', round: t * 0.6, sections: rows.map(([z, a, f, b, x, y]) => ({ at: [x, y, z], size: [a, f, b] })) };
    // Folds from the waist, wider and deeper toward the hem; every third or so starts lower down.
    let q = 48271 * (seed + 3); const rnd = () => { q = (q * 16807) % 2147483647; return (q & 0xfffffff) / 0x10000000; };
    const hem = rows[rows.length - 1], n = Math.max(7, Math.round((flare > 0.8 ? 15 : 12) * (D.H < 60 ? 0.7 : 1))), wide = (2 * Math.PI * hem[1]) / n * 0.4, paths = [...Array(n)].map((_, i) => {
      const w = ((i + 0.55 * rnd()) / n) * 2 * Math.PI, start = rnd() < 0.33 ? 2 : 0, lean = (rnd() - 0.5) * 0.16, R = wide * (0.75 + 0.5 * rnd());
      return rows.slice(start).map((r, j, all) => { const u = (j + start) / (rows.length - 1), v = w + lean * u; return [r[4] + Math.cos(v) * r[1], r[5] + Math.sin(v) * (Math.sin(v) < 0 ? r[2] : r[3]), j === all.length - 1 ? r[0] - wide * 0.3 : r[0], R * lerp(j ? 0.38 : 0.2, 1, u ** 0.8)]; });
    });
    const drape = folds ? [{ kind: 'folds', paths, ease: wide * 0.5, r: wide, depth: Math.min(wide * 0.62, t * 1.1 + k(0.014) * flare) * folds }] : [];
    out.push({ name, shape: 'group', blend: k(0.012), ...m, shapes: [{ name, shape: 'group', relief: [...drape, { kind: 'band', m: move([0, 0, 0]), z: z0 + one.width * 0.55, ...one }, ...cloth()], shapes: [all] }, { name: 'Hem', shape: 'box', size: [D.H * 3, D.H * 3, D.H], at: [0, 0, z0 - D.H / 2], op: 'cut', blend: t * 0.5 }, ...(keep ? [keep] : [])] });
  };
  const longSkirt = [sk.pelvis[11] - k(0.075), 1.25];
  const SKIRTS = { 'long coat': [D.thigh * 1.22, 1.35, 3.4], robe: [sk.pelvis[11] - k(0.02), 1.1], dress: [D.thigh * 1.15, 1.5], tunic: [D.thigh * 0.62, 0.55], 'long skirt': longSkirt, skirt: [D.thigh * 0.95, 1.2] };
  // As flared as what's under it, and further out than its folds: [flare, how far off].
  const outside = (drop, flare, off, under = ['robe', 'dress', 'long skirt', 'skirt', 'tunic']) => { for (const n of under) if (over(n)) { const [d, f, o = 2.2] = SKIRTS[n]; flare = Math.max(flare, (f * drop) / d); off = Math.max(off, o + 1.8 + (k(0.014) * f) / t); } return [flare, off]; };
  if (over('tunic') && over('skirt')) SKIRTS.tunic.splice(1, 2, ...outside(SKIRTS.tunic[0], 0.55, 2.2, ['long skirt', 'skirt'])); // (worn over a skirt)
  if (has('robe')) { top(true); skirt('Robe', ...SKIRTS.robe); }
  else if (has('dress')) { top(false); skirt('Dress', ...SKIRTS.dress); }
  else if (has('tunic')) { top(true); skirt('Tunic', SKIRTS.tunic[0], SKIRTS.tunic[1], {}, { off: SKIRTS.tunic[2] }); }
  else if (has('shirt')) { top(true, -k(0.012), 1); }
  else if (has('t-shirt')) { top(false, -k(0.012), 1); }
  if (has('vest')) out.push({ name: 'Vest', shape: 'group', shapes: [layer(sk, 'Vest', core(sk, F, set, { arm: 1, fore: 1, thigh: 0.97, shin: 1 }), t * (gown ? 3 : 2.2), { neck: 1.12, above: k(0.02), relief: [...lay(torsoFolds(sk, F, { r: fr, waist: has('belt'), seed: seed + 1 }), 0.55), collar(1.12), ...(texture ? hide() : [])] }),
    { name: 'Vest opening', shape: 'group', op: 'cut', m: sk.chest, shapes: [{ name: 'Opening', shape: 'extrude', outline: [[-k(0.012), -k(0.2)], [k(0.012), -k(0.2)], [k(0.03), D.chest * 1.3], [-k(0.03), D.chest * 1.3]], h: k(0.2), turn: [90, 0, 0], at: [0, -k(0.12), 0] }] }] });
  // Armour, as solid shells: under it only what a figure wears; nothing opens or comes off.
  const under = gown ? 1.1 : 0, trunkOf = (more = {}) => core(sk, F, set, { arm: 1, fore: 1, thigh: 1, shin: 1, ...more });
  const edgeBand = (m, z, w = 0.012, d = 0.55) => ({ kind: 'band', m, z, width: k(w) * bold, depth: t * d });
  if (has('padded jacket')) out.push(layer(sk, 'Padded jacket', core(sk, F, set, { arm: 0.06, fore: 1, thigh: 0.62, shin: 1 }), t * (1.9 + under), { above: gown ? k(0.012) : -k(0.075), edge: t, relief: [{ kind: 'quilt', m: sk.chest, size: k(0.05), around: 18, depth: t * 0.85 }, collar(), ...hemOf('arm', 0.06)] }));
  if (has('mail shirt', 'scale shirt')) { const mail = has('mail shirt'); out.push(layer(sk, mail ? 'Mail shirt' : 'Scale shirt', core(sk, F, set, { arm: 0.3, fore: 1, thigh: 0.6, shin: 1 }), t * (1.8 + under), { above: gown ? k(0.012) : -k(0.085), relief: [mail ? { kind: 'mail', size: Math.max(1.15, k(0.0165)), depth: Math.max(0.16, t * 0.42) } : { kind: 'scales', size: Math.max(1.5, k(0.034)), depth: Math.max(0.2, t * 0.8) }, ...lay(torsoFolds(sk, F, { r: fr, waist: over('belt'), seed }), 0.4)] })); }
  if (has('leather armour')) out.push(layer(sk, 'Leather armour', trunkOf(), t * (2.5 + under), { above: k(0.005), edge: t, relief: [collar(1.08), edgeBand(sk.pelvis, k(0.013)), ...[0.3, 0.55].map((q) => ({ kind: 'band', m: sk.chest, z: D.chest * q, width: k(0.016) * bold, depth: t * 0.5, stitch: k(0.012) })), { kind: 'crisp', size: Math.max(0.8, k(0.0095)) }, ...hide()] }));
  // Plate: rigid forms of their own, not the body's. A hoop: a band of plate round a frame's z, its lower edge out over the
  // next, its rim rolled. rows: [half width, front, back] at its top and its bottom.
  const crisp = [{ kind: 'crisp', size: Math.max(0.7, k(0.0085)) }], rim = Math.max(0.42, t * 0.75);
  const hoop = (name, m, z1, z0, a, b, more = {}) => ({ name, shape: 'group', m, relief: crisp, shapes: [
    { name, shape: 'loft', round: rim * 0.45, sections: [[z0, b], [z1, a]].map(([z, q]) => ({ at: [0, 0, z], size: q })) },
    { name: `${name} rim`, shape: 'loft', round: rim * 0.62, blend: rim * 0.3, sections: [z0, z0 + rim * 1.5].map((z) => ({ at: [0, 0, z], size: b.map((v) => v + rim * 0.55) })) }], ...more });
  const wider = (q, d) => q.map((v) => v + d);
  if (has('breastplate')) {
    const g = t * (2.4 + under), C = D.chest, w = F.waist, bust = D.S > 0.6 && D.young < 0.4 ? k(0.016) * (0.5 + 0.5 * (set.bust ?? 0.7)) : 0, deep = F.F(0.064) + F.belly * 0.75 + k(0.01) + bust, W = Math.max(F.rib * 1.1, w * 1.08);
    const S = [[-D.waist * 0.5, w * 1.2, F.F(0.064) + F.belly, F.F(0.063)], [-D.waist * 0.26, w * 1.12, F.F(0.06) + F.belly, F.F(0.058)], [C * 0.2, lerp(w, W, 0.45), lerp(F.F(0.056) + F.belly, deep, 0.55), F.F(0.056)], [C * 0.52, W, deep, F.F(0.067)], [C * 0.78, W * 1.02, deep * 0.95, F.F(0.069)], [C * 0.94, W * 0.86, F.F(0.056), F.F(0.062)], [C * 1.05, W * 0.62, F.F(0.04), F.F(0.048)]];
    const holes = sk.arms.map((a) => at(flipped(a.upper, a.side), { name: 'Arm hole', shape: 'group', op: 'cut', blend: rim, shapes: [{ name: 'Arm hole', shape: 'ellipsoid', size: [k(0.034), k(0.044), k(0.056)].map((v) => v * D.limb ** 0.5 + g), at: [k(0.022), 0, -k(0.022)] }] }));
    // A soft keel down the middle of the front.
    const keel = { name: 'Keel', shape: 'group', m: sk.chest, blend: k(0.03), shapes: [{ name: 'Keel', shape: 'stroke', r: k(0.012), points: [1, 2, 3, 4].map((i) => [0, -S[i][2] - g + k(0.0085), S[i][0]]) }] };
    out.push({ name: 'Breastplate', shape: 'group', relief: crisp, shapes: [{ name: 'Cuirass', shape: 'group', m: sk.chest, shapes: [{ name: 'Cuirass', shape: 'loft', round: rim * 0.5, sections: S.map(([z, a, f, b]) => ({ at: [0, 0, z], size: [a + g, f + g, b + g] })) }] },
      layer(sk, 'Shoulder straps', trunkOf(), Math.max(t * 1.4, g - t * 0.7), { neck: 0, above: D.waist * 0.9, blend: k(0.02) }), keel,
      { name: 'Neckline', shape: 'group', op: 'cut', blend: rim, m: sk.base, shapes: [{ name: 'Neck', shape: 'capsule', from: [0, -D.hh * 0.05, D.hh * 0.0], to: [0, -D.hh * 0.12, D.hh], r: D.hh * 0.31, r2: D.hh * 0.5 }] }, ...holes] });
    const low = S[0]; out.push(hoop('Waist rim', sk.chest, low[0] + rim * 2.4, low[0] - rim * 0.5, wider(low.slice(1), g), wider(low.slice(1), g + rim * 0.5)));
    out.push(at(sk.base, { name: 'Neck rim', shape: 'group', relief: crisp, shapes: [{ name: 'Neck rim', shape: 'torus', R: D.hh * 0.33, r: rim, at: [0, -D.hh * 0.05, D.hh * 0.035], turn: [17, 0, 0], blend: rim * 0.4 }] }));
  }
  if (has('hip plates')) {
    // Three bands round the hips, each out over the next; then a plate over the front of each thigh, moving with it.
    const g = t * (2.7 + under), high = k(0.03), z1 = D.waist * 0.78;
    for (let i = 2; i >= 0; i--) { const z = z1 - i * high * 0.82, u = i / 2, base = [lerp(F.waist * 1.1, F.hips * 1.06 + k(0.004), u), F.F(lerp(0.054, 0.063, u)) + F.belly * lerp(1, 0.6, u), F.F(lerp(0.056, 0.08, u))]; out.push(hoop('Hip band', sk.pelvis, z + (i ? 0 : k(0.034)), z - high, wider(base, g + (i ? 0 : t * 0.5)), wider(base, g + t * 0.95 + k(0.006)))); }
    for (const l of sk.legs) { const f = limb('thigh').find((q) => q.side === l.side), m = flipped(l.thigh, l.side), T = D.thigh, r = [F.R(0.0495), F.R(0.051), F.R(0.054)], front = { name: 'Front only', shape: 'group', op: 'intersect', blend: rim * 0.6, shapes: [{ name: 'Front', shape: 'box', size: [k(0.105) * D.limb, k(0.3), T * 3], at: [k(0.022), -k(0.15) + k(0.008), 0], turn: [0, 0, 20], round: k(0.01) }] };
      for (const i of [2, 1, 0]) { const a = -T * (0.1 + 0.145 * i); const h = hoop('Thigh plate', m, a, a - T * 0.185, wider(r, g + t * 1.0 - i * k(0.0018)), wider(r, g + t * 2.1 - i * k(0.0018))); out.push({ ...h, shapes: [...h.shapes, front] }); } }
  }
  // Round a limb: a smooth tube flaring a little at both rims.
  const guards = (part, from, to, name, g) => { for (const f of limb(part)) {
    const m = flipped(f.m, f.side), lo = f.rows[0][0], L = f.rows[f.rows.length - 1][0] - lo, q = [0, 0.33, 0.67, 1].map((u) => { const z = lo + L * lerp(from, to, u), row = rowsBetween(f.rows, lerp(from, to, u), Math.min(1, lerp(from, to, u) + 0.02))[0]; return [z, row.slice(1, 4)]; }), full = q.map(([z, a]) => [z, a.map((v) => v + g)]);
    full[1][1] = full[1][1].map((v, i) => Math.max(v, lerp(full[0][1][i], full[3][1][i], 0.33))); full[2][1] = full[2][1].map((v, i) => Math.max(v, lerp(full[0][1][i], full[3][1][i], 0.67)));
    out.push(at(m, { name, shape: 'group', relief: crisp, shapes: [{ name, shape: 'loft', round: rim * 0.5, sections: full.map(([z, a], i) => ({ at: [0, 0, z], size: wider(a, i % 3 ? 0 : t * 0.5) })) }, ...[[full[0][0], full[0][1]], [full[3][0] - rim * 1.5, full[3][1]]].map(([z, a]) => ({ name: `${name} rim`, shape: 'loft', round: rim * 0.6, blend: rim * 0.3, sections: [z, z + rim * 1.5].map((h) => ({ at: [0, 0, h], size: wider(a, t * 0.5 + rim * 0.6) })) }))] }));
  } };
  if (has('forearm guards')) guards('fore', 0.14, 0.78, 'Forearm guard', t * (gown || over('shirt') ? 2.9 : 2));
  if (has('shin guards')) {
    guards('shin', over('boots', 'tall boots') ? 0.24 : 0.14, 0.86, 'Shin guard', t * (over('boots', 'tall boots') ? 3.5 : 2.4));
    // A cup over each knee, on the bend.
    for (const l of sk.legs) { const kn = F.R(0.0315) + t * (gown || over('trousers') ? 2.6 : 1.6), mid = flipped(chain(l.shin), l.side); out.push(at(mid, { name: 'Knee cup', shape: 'group', relief: crisp, shapes: [{ name: 'Cup', shape: 'ellipsoid', size: [kn * 1.03, kn * 1.12, kn * 1.12], at: [0, -k(0.003), 0] }, { name: 'Wing', shape: 'ellipsoid', size: [t * 1.1 + k(0.004), kn * 0.78, kn * 0.72], at: [kn * 0.98, kn * 0.1, 0], blend: k(0.008) }, { name: 'Ridge', shape: 'capsule', from: [0, -kn * 1.1, -kn * 0.5], to: [0, -kn * 1.1, kn * 0.5], r: rim * 0.8, blend: k(0.012) }, { name: 'Open behind', shape: 'box', size: [kn * 5, kn * 2, kn * 5], at: [0, kn * 1.55, 0], op: 'cut', blend: rim * 0.5 }, { name: 'Lower edge', shape: 'box', size: [kn * 5, kn * 5, kn * 2], at: [0, 0, -kn * 1.92], op: 'cut', blend: rim * 0.6 }, { name: 'Upper edge', shape: 'box', size: [kn * 5, kn * 5, kn * 2], at: [0, 0, kn * 1.92], op: 'cut', blend: rim * 0.6 }] })); }
  }
  if (has('tabard', 'apron')) {
    // A panel hanging in front (a tabard behind too), over everything on the chest.
    const tab = has('tabard'), off = armoured ? 4.6 : over('vest', 'trousers') ? 4 : gown ? 3.4 : 2.7, w = F.hips * (tab ? 1.5 : 1.75), drop = D.thigh * (tab ? 0.98 : 0.8), P = sk.pelvis;
    // As flared as what's under it.
    const [ud, uf] = over('robe') ? [P[11] - k(0.02), 1.1] : over('dress') ? [D.thigh * 1.15, 1.5] : over('skirt') ? [D.thigh * 0.95, 1.2] : over('tunic') ? [D.thigh * 0.62, 0.55] : [1, 0], flare = uf ? (uf * drop) / ud : 0.35;
    const box = (m, wide) => ({ name: 'Panel width', shape: 'group', op: 'intersect', blend: t * 0.4, m, shapes: [{ name: 'Width', shape: 'box', size: [wide, tab ? D.H * 3 : D.H, D.H * 3], at: [0, tab ? 0 : -D.H / 2 - F.F(0.01), 0] }] });
    skirt(tab ? 'Tabard' : 'Apron', drop, flare, {}, { off: Math.max(off, uf ? 2.2 + 1.1 + (k(0.014) * uf) / t + 0.7 : 0), keep: box(P, w) }); // (over the folds of what's under it)
    out.push({ name: tab ? 'Tabard' : 'Bib', shape: 'group', shapes: [layer(sk, tab ? 'Tabard' : 'Bib', trunkOf(), t * off, { neck: 1.05, above: D.waist * 0.5, edge: t * 0.5, relief: [...lay(torsoFolds(sk, F, { r: fr, waist: true, seed: seed + 2 }), 0.8), ...(tab ? [collar(1.05)] : [])] }), box(sk.chest, tab ? w : w * 0.72), ...(tab ? [] : [{ name: 'Bib top', shape: 'group', op: 'cut', blend: t * 0.5, m: sk.chest, shapes: [{ name: 'Top', shape: 'box', size: [D.H, D.H, D.H], at: [0, 0, D.chest * 0.78 + D.H / 2] }] }])] });
    if (!tab) out.push(at(sk.base, { name: 'Neck strap', shape: 'torus', R: D.hh * 0.27 + t, r: Math.max(0.45, t * 0.9), turn: [38, 0, 0] }));
  }
  if (has('strap')) {
    // From one shoulder to the other hip, round front and back.
    const g = t * (armoured || coated ? 4.5 : gown ? 3.3 : 2.4) , a = Math.atan2(D.chest * 0.9, F.rib * 1.55), c = [0, 0, D.chest * 0.42], w = Math.max(1.6, k(0.026));
    out.push({ name: 'Strap', shape: 'group', relief: hide(), shapes: [layer(sk, 'Strap', trunkOf(), g, { neck: 0.92 }), { name: 'Strap width', shape: 'group', op: 'intersect', m: sk.chest, blend: t * 0.5, shapes: [{ name: 'Slice', shape: 'box', size: [D.H * 3, D.H * 3, w], at: c, turn: [0, (-a * 180) / Math.PI, 0] }] }] });
  }
  if (has('sash')) { const g = t * (armoured ? 4.4 : gown ? 3.6 : 2.7), n = 4, paths = [...Array(n)].map((_, i) => [...Array(25)].map((_, j) => { const w = (j / 24) * 2 * Math.PI, z = D.waist * (0.36 + 0.13 * i) + k(0.006) * Math.sin(2 * w + i); return [...apply(sk.pelvis, Math.cos(w) * F.waist, Math.sin(w) * F.F(0.05), z), k(0.012)]; }));
    out.push(layer(sk, 'Sash', trunkOf(), g, { neck: 0, above: D.waist * 0.25, below: D.waist * 0.85, edge: t, relief: lay(paths, 1.2) }), at(sk.pelvis, { name: 'Sash knot', shape: 'group', blend: k(0.004), shapes: [{ name: 'Knot', shape: 'ellipsoid', size: [k(0.017), k(0.013) + t, k(0.017)], at: [F.waist * 0.72, -F.F(0.035) - F.belly * 0.6 - g, D.waist * 0.52] }, ...[[-8, 0.09, 0], [10, 0.115, 1]].map(([q, l, i]) => ({ name: 'Sash end', shape: 'loft', round: t * 0.4, blend: k(0.005), at: [F.waist * 0.74 + (i ? k(0.012) : 0), -F.F(0.045) - F.belly * 0.6 - g * 1.2, D.waist * 0.5], turn: [-7, -q, 18], sections: [{ at: [0, -k(0.012), -k(l)], size: [k(0.017), t * 1.2, t * 1.2] }, { at: [0, -k(0.012), -k(l * 0.5)], size: [k(0.014), t * 1.3, t * 1.3] }, { at: [0, 0, 0], size: [k(0.007), t * 1.5, t * 1.5] }] }))] })); }
  if (has('long skirt')) skirt('Long skirt', ...longSkirt); else if (has('skirt')) skirt('Skirt', ...SKIRTS.skirt);
  const tall = has('tall boots') ? 0.9 : has('boots') ? 0.52 : 0;
  if (has('trousers', 'shorts')) out.push(layer(sk, 'Trousers', core(sk, F, set, { arm: 1, fore: 1, thigh: has('trousers') ? 0 : 0.36, shin: has('trousers') ? Math.max(0.06, (over('tall boots') ? 0.9 : over('boots') ? 0.52 : 0) - 0.2) : 1 }), t * 1.6, { neck: 0, below: D.waist * 0.8, relief: [...lay(legFolds(sk, F, flipped, { r: fr * 1.1, long: has('trousers'), stop: Math.max(0.06, over('tall boots') ? 0.9 : over('boots') ? 0.52 : 0), seed }), gown || armoured ? 0.5 : 1.4), ...(has('trousers') ? (over('boots', 'tall boots') ? [] : hemOf('shin', 0.06)) : hemOf('thigh', 0.36)), ...cloth()] }));
  if (has('boots', 'tall boots', 'shoes')) {
    const high = tall, all = [];
    for (const g of sk.legs) all.push(at(flipped(g.foot, g.side), { name: `${side(g.side)} shoe`, shape: 'group', shapes: footShapes(D.foot, D.ankle, { bare: false, t: t * 2, thin: D.thin, ankle: F.R(0.0172) }) }));
    if (high) for (const f of limb('shin')) all.push(loft(f, { grow: t * 2.6, name: 'Boot', from: 0, to: high, round: t * 0.6, blend: k(0.01) }), loft(f, { grow: t * 3.3, name: 'Boot cuff', from: high - 0.1, to: high, round: t * 0.7, blend: t * 0.3 }));
    out.push({ name: 'Boots', shape: 'group', relief: [...(high ? lay(bootFolds(sk, F, flipped, { r: fr * 0.9, high, seed }), 0.8) : []), ...hide()], shapes: all });
  }
  const cg = coated ? 4 : gown ? 2.9 : 2.1;
  if (has('gloves', 'cuffs')) out.push({ name: 'Cuffs', shape: 'group', relief: hide(), shapes: limb('fore').flatMap((f) => [loft(f, { grow: t * cg, name: has('gloves') ? 'Glove' : 'Cuff', from: 0, to: has('gloves') ? 0.42 : 0.3, round: t * 0.7 }), loft(f, { grow: t * (cg + 0.8), name: 'Cuff edge', from: has('gloves') ? 0.36 : 0.24, to: has('gloves') ? 0.44 : 0.32, round: t * 0.7 })]) });
  // ---- coats, and what goes with them ----
  const cut = (name, m, outline, blend = t * 0.4) => ({ name, shape: 'group', op: 'cut', m, blend, shapes: [{ name, shape: 'extrude', outline, h: k(0.4), turn: [90, 0, 0], at: [0, -k(0.21), 0] }] }); // (in front only)
  const strip = (name, m, outline) => ({ name, shape: 'group', op: 'intersect', m, blend: t * 0.4, shapes: [{ name, shape: 'extrude', outline, h: k(0.4), turn: [90, 0, 0], at: [0, -k(0.21), 0] }] });
  if (has('jacket', 'long coat')) {
    // Open in front, long in the sleeve, with a collar and lapels; a long coat hangs to the knee, hollow, over the legs.
    const long = has('long coat'), g = t * (gown || over('vest') || armoured ? (armoured ? 4.2 : 3.3) : 2.8), C = D.chest, w0 = k(long ? 0.02 : 0.026), w1 = k(0.047), mid = k(0.15);
    const V = [[-w0, -D.waist - mid], [w0, -D.waist - mid], [w0, C * 0.1], [w1, C * 0.96], [w1 * 0.7, C * 1.4], [-w1 * 0.7, C * 1.4], [-w1, C * 0.96], [-w0, C * 0.1]], q = (cuffed ? 0.34 : 0.1);
    const shell = (name, grow, more = {}, relief = []) => layer(sk, name, core(sk, F, set, { arm: more.arm ?? 0, fore: more.fore ?? q, thigh: long ? 0.8 : 1, shin: 1 }), grow, { neck: 1.12, above: long ? D.waist * 0.68 : -k(0.012), edge: t * 0.4, relief });
    out.push({ name: long ? 'Coat' : 'Jacket', shape: 'group', shapes: [shell('Coat', g, {}, [...lay(armFolds(sk, F, flipped, { r: fr * 1.05, long: true, from: cuffed ? 0.35 : 0.14, seed: seed + 3 }), 1.3), ...lay(torsoFolds(sk, F, { r: fr, waist: false, seed: seed + 3 }), 0.7), ...hemOf('fore', q), ...cloth(), ...(texture && !long ? hide() : [])]), cut('Open front', sk.chest, V)] });
    for (const s of [1, -1]) { const L = [[w0 * 0.98, C * 0.16], [w1 * 0.9, C * 0.98], [w1 + k(0.012), C * 1.03], [w1 + k(0.036), C * 0.82], [w1 + k(0.022), C * 0.76], [w1 + k(0.03), C * 0.7]].map(([x, z]) => [x * s, z]); out.push({ name: 'Lapel', shape: 'group', relief: crisp, shapes: [shell('Lapel', g + t * 1.1, { arm: 1, fore: 1 }), strip('Lapel shape', sk.chest, s > 0 ? L : [...L].reverse()), cut('Open front', sk.chest, V)] }); }
    out.push(at(sk.base, { name: 'Coat collar', shape: 'group', relief: crisp, shapes: [{ name: 'Collar', shape: 'cone', r1: D.hh * 0.4 + g * 0.55, r2: D.hh * 0.33 + g * 0.3, h: D.hh * 0.2, round: t * 0.7, at: [0, D.hh * 0.03, D.hh * 0.07], turn: [12, 0, 0] }, { name: 'Collar inside', shape: 'cone', r1: D.hh * 0.32 + g * 0.3, r2: D.hh * 0.3 + g * 0.2, h: D.hh * 0.6, at: [0, D.hh * 0.02, D.hh * 0.1], turn: [12, 0, 0], op: 'cut' }, { name: 'Collar front', shape: 'box', size: [D.hh * 2, D.hh, D.hh * 2], at: [0, -D.hh * 0.68, 0], op: 'cut', blend: t }] }));
    if (long) {
      const [flare, off] = outside(SKIRTS['long coat'][0], 1.35, 3.4), at0 = out.length; SKIRTS['long coat'] = [SKIRTS['long coat'][0], flare, off];
      skirt('Coat skirt', SKIRTS['long coat'][0], flare, { blend: k(0.02) }, { off: off + 0.8 });
      const made = out[at0], loftOf = made.shapes[0].shapes[0]; loftOf.sections.slice(0, 3).forEach((q, i) => { q.size = q.size.map((v) => v + t * [3.4, 2.4, 1][i]); }); // (at the waist, as far out as the coat above it)
      const th = Math.max(t * 1.7, D.H < 70 ? 0.8 : 1.1), z = loftOf.sections;
      made.shapes.push({ name: 'Coat inside', shape: 'group', op: 'cut', shapes: [{ ...loftOf, sections: [...z.slice(1), { ...z[z.length - 1], at: [z[z.length - 1].at[0], z[z.length - 1].at[1], z[z.length - 1].at[2] - k(0.1)] }].map((q) => ({ at: q.at, size: q.size.map((v) => Math.max(1, v - th)) })) }] }, cut('Coat opening', sk.pelvis, [[-w0 * 3.4, -D.thigh * 2], [w0 * 3.4, -D.thigh * 2], [w0, D.waist * 0.6], [w0, D.waist * 2], [-w0, D.waist * 2], [-w0, D.waist * 0.6]]));
    }
    const b = Math.max(0.45, k(0.0075)), B = flat(core(sk, F, set, { arm: 1, fore: 1, thigh: 0.9, shin: 1 }), g); // buttons down one edge
    for (const z of long ? [-0.35, -0.1, 0.15] : [-0.7, -0.4, -0.1, 0.15]) { const p = B(sk.chest, -w0 - k(0.013), z < 0 ? z * D.waist : z * C); if (p) out.push({ name: 'Button', shape: 'sphere', r: b, at: p }); }
  }
  if (has('dungarees', 'braces')) {
    // Two straps from the waist over the shoulders and down the back; dungarees with a bib in front and a pocket on it.
    const bib = has('dungarees'), g = t * (gown ? 3 : 2), x = k(0.044) * D.wide, w = Math.max(1.1, k(bib ? 0.02 : 0.015)), body = () => core(sk, F, set, { arm: 1, fore: 1, thigh: 0.9, shin: 1 }), C = D.chest;
    for (const s of [1, -1]) out.push({ name: 'Strap', shape: 'group', shapes: [layer(sk, 'Strap', body(), g + t * 0.5, { neck: 0.9, above: D.waist * 0.6 }), { name: 'Strap width', shape: 'group', op: 'intersect', m: sk.chest, blend: t * 0.4, shapes: [{ name: 'Slice', shape: 'box', size: [w, D.H * 3, D.H * 3], at: [s * x * 1.12, 0, C * 0.55], turn: [0, s * 7, 0] }] }] });
    if (bib) {
      const front = (name, more, a, z0, z1) => out.push({ name, shape: 'group', shapes: [layer(sk, name, body(), g + more, { neck: 0, above: D.waist * 0.45, relief: [...cloth()] }), strip(name, sk.chest, [[-a * 1.12, z0], [a * 1.12, z0], [a, z1], [-a, z1]])] });
      front('Bib', 0, x + w * 0.9, -D.waist * 0.6, C * 0.6); front('Pocket', t * 0.9, x * 0.62, C * 0.14, C * 0.44);
      const B = flat(body(), g + t); for (const s of [1, -1]) { const p = B(sk.chest, s * x, C * 0.53); if (p) out.push({ name: 'Button', shape: 'sphere', r: Math.max(0.5, k(0.009)), at: p }); }
    }
  }
  if (has('bodice')) {
    // Close round the body from under the arms to the waist, laced up in front.
    const g = t * (gown ? 3 : 2.1), C = D.chest, w = k(0.013), z0 = -D.waist * 0.5, z1 = C * 0.62;
    out.push({ name: 'Bodice', shape: 'group', shapes: [layer(sk, 'Bodice', core(sk, F, set, { arm: 1, fore: 1, thigh: 1, shin: 1 }), g, { neck: 1.5, above: D.waist * 0.45, edge: t * 0.5, relief: [collar(1.5), edgeBand(sk.pelvis, D.waist * 0.45 + one.width * 0.3), ...(texture ? hide() : [])] }), cut('Laced front', sk.chest, [[-w, z0 * 1.4], [w, z0 * 1.4], [w * 1.25, C * 1.4], [-w * 1.25, C * 1.4]]),
      ...sk.arms.map((a) => at(flipped(a.upper, a.side), { name: 'Arm hole', shape: 'group', op: 'cut', blend: t * 0.5, shapes: [{ name: 'Arm hole', shape: 'ellipsoid', size: [k(0.03), k(0.04), k(0.05)].map((v) => v * D.limb ** 0.5 + g), at: [k(0.018), 0, -k(0.014)] }] }))] });
    const B = flat(core(sk, F, set, { arm: 1, fore: 1, thigh: 0.9, shin: 1 }), g), n = D.H < 60 ? 4 : 6, r = Math.max(0.34, k(0.0042)), row = [...Array(n)].map((_, i) => [1, -1].map((s) => B(sk.chest, s * w * 1.5, lerp(z0 * 0.7, z1, i / (n - 1))))).filter((q) => q[0] && q[1]);
    out.push({ name: 'Laces', shape: 'strands', ease: r * 0.4, paths: row.slice(1).flatMap((q, i) => [0, 1].map((s) => [[...row[i][s], r], [...row[i][s].map((v, j) => (v + q[1 - s][j]) / 2 + (j === 1 ? -r * 0.4 : 0)), r], [...q[1 - s], r]])) });
  }
  if (has('waist apron')) {
    const drop = D.thigh * 0.78, [flare, off] = outside(drop, 0.35, over('vest', 'trousers') ? 4 : 2.7), w = F.hips * 1.7, box = { name: 'Panel width', shape: 'group', op: 'intersect', blend: t * 0.4, m: sk.pelvis, shapes: [{ name: 'Width', shape: 'box', size: [w, D.H, D.H * 3], at: [0, -D.H / 2 - F.F(0.008), 0] }] };
    skirt('Waist apron', drop, flare, {}, { off, keep: box });
    const g = t * (gown || over('skirt', 'vest') ? 3.1 : 2.5); out.push(layer(sk, 'Apron band', core(sk, F, set, { arm: 1, fore: 1, thigh: 1, shin: 1 }), g, { neck: 0, above: D.waist * 0.52, below: D.waist * 0.78, edge: t * 0.6 }));
    out.push(at(sk.pelvis, { name: 'Bow', shape: 'group', blend: k(0.004), shapes: bow(k(0.03), Math.max(t * 1.3, 0.5)).map((n) => ({ ...n, at: [n.at[0], n.at[1] + F.F(0.049) + g, n.at[2] + D.waist * 0.64] })) }));
  }
  if (has('necktie', 'bow tie')) {
    const g = t * 1.9, C = D.chest, top = C * 0.93, B = flat(core(sk, F, set, { arm: 1, fore: 1, thigh: 0.9, shin: 1 }), g), p = B(sk.chest, 0, top) || apply(sk.chest, 0, -F.F(0.05), top), knot = Math.max(0.6, k(0.0125));
    if (has('necktie')) { const a = k(0.008), b = k(0.021), z = C * 0.12; out.push({ name: 'Tie', shape: 'group', relief: crisp, shapes: [layer(sk, 'Tie', core(sk, F, set, { arm: 1, fore: 1, thigh: 0.9, shin: 1 }), g + t * 0.4, { neck: 0 }), strip('Tie', sk.chest, [[0, z - b * 1.1], [b, z], [a, top], [-a, top], [-b, z]])] }, { name: 'Tie knot', shape: 'group', m: [...sk.chest.slice(0, 3), p[0], ...sk.chest.slice(4, 7), p[1], ...sk.chest.slice(8, 11), p[2]], shapes: [{ name: 'Knot', shape: 'loft', round: knot * 0.3, sections: [[-knot * 0.9, 0.62], [knot * 0.9, 1.05]].map(([z, q]) => ({ at: [0, 0, z], size: [knot * q, knot * 0.7 * q] })) }] }); }
    else out.push({ name: 'Bow tie', shape: 'group', m: [...sk.chest.slice(0, 3), p[0], ...sk.chest.slice(4, 7), p[1], ...sk.chest.slice(8, 11), p[2]], shapes: bow(k(0.032), Math.max(0.55, k(0.009)), true) });
  }
  if (has('wide sleeves')) for (const f of limb('fore')) {
    // From the elbow, wider and wider, hanging down from the arm whichever way it points; hollow, the hand inside it.
    const m = flipped(f.m, f.side), E = D.fore, g = t * (coated ? 3.8 : 2.5), th = Math.max(t * 1.5, D.H < 70 ? 0.8 : 1), [dx, dy, dz] = [-m[8], -m[9], -m[10]], wr = F.R(0.0125) + g, el = F.R(0.0205) + g, wide = k(0.05) + g, S = Math.hypot(dx, dy) || 1;
    const secs = [[-E * 1.03, 1], [-E * 0.8, 0.72], [-E * 0.55, 0.4], [-E * 0.28, 0.12], [-E * 0.02, 0]].map(([z, u]) => { const r = lerp(el, wide, u), low = (r - lerp(el, wr, u)) * 0.92 * Math.min(1, S * 1.6); return { r, z, x: (dx / S) * low, y: (dy / S) * low }; }), sweep = -dz * 0 + (S * k(0.03));
    const loftOf = (d, o = {}) => ({ name: 'Wide sleeve', shape: 'loft', round: t * 0.4, sections: secs.map(({ r, z, x, y }, i) => ({ at: [x, y, z], size: [1, 1, 1].map(() => Math.max(0.5, r - d)) })), ...o });
    const n = 9, paths = [...Array(n)].map((_, i) => { const w = ((i + 0.3 * Math.sin(i * 7 + seed)) / n) * 2 * Math.PI; return secs.slice(0, 4).map(({ r, z, x, y }, j) => [...apply(m, x + Math.cos(w) * r, y + Math.sin(w) * r, z), k(0.012) * lerp(1, 0.3, j / 3)]); });
    out.push(at(m, { name: 'Wide sleeve', shape: 'group', blend: k(0.004), relief: [...(folds ? [{ kind: 'folds', paths: paths.map((p) => p.map(([x, y, z, r]) => [x, y, z, r])), ease: k(0.006), r: k(0.012), depth: Math.min(k(0.006), t * 1.2) * folds }] : []), ...cloth()], shapes: [{ name: 'Wide sleeve', shape: 'group', shapes: [loftOf(0)] }, { name: 'Sleeve inside', shape: 'group', op: 'cut', blend: t * 0.3, shapes: [{ ...loftOf(th), sections: [{ at: [secs[0].x, secs[0].y, secs[0].z - k(0.05)], size: [1, 1, 1].map(() => secs[0].r - th * 0.6) }, ...loftOf(th).sections.slice(0, 4)] }] }] }));
  }
  if (has('puffed sleeves')) for (const a of sk.arms) { const m = flipped(a.upper, a.side), r = k(0.044) * D.limb ** 0.5 + t * 2, z = -k(0.024), n = 11; out.push(at(m, { name: 'Puffed sleeve', shape: 'group', blend: k(0.006), relief: folds ? [{ kind: 'folds', ease: k(0.005), r: k(0.011), depth: t * 1.3 * folds, paths: [...Array(n)].map((_, i) => { const w = (i / n) * 2 * Math.PI; return [0.95, 0.5, 0, -0.5, -0.95].map((u) => { const c = Math.sqrt(1 - u * u); return [...apply(m, Math.cos(w) * r * c, Math.sin(w) * r * c, z + u * r * 1.05), k(0.011)]; }); }) }] : [], shapes: [{ name: 'Puff', shape: 'ellipsoid', size: [r, r, r * 1.05], at: [k(0.004), 0, z] }, { name: 'Band', shape: 'torus', R: F.R(0.0262) + t * 1.6, r: t * 1.3, at: [0, 0, z - r * 0.98], blend: t * 0.5 }] })); }
  if (has('bracers')) for (const f of limb('fore')) {
    // Stiff leather, strapped on: two straps with a rivet each.
    const g = t * (cg + 0.3), m = flipped(f.m, f.side), lo = f.rows[0][0], L = f.rows[f.rows.length - 1][0] - lo;
    out.push({ name: 'Bracer', shape: 'group', relief: [{ kind: 'crisp', size: Math.max(0.7, k(0.01)) }, ...[0.14, 0.72].map((u) => ({ kind: 'band', m, z: lo + L * u, width: k(0.012) * bold, depth: t * 0.5, reach: k(0.06) * D.limb + 4 * t })), ...hide()], shapes: [loft(f, { grow: g, name: 'Bracer', from: 0.1, to: 0.76, round: t * 0.6, flare: 0 })] });
    for (const u of [0.3, 0.56]) { const row = rowsBetween(f.rows, u, u + 0.02)[0]; out.push(loft(f, { grow: g + t * 0.7, name: 'Bracer strap', from: u - 0.035, to: u + 0.035, round: t * 0.4 }), at(m, { name: 'Bracer buckle', shape: 'group', shapes: [{ name: 'Buckle', shape: 'box', size: [t * 1.8, k(0.017), k(0.02)], round: t * 0.4, at: [row[1] + g + t * 0.7, 0, row[0]] }] })); }
  }
  if (has('socks')) { const all = limb('shin').flatMap((f) => [loft(f, { grow: t * 0.9, name: 'Sock', from: 0, to: 0.84, blend: k(0.008) }), loft(f, { grow: t * 1.5, name: 'Sock top', from: 0.77, to: 0.85, round: t * 0.5, blend: t * 0.2 })]); out.push({ name: 'Socks', shape: 'group', shapes: [...sk.legs.map((g) => at(flipped(g.foot, g.side), { name: 'Sock foot', shape: 'group', shapes: footShapes(D.foot, D.ankle, { bare: false, t: t * 0.8, thin: D.thin, ankle: F.R(0.0172) }) })), ...all] }); }
  if (has('leg wraps')) for (const f of limb('shin')) {
    // A strip of cloth wound up the leg from the ankle.
    const m = flipped(f.m, f.side), lo = f.rows[0][0], L = f.rows[f.rows.length - 1][0] - lo, g = t * (over('trousers') ? 2.6 : 1.7), from = over('boots') ? 0.44 : 0.06, turns = 5, n = 14 * turns;
    const path = [...Array(n + 1)].map((_, i) => { const u = i / n, w = u * turns * 2 * Math.PI, v = lerp(from, 0.84, u), q = rowsBetween(f.rows, v, v + 0.02)[0]; return [...apply(m, Math.cos(w) * (q[1] + g), Math.sin(w) * ((Math.sin(w) < 0 ? q[2] : q[3]) + g), lo + L * v), k(0.0085)]; });
    out.push({ name: 'Leg wrap', shape: 'group', relief: [{ kind: 'folds', paths: [path], ease: k(0.003), r: k(0.0085), depth: t * 1.1 }], shapes: [loft(f, { grow: g, name: 'Leg wrap', from, to: 0.86, round: t * 0.5 })] });
  }
  if (has('sandals')) for (const g of sk.legs) {
    // A sole, and straps over the toes and the instep and round the ankle.
    const m = flipped(g.foot, g.side), L = D.foot, a = D.ankle, shoe = (grow) => footShapes(L, a, { bare: false, t: grow, thin: D.thin, ankle: F.R(0.0172) }), S = Math.max(0.7, k(0.011)), w = Math.max(0.9, L * 0.09), slab = (at0, turn) => ({ name: 'Strap', shape: 'box', size: [L * 2, w, L * 2], at: at0, turn });
    out.push(at(m, { name: 'Sandal sole', shape: 'group', shapes: [{ name: 'Sole', shape: 'group', shapes: shoe(t * 1.8) }, { name: 'Sole top', shape: 'box', size: [L * 3, L * 3, L], at: [0, 0, -a + S * 0.7 + L / 2], op: 'cut' }] }), at(m, { name: 'Sandal straps', shape: 'group', shapes: [{ name: 'Straps', shape: 'group', shapes: shoe(t * 1.35) }, { name: 'Where', shape: 'group', op: 'intersect', blend: t * 0.3, shapes: [slab([0, -L * 0.5, 0], [-12, 0, 8]), slab([0, -L * 0.22, 0], [-38, 0, 0]), { name: 'Ankle strap', shape: 'box', size: [L * 2, L * 2, w], at: [0, 0, a * 0.12], turn: [-8, 0, 0] }] }] }));
  }
  // The outside of the body with some of what's worn on it.
  const skins = new Map(), dressedIn = (kinds) => { if (!skins.has(kinds)) { const list = worn.filter((x) => kinds.includes(x)); skins.set(kinds, skinOf([...bodyShapes({ ...set, hands: false, feet: false }).shapes, ...(list.length ? clothesShapes(set, list, null, null, { folds: 0, texture: 0 }) : [])], k(0.012))); } return skins.get(kinds); };
  if (has('belt', 'pouch')) {
    const g = t * (armoured ? 4.6 : gown || over('skirt', 'vest') ? 2.75 : 2.3); // (round the hips a layer lands about twice as far out as it says)
    out.push(layer(sk, 'Belt', core(sk, F, set, { arm: 1, fore: 1, thigh: 1, shin: 1 }), g, { neck: 0, above: D.waist * 0.4, below: D.waist * 0.7, edge: t * 1.6, relief: [...hide(), ...[0.42, 0.68].map((q) => ({ kind: 'band', m: sk.pelvis, z: D.waist * q, width: k(0.007), depth: t * 0.4 }))] }), at(sk.pelvis, { name: 'Buckle', shape: 'group', shapes: [{ name: 'Buckle', shape: 'box', size: [k(0.04), g * 2, k(0.034)], round: t * 0.5, at: [0, -F.F(0.05) - F.belly * 0.95 - g * 0.95, D.waist * 0.56] }, { name: 'Buckle window', shape: 'box', size: [k(0.021), g * 4, k(0.016)], at: [0, -F.F(0.05) - F.belly - g * 1.9 - k(0.003), D.waist * 0.56], op: 'cut' }] }));
    if (has('pouch')) {
      // On its left hip, against whatever hangs there.
      const z = D.waist * 0.3, from = apply(sk.pelvis, F.hips * 3.4, -k(0.03), z), to = apply(sk.pelvis, 0, -k(0.03), z), hit = dressedIn(ALL).reach(from, to.map((v, i) => v - from[i]), 0, F.hips * 3.4), out1 = hit ? Math.hypot(...hit.map((v, i) => v - to[i])) : F.hips, x = Math.max(out1, F.hips * 0.98 + g) + k(0.012);
      out.push(at(sk.pelvis, { name: 'Pouch', shape: 'group', shapes: [{ name: 'Bag', shape: 'box', size: [k(0.036), k(0.056), k(0.056)], round: k(0.012), at: [x, -k(0.03), D.waist * 0.26] }, { name: 'Flap', shape: 'box', size: [k(0.043), k(0.062), k(0.026)], round: k(0.009), at: [x, -k(0.03), D.waist * 0.42] }] }));
    }
  }
  // What goes round the neck settles on what's worn there: rolls of cloth, each a cord let go round the neck.
  const beneathIt = () => dressedIn(UPPER);
  const round = (r, length) => beneathIt().hang([...Array(40)].map((_, i) => { const a = (Math.PI * 2 * i) / 40; return apply(sk.base, Math.cos(a) * D.hh * 0.42, Math.sin(a) * D.hh * 0.42, D.hh * (0.2 + 0.12 * Math.sin(a))); }), r * 0.72, { length: Math.PI * 2 * D.hh * length, steps: 80 });
  const roll = (name, P, r, more = {}) => ({ name, shape: 'strands', ease: r * 0.3, paths: [[...P, P[0], P[1]].map((p) => [...p, r])], ...more });
  if (has('neck guard')) {
    // Rigid: a cone standing on the shoulders, as wide as what's worn there, its rim round the neck.
    const P = round(t * 1.5, 0.4), n = P.length, c = P.reduce((q, p) => q.map((v, i) => v + p[i] / n), [0, 0, 0]), R = P.reduce((q, p) => q + Math.hypot(p[0] - c[0], p[1] - c[1]) / n, 0), h = D.hh * 0.3, top = Math.max(R * 0.78, D.hh * 0.27 + t);
    const ys = P.map((p) => p[1]), tilt = Math.atan2(P[ys.indexOf(Math.max(...ys))][2] - P[ys.indexOf(Math.min(...ys))][2], Math.max(...ys) - Math.min(...ys)) * (180 / Math.PI);
    out.push({ name: 'Neck guard', shape: 'group', at: c, turn: [clamp(tilt * 0.6, 0, 22), 0, 0], shapes: [{ name: 'Guard', shape: 'cone', r1: R * 1.12 + t, r2: top, h, round: t * 0.6, at: [0, 0, h * 0.22] }, { name: 'Rim', shape: 'torus', R: top, r: t * 0.95, at: [0, 0, h * 0.72], blend: t * 0.4 }] });
  }
  // One end of it hangs down in front, flat on what's worn.
  const end = (P, r) => { const f = P.reduce((q, p) => (p[1] < q[1] ? p : q)), x = f[0] + D.hh * 0.13, points = [f]; for (let i = 1; i <= 7; i++) { const p = beneathIt().reach([x + D.hh * 0.012 * i, f[1] - D.hh * 2, f[2] - D.hh * 0.1 * i], [0, 1, 0], r * 0.3, D.hh * 4); if (p) points.push(p); } return points.length > 3 ? [-1, 0, 1].map((q) => ({ name: 'End', shape: 'strands', ease: r * 0.3, blend: r * 0.45, paths: [points.map((p, i) => [p[0] + (i ? q * r * 0.8 : 0), p[1], p[2], r * (i ? 0.62 : 0.9)])] })) : []; };
  if (has('scarf')) { const r = D.hh * 0.078, P = round(r, 0.38), c = P.reduce((q, p) => q.map((v, i) => v + p[i] / P.length), [0, 0, 0]); out.push({ name: 'Scarf', shape: 'group', shapes: [roll('Wrap', P, r), roll('Wrap', P.map((p, i) => [lerp(p[0], c[0], 0.1), lerp(p[1], c[1], 0.1), p[2] + r * (1.25 + 0.3 * Math.sin(i * 0.157 + 0.8))]), r * 0.95, { blend: r * 0.2 }), ...end(P, r)] }); }
  if (has('hood')) {
    const r = D.hh * 0.085, P = round(r, 0.45), b = P.reduce((q, p) => (p[1] > q[1] ? p : q)), s = [D.hh * 0.31, D.hh * 0.17, D.hh * 0.29];
    const low = [b[0], b[1], b[2] - D.hh * 0.16], p = beneathIt().reach([low[0], low[1] + D.hh * 2, low[2]], [0, -1, 0], s[1] * 0.4, D.hh * 3) || low;
    out.push({ name: 'Hood, down', shape: 'group', blend: k(0.01), shapes: [roll('Collar', P, r), { name: 'Fall', shape: 'ellipsoid', size: s, at: p, turn: [-14, 0, 0], blend: D.hh * 0.1 }] });
  }
  if (has('shoulder pads')) for (const a of sk.arms) {
    // A cap over the shoulder and two bands under it down the arm, each tucked beneath the one above.
    const M = flipped(a.upper, a.side), q = [F.R(0.0305), F.R(0.0315), F.R(0.0315)], g = t * (armoured ? 3.2 : 2.6), z = (i) => -k(0.012) - k(0.021) * i;
    for (const i of [2, 1]) out.push(hoop('Shoulder band', M, z(i) + k(0.012), z(i) - k(0.02), wider(q, g + k(0.001)), wider(q, g + t * 0.8 + k(0.002) * (2 - i))));
    const r = wider(q, g + k(0.0065));
    out.push(at(M, { name: `${side(a.side)} shoulder cap`, shape: 'group', relief: crisp, shapes: [{ name: 'Cap', shape: 'ellipsoid', size: [r[0] * 1.06, r[1] * 1.1, k(0.05) + g], at: [k(0.001), 0, -k(0.012)] }, { name: 'Lower edge', shape: 'box', size: [D.H, D.H, D.H], at: [0, 0, -k(0.02) - D.H / 2], op: 'cut', blend: rim * 0.6 }] }), hoop('Shoulder rim', M, -k(0.0125), -k(0.0205), [r[0] * 1.06, r[1] * 1.1, r[2] * 1.1], [r[0] * 1.06, r[1] * 1.1, r[2] * 1.1]));
  }
  if (has('mantle', 'fur collar')) {
    // Over both shoulders: the chest's top and the arms' own caps, grown.
    const fur = has('fur collar'), g = t * (armoured ? 4.7 : coated ? 4.4 : gown ? 3.1 : 2.6) + (fur ? k(0.012) : 0), low = D.chest * (fur ? 0.74 : 0.52), rnd = (() => { let q = 9001 * seed + 77; return () => { q = (q * 16807) % 2147483647; return (q & 0xfffffff) / 0x10000000; }; })(), paths = [];
    const n = 16; for (let i = 0; i < n; i++) { const w = ((i + 0.6 * rnd()) / n) * 2 * Math.PI, u0 = 0.15, u1 = 1.02, lean = (rnd() - 0.5) * 0.1; paths.push([0, 0.35, 0.7, 1].map((q) => { const u = lerp(u0, u1, q), a = w + lean * q, x = lerp(D.hh * 0.3, D.shoulder + k(0.03), Math.min(1, u * 1.25)), y = lerp(D.hh * 0.3, F.F(0.075), u); return [...apply(sk.chest, Math.cos(a) * x, Math.sin(a) * y, lerp(D.chest * 1.04, low, u ** 1.7)), k(0.022) * lerp(0.4, 1, q)]; })); }
    out.push({ name: fur ? 'Fur collar' : 'Mantle', shape: 'group', shapes: [{ name: 'Over the shoulders', shape: 'group', grow: g, relief: fur ? [{ kind: 'fur', m: sk.chest, z: D.chest * 1.04, around: 38, size: k(0.036), depth: k(0.013), seed }] : folds ? [{ kind: 'folds', paths, ease: k(0.006), r: k(0.022), depth: t * 1.2 }, collar(1.1)] : [], shapes: core(sk, F, set, { arm: fur ? 0.8 : 0.55, fore: 1, thigh: 1, shin: 1 }) },
      { name: 'Neckline', shape: 'group', op: 'cut', blend: t, m: sk.base, shapes: [{ name: 'Neck', shape: 'capsule', from: [0, -D.hh * 0.05, D.hh * 0.02], to: [0, -D.hh * 0.1, D.hh], r: D.hh * 0.3, r2: D.hh * 0.45 }] },
      { name: 'Edge', shape: 'group', op: 'cut', blend: t, m: sk.chest, shapes: [{ name: 'Edge', shape: 'box', size: [D.H * 4, D.H * 4, D.H * 4], at: [0, 0, low - D.H * 2] }] }] });
  }
  if (has('cloak', 'cape')) {
    // A yoke over the shoulders and the upper back, made on the body so it goes where they go; from it the cloth hangs
    // down the back and, below whatever sticks out furthest behind, falls straight.
    const g = t * (armoured ? 5.2 : coated ? 4.7 : gown ? 3.3 : 2.8), w = D.shoulder + k(0.045) * D.limb + 3 * t, th = Math.max(t * 1.6, D.H < 70 ? 0.8 : 1.1), S0 = apply(sk.chest, 0, 0, D.chest * 1.02), zl = has('cloak') ? k(0.09) : Math.max(k(0.12), sk.pelvis[11] - D.thigh * 0.55), rows = [], behind = [], hip = apply(sk.pelvis, 0, 0, 0), wide = gown || over('skirt') ? k(0.016) : 0;
    for (const l of sk.legs) for (const [p, q, rp, rq] of [[l.hip, l.knee, 0.062, 0.04], [l.knee, l.ankle, 0.046, 0.034], [l.ankle, apply(l.foot, 0, D.foot * 0.25, -D.ankle * 0.6), 0.034, 0.03]]) for (let i = 0; i <= 8; i++) behind.push([...p.map((c, j) => lerp(c, q[j], i / 8)), k(lerp(rp, rq, i / 8)) * D.limb + 2.5 * t + wide]);
    for (let i = 0; i <= 6; i++) behind.push([...apply(sk.chest, 0, 0, (D.chest * 0.86 * i) / 6), F.F(0.066) + g], [...apply(sk.pelvis, 0, 0, (D.waist * i) / 6), F.F(0.07) + g + wide]);
    // What's worn under it, as it hangs: its back, and its sides half as far.
    const under = Object.keys(SKIRTS).find((n) => over(n)), below = under ? skirtRows(...SKIRTS[under]).rows : [];
    const skirtAt = (z) => { const i = below.findIndex((q) => q[0] <= z); if (i < 0) return below.length && z < below[0][0] ? below[below.length - 1] : null; if (!i) return null; const p = below[i - 1], q = below[i], u = (p[0] - z) / (p[0] - q[0]); return p.map((v, c) => lerp(v, q[c], u)); };
    const top = S0[2] - k(0.03);
    for (let i = 0; i <= 7; i++) {
      const u = i / 7, z = lerp(top, zl, u), v = clamp((S0[2] - z) / Math.max(1, S0[2] - hip[2]), 0, 1), c = [lerp(S0[0], hip[0], v), lerp(S0[1], hip[1], v)];
      let a = u < 0.07 ? w * 0.8 : w * lerp(0.98, 1.22, u ** 1.2), b = F.F(0.07) + k(0.045) * u + g;
      for (const [x, y, zz, r] of behind) if (zz > z - (i ? k(0.07) : 0)) { b = Math.max(b, (y + r + th * 0.5 - c[1]) * 1.1); if (i) a = Math.max(a, Math.abs(x - c[0]) + r * 0.6); }
      for (const zz of [z, z + k(0.035), z + k(0.07)]) { const q = skirtAt(zz); if (q && i) { a = Math.max(a, q[1] + Math.abs(q[4] - c[0]) + 2 * t); b = Math.max(b, (q[5] + q[3] - c[1]) * 1.04 + k(0.016) + th); } }
      if (i > 1) { a = Math.max(a, rows[i - 1][1] * 0.97); b = Math.max(b, rows[i - 1][3] + rows[i - 1][5] - c[1]); }
      rows.push([z, a, F.F(0.07), b, c[0], c[1]]);
    }
    const last = rows[7], sections = [...rows, [zl - 60, ...last.slice(1)]].map(([z, a, f, b, x, y]) => ({ at: [x, y, z], size: [a, f, b] })), hung = { name: 'Hanging', shape: 'loft', round: t, sections };
    const n = 12, W = (Math.PI * last[1]) / n * 0.75, paths = [...Array(n)].map((_, i) => { const v = Math.PI * (-0.02 + (1.04 * i) / (n - 1)) + 0.07 * Math.sin(i * 5.3 + seed), lean = 0.06 * Math.sin(i * 3.1 + seed); return rows.slice(i % 3 === 1 ? 2 : 0).map((q, j, all) => { const u = j / (all.length - 1), h = v + lean * u; return [q[4] + Math.cos(h) * q[1], q[5] + Math.sin(h) * q[3], q[0], W * lerp(0.3, 1, u ** 0.7) * (0.8 + 0.2 * Math.sin(i * 2.3))]; }); });
    const drape = folds ? [{ kind: 'folds', paths, ease: W * 0.45, r: W, depth: Math.min(W * 0.62, k(0.026)) * folds }] : [];
    // Open in front: ahead of the shoulders at the top, of the hips further down, however far the body leans.
    const ys = S0[1] - k(0.012), yh = hip[1] - k(0.012), far = D.H * 4, low = D.chest * 0.5;
    const front = { name: 'Front opening', shape: 'group', op: 'cut', blend: t, m: [0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0], shapes: [{ name: 'Front opening', shape: 'extrude', h: far, outline: [[-far, far], [ys, far], [ys, S0[2]], [yh, hip[2]], [yh, -far], [-far, -far]] }] };
    out.push({ name: 'Cloak', shape: 'group', blend: k(0.012), shapes: [{ name: 'Outside', shape: 'group', relief: [...drape, { kind: 'crisp', size: th * 0.8 }, { kind: 'band', m: move([0, 0, 0]), z: zl + one.width * 0.55, ...one }, ...cloth()], shapes: [hung] }, { name: 'Inside', shape: 'group', op: 'cut', grow: -th, shapes: [{ ...hung, sections: [{ ...sections[0], at: [sections[0].at[0], sections[0].at[1], top + 60] }, ...sections] }] }, { name: 'Hem', shape: 'box', size: [far, far, far + 120], at: [0, 0, zl - far / 2 - 60], op: 'cut', blend: t * 0.5 }, front] });
    out.push({ name: 'Yoke', shape: 'group', blend: k(0.02), shapes: [{ name: 'Yoke', shape: 'group', grow: g, shapes: core(sk, F, set, { arm: 0.3, fore: 1, thigh: 1, shin: 1 }) },
      { name: 'Neckline', shape: 'group', op: 'cut', blend: t, m: sk.base, shapes: [{ name: 'Neck', shape: 'capsule', from: [0, -D.hh * 0.05, D.hh * 0.02], to: [0, -D.hh * 0.1, D.hh], r: D.hh * 0.29, r2: D.hh * 0.45 }] },
      { name: 'Lower edge', shape: 'group', op: 'cut', blend: t, m: sk.chest, shapes: [{ name: 'Lower edge', shape: 'box', size: [far, far, far], at: [0, 0, low - far / 2] }, { name: 'Front edge', shape: 'box', size: [far, far, far], at: [0, -k(0.012) - far / 2, 0] }] }] });
    out.push(at(sk.chest, { name: 'Cloak collar', shape: 'group', blend: k(0.006), shapes: [{ name: 'Collar', shape: 'torus', R: D.hh * 0.3 + t, r: Math.max(0.5, D.hh * 0.06), at: [0, 0, D.chest * 1.04], turn: [14, 0, 0] }, { name: 'Clasp', shape: 'sphere', r: Math.max(0.5, D.hh * 0.075), at: [0, -D.hh * 0.3 - t, D.chest * 1.04 - D.hh * 0.09] }] }));
  }
  return out;
}
