# The library: where it stands and what's next

Working notes, so the work can be picked up from here. The branch is `claude/library`; it goes to main when it's whole.

The aim: packs of assets (people, hardware, later others) that a person or the assistant uses by name in a recipe, each
made for its settings, mixed, and joined at anchors. Good enough for tabletop pieces and action figures: near
photorealistic in form.

## Done

- **Core** (`public/js/library/index.js`): packs, assets, checked settings, mixes ("round 0.6 + square 0.4"),
  `libraryGuide()` (the text for the assistant).
- **Shape engine** (`sculpt.js`): shapes `asset` and `thread`, `on: "Body/left hand"` (anchors), `of: "Body"` (clothes
  that follow a body), `resolveBuild` (assets into plain shapes before anything is measured). Matrices: `places.js`.
- **Hardware pack** (`hardware.js`): bolts, nuts, washers, holes, wood screws, standoffs, gears, knobs, bearings, magnet
  holes, springs, eyelets, brackets, hooks.
- **People pack** (`body.js`, `people.js`): bodies by height, figure, build, age and style; 18 poses; arm and hand poses;
  hands; feet; 20 kinds of clothes. The user likes these bodies: they stay.
- **Detailed surfaces** (`surface.js`): the distance to a triangle mesh, for the realistic heads. Not used yet.

## Decided

- Bodies are the pack's own, smooth and plain, and wear a fitted top and shorts unless other clothes are put on them, at
  every age. Children and teenagers are always dressed. Draw them dressed in pictures and tests too.
- Realistic data is for **heads and necks only**: MakeHuman's base mesh and adjustments (CC0; its program code is AGPL and
  isn't used), github.com/makehumancommunity/makehuman. No realistic bodies in the app or its data.
- No weapons or weapon parts in the library.

## Next

1. `bin/faces-data.py` → `public/data/faces.bin`: the head cut through the neck (faces whose points all have
   y + 0.3 z > 6.2 in MakeHuman's units: one clean loop of 44 edges), closed underneath, with the ages, origins and the
   adjustments of head, forehead, eyebrows, eyes, nose, mouth, ears, chin and cheek, and the expressions.
2. `people/head`: the mesh smoothed (Catmull and Clark), eyeballs, eyebrows; named, mixable choices for face, eyes, nose,
   mouth, ears (human to pointed) and expression, with fine tuning. Its chin sits on the body's `neck` anchor, whose size
   is the head's height. The data has to be loaded before `resolveBuild` and in `sculpt-worker.js`.
3. Hair and beards; skin tones by name.
4. Fix: a lump where the trousers' legs meet, a shelf across the upper chest, fingers leaving crumbs at small sizes, the
   muscular chest too round, the cloak's hang.
5. Give the assistant the library (`libraryGuide()` in its context, `src/Assistant.php`), then try an elf for a tabletop game.
6. A Library browser in the app: packs, pictures, settings, Add.
7. Tests for the library; README and CLAUDE.md.
