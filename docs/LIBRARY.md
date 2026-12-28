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

1. A person's own pieces and packs on the shelves, as plain data, never code. A model they bring works the same for any
   piece.
2. More pieces: animal companions, a rolled map, a counter, a hanging sign, greying hair, tusks, hats for children. Try
   the assistant again with xe-agent itself.
3. Skin tones by name; long hair opens at the sides of the back.
4. Speed: a head or plate armour still takes about 15 s at normal detail (it was 20 to 40). Hair is next.
5. Fingers are 0.5 to 0.8 mm thick on a 32 mm figure: fine for resin, thin for other ways to print.
6. README.

## The Library tab

- `shelf.js`: the shelves and the things on them, each an asset with settings, a colour and where it goes. A new garment,
  hat or prop needs a line there, or people only get it from the assistant. `node bin/library-pictures.mjs` makes the
  pictures missing (`public/img/library`; everybody dressed); `… mjs hat` makes those with "hat" in the id again. Do it
  after changing how something looks. A test wants a picture for every thing.
- `placing.js`: adding, changing and removing in a recipe, as plain functions. A thing for a hand closes the hand and
  takes the other one when that one is full; a base goes under the figure; clothes with nobody to wear them bring
  somebody, dressed; a removed body takes along what's on it.
- `library-panel.js`: the tab itself: shelves, search, a thing's page, "In this build" with every setting. The settings
  form is made from what each asset says of its settings. Changes go through `useBuild`, so Undo works.
- The preset "character" (presets.js) starts a dressed figure made of library pieces and opens the tab.

## Jewellery and what lies on clothes

- `onto.js` `skinOf(shapes)`: the dressed body's outside: distance, way out, a ray in, and `hang`, a cord let go round
  the neck. Necklaces (`jewellery.js`), scarves, hoods and neck guards use it, so they lie on what's worn, in any pose.
  Never place such a thing by a fixed radius: scarves were 96% inside the neck that way, and nobody saw it until each was
  drawn by itself.
- Coats and jackets are open in front; `outside()` widens a skirt over what's worn under it.

## The assistant and the library

- main.js sends `libraryGuide()` with every chat and review of a build; `Assistant::System('build', guide)` puts
  `Assistant::LIBRARY` (how to use it, sizes, an example) and the guide in the prompt, `WEAPONS` last and whole. A test
  makes the example as it is written there: change both together. What an asset says of itself is all the assistant
  knows, so write `about` for someone who can't see it.
- Tried by giving a fresh agent nothing but that prompt: an elf mage, a dwarf innkeeper and a girl with a lantern came
  out whole at the first go. Its complaints became the size table, the anchors' and poses' descriptions and `folk`.
- A pack with `one: true` makes figures: parts linked by `on` or `of` print as one, so overlaps aren't faults there, and
  only a piece that touches nothing else is (`loose()`). Not so for a hand with `grip_holds` and what it holds.
- `folk` (body.js `FOLK`) is whose build a body has: elf, dwarf, halfling, gnome, goblin, orc, ogre, giant. Mixable.

## Checked in the app and at real sizes

- Opened, listed, exported (3MF, every part closed) in the app itself. On a four-core machine without a graphics card:
  a first look after about 10 s, a whole draft after 15 to 20 s, normal detail after 25 s or more.
- At 32 and 75 mm the whole figure (all parts together) was measured from its outer surface inward: next to nothing is
  under 0.5 mm but the lantern's wires and the thinnest edges.
- `distanceOf(part, cell)`: give the cell when checking a mesh, or folds aren't where the mesh has them.
- A loft's distances outside it run short (about half, round the hips): a layer lands further out than its number.

## Cloth, plate, hats, props

- `relief.js`: what a layer's surface does on top of its shape: folds, hems, stitches, weave, leather, mail, scales,
  quilting, fur, dents. `cloth.js` says where folds run on a posed body; sculpt.js sets them on the garment's surface.
- Hair (hair.js): rows lying flat on the scalp up from the hairline first, so the edge is one line and no skin shows
  between locks; then a row of locks along that edge and locks all over, each rising out of the skin. Blunt starts showed
  as teeth. `puff` is a round mass with small curls on it (afro).
- Fat (`f`) is a belly of its own that hangs ahead (`core`), and hips as wide as the waist; not a wider waist.
- The neck: a head has its own down to a cut (`EDGE` in face.js). On a body it goes on below that (`goesDown`), the way
  the anchor's `down` says, thinner and thinner into the body's neck, which is as wide as a real one (0.20-0.23 heads)
  and just inside it. Keep the two in step: a body's neck thinner than the head's showed as a ring.
- Folds must stay smooth (the user saw them as jagged): `softFolds` gives each a round crest, a foot that starts at
  nothing, a width it keeps to its ends, and melts neighbours together. A ridge or valley that turns within a cell or
  two comes out as teeth. Cloth parts (`soft`) are thinned less and sharpened only at real edges, or they show flat
  patches. Stitches finer than the grid are left out. Compare close-ups before and after touching any of it.
- Plate armour is rigid forms of its own (lofts in the body's frames), never a grown layer: grown, it looked like cloth.
  `{kind: 'crisp', size}` asks for a grid fine enough for its edges, in a draft too.
- Garments in different parts know each other (`worn`): a belt goes over whatever is under it.
- `headwear.js`: hats, hoods, helmets, crowns, glasses, fitted to a head. `props.js`: things to hold and carry, bases,
  scenery. Held things are made in life size and scaled by the hand.
- `surface()` closes its own mesh: where a steep relief left a gap it measures the blocks round it whole, and where a
  piece stands out of its box it starts again in a wider one. Check new pieces with `openEdgesIn` at normal detail.
- Open mouths are hollowed out behind the lower lip (face.js `hole`); a shut mouth is filled.
- Hair with two ties (`pair`), or only its upper half tied (`half`). Wings and tails are in `props.js`, on "back" and "hips".
- Hair asks what hat is over it (`coverOf`) and stays inside; a crown is as tall as the head under it needs.
- `hold up` turns the wrist until what's held is upright; the hand's anchor then has `ground`, and a staff reaches it.
- Cloaks and capes: a yoke grown on the shoulders, and a hanging part that clears the back and the skirt under it. Skirts
  widen until the knees are inside in every pose.
- A `grip` hand closes round `grip_holds` mm (0.3 mm to spare); `grip_ajar` leaves a way in from the side.
- Weapons: none as a piece of its own, at any size, with or without a hand on it (a test looks at the names). A whole
  figure may have a simple miniature one moulded on, as `Assistant::WEAPONS` says; keep that text whole.
