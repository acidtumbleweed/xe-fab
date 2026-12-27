<?php
// A stand-in for xe-agent's local API, to try the Assistant tab without xe-agent or a model (answers are canned):
//
//   export XDG_RUNTIME_DIR=$(mktemp -d); mkdir -p $XDG_RUNTIME_DIR/phpxe-desktop/services
//   php -S 127.0.0.1:8199 tests/fake-agent.php &
//   echo '{"id":"com.acidtumbleweed.xeagent","url":"http://127.0.0.1:8199","secret":"fake-secret","pid":'$!'}' \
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
