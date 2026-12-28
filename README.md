# xe-fab

Parts to have made, from design to delivery. Design a case for an Arduino, ESP32 or Raspberry Pi project (pick a board,
adjust the case), make figures, game pieces, dolls and model-kit parts from shapes, or open a model made elsewhere (STL,
3MF, OBJ, STEP, or a zip of them) and see its parts; see it in 3D, export STL or 3MF for a print service, and keep
track of what you ordered from whom. The library, viewer, exports and orders work for any part.

It's a [phpxe-desktop](https://github.com/acidtumbleweed/phpxe-desktop) app: PHP 8.2 and plain ES modules, no packages,
no build step for the scripts. The geometry (solid booleans, STL, 3MF, OBJ, zip) is all in `public/js`; STEP files are
read by OpenCASCADE (`public/vendor/occt`, below).

![The fashion doll preset, in 14 parts on ball joints](docs/screenshots/doll.jpg)
![A Raspberry Pi 4 case, open, with the board inside](docs/screenshots/design.jpg)
![The same case laid out for the print bed, with its order](docs/screenshots/print-bed.jpg)

```bash
composer install
phpxe-desktop run          # in its window
phpxe-desktop build        # dist/xe-fab: the whole app in one file
```

In a browser: `composer build && php -S 127.0.0.1:8191 -t public public/index.php` (projects go to `storage/`, or
`$XEFAB_DATA`; files are downloaded and opened with the browser's own pickers instead of the desktop's dialogs).

## Using it

- **New…** (Ctrl+N): a case for a board, or something made from shapes. For a case, choose a board: the case is built
  around it (walls, floor, standoffs under its mounting holes, or pads and corner posts when it has none, openings for
  its ports, and a lid). With the assistant on, describe it and the first version is made straight away.
- **Made from shapes** (Parts tab): figures and miniatures, game pieces and tokens, dolls, kits, toys, holders. A recipe
  of shapes (spheres, ellipsoids, rounded boxes and cylinders, cones, tapered capsules for limbs, tori, turned profiles,
  extruded outlines, text, strokes, and groups of them) added, cut or intersected in order, with smooth blends, mirrored copies
  and repeats; each named part prints as its own piece. xe-fab makes it into a smooth, closed mesh (never a gap, thin
  parts included) and simplifies it (flat and gently curved areas lose most of their triangles, within about 0.03 mm).
  The view shows a coarse first look at once and then the chosen detail (draft, normal or fine: how small a detail
  survives); exports wait for it. xe-fab says when a part comes out in separate pieces, or two parts overlap or touch.
  The assistant writes the recipe; the panel lists its shapes and shows it as JSON to edit. Each part is made on its
  own and kept, so moving or turning a part (its `at` and `turn`) or a brush stroke on one remakes only what changed.
- **Library** (the Library tab, for parts made from shapes): over 200 ready-made things with pictures: people of all ages and
  folk, faces, hair, clothes, jewellery, hats, things to hold, bases and scenery, bolts, nuts and gears. Click + to add one:
  clothes fit the figure in any pose, and a hand closes round what it's given. "In this build" lists what's there, to change
  setting by setting or take out. The assistant builds with the same pieces.
- **Presets** (pictured on the start screen, and in New… under a doll, figure, kit or game piece): a game piece; a model kit, an original robot in 13 parts (head, torso, hips,
  upper arms, forearms with fists, thighs, shins, feet) on ball joints; a posable doll in the same 13 parts, like an
  artist's mannequin. Choose the height and the process the print service will use: nylon (MJF/SLS: tough and springy,
  the best for snap joints), resin (SLA: finest detail; ask for a tough resin) or filament (FDM: cheapest). The joints'
  gaps (0.25 mm round each ball for nylon, 0.2 for resin, 0.35 for FDM), walls and spacing follow the process, not the
  size, so they fit at any height; the process becomes the order's material. The gaps are the services' usual
  tolerances, not tuned on a print.
- **Fashion doll** (a preset): an original, fairly realistic woman, 290 mm tall (200 to 400), to dress (smooth, plain and one colour):
  a sculpted face, ears, hands and feet, a smooth bald head for a wig, 14 parts on ball joints. In the model, knees and
  elbows bend about 70°, arms and legs turn on slanted seams, the head turns and nods a little,
  hands and feet turn and tilt. Brows, irises and lips are
  for paint.
- **Joint test** (a preset): a plate with a row of five sockets for each size of joint a figure has (S: elbows and
  ankles, M: shoulders and knees, L: the waist), at gaps 0.1 mm either side of the usual (or of a gap you give),
  engraved in hundredths of a millimetre, and a ball on a handle for each size (its letter on top), for the height you
  give (on a small figure S and M can be one row). Order it with a figure, or before one; the socket that snaps in and holds a pose
  gives the gap to put in New… (Joint gap) or to ask the assistant for. The project's notes say which number is which. Each joint is a ball on a neck
  on the outer part and a socket with an opening and a flex slot on the inner one; the parts are placed assembled
  (Apart in the view shows them separately; a slicer lays them out). Print the balls and sockets as separate parts.
  Projects made this way save as .xefab files too.
- **Design** tab: the board's size, ports (switch each opening on or off, move or resize it) and mounting holes; the
  case's walls, gaps, standoffs and headroom; the lid (push-fit lip, or four M3 screws into corner posts); vents (lid,
  sides or both, as slots, honeycomb, round holes or diamonds); mounting ears; pockets for stick-on feet; extra
  openings for LEDs, buttons, display windows and cables; and **marks**: shapes engraved into, raised from or cut
  through any face (text in a single-stroke font, rectangles, circles, slots, hexes, triangles, diamonds, stars, rings,
  any outline), each repeatable as a grid (staggered for honeycombs). Every change rebuilds the case at once and is
  saved a moment later. **Design as JSON** shows the design itself, to copy, edit and apply.
- **Assistant** tab (with [xe-agent](https://github.com/acidtumbleweed/xe-agent) running): describe the project, what
  else goes in the case and the look you want, and add pictures (the device, a sketch, a case you like: **Add
  picture**, paste or drop). The assistant writes the whole design; xe-fab checks it, builds it and shows it at once,
  with **Undo**. With **Check its work** (when an agent can see pictures) it then looks at four renders of what it made
  and corrects it, up to twice. **Ideas** gives a few different directions to pick from; the new-case sheet takes a
  description too, for a first version straight away. For a model project it changes the model (move a mount, fill
  a hole, add a boss, a foot or a rib, cut a slot, engrave a name; see **Changes** below) and answers questions about
  printing, materials and ordering. When the agent can see pictures, each message carries pictures of the project as
  it is now (for a model: views from six sides and sections with millimetre rulers), and for a model it can ask for
  more sections before it cuts. Conversations and their pictures are kept with the project.
- **The workspace**: a title bar (New, Open, undo and redo, the project's name, Save as file, STL, Export 3MF), the tool
  rail on the left, the projects pane and the inspector (its tabs) on either side of the 3D view (drag their edges
  to resize them, Ctrl+[ and Ctrl+] hide them, Tab hides both for the most room) and a status bar (what the tool
  does, the selection and its size, triangles, the camera). **?** lists every key.
- **The view**: drag to orbit, right-drag or Shift+drag to pan, wheel to zoom toward the pointer, double-click or F to
  frame (the selected part, or everything). The view cube (top right) shows which way you look: click a face to look
  from that side, drag it to orbit, the house for the three-quarter view; 1, 3 and 7 are front, right and top (Ctrl:
  the opposite sides). The view bar: shaded, wireframe or x-ray (Z), orthographic (O or 5), the grid (G, 1, 10 and
  50 mm lines and the x and y axes), frame; for a case **Closed**, **Open** (lid lifted) and **Print bed** (lid upside
  down beside the base, as they're exported), and the board and lid shown or hidden; for parts **Together** or **Apart**.
- **Tools** (the rail): **Select** (Q: click a part, in the view or the list); **Move** (W) and **Turn** (E): a gizmo
  on the selected part, arrows and squares to move it along an axis or in a plane, rings to turn it, 0.1 mm and 1°
  steps (Ctrl: 1 mm and 15°), Esc during a drag puts it back; a part made from shapes gets a new place (nothing is
  remade), a model's part a move edit; **Clay** (B) and **Carve** (C) brushes for parts made from shapes: paint on a
  part and the stroke becomes a shape of its recipe (a chain of balls along the surface, added and blended in or cut
  away; size, height or depth, and mirrored in x), so it prints, saves and undoes like any shape (hold Ctrl to swap,
  [ and ] for the size); **Measure** (M): two points on the parts, the distance and its x, y and z. Every change (the
  tools, the panels, the assistant's) can be undone (Ctrl+Z) and redone (Ctrl+Shift+Z or Ctrl+Y).
- **Export 3MF** (Ctrl+E): one file with the base and lid as separate parts, in millimetres: what most print services
  prefer. **Export STL**: one file per part. **Save as file**: an `.xefab` file with the design (opened again with
  **Open…**, Ctrl+O, or by double-clicking it once xe-fab is installed). Exporting a draft marks it ready to order.
- **Order** tab: status (draft, ready, ordered, received, archived), service, material, colour, quantity, price, date,
  tracking and the order page; the parts' volume and solid weight in that material; **Copy an order summary** for a
  quote request. **Notes** keeps anything else.
- **Open…** a model: it becomes a model project (viewed, measured, changed, exported, ordered). Its parts are what
  the file has:
  - **3MF**: each object, by name and colour (components, transforms, units and the production extension's separate
    model files are followed);
  - **STEP**: each shape of the product tree, named and coloured as in the CAD program;
  - **OBJ**: each object (`o`) or group (`g`);
  - **STL**: each separate body (an STL has no names, but the pieces of a kit don't touch);
  - **zip** (as Claude and many sites hand them out): every STL, 3MF, OBJ and STEP file inside, named after its file.
- **Parts** tab (for a model): name, colour, size and volume of each part; show or hide it, **Only** this one, hover
  one to light it in the view, click one to select it (as clicking it in the view does); **STL**/**3MF** saves one part by itself. **Apart** spreads the parts from
  the middle. Export STL/3MF then saves the shown parts (3MF with each part named and coloured; an STL exported whole
  is the file as it came), and the order's volume and weight count the shown parts. The changes are kept with the
  project.

Exported parts are closed, single-body meshes with consistent winding (checked for every board and option by the tests,
and with trimesh while building it). The boards' sizes come from the makers' drawings: **measure your own board before
you order**, and print one first if the fit matters.

## Boards

Arduino Uno R3, Arduino Nano, ESP32 DevKitC V4, ESP32-S3 DevKitC-1, NodeMCU ESP8266 (v2), Raspberry Pi Pico, Pi Zero 2 W,
Pi 4 Model B, Pi 5, and a custom board to describe yourself. A new one is an entry in `public/js/boards.js`.

## STEP

STEP files are read by [occt-import-js](https://github.com/kovacsv/occt-import-js) 0.0.23 (OpenCASCADE built for
WebAssembly, LGPL-2.1), unmodified in `public/vendor/occt` with its licences. It's about 7.6 MB, loaded only when a STEP
file is opened, in a worker so a big file doesn't freeze the window. A STEP file that only points at others kept beside
it (an "external references" assembly) has no shapes of its own, and xe-fab doesn't follow the references (not even in
a zip): export the assembly as one file from CAD.

- **Changes** (Parts tab, for a model): shapes added to or cut from its parts at exact coordinates in the file's own
  millimetres: fills, bosses, feet, holes, pockets, nut traps, slots, text; and whole parts moved and turned (a loose
  nut into its new trap); straight edges rounded or bevelled, or the whole rim of a flat face (a case's top, corners
  included) rounded or bevelled all round; rounded corners squared off; parts stretched or shortened across a plane
  where only walls cross it (a slimmer or bigger case, walls and features kept). The assistant writes them, and can also hide, name and colour parts (hidden ones, such as
  hardware you won't print, are left out of exports and quotes); each change is listed
  in plain words, can be switched off (to compare) or removed, and all of them can be edited as JSON. The file stays as
  it came; the changes are made again each time it's opened (in a worker: a big part takes a moment), and exports
  carry them. They work on the mesh, so they suit adding, cutting, moving, stretching and reshaping edges and corners,
  not bending a part, thinning its walls or giving it a new free-form profile: for that, change it in the
  CAD (or the tool) that made it.

## The assistant

xe-fab talks to [xe-agent](https://github.com/acidtumbleweed/xe-agent) through its local API (`src/XeAgent.php`, copied
from xe-agent's client). It announces five tasks, whose effort and agents are chosen in xe-agent's window: `design`
(writes or changes a case), `build` (makes figures, game pieces and kit parts from shapes), `ideas`, `edit` (changes a
model made elsewhere, and answers questions about printing and ordering it) and `review` (checks its work against
renders; needs an agent that sees pictures). xe-agent asks you to
allow xe-fab the first time (and again if the tasks change), keeps the budgets, and may ask you to approve costly
requests.

For something made from shapes, the assistant gets the recipe, what xe-fab changed in it or noticed, each part's size as
made, and the views and sections. It's told how to print figures and kits: scales and base sizes, least thicknesses for
FDM and resin, overhangs and where to split a figure, gaps for pegs, sockets, ball joints and snap fits, magnets. It
makes originals, not copies of characters or kits from films, games or companies. It won't make weapons or replicas of
them; a figure or a model vehicle may carry one only moulded on, simplified, non-working and clearly miniature.

For a model, the assistant gets each part's bounds and its biggest flat surfaces (exactly where they lie), the views
and sections, and the hardware it's likely to need (tripod nuts and inserts, M2-M4 screws, nuts and inserts, magnets,
feet). It's asked to measure before it cuts, to fill what it moves, and to leave material around holes; it can ask for
sections at any coordinate, and xe-fab sends them back at once.

The assistant is told what xe-fab can build (the design format, every limit) and what prints well: wall thicknesses,
engraving depths, which holes print in walls without sagging, sizes of common parts (LEDs, buttons, displays, USB-C),
fits for lids, which boards need vents. What it writes goes through `normalize()` like everything else, so it can't
make a design xe-fab can't build; the corrections are shown under its message. Measure your own parts: sizes it reads
from pictures are guesses, and it says so.

## Tests

```bash
composer test            # php tests/run.php + node tests/js.all.mjs
```
