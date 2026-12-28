// People: bodies in any pose, clothes that follow them, heads whose features are chosen, sized and mixed, hair and
// hands. All original forms, smooth and plain (no anatomical detail); children and teenagers always come dressed.

import { AGES, ARMS, BUILDS, CLOTHES, FIGURES, HANDS, POSES, STYLES, bodyShapes, clothesShapes, footShapes, handShapes } from './body.js';

const pick = (o) => o; // (a choice's names are its keys)
const HAND_ABOUT = 'grip holds something round: put it on the "left hand"/"right hand" anchor';

const bodySettings = {
  height: { about: 'from the soles to the crown of the head, standing', number: [15, 400], default: 100, unit: 'mm' },
  figure: { about: '', choice: FIGURES, default: 'neutral', mix: true },
  build: { about: '', choice: BUILDS, default: 'average', mix: true },
  age: { about: 'proportions (child: about seven)', choice: pick(AGES), default: 'adult' },
  style: { about: 'heroic: bigger head and hands, thicker limbs, for tabletop miniatures; cute: a big head on a small body', choice: pick(STYLES), default: 'realistic' },
  pose: { about: '', choice: pick(POSES), default: 'stand' },
  left_arm: { about: 'instead of the pose\'s', choice: pick(ARMS), default: null }, right_arm: { about: '', choice: pick(ARMS), default: null },
  left_hand: { about: HAND_ABOUT, choice: pick(HANDS), default: null }, right_hand: { about: '', choice: pick(HANDS), default: null },
  lean: { about: 'the back bent ahead (- back)', number: [-30, 60], default: 0, unit: 'degrees' }, sway: { about: 'to its left', number: [-30, 30], default: 0, unit: 'degrees' }, twist: { about: 'the chest turned to its left', number: [-50, 50], default: 0, unit: 'degrees' },
  look: { about: 'the head turned to its left', number: [-80, 80], default: 0, unit: 'degrees' }, nod: { about: 'the head down (- up)', number: [-45, 45], default: 0, unit: 'degrees' }, tilt: { about: 'the head toward its left shoulder', number: [-35, 35], default: 0, unit: 'degrees' },
  heads: { about: 'how many heads tall; fewer = a bigger head', number: [2.4, 9], default: null },
  bust: { about: 'feminine adults', number: [0, 1.4], default: 0.7 },
  hands: { about: 'false to put on others', flag: true, default: true }, feet: { about: '', flag: true, default: true },
};

export const people = {
  id: 'people', name: 'People', about: 'Characters for figures, miniatures and dolls. A person = people/body, people/head with "on": "<body>/neck", hair with "of" the head, clothes with "of" the body, all in one part (one colour) or one part per colour.',
  assets: [
    {
      id: 'body', name: 'Body', group: 'Bodies', joins: true, about: 'a whole body without its head, standing on z = 0 facing -y (its left is +x), posed so its feet stand on the ground.',
      anchors: ['neck (the head goes here)', 'left hand', 'right hand (what a hand holds: +z = out past the thumb)', 'left wrist', 'right wrist', 'left shoulder', 'right shoulder', 'waist', 'hips', 'chest', 'back', 'left foot', 'right foot', 'ground'],
      settings: bodySettings, make: (p) => bodyShapes(p),
    },
    {
      id: 'clothes', name: 'Clothes', group: 'Clothes', joins: true, of: 'body', about: 'clothes made on a body in its pose: a layer a little outside its skin.',
      settings: { wear: { about: 'any that go together', list: CLOTHES, default: ['tunic', 'belt', 'boots'] }, thick: { about: 'how far they stand off the skin; set by the height', number: [0.2, 6], default: null, unit: 'mm' } },
      make: (p, ctx) => ({ shapes: ctx.of?.asset === 'people/body' ? clothesShapes(ctx.of.set, p.wear, null, p.thick) : [], notes: ctx.of?.asset === 'people/body' ? [] : ['clothes go "of" a people/body.'] }),
    },
    {
      id: 'hand', name: 'Hand', group: 'Hands and feet', about: 'a left hand hanging from its wrist at 0, palm toward -x, thumb toward -y (mirror it for a right one).', anchors: ['grip', 'palm'],
      settings: { length: { about: 'wrist to fingertip', number: [3, 200], default: 40, unit: 'mm' }, pose: { about: '', choice: pick(HANDS), default: 'relaxed' } },
      make: (p) => { const h = handShapes(p.length, p.pose, { thin: p.length < 14 ? 0.62 : 0.8 }); return { shapes: h.shapes, anchors: { grip: { ...h.grip, size: p.length }, palm: { ...h.palm, size: p.length } } }; },
    },
    {
      id: 'foot', name: 'Foot', group: 'Hands and feet', about: 'a left foot on z = 0, toes toward -y, under its ankle (mirror it for a right one).', anchors: ['ankle'],
      settings: { length: { about: '', number: [3, 200], default: 50, unit: 'mm' }, shoe: { about: 'a plain shoe instead of toes', flag: true, default: false } },
      make: (p) => { const a = p.length * 0.33; return { shapes: footShapes(p.length, a, { bare: !p.shoe, thin: 0.8, t: p.shoe ? p.length * 0.03 : 0 }).map((n) => ({ ...n, ...(n.at || n.shape !== 'capsule' ? { at: [n.at[0], n.at[1], n.at[2] + a] } : { from: [n.from[0], n.from[1], n.from[2] + a], to: [n.to[0], n.to[1], n.to[2] + a] }) })), anchors: { ankle: { at: [0, 0, a], size: p.length } } }; },
    },
  ],
};
