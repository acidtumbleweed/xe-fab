# xe-fab: notes for Claude

A phpxe-desktop app for parts to have made (it designs cases for boards so far; any STL can be viewed, exported and tracked) (README.md has the map). PHP 8.2+, phpxe templates (pages/, components/ →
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
  merging, slivers dropped, centre fans) and is what the view and every export use. Geometry that only *touches*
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
- **Server** (`src/App.php`, API list at its top): projects (`Projects.php`, temp file + rename, ids 16 hex), model
  files in `models/`. Paths on disk only from dialogs answered in PHP (`Files::Save/Open`) or the install's openUrl
  (`/open?path=` → the page → POST /files/import), and only .xefab and the model kinds (`Files::MODELS`), checked by content. Data folder =
  phpxe-desktop's, else storage/, `XEFAB_DATA` overrides. No mbstring.
- Text from projects goes in with textContent (`dom.js` `el()`).
- **Assistant** (xe-agent): `src/XeAgent.php` copied from xe-agent's client (only its comment line added), `AgentStatus`
  (tasks design/ideas/review/advise; `AgentUnavailable` = 503), `Assistant` (prompts: `FORMAT`, `MAKING`, per mode; the
  project context goes in the LAST user turn, for review in its own turn with the renders; a reply's last ```json block
  = design or ideas), `Chats` (chats/<id>.json + pictures, checked by magic bytes; deleted with the project). Page:
  `assistant.js` (pictures shrunk to 1568 px JPEG, apply via host → normalize, Undo, review loop with `renders()` in
  main.js: four views in one JPEG). Test without xe-agent: `tests/fake-agent.php` (how to start it at its top; advert in
  `$XDG_RUNTIME_DIR/phpxe-desktop/services/com.acidtumbleweed.xeagent.json`, `X-Phpxe-Secret`).
- Tests (keep green): `php tests/run.php` and `node tests/js.test.mjs`. Browser: the README's php -S line + Playwright
  with `--use-gl=swiftshader --enable-unsafe-swiftshader`.
