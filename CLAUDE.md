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
- **Files** (`files.js`): binary STL out, STL in (binary/ASCII), 3MF out (stored zip, indexed mesh, millimetres).
  Exports use the print layout (`lidForPrinting`: the lid upside down beside the base).
- **Server** (`src/App.php`, API list at its top): projects (`Projects.php`, temp file + rename, ids 16 hex), model
  STLs in `models/`. Paths on disk only from dialogs answered in PHP (`Files::Save/Open`) or the install's openUrl
  (`/open?path=` → the page → POST /files/import), and only .stl/.3mf/.xefab, checked by content. Data folder =
  phpxe-desktop's, else storage/, `XEFAB_DATA` overrides. No mbstring.
- Text from projects goes in with textContent (`dom.js` `el()`).
- AI comes later through xe-agent (see ../xe-shader for the pattern: copied `XeAgent.php` client, `AgentStatus`,
  tasks); not wired yet.
- Tests (keep green): `php tests/run.php` and `node tests/js.test.mjs`. Browser: the README's php -S line + Playwright
  with `--use-gl=swiftshader --enable-unsafe-swiftshader`.
