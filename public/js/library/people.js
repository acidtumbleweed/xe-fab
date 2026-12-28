// People: bodies in any pose, clothes that follow them, heads whose features are chosen, sized and mixed, hair and
// hands. All original forms, smooth and plain (no anatomical detail); children and teenagers always come dressed.

import { FOLK, AGES, ARMS, BUILDS, CLOTHES, FIGURES, HANDS, POSES, STYLES, bodyShapes, clothesShapes, footShapes, handShapes } from './body.js';
import { HEADWEAR, coverOf, headwearShapes } from './headwear.js';
import { EARRINGS, JEWELLERY, PENDANTS, earringShapes, jewelleryShapes } from './jewellery.js';
import { BEARDS, HAIR, beardShapes, hairShapes } from './hair.js';
import { CHEEKS, EARS, EYES, FACES, JAWS, MOODS, MOUTHS, NOSES, ORIGINS, TUNES, faceAt, headOf } from './face.js';

const pick = (o) => o; // (a choice's names are its keys)
const HAND_ABOUT = 'grip holds something round: put it on the "left hand"/"right hand" anchor';

// Eyebrows: hairs lying along the brow, thicker in the middle. [thickness, height over the eye, arch, angle (inner end down)]
export const BROWS = { none: { t: 0, h: 1, a: 0, n: 0 }, natural: { t: 1, h: 1, a: 1, n: 0 }, thin: { t: 0.6, h: 1.03, a: 1.2, n: 0 }, thick: { t: 1.5, h: 1, a: 0.8, n: 0.15 }, bushy: { t: 2.1, h: 1, a: 0.7, n: 0.2 }, arched: { t: 0.9, h: 1.05, a: 2, n: 0 }, straight: { t: 1.1, h: 0.98, a: 0.2, n: 0 } };
export function headSet(p, size) { // a head's own settings, with what its size decides
  const bold = p.bold ?? (size < 9 ? 1 : size < 14 ? 0.75 : size < 22 ? 0.4 : size < 32 ? 0.15 : 0);
  return { years: p.years, figure: p.figure, origin: p.origin, weight: p.weight, face: p.face, eyes: p.eyes, nose: p.nose, mouth: p.mouth, ears: p.ears, jaw: p.jaw, cheeks: p.cheeks, expression: p.expression, tune: p.tune, bold, irises: p.irises && size >= 6 };
}
const wornOn = (ctx) => (ctx.of?.along || []).filter((q) => q.asset === 'people/clothes').flatMap((q) => q.set.wear || []);
const hatOn = (ctx, set) => { const hat = ctx.of?.along?.map((q) => q.asset === 'people/headwear' && coverOf(set, q.set.style, q.set.room)).filter(Boolean); return hat?.length ? hat[0] : null; };
const headBelow = (ctx) => { if (ctx.of?.asset !== 'people/head') return null; const size = ctx.of.set.size ?? ctx.of.size ?? 30; return { size, set: headSet(ctx.of.set, size) }; };
function browShapes(set, brow, s) {
  if (!brow.t) return [];
  const { eyes } = headOf(set), out = [], x = set.expression, th = 0.0105 * brow.t * (1 + 0.5 * set.bold);
  for (const [i, { c, r }] of eyes.entries()) {
    const side = i ? -1 : 1, name = i ? 'right' : 'left', X = Math.abs(c[0]), up = 0.03 * (x[`x-eyebrows-${name}-up`] || 0), inner = 0.035 * (x[`x-eyebrows-${name}-inner-up`] || 0) - 0.03 * (x[`x-eyebrows-${name}-down`] || 0), pts = [], N = 9;
    for (let k = 0; k <= N; k++) {
      const u = k / N, px = X * (0.4 + 1.2 * u), pz = c[2] + r * (1.12 * brow.h) + r * 0.36 * brow.a * Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.06)) - r * 0.35 * u * u - r * brow.n * (1 - u) + up + inner * (1 - u) ** 1.5, y = faceAt(set, side * px, pz);
      if (y !== null) pts.push([side * px, y + th * 0.15, pz, th * (0.55 + 0.75 * Math.sin(Math.PI * Math.min(1, 0.25 + u * 0.55))) * (u > 0.75 ? 1 - (u - 0.75) * 2.6 : 1)]);
    }
    const V = ([a, b, d]) => [a * s, b * s, d * s];
    for (let k = 1; k < pts.length; k++) out.push({ name: `${i ? 'Right' : 'Left'} eyebrow`, shape: 'capsule', from: V(pts[k - 1]), to: V(pts[k]), r: Math.max(0.05, pts[k - 1][3] * s), r2: Math.max(0.05, pts[k][3] * s), blend: k === 1 ? 0.004 * s : 0.002 * s });
  }
  return out;
}

const bodySettings = {
  height: { about: 'from the soles to the crown of the head, standing', number: [15, 400], default: 100, unit: 'mm' },
  figure: { about: '', choice: FIGURES, default: 'neutral', mix: true },
  build: { about: '', choice: BUILDS, default: 'average', mix: true },
  folk: { about: 'whose body: its proportions (height stays what you give). The head has its own ears, nose and jaw to go with it', choice: FOLK, default: 'human', mix: true },
  age: { about: 'proportions (child: about seven; a mix of the two isn\'t there: for nine to eleven use child with heads 6.2)', choice: pick(AGES), default: 'adult' },
  style: { about: 'heroic: bigger head and hands, thicker limbs, for tabletop miniatures; cute: a big head on a small body', choice: pick(STYLES), default: 'realistic' },
  pose: { about: 'stand: straight, arms down; relaxed: weight on one leg, its right hand on its hip; heroic: feet apart, fists on hips; walk: its left foot ahead; guard, duel: side on, ready; cast: both arms out ahead; think: one hand at the chin; play: a lute across the belly (put props/lute on its left hand); sit: on something 0.3 of its height high, which you add; A, T: for dolls', choice: pick(POSES), default: 'stand' },
  left_arm: { about: 'instead of the pose\'s. hold up: the forearm level ahead, what it grips stands upright (a staff, torch, banner); offer: at the waist with the palm up (a tray, a ball, an open book, on an open or flat hand); bent: the same at the waist, the wrist straight (a mug, book, bottle); low: ahead of the hip, half down (a lantern, a bucket); forward: straight out ahead; side: straight out sideways; raised: straight up; reach: up and ahead; guard: a hand before the chest; ready: the forearm up ahead; swing back: up behind the shoulder; behind: a hand at the back; crossed: across the chest; lap: for sitting; pump: running', choice: pick(ARMS), default: null }, right_arm: { about: '', choice: pick(ARMS), default: null },
  left_hand: { about: HAND_ABOUT, choice: pick(HANDS), default: null }, right_hand: { about: '', choice: pick(HANDS), default: null },
  grip_holds: { about: 'how thick the thing is that goes in a "grip" hand, when it is printed apart or comes from elsewhere (0.3 mm is added to fit); left out for something made here in one piece', number: [0.5, 60], default: null, unit: 'mm' }, grip_ajar: { about: 'the grip hand open at the side, to lay something in that can\'t be slid through, with a drop of glue', flag: true, default: false },
  lean: { about: 'the back bent ahead (- back)', number: [-30, 60], default: 0, unit: 'degrees' }, sway: { about: 'to its left', number: [-30, 30], default: 0, unit: 'degrees' }, twist: { about: 'the chest turned to its left', number: [-50, 50], default: 0, unit: 'degrees' },
  look: { about: 'the head turned to its left', number: [-80, 80], default: 0, unit: 'degrees' }, nod: { about: 'the head down (- up)', number: [-45, 45], default: 0, unit: 'degrees' }, tilt: { about: 'the head toward its left shoulder', number: [-35, 35], default: 0, unit: 'degrees' },
  heads: { about: 'how many heads tall; fewer = a bigger head', number: [2.4, 9], default: null },
  bust: { about: 'feminine adults', number: [0, 1.4], default: 0.7 },
  dressed: { about: 'a fitted top and shorts, under any clothes; children and teenagers always have them', flag: true, default: true },
  hands: { about: 'false to put on others', flag: true, default: true }, feet: { about: '', flag: true, default: true },
};

export const people = {
  id: 'people', one: true, name: 'People', about: 'Characters for figures, miniatures and dolls. A person = people/body, people/head with "on": "<body>/neck", hair with "of" the head, clothes with "of" the body, all in one part (one colour) or one part per colour.',
  assets: [
    {
      id: 'body', name: 'Body', group: 'Bodies', joins: true, about: 'a whole body without its head, standing on z = 0 facing -y (its left is +x), posed so its feet stand on the ground.',
      anchors: ['neck (the head goes here)', 'left hand', 'right hand (what a hand holds: +z = out past the thumb, -y = away from the palm; on an "open" or "flat" hand: on its palm, +z out of it)', 'left wrist', 'right wrist', 'left shoulder', 'right shoulder', 'waist', 'hips (these three at the middle of the body: go out by the size below to reach its surface)', 'chest', 'back (on the skin: put a brooch 2 % of the height further out to be over a shirt, 4 % over a robe or armour)', 'left foot', 'right foot', 'ground'],
      settings: bodySettings, make: (p) => bodyShapes(p),
    },
    {
      id: 'head', name: 'Head', group: 'Heads', joins: true, about: 'a realistic head and neck, its chin at 0 and its crown up +z, facing -y. On a body\'s neck anchor it takes the right size. Mix features ("almond 0.6 + hooded 0.4") and fine-tune to make someone of their own; never a real person\'s likeness.',
      anchors: ['crown', 'forehead', 'left ear', 'right ear', 'left eye', 'right eye', 'nose', 'mouth', 'chin'],
      settings: {
        size: { about: 'chin to crown; from the body it is on', number: [3, 250], default: null, unit: 'mm' }, years: { about: 'its age', number: [5, 95], default: 30 }, figure: { about: '', choice: FIGURES, default: 'neutral', mix: true },
        origin: { about: '', choice: ORIGINS, default: 'african + asian + european', mix: true }, weight: { about: 'thin to heavy', number: [-1, 1], default: 0 },
        face: { about: 'its outline', choice: FACES, default: 'oval', mix: true }, eyes: { about: '', choice: EYES, default: 'natural', mix: true }, nose: { about: '', choice: NOSES, default: 'natural', mix: true }, mouth: { about: '', choice: MOUTHS, default: 'natural', mix: true },
        ears: { about: '', choice: EARS, default: 'human', mix: true }, jaw: { about: '', choice: JAWS, default: 'natural', mix: true }, cheeks: { about: '', choice: CHEEKS, default: 'natural', mix: true }, eyebrows: { about: '', choice: BROWS, default: 'natural', mix: true }, expression: { about: '', choice: MOODS, default: 'neutral', mix: true },
        tune: { about: 'finer than the choices', amounts: TUNES, default: null }, bold: { about: 'features cut deeper, to read when small; set by the size', number: [0, 1.5], default: null }, irises: { about: 'irises and pupils carved', flag: true, default: true },
      },
      make: (p, ctx) => {
        const s = p.size ?? ctx.size ?? 30, set = headSet(p, s), { eyes } = headOf(set), at = (x, z) => { const y = faceAt(set, x, z); return { at: [x * s, (y ?? 0) * s, z * s], size: s }; }, eye = (e) => ({ at: [e.c[0] * s, (e.c[1] - e.r) * s, e.c[2] * s], size: e.r * 2 * s }), z = eyes[0].c[2];
        return { shapes: [{ name: 'Head', shape: 'face', size: s, set, ...(ctx.down ? { down: ctx.down, blend: s * 0.05 } : {}) }, ...browShapes(set, p.eyebrows, s)], anchors: { crown: { at: [0, 0, s], size: s }, forehead: at(0, z + 0.22), 'left ear': { at: [0.38 * s, -0.02 * s, z * s], size: s }, 'right ear': { at: [-0.38 * s, -0.02 * s, z * s], size: s }, 'left eye': eye(eyes[0]), 'right eye': eye(eyes[1]), nose: at(0, z - 0.17), mouth: at(0, z - 0.3), chin: at(0, 0.05) } };
      },
    },
    {
      id: 'hair', name: 'Hair', group: 'Hair', of: 'head', about: 'hair grown on a head, in sculpted locks. A part of its own for another colour, or in the head\'s part.',
      settings: { style: { about: '', choice: HAIR, default: 'short', mix: true }, length: { about: 'times the style\'s', number: [0.3, 2.5], default: 1 }, volume: { about: 'times the style\'s', number: [0, 3], default: 1 }, parting: { about: 'to its left (- right)', number: [-1, 1], default: 0.3 }, seed: { about: 'other locks of the same style', number: [1, 99], default: 1 } },
      make: (p, ctx) => { const h = headBelow(ctx); return h ? { shapes: hairShapes(h.set, { ...p.style, length: p.style.length * p.length, tail: p.style.tail * p.length, braid: p.style.braid * p.length, volume: p.style.volume * p.volume }, h.size, { seed: p.seed, parting: p.parting, cover: hatOn(ctx, h.set) }) } : { shapes: [], notes: ['hair goes "of" a people/head.'] }; },
    },
    {
      id: 'beard', name: 'Beard', group: 'Hair', of: 'head', about: 'a beard or moustache grown on a head.',
      settings: { style: { about: '', choice: BEARDS, default: 'full', mix: true }, length: { about: 'times the style\'s', number: [0.3, 2.5], default: 1 }, seed: { about: '', number: [1, 99], default: 1 } },
      make: (p, ctx) => { const h = headBelow(ctx); return h ? { shapes: beardShapes(h.set, { ...p.style, chin: p.style.chin * p.length, cheek: p.style.cheek * p.length, lip: p.style.lip * Math.sqrt(p.length) }, h.size, { seed: p.seed }) } : { shapes: [], notes: ['a beard goes "of" a people/head.'] }; },
    },
    {
      id: 'headwear', name: 'Hats and helmets', group: 'Clothes', of: 'head', about: 'worn on a head and fitted to it: hats, hoods, helmets, crowns, glasses. A part of its own for another colour. The hair "of" the same head is pressed flat under it.',
      settings: { style: { about: 'hood: up, over the head (the clothes\' hood is down)', choice: HEADWEAR, default: 'wide hat' }, room: { about: 'for the hair under it, in shares of the head', number: [0, 0.25], default: 0.07 }, folds: { about: 'how deep the cloth folds', number: [0, 2], default: 1 }, seed: { about: 'other folds', number: [1, 99], default: 1 } },
      make: (p, ctx) => { const h = headBelow(ctx); return h ? { shapes: headwearShapes(h.set, p.style, h.size, { room: p.room, seed: p.seed, folds: p.folds }) } : { shapes: [], notes: ['headwear goes "of" a people/head.'] }; },
    },
    {
      id: 'clothes', name: 'Clothes', group: 'Clothes', joins: true, of: 'body', about: 'clothes made on a body in its pose: a layer a little outside its skin. They lie over each other in the right order by themselves, also when they are in several parts for their colours: shirt, trousers, tunic or robe, vest, armour, belt and boots, apron or tabard, cloak. t-shirt: short sleeves; tunic: to mid thigh; dress: to the knee, short sleeves; robe: to the ground; cloak: long, open in front; cape: to the thigh; mantle: over the shoulders only; hood: lying on the back (up: headwear); sash: round the waist; apron: with a bib; tabard: a panel before and behind; strap: across the chest from one shoulder; pouch: comes with a belt. jacket and long coat (to the knee): worn open over a shirt, tunic or vest; dungarees: trousers with a bib and straps; braces: two straps over the shoulders; bodice: laced in front, over a dress or shirt; waist apron: tied round the waist, no bib; wide sleeves: over the sleeves of a robe, dress or tunic, open and hanging from the elbow; puffed sleeves: at the shoulders; bracers: leather round the forearms; socks: to the knee; leg wraps: cloth wound up the shins; sandals: on bare feet.',
      settings: { wear: { about: 'any that go together', list: CLOTHES, default: ['tunic', 'belt', 'boots'] }, thick: { about: 'how far they stand off the skin; set by the height', number: [0.2, 6], default: null, unit: 'mm' }, folds: { about: 'how deep the cloth folds: 0 smooth, 1 natural', number: [0, 2], default: 1 }, fabric: { about: 'woven: threads you can see, for figures of 100 mm and up (slower to make)', choice: ['plain', 'woven'], default: 'plain' }, texture: { about: 'leather grain and threads: 0 none', number: [0, 2], default: 1 }, seed: { about: 'other folds of the same clothes', number: [1, 99], default: 1 } },
      make: (p, ctx) => ({ shapes: ctx.of?.asset === 'people/body' ? clothesShapes(ctx.of.set, p.wear, null, p.thick, { folds: p.folds, texture: p.texture, woven: p.fabric === 'woven', worn: [...p.wear, ...ctx.of.others.flatMap((q) => q.wear || [])], seed: Math.round(p.seed) }) : [], notes: ctx.of?.asset === 'people/body' ? [] : ['clothes go "of" a people/body.'] }),
    },
    {
      id: 'jewellery', name: 'Jewellery', group: 'Jewellery', joins: true, of: 'body', about: 'on a body, over whatever it wears; necklaces hang by their own weight, in any pose. amulet: a cord with a pendant on the chest; beads: round the neck, graded; long beads: to the waist; chain: heavy, over the shoulders, with a badge; torc: a stiff ring open in front; choker: close on the neck; brooch: on the left of the chest; armbands, bangles (three each), rings on both arms and hands; key ring: on the hip, from a belt. Give it its own part, in gold (#d8ab3c) or silver (#c3c9d1).',
      settings: { wear: { about: 'any that go together; no more than two round the neck', list: JEWELLERY, default: ['amulet'] }, pendant: { about: 'what hangs from an amulet or a chain', choice: pick(PENDANTS), default: 'gem' }, big: { about: 'the pendant, brooch and keys: 1 usual', number: [0.5, 2.5], default: 1 } },
      make: (p, ctx) => ({ shapes: ctx.of?.asset === 'people/body' ? jewelleryShapes(ctx.of.set, p.wear, wornOn(ctx), { kind: p.pendant, big: p.big }) : [], notes: ctx.of?.asset === 'people/body' ? [] : ['jewellery goes "of" a people/body.'] }),
    },
    {
      id: 'earrings', name: 'Earrings', group: 'Jewellery', joins: true, of: 'head', about: 'in the ears of a head; long hair hides them (tied back, up or short hair shows them).',
      settings: { style: { about: '', choice: pick(EARRINGS), default: 'hoops' }, pendant: { about: 'what hangs from drops', choice: pick(PENDANTS), default: 'drop' }, side: { about: '', choice: { both: 1, left: 1, right: 1 }, default: 'both' }, big: { about: '1 usual', number: [0.5, 2.5], default: 1 } },
      make: (p, ctx) => { const on = headBelow(ctx); return { shapes: on ? earringShapes(on.set, on.size, p.style, { side: p.side, kind: p.pendant, big: p.big }) : [], notes: on ? [] : ['earrings go "of" a people/head.'] }; },
    },
    {
      id: 'hand', name: 'Hand', group: 'Hands and feet', about: 'a left hand hanging from its wrist at 0, palm toward -x, thumb toward -y (mirror it for a right one).', anchors: ['grip', 'palm'],
      settings: { length: { about: 'wrist to fingertip', number: [3, 200], default: 40, unit: 'mm' }, pose: { about: '', choice: pick(HANDS), default: 'relaxed' }, grip_holds: { about: 'how thick the thing is that goes in a "grip" hand, when it is printed apart or comes from elsewhere (0.3 mm is added to fit); left out for something made here in one piece', number: [0.5, 60], default: null, unit: 'mm' }, grip_ajar: { about: 'the grip hand open at the side, to lay something in that can\'t be slid through, with a drop of glue', flag: true, default: false } },
      make: (p) => { const h = handShapes(p.length, p.pose, { holds: p.grip_holds, ajar: p.grip_ajar, thin: p.length < 14 ? 0.62 : 0.8 }); return { shapes: h.shapes, anchors: { grip: { ...h.grip, size: p.length }, palm: { ...h.palm, size: p.length } } }; },
    },
    {
      id: 'foot', name: 'Foot', group: 'Hands and feet', about: 'a left foot on z = 0, toes toward -y, under its ankle (mirror it for a right one).', anchors: ['ankle'],
      settings: { length: { about: '', number: [3, 200], default: 50, unit: 'mm' }, shoe: { about: 'a plain shoe instead of toes', flag: true, default: false } },
      make: (p) => { const a = p.length * 0.33; return { shapes: footShapes(p.length, a, { bare: !p.shoe, thin: 0.8, t: p.shoe ? p.length * 0.03 : 0 }).map((n) => ({ ...n, ...(n.at || n.shape !== 'capsule' ? { at: [n.at[0], n.at[1], n.at[2] + a] } : { from: [n.from[0], n.from[1], n.from[2] + a], to: [n.to[0], n.to[1], n.to[2] + a] }) })), anchors: { ankle: { at: [0, 0, a], size: p.length } } }; },
    },
  ],
};
