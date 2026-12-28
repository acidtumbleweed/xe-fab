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
  hands; feet; 20 kinds of clothes, each the body's own shapes grown outward (`layer`), in a fixed
  order (shirt, trousers, tunic or vest, boots, belt), so colours can be parts of their own. The user likes these bodies: they stay.
- **Detailed surfaces** (`surface.js`): the distance to a triangle mesh (heads) and to many tapering strands (hair).
- **Realistic heads** (`face.js`, `public/data/faces.bin`, made by `bin/faces-data.py`): `people/head` with age, figure,
  origin, weight, and mixable face, eyes, nose, mouth, ears (human to long elf and goblin), jaw, cheeks, eyebrows and
  expression, 36 fine tunings, and features cut deeper when small.
- **Hair and beards** (`hair.js`): `people/hair` (16 styles) and `people/beard` (7), locks grown from the scalp.

## Decided

- Bodies are the pack's own, smooth and plain, and wear a fitted top and shorts unless other clothes are put on them, at
  every age. Children and teenagers are always dressed. Draw them dressed in pictures and tests too.
- Realistic data is for **heads and necks only**: MakeHuman's base mesh and adjustments (CC0; its program code is AGPL and
  isn't used), github.com/makehumancommunity/makehuman. No realistic bodies in the app or its data.
- No weapons or weapon parts in the library.

## Next

1. Skin tones by name; long hair opens at the sides of the back, and some comes through a hat's brim; hairlines a little
   toothed.
2. Clothes: the cloak doesn't reach the shoulders when the body leans far ahead; a staff has to be turned by hand to
   stand upright. Every garment is made in every pose by the tests, but only some have been looked at.
3. Speed: a part with a head or plate armour takes about 20 to 40 s.
4. Print checks at the sizes people order (28 to 32 mm, 75 mm, 150 mm): nothing thinner than a service takes.
5. Give the assistant the library (`libraryGuide()` in its context, `src/Assistant.php`), then try an elf for a tabletop game.
6. A Library browser in the app: packs, pictures, settings, Add.
7. Tests for the library; README and CLAUDE.md.

## Cloth, plate, hats, props

- `relief.js`: what a layer's surface does on top of its shape: folds, hems, stitches, weave, leather, mail, scales,
  quilting, fur, dents. `cloth.js` says where folds run on a posed body; sculpt.js sets them on the garment's surface.
- Plate armour is rigid forms of its own (lofts in the body's frames), never a grown layer: grown, it looked like cloth.
  `{kind: 'crisp', size}` asks for a grid fine enough for its edges, in a draft too.
- Garments in different parts know each other (`worn`): a belt goes over whatever is under it.
- `headwear.js`: hats, hoods, helmets, crowns, glasses, fitted to a head. `props.js`: things to hold and carry, bases,
  scenery. Held things are made in life size and scaled by the hand.
- A `grip` hand closes round `grip_holds` mm (0.3 mm to spare); `grip_ajar` leaves a way in from the side.
- Weapons: none as a piece of its own, at any size, with or without a hand on it (a test looks at the names). A whole
  figure may have a simple miniature one moulded on, as `Assistant::WEAPONS` says; keep that text whole.
