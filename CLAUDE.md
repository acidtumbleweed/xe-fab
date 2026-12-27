# xe-fab: notes for Claude

A phpxe-desktop app for parts to have made (it designs cases for boards so far; any STL can be viewed, exported and tracked) (README.md has the map). PHP 8.2+, phpxe templates (pages/, components/ →
build/ by `composer build`), plain ES modules in public/js (no build step, no packages), one JSON file per project.

- **Design** = plain JSON (`design.js`): `{format, board: {key, name, width, depth, thickness, tall, holes[], ports[]},
  case: {...CASE_DEFAULTS}, cutouts[]}`. `normalize()` is the one checker (clamps, reports `problems`); anything that
  writes a design (the JSON fold, .xefab files, later xe-agent) goes through it. A new case option = `CASE_DEFAULTS` +
  `RANGES` (numbers) + `enclosure.js` + the form (`design-form.js`) + README.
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
- AI comes later through xe-agent (see ../xe-shader for the pattern: copied `XeAgent.php` client, `AgentStatus`,
  tasks); not wired yet.
- Tests (keep green): `php tests/run.php` and `node tests/js.test.mjs`. Browser: the README's php -S line + Playwright
  with `--use-gl=swiftshader --enable-unsafe-swiftshader`.
