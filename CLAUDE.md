# xe-fab: notes for Claude

A phpxe-desktop app for parts to have made (it designs cases for boards, makes figures, game pieces and kit parts from shapes; models made elsewhere are viewed, changed, exported and tracked) (README.md has the map). PHP 8.2+, phpxe templates (pages/, components/ →
build/ by `composer build`), plain ES modules in public/js (no build step, no packages), one JSON file per project.

- **Design** = plain JSON (`design.js`, format 2): `{format, board: {key, name, width, depth, thickness, tall, holes[],
  ports[]}, case: {...CASE_DEFAULTS}, cutouts[], marks[]}`. `normalize()` is the one checker (clamps, print rules such
  as `MIN_FEATURE`, reports `problems`); anything that writes a design (the JSON fold, .xefab files, the assistant) goes
  through it. A library board's holes/ports left out = the library's. A new case option = `CASE_DEFAULTS` + `RANGES`
  (numbers) + `enclosure.js` + the form (`design-form.js`) + README + `Assistant::FORMAT` (what the agent reads).
- **Marks** (`marks.js`): engrave | raise | cut shapes on a face, in its own (u, v) seen from outside (`placer`: every
  mapping a rotation), extruded with ear-clipped caps (`extrude`: any simple outline, no unions), stroke-font text
  (`GLYPHS`, 4 × 6 grid), `repeat` grids. Vents are marks too (`ventMarks`). Raised marks: sides only, trimmed to the
  flat (touching a rounded corner can't close). Coincident edges break the BSP: each mark and grid copy gets its own
  few-micron nudge and overshoot, marks are subtracted one by one, and `build()` checks `openEdges()` and rebuilds with
  another `seed` (5 tries) when a design with marks isn't closed. Never nudge under ~2 µm (the stitcher drops slivers).
- **Geometry**: `csg.js` = BSP booleans (union/subtract/intersect), primitives (box, prism, cylinder, roundedBox),
  `unionAll` (pairwise). Units mm, Z up, the base's floor at z = 0, centred on x = y = 0. `enclosure.js build()` →
  {base, lid, board, size, notes}; heights from `measure()`. Board coordinates: from its left-front corner, edges
  front (y = 0), back, left (x = 0), right; ports `at` along the edge to the centre, `z` above the board's top.
- **Watertight**: BSP output has T-junctions; `Solid.watertight()` stitches them (exact coordinates, 0.1 µm keys for
  merging, slivers dropped, centre fans), then welds in 32-bit floats (points within 0.2 µm made one, folded triangles
  and back-to-back flaps dropped) and closes sub-micron cracks along open edges only (`closeCracks`); it's what the view
  and every export use. Count gaps in final triangles with `openEdgesIn(positions)`, not `fromTriangles(...).openEdges()`
  (stitching again can drop slivers and report gaps that aren't there). Geometry that only *touches*
  (tangent standoff and wall) can't be closed: the generator joins such parts (standoff webs) instead. Tests check
  every board × lid option for open edges; keep them green after any geometry change.
- **Files** (`files.js`): binary STL out, STL in (binary/ASCII), 3MF out (stored zip, indexed mesh, millimetres,
  colours as basematerials). Case exports use the print layout (`lidForPrinting`: the lid upside down beside the base).
- **Models** (`import.js` `readModel(name, bytes)` → {format, parts: [{name, positions, color}], notes}): 3MF (zip with
  deflate via DecompressionStream, units, components, `p:path`, transforms, colours), OBJ (o/g), STL split into bodies
  (`splitBodies`), zips of those, STEP (`step.js`: vendored occt-import-js in public/vendor/occt, a worker in the page,
  direct in Node). The file is kept as it came (`models/<id>.<format>`); the person's part edits are the project's
  `parts` ([{name?, color?, hidden?}] by index, `Projects::Parts`), reset when the file changes. `parts-panel.js` = the
  Parts tab; main.js draws a model as `part:<i>` meshes.
- **Model edits** (`model-edits.js`): {op add|cut, shape (marks' outlines), at [x,y,z] in the FILE's coordinates,
  facing ±x/±y/±z (outward side; u/v frames as marks' placer), go in|out, depth, repeat, off?}, or {op move, part, by,
  turn? {axis, angle, about?}} (a whole part; moves before the first add/cut only move the triangles), or {op
  round|chamfer, axis, at [a, b], toward "+x+y", from, to, size, corner outside|inside} (a straight edge: a prism of
  square-minus-arc, stopping 0.05 mm short of the ends) or {op round|chamfer, face, at, size} (a convex face's whole
  rim: a ring lofted through insets of its outline, shifted a few µm off the facet edges). Tools cross the faces at ~10°
  (radius 1.5 % bigger), never tangent: tangency leaves slivers. {op square, axis, at, toward, from, to, size} fills a
  rounded outside corner sharp (a triangle prism flush with the walls and end faces, its long side in the material);
  {op stretch, part, axis, at, by} puts a slab in (moves points beyond) or takes one out (`splitAt` both planes, drops
  what's between, moves the rest back, stitched again), refused with where unless only walls along the axis cross.
  `edges()` lists sharp straight edges and `corners()` rounded corners (from flats stopping short) for the agent; `normalizeEdits` is the
  checker, `applyEdits` makes them in order with `subtractLocal`/`unionLocal` (csg.js: faces away from the tool pass
  through untouched; plain BSP ops split a dense mesh's every face and leave slivers), rebuilding with micron nudges
  when not closed. Run in `edits-worker.js` (module worker; falls back to the page). main.js: part.orig (file) → raw
  (edited) → shown (+ model.offset); exports use raw. Kept as the project's `edits` (cleared with a new file).
  `edits-panel.js` lists them under the parts. `flats()` and `section()` feed the assistant; `pictures.js` draws
  sections with rulers and sheets of views.
- **Builds** (kind "build", `sculpt.js`; the recipe is kept as the project's `design`): {format 1, detail draft|normal|
  fine, parts: [{name, color?, at?, turn?, shapes: [node]}]}, a node = {shape (sphere ellipsoid box cylinder cone capsule
  torus lathe loft extrude text stroke group), sizes, at?, turn? [rx, ry, rz], op add|cut|intersect, blend?, mirror?,
  repeat?}. A part's at/turn place its mesh after it's made (`placed`; `own()`'s order: x, y, z turns, then the move). `normalizeBuild`
  is the checker (problems said); `makeBuild` folds signed distances (bounds, never more than the truth: box culling and
  block skipping rely on it; smooth min for blends; `oval` = true ellipse/ellipsoid distance; `loft` = ovals through
  sections, scaled by its slope), meshes by marching tetrahedra (`surface`: Kuhn split, so always closed, thin sheets too;
  surface nets weren't), drops crumbs under 1 mm (`swept`), moves the points round creases to where their surfaces meet
  (`sharpen`: least-squares planes, then `uncross` edges; without it rims are teeth), `simplify`s (a cheap sweep, then
  quadric edge collapse; link check, ≤ 26 triangles round a point, flip check, and every merge measured against the shape
  itself), puts slid points back (`settle`) and shades by the shape's own gradient (`shapeNormals`: one normal per point where it's smooth, else small round forms look faceted; per triangle at creases; `part.normals`, turned
  with the part, never exported). `nearby` keeps a short list of shapes per block of space. Cell = `cellFor`: the biggest part's longest side in its own frame (or, for several, the cube root of their boxes'
  volumes, if bigger) / `DETAIL`, so placing parts never changes it; a part's own `detail` (`cellOf`) is a finer grid for a head or hand. `makeBuildAsync` makes each part once per cell
  (`makePart` in up to 4 `sculpt-worker.js`, a new run stops a stale one) and keeps it (key: cell + shapes JSON, 300 kept), then
  places them and checks fits (`fitNotes`); `prefer` returns kept parts at the finer detail (`whole` when all were), so
  a move or a stroke shows at once. The page asks for `preview` (preferring the recipe's detail), then the detail.
  `movedPart` (gizmo: by, or a turn about a point) and `strokeShape` (brush hits → a stroke node in the part's frame)
  are the tools' recipe changes; `distanceOf` is in the build's coordinates. main.js shows a build as a model (`model.format` 'build',
  `isParts`), `recipe-panel.js` lists it; .xefab files carry {kind: build, build,
  parts}. Assistant: task `build`, `SYSTEM_BUILD` + `BUILD` + `MAKING_BUILD`, replies {"build", "parts"?}. makeBuild's
  notes: `piecesOf` (a part in several pieces) and `fits` (parts overlapping or touching, each part's points against
  the others' distances). A cut may only be skipped outside its box (inside, it can be deep): skipping it there made
  distances too small (meshes stayed right, checks didn't). Values past `far` are only bounds, so a later blend wider than the gap carried
  the error to the surface (a rim on the doll): makeBuild folds with `far` + the part's `widest` blend, and an add is
  skipped only beyond its blend's reach. `presets.js`: piece, kit, doll, fashion (`fashion-doll.js`: an
  original woman, written at 284 mm and scaled; one body divided by seam planes, so torso and limb share the skin; seams
  through the shoulder and hip balls, cups and `bend` slots at elbows and knees; wrists and ankles: the limb's end is a `dome` round its socket, the hand or foot a `dish` under it, `tilt` slots; fingers too thin for joints; the face placed on `skin(x, z)`, lips = tapered rolls (lofts along x); blends of two cells or more, or none: between is ragged; bald for a
  wig; one skin colour all over, so no outfit is spoiled: keep the body smooth and plain, no anatomical detail), joints (the joint test: a row of five sockets at `testGaps` per `testRows` size (S, M, L from `JOINT_SIZES`), gaps engraved, a ball per row; its
  `presetNotes` go in the project's notes; `gap` overrides the process's usual for any figure); the kit and doll share
  `skeleton()` and `figure()` (ball on the outer part, housing/socket/opening/slot on the inner; gaps and walls by
  process (`FITS`: nylon, resin, fdm; `PROCESSES` names them and sets the order's material: the person orders from print
  services and can't test-print), absolute; bodies start clear of the housing above; pairs kept apart at the middle). Tests make every preset
  at several heights and printers and expect no notes.
- **Library** (`public/js/library/`, and its tab `library-panel.js`): packs of ready-made pieces a recipe uses by name; read docs/LIBRARY.md first. A new piece also needs a line in `shelf.js` and a picture (`bin/library-pictures.mjs`). Each
  build chat sends `libraryGuide()`, so an asset's `about` texts are the assistant's manual.
- **Weapons**: `Assistant::WEAPONS` goes into every system prompt (cases, builds, models). Keep it whole: no weapons,
  parts, accessories or replicas; figures and model vehicles only with weapons moulded on, simplified, non-working and
  clearly miniature.
- **Server** (`src/App.php`, API list at its top): projects (`Projects.php`, temp file + rename, ids 16 hex), model
  files in `models/`. Questions: `ask` (dom.js), in the page; never `phpxe.dialog.message` (it locks the window up, launcher 0.5.33) or
  `confirm`. Paths on disk only from dialogs answered in PHP (`Files::Save/Open`) or the install's openUrl
  (`/open?path=` → the page → POST /files/import), and only .xefab and the model kinds (`Files::MODELS`), checked by content. Data folder =
  phpxe-desktop's, else storage/, `XEFAB_DATA` overrides. No mbstring.
- **Workspace** (index.html, app.css): title bar, tool rail, projects pane | resizer | stage | resizer | inspector
  (grid columns pinned, so a hidden pane leaves its column empty), status bar. `workspace.js` (panes shown/hidden and
  widths in localStorage, the keys sheet `KEYS`, status hint), `icons.js` (inline SVG paths, `data-icon`), `tools.js`
  (the rail: select/move/turn/clay/carve/measure, selection synced with `parts-panel.js`, the options bar, keys; the
  page's `host` callbacks), `gizmo.js` and `navigator.js` (the view cube) and `brush.js` draw on the viewer's 2D layer
  and take the pointer through `viewer.tools` (first that says yes to `down`; the cube is first). `viewer.js`: meshes
  with offset + 3 × 4 matrix (`place`, a live preview until the part is made again; main.js keeps it as
  `part.preview`), shaded/wire/x-ray, orthographic, selection rim and hover, `pick` (ray vs triangles), `project`,
  `ray`, `scaleAt`, zoom to the pointer, `look(kind, animate)` (snapshots stay synchronous: `look` without animate);
  `snapshot()` is always shaded, perspective, unselected (the assistant's pictures). Undo/redo in main.js: `remember(key)`
  before a change (same key within 1.5 s counts once), `stateNow()` / `applyState()` (also the assistant's Undo). The
  design form edits its design in place: it gets a copy, `current.design` is the case's truth.
- Text from projects goes in with textContent (`dom.js` `el()`).
- **Assistant** (xe-agent): `src/XeAgent.php` copied from xe-agent's client (only its comment line added), `AgentStatus`
  (tasks design/ideas/edit/review; `AgentUnavailable` = 503), `Assistant` (prompts: `FORMAT`, `MAKING`, per mode; the
  project context goes in the LAST user turn, for review in its own turn with the renders; a reply's last ```json block
  = design, ideas, edits or sections), `Chats` (chats/<id>.json + pictures, checked by magic bytes; deleted with the project). Page:
  `assistant.js` (pictures shrunk to 1568 px JPEG, apply via host → normalize, Undo, review loop with `renders()` in
  main.js: four views in one JPEG). What it's doing shows in `.now` under the conversation, `#agent-chip` over the view and on
  its tab (`task`, `drawNow`, `host.working`): never only inside the list, which is redrawn. New…'s description goes in with
  `openProject(id, request)`: shown at once, sent when the starting point is made (`host.ready`). Test without xe-agent: `tests/fake-agent.php` (how to start it at its top; advert in
  `$XDG_RUNTIME_DIR/phpxe-desktop/services/com.acidtumbleweed.xeagent.json` with "paths": ["/v1/"], `X-Phpxe-Secret`).
  Models: task `edit` with `SYSTEM_MODEL` + `EDITS`; replies carry {"edits", "parts"?: settings hidden/name/color,
  made by main.js `setParts`} or {"sections"} (assistant.js draws and
  sends those back as a `look` message, 3 rounds at most). The page's views go with each request (`views`, not kept).
  xe-agent thinks adaptively and thinking counts against max_tokens: keep `Assistant::ROOM` generous (a small cap
  gives empty answers). Empty or failed answers are `error` + `retry` (left out of later turns); mode `again` drops
  them (`Chats::DropFailed`) and asks the last message again.
- Tests (keep green): `php tests/run.php` and `node tests/js.all.mjs` (js.test.mjs in four shards; `JS_ONLY=neck node tests/js.test.mjs` runs those with that in their name). Browser: the README's php -S line + Playwright
  with `--use-gl=swiftshader --enable-unsafe-swiftshader`.
- **Releases**: a pushed `v<version>` tag (xe-deploy) → `.github/workflows/release.yml` → `bin/release.sh` (both the copies all the apps
  share: change them in xe-deploy) → bundled, fetched and system files, packed and signed (secret `PHPXE_SIGNING_KEY`; none = the
  release fails). xe-market shows an app only when its `market/apps.json` lists it.
