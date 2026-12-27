<?php
// A stand-in for xe-agent's local API, to try the Assistant tab without xe-agent or a model (answers are canned):
//
//   export XDG_RUNTIME_DIR=$(mktemp -d); mkdir -p $XDG_RUNTIME_DIR/phpxe-desktop/services
//   php -S 127.0.0.1:8199 tests/fake-agent.php &
//   echo '{"id":"com.acidtumbleweed.xeagent","name":"xe-agent","url":"http://127.0.0.1:8199","secret":"fake-secret","paths":["/v1/"],"pid":'$!'}' \
//     > $XDG_RUNTIME_DIR/phpxe-desktop/services/com.acidtumbleweed.xeagent.json
//   chmod 600 $XDG_RUNTIME_DIR/phpxe-desktop/services/*.json
//   php -S 127.0.0.1:8191 -t public public/index.php     (in the same shell, so it sees XDG_RUNTIME_DIR)
//
// Every request is appended to requests.jsonl beside this file's working copy ($FAKE_AGENT_LOG overrides): what
// xe-fab sends (system prompt, turns, pictures) can be read there.
$log = getenv('FAKE_AGENT_LOG') ?: sys_get_temp_dir() . '/xefab-fake-agent.jsonl';
$body = json_decode(file_get_contents('php://input'), true) ?? [];
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
file_put_contents($log, json_encode(['path' => $path, 'secret' => $_SERVER['HTTP_X_PHPXE_SECRET'] ?? '', 'key' => $_SERVER['HTTP_X_XE_AGENT_KEY'] ?? '', 'body' => $body]) . "\n", FILE_APPEND);
header('Content-Type: application/json');
if (($_SERVER['HTTP_X_PHPXE_SECRET'] ?? '') !== 'fake-secret') { http_response_code(403); echo '{"error":{"type":"blocked","message":"no"}}'; return; }
if ($path === '/v1/hello') { echo json_encode(['app' => $body['app'], 'status' => 'allowed', 'tasks' => $body['tasks'], 'key' => 'fake-key']); return; }
if ($path === '/v1/status') { echo json_encode(['status' => 'allowed', 'abilities' => ['vision' => true, 'schema' => true], 'levels' => ['medium' => true]]); return; }
if ($path !== '/v1/chat') { http_response_code(404); echo '{"error":{"type":"bad_request","message":"?"}}'; return; }
$last = end($body['messages']);
$text = ''; $images = 0;
foreach ($last['content'] as $c) { if ($c['type'] === 'text') $text .= $c['text']; else $images++; }
preg_match('/--- current design ---\n(.*?)\n\n/s', $text, $m);
$design = json_decode($m[1] ?? '{}', true) ?: [];
$reply = function ($t) { echo json_encode(['text' => $t, 'stop' => 'end', 'effort' => 'high', 'cost_usd' => 0.0123, 'usage' => []]); };
if ($body['task'] === 'ideas') {
  $reply("Three directions:\n```json\n" . json_encode([
    ['title' => 'Honeycomb station', 'pitch' => 'A hex-grilled lid that breathes.', 'prompt' => 'Honeycomb vents in the lid, WEATHER engraved, ears.'],
    ['title' => 'Mountain silhouette', 'pitch' => 'A mountain range engraved across the lid.', 'prompt' => 'Engrave a mountain polygon across the lid.'],
    ['title' => 'Retro radio', 'pitch' => 'Round speaker grille and raised badge.', 'prompt' => 'Round hole grille, raised badge on the front.'],
  ]) . "\n```"); return;
}
// FAKE_AGENT_EMPTY_ONCE=<file>: the first request comes back empty, all its room spent thinking (then <file> exists).
if (($once = getenv('FAKE_AGENT_EMPTY_ONCE')) && !file_exists($once) && $path === '/v1/chat') {
  touch($once);
  echo json_encode(['text' => '', 'stop' => 'max_tokens', 'effort' => 'high', 'cost_usd' => 0.32, 'usage' => []]); return;
}
if ($body['task'] === 'build') {
  // A little original robot in three parts: a body with a socket, a head on a peg, and an arm on a ball.
  $reply("A friendly little robot in three pieces: the body with a 4.4 mm socket, the head on a 4 mm peg and one arm on a 6 mm ball. Check the fit on your printer.\n```json\n" . json_encode(['build' => ['format' => 1, 'detail' => 'draft', 'parts' => [
    ['name' => 'Body', 'color' => '#5a9bdc', 'shapes' => [
      ['name' => 'Torso', 'shape' => 'box', 'size' => [22, 16, 24], 'round' => 4, 'at' => [0, 0, 16]],
      ['name' => 'Feet', 'shape' => 'box', 'size' => [8, 12, 5], 'round' => 1.5, 'at' => [6, 1, 2.5], 'mirror' => 'x', 'blend' => 1.5],
      ['name' => 'Neck socket', 'shape' => 'cylinder', 'r' => 2.2, 'h' => 6, 'at' => [0, 0, 26], 'op' => 'cut'],
      ['name' => 'Arm socket', 'shape' => 'sphere', 'r' => 3.15, 'at' => [11, 0, 20], 'op' => 'cut'],
      ['name' => 'Panel', 'shape' => 'text', 'text' => 'R1', 'size' => 5, 'depth' => 1.2, 'at' => [0, -8, 16], 'turn' => [90, 0, 0], 'op' => 'cut'],
    ]],
    ['name' => 'Head', 'color' => '#e8964a', 'shapes' => [
      ['name' => 'Dome', 'shape' => 'lathe', 'profile' => [[0, 0], [9, 0], [9, 7], [6, 11], [0, 12]], 'at' => [30, 0, 4]],
      ['name' => 'Eyes', 'shape' => 'sphere', 'r' => 1.6, 'at' => [33, -8.4, 11], 'mirror' => 'x', 'op' => 'cut'],
      ['name' => 'Peg', 'shape' => 'cylinder', 'r' => 2, 'h' => 5, 'round' => 0.4, 'at' => [30, 0, 2.5]],
    ]],
    ['name' => 'Arm', 'color' => '#6cc070', 'shapes' => [
      ['name' => 'Ball', 'shape' => 'sphere', 'r' => 3, 'at' => [-30, 0, 3]],
      ['name' => 'Upper', 'shape' => 'capsule', 'from' => [-30, 0, 3], 'to' => [-30, 14, 3], 'r' => 2.2, 'r2' => 2.6, 'blend' => 1],
    ]],
  ]]]) . "\n```"); return;
}
if ($body['task'] === 'review' && str_contains($body['system'], 'made it from the recipe')) { $reply('GOOD'); return; }
if ($body['task'] === 'edit') {
  // A model: first it asks to see sections, then it moves the stand-in camera case's tripod nut to the bottom.
  if (!str_contains($text, 'sections you asked for')) {
    $reply("I'll check the back wall and the floor before cutting.\n```json\n{\"sections\": [{\"axis\": \"x\", \"at\": 0}, {\"axis\": \"z\", \"at\": 30}]}\n```"); return;
  }
  $nut = str_contains($text, '- part 1 ');
  $moveNut = $nut ? [['name' => 'Nut into the floor trap', 'part' => 1, 'op' => 'move', 'turn' => ['axis' => 'x', 'angle' => 90], 'by' => [0, -16.8, -27.2]]] : [];
  $parts = $nut ? ['parts' => [['part' => 1, 'name' => '1/4-20 nut (hardware)'], ['part' => 0, 'name' => 'Camera case']]] : [];
  $reply("The nut pocket is in a boss on the back wall, so:\n\n- **Filled** the old pocket and its hole flush with the back.\n- **Added** a boss inside the floor and cut a 1/4\"-20 nut trap and screw hole from below.\n\nCheck the nut is 11.1 mm across the flats.\n```json\n" . json_encode(['edits' => [
    ['name' => 'Fill old nut pocket', 'part' => 0, 'op' => 'add', 'go' => 'in', 'shape' => 'circle', 'at' => [0, 19.5, 30], 'facing' => '+y', 'width' => 14, 'height' => 14, 'depth' => 6.5],
    ['name' => 'Floor boss', 'part' => 0, 'op' => 'add', 'shape' => 'circle', 'at' => [0, 0, 2], 'facing' => '+z', 'width' => 20, 'height' => 20, 'depth' => 6],
    ['name' => 'Tripod nut trap', 'part' => 0, 'op' => 'cut', 'shape' => 'hex', 'at' => [0, 0, 0], 'facing' => '-z', 'width' => 12.8, 'height' => 11.1, 'depth' => 6],
    ['name' => 'Tripod screw hole', 'part' => 0, 'op' => 'cut', 'shape' => 'circle', 'at' => [0, 0, 0], 'facing' => '-z', 'width' => 6.6, 'height' => 6.6, 'depth' => 8],
    ...$moveNut,
  ]] + $parts) . "\n```"); return;
}
if ($body['task'] === 'review' && str_contains($body['system'], 'checking your own edits')) { $reply('GOOD'); return; }
if ($body['task'] === 'review') {
  $n = count(array_filter(file($log), fn($l) => str_contains($l, '"task":"review"')));
  if ($n >= 2) { $reply('GOOD'); return; }
  $design['marks'][0]['v'] = ($design['marks'][0]['v'] ?? 0) - 4;
  $reply("The label sat too close to the vents; I moved it down.\n```json\n" . json_encode($design) . "\n```"); return;
}
// design
$design['case']['vents'] = 'top'; $design['case']['ventPattern'] = 'hex'; $design['case']['ventWidth'] = 3; $design['case']['ears'] = true;
$design['marks'] = [
  ['name' => 'Label', 'face' => 'top', 'mode' => 'engrave', 'shape' => 'text', 'text' => 'WEATHER', 'u' => 0, 'v' => 14, 'height' => 6],
  ['name' => 'Peaks', 'face' => 'top', 'mode' => 'engrave', 'shape' => 'polygon', 'u' => -18, 'v' => -16, 'points' => [[0,0],[6,7],[10,3],[15,9],[22,0]], 'depth' => 0.6],
  ['name' => 'Grip', 'face' => 'left', 'mode' => 'raise', 'shape' => 'slot', 'u' => 0, 'v' => 8, 'width' => 1.2, 'height' => 8, 'depth' => 0.8, 'repeat' => ['cols' => 5, 'rows' => 1, 'du' => 3, 'dv' => 0]],
];
$reply("I saw {$images} picture(s). A honeycomb lid with WEATHER engraved and a mountain line, raised grip ribs on the left and screw ears.\n```json\n" . json_encode($design) . "\n```");
