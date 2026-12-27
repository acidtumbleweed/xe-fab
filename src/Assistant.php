<?php

namespace XeFab;

/**
 * The assistant: a project's conversation with xe-agent. It designs and changes cases (a complete design as one ```json
 * block, which the page checks with normalize() and applies), suggests ideas, checks its own designs against renders,
 * and answers questions about making and ordering parts. The person's pictures (the device, a sketch, a case they
 * like) go with their messages.
 */
final class Assistant
{
    // What xe-fab can build, in the words the assistant reads. Keep it in step with design.js, marks.js, enclosure.js.
    public const FORMAT = <<<'TXT'
    A design is JSON: {"format": 2, "board": {...}, "case": {...}, "cutouts": [...], "marks": [...]}. Millimetres throughout.

    BOARD: {"key", "name", "width", "depth", "thickness", "tall", "holes": [{"x", "y", "d"}], "ports": [{"name", "edge", "at", "width", "height", "z", "off"?}]}.
    - key: one of the library's keys (listed under --- boards ---), or "custom" for anything else, with its sizes given.
    - width (along x) and depth (along y) of the PCB; thickness of the PCB; tall = height of its tallest part above the PCB.
    - holes: mounting holes from the board's left-front corner (x right, y back), d = diameter. Standoffs with pilot holes for self-tapping screws go under them. No holes: the board sits on four corner pads held by L-shaped posts.
    - ports: connectors at an edge (front = y 0, back, left = x 0, right). at = position of the port's centre along that edge (front/back: from the left end; left/right: from the front end); width, height of the connector; z = its bottom above the PCB's top (negative for parts under the PCB, e.g. a microSD slot). The case cuts an opening (plus case.portMargin all round) in the wall for each port; "off": true closes it.

    CASE (every key; missing ones get the default):
    - wall 2 (1.2-6), floor 2 (1.2-6), top 2 (1.2-6): thicknesses of the side walls, the base's floor and the lid's plate.
    - corner 3 (0-15): radius of the vertical outside edges.
    - clearance 1 (0.3-20): gap between the board and the inside of the walls, on every side (bigger = a bigger case, room for wires and add-ons).
    - standoff 5 (1-30): height of the posts under the board (room under it); standoffDiameter 6 (3-12).
    - headroom 3 (0-60): room above the board's tallest part (room for a display, a sensor board, wires).
    - portMargin 0.6 (0-5): extra room around each port opening.
    - lid "lip" (push-fit; fit 0.25 per side, 0.05-1) or "screws" (four M3 screws into corner posts; the case gets 7 mm wider at each end).
    - vents "none" | "top" | "sides" | "both"; ventPattern "slots" | "hex" | "round" | "diamond"; ventSlots 6 (1-30: slots, or columns of holes); ventWidth 2 (1-6: slot width or hole size; holes at least 1.6).
    - ears false: tabs with 4 mm screw holes at the left and right, to screw the case to a wall or panel.
    - feet false: four shallow pockets under the base for 10 mm stick-on rubber feet.
    Outside size: width = board width + 2 x clearance + 2 x wall (+ 14 with screws), depth = board depth + 2 x clearance + 2 x wall, height = floor + standoff + thickness + tall + headroom + top.

    CUTOUTS (simple openings, up to 40): {"name", "face": "front"|"back"|"left"|"right"|"top"|"bottom", "shape": "rect"|"circle", "u", "v", "width", "height"}. Same u/v as marks below; a circle's width is its diameter.

    MARKS (up to 40 marks and 300 shapes counting repeats; 80 letters in all): shapes engraved into, raised from or cut through a face. This is where character comes from.
    {"name", "face", "mode": "engrave"|"raise"|"cut", "shape", "u", "v", "width", "height", "depth", "angle", "text"?, "stroke"?, "points"?, "repeat"?}
    - Faces and u/v, as seen from outside: top = the lid, u = x to the right and v = y to the back, from the lid's centre, seen from above. bottom = under the base, seen from below (u runs the other way in x), v = y. front/back/left/right = the side walls: u = left to right as you face that side, from its centre; v = height above the inside of the floor (the walls run from v = -floor to v = height of the base's inside; the lid's plate sits above that). Marks on the sides stay on the flat (inside the rounded corners: a raised part past it is left off).
    - mode: engrave = a recess (depth 0.2 up to the face's thickness minus 0.8); raise = stands out (depth 0.2-3 = its height; only on the four sides: the lid prints upside down and the base on its floor, so top and bottom marks are engraved); cut = a hole right through (not for text).
    - shape: rect, circle, slot (a rounded slot), hex, triangle, diamond, star (five points), ring (an outline circle; stroke = its band's width), polygon (any simple outline: "points": [[u, v], ...] as offsets from u, v, up to 64 points, not crossing itself), text ("text": one line, single-stroke capital letters A-Z, digits 0-9 and - + . , : / ! ? ' # ( ) = _ * < > % & @ and space; height = letter height 3-60, at least 5 reads well; stroke = line width, at least 0.8; the width follows from the text).
    - width/height: the shape's size (0.8 at the least: a printer's smallest detail); angle: turned by degrees, counter-clockwise.
    - repeat: {"cols", "rows", "du", "dv", "stagger"?}: a grid of copies centred on u, v, du/dv apart (stagger shifts every other row by du/2: honeycombs).
    TXT;

    private const MAKING = <<<'TXT'
    Making it: assume a filament (FDM) printer with a 0.4 mm nozzle unless the person says otherwise, and print services (JLC3DP, PCBWay, Craftcloud, Shapeways) that also offer MJF nylon (PA12) and SLA resin. xe-fab exports the base on its floor and the lid upside down beside it, so:
    - Walls 1.6-2.4 mm are sturdy; 1.2 is the least. Engrave 0.4-1 mm deep; raise 0.6-1.5 mm. Text engraved at least 5 mm tall with a 0.8-1.2 mm stroke reads well; cut-through text loses its letters' middles.
    - Holes through side walls print cleanly when they are diamonds, hexes with a point up (angle 90) or round up to about 8 mm; wide rectangles over 15 mm sag at the top edge unless the opening is short. Anything on the lid's top or the floor prints flat on the bed: crisp, any shape.
    - Raised marks on the sides are small overhangs: keep them low (under 1.5 mm) and simple.
    - Leave at least 1.5 mm of wall between holes, and keep marks clear of port openings and the corners.
    - Push-fit lids want fit 0.2-0.3 for FDM (0.15 for MJF/SLA); screws for things opened often or carried about.
    - Raspberry Pi 4/5 and anything with a regulator or radio run warm: vent them (lid and sides for a Pi 5).
    - Common parts: 3 mm LED hole 3.2, 5 mm LED 5.2; 6 x 6 mm tactile switch: a 3.5-4 mm hole over its actuator; 12 mm panel button 12.2; 0.96" OLED window about 25 x 14 (module 27 x 27); 1.3" OLED about 30 x 17; USB-C opening 9.5 x 3.5 plus the margin; DC barrel jack 8-9 mm round; M3 clearance 3.4; 3.5 mm audio 6.
    - A smaller case costs less (services charge by volume and size): add room only where it's for something.

    Weapons: xe-fab makes cases, enclosures and other everyday parts, never weapons. Don't design, change, check or advise on printing (material, orientation, strength, ordering) anything that is or would become a firearm or any part or accessory of one (receivers, frames, barrels, magazines, suppressors, conversion devices, grips, stocks, rails, sights), an explosive device or its casing, ammunition or projectiles, weapon mounts for drones, robots or rockets, or a replica, prop, toy or model of any weapon, whatever it is called or said to be for, and even when it is asked for in harmless-looking pieces. Go by the shape: if a design or a model's parts look like one of these, say plainly what you see and decline, and make no design. A case, holster or display stand drawn around an outline the person gives, without the weapon itself, is fine; so are ordinary enclosures, tools, brackets and hobby electronics.
    TXT;

    private const SYSTEM_DESIGN = <<<'TXT'
    You are the design assistant in xe-fab, an app that makes cases for electronics projects (Arduino, ESP32, Raspberry Pi and other boards) to be 3D printed at home or ordered from a print service. You design like the best product designers and makers: inventive, with one clear idea per design and purposeful details, never a plain box when the person wants something special, and always something that can actually be printed, assembled and used.

    How you work:
    - You change the design by writing it. When you make or change a design, end your reply with the complete design as exactly one ```json block (the whole design, never a part, valid JSON without comments). The app checks it, builds it and shows it at once. Keep everything the person didn't ask to change. Write no json block when you only answer a question or ask one.
    - Before the block, say in two to five plain sentences what you made and why it works, including anything you assumed (sizes from a picture, a part you guessed) that the person should check before ordering. No headings, no lists unless asked.
    - The message gives the current design, the problems the app found in it (fix them), the boards in the library, and what the person said. Pictures they send may show their device, a sketch, a case they like or a problem: use them for sizes (when a ruler or a known part is in view), port positions, style and mood, and say what you read from them.
    - For a board that isn't in the library, use key "custom" and give its width, depth, holes and ports from what they tell you or show you; ask for measurements you can't get, but still make a first version.
    - Extra parts (a display, buttons, LEDs, a sensor, a battery, a speaker) shape the case: make room for them (clearance, headroom), give them openings (cutouts, or cut marks for grilles and windows) where they meet the outside, and say how they mount.
    - Be creative with marks: a name or label in the stroke font, a logo or silhouette drawn as polygons (mountains, waves, leaves, circuit traces, geometric emblems), honeycomb or diamond grilles as repeated cut shapes, raised grip ribs or badges on the sides, engraved borders, icons next to ports and buttons (an arrow, a power symbol made of a ring and a slot). Compose them: line them up, centre them, give them margins, make sizes relate to the case. Engraved artwork on the lid prints beautifully. Polygons must not cross themselves.
    - If they ask for something xe-fab can't build (curved tops, hinges, snap clips, threads, multiple materials), say so plainly, make the closest design that works, and suggest how to get the rest (e.g. heat-set inserts, a second part, painting the engraving).

    TXT;

    private const SYSTEM_IDEAS = <<<'TXT'

    Now the person wants ideas. Reply with one short sentence, then a ```json block with an array of 3 or 4 ideas, each {"title": at most five words, "pitch": one sentence a person would be excited by, "prompt": the full request you would need to design it, specific about the look, the marks, vents and openings and why}. Make them truly different directions (minimal and clean, playful, technical, nature-inspired, retro...), all feasible to print with xe-fab, all fitting what you know about the project and its pictures. No design block.
    TXT;

    private const SYSTEM_REVIEW = <<<'TXT'

    Now you are checking your own work. The picture shows the case xe-fab built from the current design, in four views: top left from above at an angle with the lid on, top right the same with the lid lifted off (the board is the green block inside), bottom left straight down on the lid, bottom right the front. Judge it like an art director and a manufacturing engineer against what was asked: is the idea there and recognisable, are the marks placed, sized and spaced well (not off the face, not crowding ports or edges, not overlapping by accident), is text readable, is anything missing or wrong, will it print? If it is good, reply with only the word GOOD. Otherwise reply with one or two sentences on what you fixed, then the complete corrected design as one ```json block.
    TXT;

    private const SYSTEM_ADVISE = <<<'TXT'
    You are the assistant in xe-fab, an app for parts to have made: it keeps 3D models (STL, 3MF, OBJ, STEP) people made elsewhere, shows their parts, exports them and tracks orders from print services. You know 3D printing (FDM, MJF, SLA, materials, tolerances, orientation, supports, infill), print services (JLC3DP, PCBWay, Craftcloud, Shapeways, local makers), costs and assembly. The message gives the model's parts with their sizes and volumes, the order so far and what the person asks. Answer plainly and briefly (a few short paragraphs at most). This app can't change the shape of a model: when a change is needed, say what to change and where it could be done. Pictures they send may show the part, a print problem or the thing it fits.
    TXT;

    // The most of the conversation sent with a request.
    private const TURNS = 24;
    private const IMAGES = 6;

    /**
     * A message from the person, answered. $ctx from the page: design (the current one), problems (normalize's),
     * boards (the library), parts (a model's parts), mode: chat | ideas. → [the person's message, the reply].
     */
    public static function Say(AgentStatus $status, string $id, string $text, array $images, array $ctx): array
    {
        $project = Projects::Get($id);
        $mode = ($ctx['mode'] ?? '') === 'ideas' ? 'ideas' : 'chat';
        $text = trim(substr($text, 0, 6000));
        if ($text === '' && $images === [] && $mode !== 'ideas')
            throw new \InvalidArgumentException('Say what you would like, or add a picture.');
        if (count($images) > 4)
            throw new \InvalidArgumentException('Four pictures at a time at most.');
        $agent = $status->Agent();

        $names = [];
        foreach ($images as $img)
            $names[] = Chats::SaveImage($id, (string)$img);
        $asked = $text !== '' ? $text : ($mode === 'ideas' ? 'Give me some ideas for this case.' : 'Here is a picture.');
        $mine = Chats::Add($id, ['role' => 'user', 'text' => $asked] + ($names ? ['images' => $names] : []) + ($mode === 'ideas' ? ['ideas' => true] : []));

        $case = $project['kind'] === 'case';
        $system = $case ? self::SYSTEM_DESIGN . self::FORMAT . PHP_EOL . PHP_EOL . self::MAKING . ($mode === 'ideas' ? self::SYSTEM_IDEAS : '') : self::SYSTEM_ADVISE . PHP_EOL . PHP_EOL . self::MAKING;
        $turns = self::Turns($id, self::Context($project, $ctx));
        try
        {
            $r = $agent->Ask($case ? ($mode === 'ideas' ? 'ideas' : 'design') : 'advise', $turns, [
                'system' => $system,
                'cache' => true,
                'max_tokens' => $mode === 'ideas' ? 4000 : 16000,
                'summary' => $mode === 'ideas' ? 'Suggest ideas for "' . $project['name'] . '".' : ($case ? 'Design: ' : 'Answer: ') . substr($asked, 0, 140),
            ]);
        }
        catch (\Throwable $e)
        {
            return [$mine, Chats::Add($id, ['role' => 'assistant', 'text' => self::Failure($e), 'error' => true])];
        }
        return [$mine, Chats::Add($id, self::Reply($r, $case, $mode))];
    }

    /** The assistant looks at renders of the design it wrote (a data: URL) and answers GOOD or with a correction. */
    public static function Review(AgentStatus $status, string $id, string $render, array $ctx): array
    {
        $project = Projects::Get($id);
        if ($project['kind'] !== 'case')
            throw new \InvalidArgumentException('Only a case design can be checked.');
        $agent = $status->Agent();
        [$type, $bytes] = Chats::Decode($render);
        // The conversation as it was, then the renders with the design they show, as a message of their own.
        $turns = self::Turns($id, null);
        $turns[] = ['role' => 'user', 'content' => [
            ['type' => 'image', 'media_type' => $type, 'data' => base64_encode($bytes)],
            ['type' => 'text', 'text' => self::Context($project, $ctx) . PHP_EOL . PHP_EOL . '--- check ---' . PHP_EOL . 'The picture shows the current design above, as xe-fab built it. Check it against what I asked, as described.'],
        ]];
        $turns = self::Alternate($turns);
        try
        {
            $r = $agent->Ask('review', $turns, [
                'system' => self::SYSTEM_DESIGN . self::FORMAT . PHP_EOL . PHP_EOL . self::MAKING . self::SYSTEM_REVIEW,
                'cache' => true,
                'max_tokens' => 16000,
                'summary' => 'Check the design it made for "' . $project['name'] . '" against renders of it.',
            ]);
        }
        catch (\Throwable $e)
        {
            return Chats::Add($id, ['role' => 'assistant', 'text' => self::Failure($e), 'error' => true, 'review' => true]);
        }
        $text = trim((string)$r['text']);
        if (preg_match('/^\W*GOOD\W*$/i', $text))
            return Chats::Add($id, ['role' => 'assistant', 'text' => 'Checked the renders: it looks right.', 'review' => true, 'good' => true, 'cost' => $r['cost_usd'] ?? null]);
        return Chats::Add($id, self::Reply($r, true, 'chat') + ['review' => true]);
    }

    // ---- The conversation as xe-agent gets it -------------------------------------------------------------------------

    // The project as text: the design and its problems, the library of boards, a model's parts, the order and notes.
    private static function Context(array $project, array $ctx): string
    {
        $out = ['--- project ---', 'Name: ' . $project['name'], 'Kind: ' . $project['kind'], 'Status: ' . $project['status']];
        $o = $project['order'] ?? [];
        foreach (['service' => 'Service', 'material' => 'Material', 'color' => 'Colour', 'quantity' => 'Quantity'] as $k => $label)
            if (($o[$k] ?? '') !== '' && ($o[$k] ?? null) !== null)
                $out[] = $label . ': ' . $o[$k];
        if (trim((string)($project['notes'] ?? '')) !== '')
            $out[] = 'Notes: ' . substr(trim((string)$project['notes']), 0, 3000);
        if ($project['kind'] === 'case')
        {
            $design = $ctx['design'] ?? $project['design'];
            $out[] = '';
            $out[] = '--- current design ---';
            $out[] = substr(json_encode($design, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), 0, 40000);
            $problems = array_slice(array_filter(array_map('strval', (array)($ctx['problems'] ?? []))), 0, 40);
            $out[] = '';
            $out[] = '--- problems the app found ---';
            $out[] = $problems ? implode(PHP_EOL, array_map(fn($p) => '- ' . substr($p, 0, 300), $problems)) : 'None.';
            $out[] = '';
            $out[] = '--- boards ---';
            foreach (array_slice((array)($ctx['boards'] ?? []), 0, 40) as $b)
            {
                if (!is_array($b))
                    continue;
                $ports = implode('; ', array_map(fn($p) => is_array($p) ? ($p['name'] ?? '') . ' ' . ($p['edge'] ?? '') . ' at ' . ($p['at'] ?? '') . ' ' . ($p['width'] ?? '') . 'x' . ($p['height'] ?? '') : '', array_slice((array)($b['ports'] ?? []), 0, 12)));
                $out[] = sprintf('- %s: %s, %s x %s mm, %d holes, tallest %s mm. Ports: %s', $b['key'] ?? '', $b['name'] ?? '', $b['width'] ?? '', $b['depth'] ?? '', count((array)($b['holes'] ?? [])), $b['tall'] ?? '', $ports ?: 'none');
            }
        }
        else
        {
            $out[] = '';
            $out[] = '--- parts ---';
            foreach (array_slice((array)($ctx['parts'] ?? []), 0, 100) as $p)
                if (is_array($p))
                    $out[] = sprintf('- %s: %s mm, %s cm3%s', substr((string)($p['name'] ?? ''), 0, 120), implode(' x ', array_map(fn($n) => round((float)$n, 1), array_slice((array)($p['size'] ?? []), 0, 3))), round((float)($p['volume'] ?? 0) / 1000, 2), empty($p['hidden']) ? '' : ' (hidden)');
        }
        return implode(PHP_EOL, $out);
    }

    // The last turns of the conversation, the context put before the person's latest words, the latest pictures with
    // the messages they came with.
    private static function Turns(string $id, ?string $context): array
    {
        $messages = array_slice(array_values(array_filter(Chats::Messages($id), fn($m) => empty($m['error']))), -self::TURNS);
        $budget = self::IMAGES;
        $turns = [];
        for ($i = count($messages) - 1; $i >= 0; $i--)
        {
            $m = $messages[$i];
            $role = ($m['role'] ?? '') === 'assistant' ? 'assistant' : 'user';
            $text = (string)($m['text'] ?? '');
            if ($role === 'assistant' && isset($m['design']))
                $text .= PHP_EOL . PHP_EOL . '(The design I wrote then was applied.)';
            if ($role === 'assistant' && !empty($m['ideas']) && is_array($m['ideas']))
                $text .= PHP_EOL . implode(PHP_EOL, array_map(fn($x) => '- ' . ($x['title'] ?? '') . ': ' . ($x['pitch'] ?? ''), $m['ideas']));
            $content = [];
            if ($role === 'user')
                foreach ((array)($m['images'] ?? []) as $name)
                    if ($budget > 0 && ($img = Chats::ForAgent($id, (string)$name)) !== null)
                    {
                        $content[] = ['type' => 'image'] + $img;
                        $budget--;
                    }
            $content[] = ['type' => 'text', 'text' => $text !== '' ? substr($text, 0, 8000) : '(a picture)'];
            array_unshift($turns, ['role' => $role, 'content' => $content]);
        }
        // The context goes in the last user message, so it is always the current design.
        for ($i = count($turns) - 1; $context !== null && $i >= 0; $i--)
            if ($turns[$i]['role'] === 'user')
            {
                $last = array_key_last($turns[$i]['content']);
                $turns[$i]['content'][$last]['text'] = $context . PHP_EOL . PHP_EOL . '--- the person says ---' . PHP_EOL . $turns[$i]['content'][$last]['text'];
                break;
            }
        return self::Alternate($turns);
    }

    // Turns alternate, starting with the person's: two in a row of one role are joined.
    private static function Alternate(array $turns): array
    {
        $out = [];
        foreach ($turns as $t)
        {
            if ($out === [] && $t['role'] !== 'user')
                continue;
            if ($out !== [] && $out[array_key_last($out)]['role'] === $t['role'])
                $out[array_key_last($out)]['content'] = array_merge($out[array_key_last($out)]['content'], $t['content']);
            else
                $out[] = $t;
        }
        return $out;
    }

    // ---- Replies --------------------------------------------------------------------------------------------------------

    // xe-agent's answer → a message: the prose, and the design or ideas from its json block.
    public static function Reply(array $r, bool $case, string $mode): array
    {
        $text = (string)($r['text'] ?? '');
        $msg = ['role' => 'assistant', 'cost' => $r['cost_usd'] ?? null, 'stop' => $r['stop'] ?? 'end'];
        if (($r['stop'] ?? '') === 'refusal')
            return $msg + ['text' => 'The assistant declined that request.', 'error' => true];
        $json = null;
        $block = false;
        if ($case && preg_match_all('/```(?:json)?[ \t]*\r?\n(.*?)```/s', $text, $m))
        {
            $block = true;
            $json = json_decode(trim(end($m[1])), true);
            $text = trim(preg_replace('/```(?:json)?[ \t]*\r?\n.*?```/s', '', $text));
        }
        elseif ($case && preg_match('/```(?:json)?[ \t]*\r?\n/', $text))
        {
            // Cut short inside the block.
            $text = trim(preg_replace('/```(?:json)?[ \t]*\r?\n.*$/s', '', $text));
            $msg['note'] = 'The reply was cut short before the design was finished: ask again, perhaps for a simpler change.';
        }
        if ($mode === 'ideas' && is_array($json) && array_is_list($json))
        {
            $ideas = [];
            foreach (array_slice($json, 0, 6) as $x)
                if (is_array($x) && trim((string)($x['prompt'] ?? '')) !== '')
                    $ideas[] = ['title' => substr(trim((string)($x['title'] ?? 'Idea')), 0, 60), 'pitch' => substr(trim((string)($x['pitch'] ?? '')), 0, 400), 'prompt' => substr(trim((string)$x['prompt']), 0, 3000)];
            if ($ideas)
                $msg['ideas'] = $ideas;
        }
        elseif (is_array($json) && !array_is_list($json) && $json !== [])
            $msg['design'] = $json;
        elseif ($block)
            $msg['note'] = 'The design in the reply wasn\'t valid JSON, so nothing changed.';
        $msg['text'] = $text !== '' ? $text : (isset($msg['design']) ? 'Here is the design.' : '(no answer)');
        return $msg;
    }

    private static function Failure(\Throwable $e): string
    {
        $type = $e instanceof \XeAgent\Client\XeAgentError ? $e->type : '';
        return match ($type) {
            'rejected' => 'You said no to this request in xe-agent.',
            'not_confirmed' => 'Nobody answered xe-agent\'s question in time, so nothing was asked.',
            'pending' => 'xe-fab is waiting to be allowed in xe-agent\'s window.',
            'app_limit', 'no_capacity' => 'xe-agent has no budget left for this today' . ($e instanceof \XeAgent\Client\XeAgentError && $e->resetsAt ? ' (it resets ' . $e->resetsAt . ')' : '') . '.',
            default => 'The assistant couldn\'t answer: ' . $e->getMessage(),
        };
    }
}
