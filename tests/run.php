<?php

// xe-fab's server side: php tests/run.php (the browser code: node tests/js.test.mjs). Data goes to a temp folder.

require __DIR__ . '/../vendor/autoload.php';

use XeFab\Files;
use XeFab\NotFound;
use XeFab\Projects;

$data = sys_get_temp_dir() . '/xe-fab-test-' . bin2hex(random_bytes(4));
putenv('XEFAB_DATA=' . $data);
$passed = 0;
$failed = 0;

function test(string $name, callable $fn): void
{
    global $passed, $failed;
    try
    {
        $fn();
        $passed++;
        echo "ok   $name\n";
    }
    catch (\Throwable $e)
    {
        $failed++;
        echo "FAIL $name: " . $e->getMessage() . ' (' . basename($e->getFile()) . ':' . $e->getLine() . ")\n";
    }
}

function same(mixed $want, mixed $got, string $what = ''): void
{
    if ($want !== $got)
        throw new \RuntimeException(($what ? "$what: " : '') . 'wanted ' . var_export($want, true) . ', got ' . var_export($got, true));
}

function refused(callable $fn, string $words, string $class = \InvalidArgumentException::class): void
{
    try
    {
        $fn();
    }
    catch (\Throwable $e)
    {
        if (!$e instanceof $class || !str_contains($e->getMessage(), $words))
            throw new \RuntimeException('refused with ' . get_class($e) . ' "' . $e->getMessage() . '", not "' . $words . '"');
        return;
    }
    throw new \RuntimeException('not refused: ' . $words);
}

// A binary STL of one triangle.
function stl(): string
{
    return str_pad('test', 80, "\0") . pack('V', 1) . pack('f*', 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0) . "\0\0";
}

test('a case project is made, listed without its design, and read back with it', function () {
    $p = Projects::Create(['name' => "  Weather\x07 station ", 'kind' => 'case', 'design' => ['format' => 1, 'board' => ['key' => 'pi-5']]]);
    same('Weather  station', $p['name']);
    same('draft', $p['status']);
    $list = Projects::All();
    same(1, count($list));
    same(false, isset($list[0]['design']));
    same('pi-5', Projects::Get($p['id'])['design']['board']['key']);
});

test('updates change only what is given; the order is merged and checked', function () {
    $p = Projects::Create(['name' => 'Box', 'design' => ['x' => 1]]);
    $p = Projects::Update($p['id'], ['status' => 'ordered', 'order' => ['service' => 'JLC3DP', 'price' => '12.345', 'quantity' => 0]]);
    $p = Projects::Update($p['id'], ['order' => ['material' => 'PETG'], 'notes' => "line 1\nline 2"]);
    same('ordered', $p['status']);
    same('JLC3DP', $p['order']['service']);
    same('PETG', $p['order']['material']);
    same(12.35, $p['order']['price']);
    same(1, $p['order']['quantity']);
    same("line 1\nline 2", $p['notes']);
    refused(fn() => Projects::Update($p['id'], ['status' => 'lost']), 'status');
    refused(fn() => Projects::Update($p['id'], ['order' => ['orderedAt' => 'yesterday']]), 'date');
    refused(fn() => Projects::Update($p['id'], ['order' => ['link' => 'javascript:alert(1)']]), 'http');
});

test('a case needs a design; a model has none; other kinds are refused', function () {
    refused(fn() => Projects::Create(['name' => 'x', 'kind' => 'case']), 'design');
    refused(fn() => Projects::Create(['name' => 'x', 'kind' => 'drawing']), 'a case, a build or a model');
    $m = Projects::Create(['name' => 'Bracket', 'kind' => 'model']);
    refused(fn() => Projects::Update($m['id'], ['design' => []]), 'Only a case');
});

test('a model keeps its STL; duplicates copy it; delete removes both', function () {
    $m = Projects::Create(['name' => 'Bracket', 'kind' => 'model']);
    $m = Projects::SaveModel($m['id'], stl(), '/home/someone/bracket.stl');
    same('bracket.stl', $m['model']['file']);
    refused(fn() => Projects::SaveModel($m['id'], 'nonsense', 'x.stl'), 'not an STL');
    $c = Projects::Duplicate($m['id']);
    same('Bracket (copy)', $c['name']);
    same(stl(), file_get_contents(Projects::ModelFile($c['id'])));
    same(true, Projects::Delete($m['id']));
    same(false, is_file(Projects::ModelFile($m['id'])));
    refused(fn() => Projects::Get($m['id']), 'No such', NotFound::class);
    refused(fn() => Projects::Get('../../etc/passwd'), 'No such', NotFound::class);
});

test('files: each kind is checked by its content', function () {
    Files::Check('obj', "o Clip\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n");
    Files::Check('step', "ISO-10303-21;\nHEADER;");
    Files::Check('zip', "PK\x03\x04rest");
    refused(fn() => Files::Check('obj', 'hello'), 'not an OBJ');
    refused(fn() => Files::Check('step', 'solid x'), 'not a STEP');
});

test('files: only STL, 3MF and xe-fab designs pass the checks', function () {
    Files::Check('stl', stl());
    Files::Check('stl', "solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nendloop\nendfacet\nendsolid x\n");
    Files::Check('xefab', json_encode(['xefab' => 1, 'design' => []]));
    Files::Check('3mf', "PK\x03\x04....3D/3dmodel.model....");
    refused(fn() => Files::Check('stl', '<html>'), 'not an STL');
    refused(fn() => Files::Check('xefab', '{"design": {}}'), 'not an xe-fab');
    refused(fn() => Files::Check('3mf', 'PK'), 'not a 3MF');
    refused(fn() => Files::Check('exe', 'MZ'), 'Unknown');
});

test('files: only designs and models are read from a path', function () {
    $dir = getenv('XEFAB_DATA');
    file_put_contents("$dir/part.stl", stl());
    $r = Files::Read("$dir/part.stl");
    same('stl', $r['kind']);
    same(stl(), base64_decode($r['data']));
    refused(fn() => Files::Read('/etc/passwd'), 'xe-fab opens designs');
    file_put_contents("$dir/part.stp", "ISO-10303-21;\nHEADER;\nENDSEC;\n");
    same('step', Files::Read("$dir/part.stp")['kind']);
    file_put_contents("$dir/notes.zip", 'just text');
    refused(fn() => Files::Read("$dir/notes.zip"), 'not a zip');
    refused(fn() => Files::Read("$dir/missing.stl"), 'not there', NotFound::class);
    file_put_contents("$dir/fake.stl", 'not a model');
    refused(fn() => Files::Read("$dir/fake.stl"), 'not an STL');
});

test('a model keeps its file in its own format, and the settings of its parts', function () {
    $m = Projects::Create(['name' => 'Build', 'kind' => 'model']);
    $m = Projects::SaveModel($m['id'], "PK\x03\x04zipped", 'claude-build.zip');
    same('zip', $m['model']['format']);
    same(true, is_file(Projects::ModelFile($m['id'], 'zip')));
    refused(fn() => Projects::SaveModel($m['id'], 'x', 'build.exe'), 'STL, 3MF, OBJ, STEP or zip');
    $m = Projects::Update($m['id'], ['parts' => [['name' => ' Lid ', 'color' => '#FF8800', 'hidden' => 1], ['color' => 'red', 'evil' => '<x>'], 'junk']]);
    same(['name' => 'Lid', 'color' => '#ff8800', 'hidden' => true], (array)$m['parts'][0]);
    same([], (array)$m['parts'][1]);
    same(3, count($m['parts']));
    // A new file replaces the old one (another format) and forgets the parts' settings.
    $m = Projects::SaveModel($m['id'], stl(), 'claude-build.stl');
    same(false, is_file(Projects::ModelFile($m['id'], 'zip')));
    same([], $m['parts']);
    $c = Projects::Duplicate($m['id']);
    same('stl', $c['model']['format']);
});

test('the assistant: the design or ideas in a reply come out of its json block', function () {
    $d = XeFab\Assistant::Reply(['text' => "A honeycomb lid.\n```json\n{\"format\": 2, \"case\": {\"vents\": \"top\"}}\n```", 'stop' => 'end', 'cost_usd' => 0.01], true, 'chat');
    same('A honeycomb lid.', $d['text']);
    same('top', $d['design']['case']['vents']);
    $i = XeFab\Assistant::Reply(['text' => "Ideas:\n```json\n[{\"title\": \"Retro\", \"pitch\": \"Old radio.\", \"prompt\": \"Make it retro.\"}, {\"title\": \"No prompt\"}]\n```"], true, 'ideas');
    same(1, count($i['ideas']));
    same('Make it retro.', $i['ideas'][0]['prompt']);
    $bad = XeFab\Assistant::Reply(['text' => "Here.\n```json\n{not json\n```"], true, 'chat');
    same(false, isset($bad['design']));
    same(true, str_contains($bad['note'], 'valid JSON'));
    $cut = XeFab\Assistant::Reply(['text' => "Here it is.\n```json\n{\"format\": 2, \"case\": {", 'stop' => 'max_tokens'], true, 'chat');
    same('Here it is.', $cut['text']);
    same(true, str_contains($cut['note'], 'cut short'));
    // For a model, a block holds edits or sections to look at; anything else changes nothing.
    $e = XeFab\Assistant::Reply(['text' => "Moved it.\n```json\n{\"edits\": [{\"op\": \"cut\", \"at\": [0, 0, 0]}]}\n```"], false, 'chat');
    same([false, 1, 'Moved it.'], [isset($e['design']), count($e['edits']), $e['text']]);
    $look = XeFab\Assistant::Reply(['text' => "Let me look.\n```json\n{\"sections\": [{\"axis\": \"x\", \"at\": \"2.5\"}, {\"axis\": \"w\", \"at\": 1}]}\n```"], false, 'chat');
    same([['axis' => 'x', 'at' => 2.5]], $look['sections']);
    $other = XeFab\Assistant::Reply(['text' => "It's done.\n```json\n{\"a\": 1}\n```"], false, 'chat');
    same([false, false, true], [isset($other['design']), isset($other['edits']), str_contains($other['note'], 'nothing changed')]);
    // Part settings beside the edits: hidden, name, colour (anything else dropped).
    $ps = XeFab\Assistant::Reply(['text' => "Hid the nut.\n```json\n{\"edits\": [], \"parts\": [{\"part\": 6, \"hidden\": true, \"name\": \"Nut\"}, {\"part\": 1, \"color\": \"red\"}, {\"part\": 2, \"color\": \"#AABBCC\"}]}\n```"], false, 'chat');
    same([['part' => 6, 'hidden' => true, 'name' => 'Nut'], ['part' => 2, 'color' => '#aabbcc']], $ps['parts']);
    $only = XeFab\Assistant::Reply(['text' => "```json\n{\"a\": 1}\n```"], false, 'chat');
    same([true, true], [$only['error'], $only['retry']]);
    // All of the answer spent thinking: said plainly, kept out of later requests, asked again on a click.
    $empty = XeFab\Assistant::Reply(['text' => '', 'stop' => 'max_tokens'], false, 'chat');
    same([true, true, true], [$empty['error'], $empty['retry'], str_contains($empty['text'], 'ran out of room')]);
    same(true, str_contains(XeFab\Assistant::Reply(['text' => 'Half an ans', 'stop' => 'max_tokens'], false, 'chat')['note'], 'cut short'));
    same(true, XeFab\Assistant::Reply(['text' => '', 'stop' => 'refusal'], true, 'chat')['error']);
});

test('the assistant: conversations keep their pictures, checked by content, and go with the project', function () {
    $p = Projects::Create(['name' => 'Chatty', 'kind' => 'case', 'design' => ['format' => 2]]);
    $png = base64_encode("\x89PNG\r\n\x1A\n" . str_repeat("\0", 20));
    $name = XeFab\Chats::SaveImage($p['id'], 'data:image/png;base64,' . $png);
    same(1, preg_match('/^[0-9a-f]{16}\.png$/', $name));
    same(true, is_file(XeFab\Chats::ImagePath($p['id'], $name)));
    same('', XeFab\Chats::ImagePath($p['id'], '../../etc/passwd'));
    refused(fn() => XeFab\Chats::SaveImage($p['id'], 'data:image/png;base64,' . base64_encode('<svg onload=x>')), 'isn\'t a picture');
    refused(fn() => XeFab\Chats::SaveImage($p['id'], 'data:text/html;base64,PGI+'), 'JPEG, PNG');
    XeFab\Chats::Add($p['id'], ['role' => 'user', 'text' => 'Hello', 'images' => [$name]]);
    XeFab\Chats::Add($p['id'], ['role' => 'assistant', 'text' => 'Hi']);
    same(['Hello', 'Hi'], array_column(XeFab\Chats::Messages($p['id']), 'text'));
    Projects::Delete($p['id']);
    same([], XeFab\Chats::Messages($p['id']));
    same('', XeFab\Chats::ImagePath($p['id'], $name));
});

test('the assistant: a model\'s context lists its straight edges for rounding', function () {
    $p = Projects::Create(['name' => 'Edges', 'kind' => 'model']);
    $context = (new ReflectionMethod(XeFab\Assistant::class, 'Context'))->invoke(null, $p, ['parts' => [[
        'name' => 'Case', 'min' => [-16, -19.5, 0], 'max' => [16, 19.5, 60], 'size' => [32, 39, 60], 'volume' => 19660,
        'edges' => [['axis' => 'y', 'at' => [16, 60], 'from' => -16.5, 'to' => 16.5, 'corner' => 'outside', 'toward' => '+x+z', 'angle' => 90]],
        'corners' => [['axis' => 'z', 'at' => [16, 19.5], 'toward' => '+x+y', 'radius' => 3, 'from' => 0, 'to' => 60]],
    ]]]);
    same(true, str_contains($context, '- part 0: outside edge along y at x = 16, z = 60, from -16.5 to 16.5, toward +x+z, 90°'));
    same(true, str_contains($context, '- part 0: corner along z where x = 16 and y = 19.5 meet, radius about 3, from 0 to 60, toward +x+y'));
});

test('the assistant: asking again drops the failed answers, not the question', function () {
    $p = Projects::Create(['name' => 'Again', 'kind' => 'model']);
    XeFab\Chats::Add($p['id'], ['role' => 'user', 'text' => 'Make it face down']);
    XeFab\Chats::Add($p['id'], ['role' => 'assistant', 'text' => 'Ran out of room.', 'error' => true, 'retry' => true]);
    XeFab\Chats::DropFailed($p['id']);
    same(['Make it face down'], array_column(XeFab\Chats::Messages($p['id']), 'text'));
});

test('the assistant: without xe-agent the requests say so (503), and nothing is asked', function () {
    putenv('XDG_RUNTIME_DIR=' . sys_get_temp_dir() . '/xefab-no-agent-' . getmypid());
    $status = new XeFab\AgentStatus();
    same('off', $status->ForPage()['state']);
    $p = Projects::Create(['name' => 'Alone', 'kind' => 'case', 'design' => ['format' => 2]]);
    refused(fn() => XeFab\Assistant::Say($status, $p['id'], 'Make it pretty', [], []), 'isn\'t running', XeFab\AgentUnavailable::class);
    same([], XeFab\Chats::Messages($p['id']));
});

test('a model keeps its edits (a list of objects); a case has none; a new file clears them', function () {
    $p = Projects::Create(['name' => 'Cam', 'kind' => 'model']);
    $edit = ['name' => 'Hole', 'op' => 'cut', 'at' => [0, 0, 0]];
    same([$edit], Projects::Update($p['id'], ['edits' => [$edit]])['edits']);
    same([], Projects::Duplicate($p['id'])['edits'], 'a copy without the model file has nothing to edit');
    refused(fn() => Projects::Update($p['id'], ['edits' => ['a' => 1]]), 'must be a list');
    refused(fn() => Projects::Update($p['id'], ['edits' => [[1, 2]]]), 'is an object');
    refused(fn() => Projects::Update($p['id'], ['edits' => array_fill(0, 61, $edit)]), '60 edits');
    $case = Projects::Create(['name' => 'Box', 'kind' => 'case', 'design' => ['format' => 2]]);
    refused(fn() => Projects::Update($case['id'], ['edits' => []]), 'Only a model');
    $stl = str_repeat("\0", 80) . pack('V', 1) . str_repeat("\0", 50);
    same([], Projects::SaveModel($p['id'], $stl, 'cam.stl')['edits']);
});

test('a build keeps its recipe as its design; the assistant reads and writes it', function () {
    $recipe = ['format' => 1, 'parts' => [['name' => 'Pawn', 'shapes' => [['shape' => 'sphere', 'r' => 5]]]]];
    $p = Projects::Create(['name' => 'Pawn', 'kind' => 'build', 'design' => $recipe]);
    same(['build', $recipe], [$p['kind'], $p['design']]);
    same('fine', Projects::Update($p['id'], ['design' => ['detail' => 'fine'] + $recipe])['design']['detail']);
    refused(fn() => Projects::Create(['name' => 'Bare', 'kind' => 'build']), 'needs a design');
    refused(fn() => Projects::Update($p['id'], ['edits' => []]), 'Only a model');
    same('build', Projects::Duplicate($p['id'])['kind']);
    // A reply's recipe: wrapped, or written bare; with parts settings; never for a case or a model.
    $wrapped = XeFab\Assistant::Reply(['text' => "A pawn.\n```json\n{\"build\": {\"format\": 1, \"parts\": [{\"name\": \"P\", \"shapes\": []}]}, \"parts\": [{\"part\": 0, \"color\": \"#112233\"}]}\n```"], 'build', 'chat');
    same(['P', [['part' => 0, 'color' => '#112233']], 'A pawn.'], [$wrapped['build']['parts'][0]['name'], $wrapped['parts'], $wrapped['text']]);
    $bare = XeFab\Assistant::Reply(['text' => "```json\n{\"format\": 1, \"parts\": [{\"name\": \"Q\", \"shapes\": [{\"shape\": \"box\"}]}]}\n```"], 'build', 'chat');
    same(['Q', 'Here it is.'], [$bare['build']['parts'][0]['name'], $bare['text']]);
    same(false, isset(XeFab\Assistant::Reply(['text' => "x\n```json\n{\"build\": {\"parts\": []}}\n```"], false, 'chat')['build']), 'a model takes no recipe');
    $look = XeFab\Assistant::Reply(['text' => "Let me see.\n```json\n{\"sections\": [{\"axis\": \"z\", \"at\": 10}]}\n```"], 'build', 'chat');
    same([['axis' => 'z', 'at' => 10.0]], $look['sections']);
    // Its context: the recipe, what the app noticed, the parts as made.
    $context = (new ReflectionMethod(XeFab\Assistant::class, 'Context'))->invoke(null, $p, ['design' => $recipe, 'problems' => ['Pawn shape 1: sphere needs r'], 'parts' => [['name' => 'Pawn', 'min' => [-5, -5, 0], 'max' => [5, 5, 10], 'size' => [10, 10, 10], 'volume' => 523.6]]]);
    foreach (['--- current recipe ---', '"shape":"sphere"', '- Pawn shape 1: sphere needs r', '- part 0 "Pawn": from (-5, -5, 0) to (5, 5, 10), size 10 x 10 x 10, 0.52 cm3'] as $want)
        same(true, str_contains($context, $want), $want);
    // Its prompt carries the shapes, the making notes and the whole weapons rule.
    $system = (new ReflectionMethod(XeFab\Assistant::class, 'System'))->invoke(null, 'build');
    foreach (['A BUILD is a recipe of shapes', 'ball joint', 'Weapons:', 'clearly miniature', 'never a separate part'] as $want)
        same(true, str_contains($system, $want), $want);
    // With the page's library: how to use it, the packs, and still the whole weapons rule, last.
    $rule = (new ReflectionClassConstant(XeFab\Assistant::class, 'WEAPONS'))->getValue();
    $with = (new ReflectionMethod(XeFab\Assistant::class, 'System'))->invoke(null, 'build', 'PACK people (People): ...');
    foreach (['THE LIBRARY:', 'PACK people (People)', 'grip_holds'] as $want)
        same([true, false], [str_contains($with, $want), str_contains($system, $want)], $want);
    same(true, str_ends_with($with, $rule));
    foreach (['case', 'model'] as $kind)
        same(true, str_contains((new ReflectionMethod(XeFab\Assistant::class, 'System'))->invoke(null, $kind), 'Weapons:'), $kind);
});

exec('rm -rf ' . escapeshellarg($data));
echo "\n$passed passed, $failed failed\n";
exit($failed ? 1 : 0);
