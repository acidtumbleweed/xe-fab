<?php

namespace XeFab;

/**
 * The library: one JSON file per project in the data folder's projects/, and an imported model's file beside it in
 * models/ (<id>.<format>, as it came). A project is a case designed here (kind "case", with a design), a part made here
 * from a recipe of shapes (kind "build": figures, game pieces, kit parts; the recipe is kept as its design), or a model
 * brought in from a file (kind "model": STL, 3MF, OBJ, STEP or a zip of them). The page names, colours and hides a
 * build's or a model's parts (`parts`). Both carry what's needed to order a print: status, service, material, price and notes.
 *
 * The design itself is the page's business (public/js/design.js checks it): here it is only kept, as JSON, up to
 * MAX_DESIGN bytes.
 */
final class Projects
{
    public const STATUSES = ['draft', 'ready', 'ordered', 'received', 'archived'];
    public const KINDS = ['case', 'model', 'build'];
    private const DESIGNED = ['case', 'build']; // kept as a design (a case's, or a build's recipe)
    public const MAX_DESIGN = 200_000;
    public const MAX_MODEL = 60_000_000;
    private const ORDER_TEXT = ['service' => 80, 'material' => 60, 'color' => 40, 'currency' => 8, 'orderedAt' => 10, 'tracking' => 120, 'link' => 300];

    /** Every project, newest change first, without its design (the list only needs the summary). */
    public static function All(): array
    {
        $list = [];
        foreach (glob(Storage::Folder('projects') . '/*.json') ?: [] as $file)
        {
            $p = self::ReadFile($file);
            if ($p === null)
                continue;
            unset($p['design']);
            $list[] = $p;
        }
        usort($list, fn(array $a, array $b) => strcmp($b['updated'], $a['updated']));
        return $list;
    }

    public static function Get(string $id): array
    {
        $p = self::IsId($id) ? self::ReadFile(self::File($id)) : null;
        if ($p === null)
            throw new NotFound('No such project.');
        return $p;
    }

    /** A new project from {name, kind, design?}. */
    public static function Create(array $in): array
    {
        $kind = in_array($in['kind'] ?? 'case', self::KINDS, true) ? (string)($in['kind'] ?? 'case') : throw new \InvalidArgumentException('A project is a case, a build or a model.');
        $now = gmdate('Y-m-d\TH:i:s\Z');
        $p = [
            'id' => Storage::Id(),
            'name' => Storage::Name((string)($in['name'] ?? '')),
            'kind' => $kind,
            'status' => 'draft',
            'notes' => '',
            'order' => self::Order([]),
            'design' => in_array($kind, self::DESIGNED, true) ? self::Design($in['design'] ?? null) : null,
            'model' => null,
            'parts' => [],
            'edits' => [],
            'created' => $now,
            'updated' => $now,
        ];
        self::Write($p);
        return $p;
    }

    /** Changes the fields given: name, status, notes, order (merged), design. */
    public static function Update(string $id, array $in): array
    {
        $p = self::Get($id);
        if (array_key_exists('name', $in))
            $p['name'] = Storage::Name((string)$in['name']);
        if (array_key_exists('status', $in))
        {
            if (!in_array($in['status'], self::STATUSES, true))
                throw new \InvalidArgumentException('The status must be one of ' . implode(', ', self::STATUSES) . '.');
            $p['status'] = $in['status'];
        }
        if (array_key_exists('notes', $in))
            $p['notes'] = self::Text((string)$in['notes'], 20000, true);
        if (isset($in['order']) && is_array($in['order']))
            $p['order'] = self::Order($in['order'] + $p['order']);
        if (isset($in['parts']) && is_array($in['parts']))
            $p['parts'] = self::Parts($in['parts']);
        if (array_key_exists('edits', $in))
        {
            if ($p['kind'] !== 'model')
                throw new \InvalidArgumentException('Only a model has edits.');
            $p['edits'] = self::Edits($in['edits']);
        }
        if (array_key_exists('design', $in))
        {
            if (!in_array($p['kind'], self::DESIGNED, true))
                throw new \InvalidArgumentException('Only a case or a build has a design.');
            $p['design'] = self::Design($in['design']);
        }
        $p['updated'] = gmdate('Y-m-d\TH:i:s\Z');
        self::Write($p);
        return $p;
    }

    public static function Duplicate(string $id): array
    {
        $p = self::Get($id);
        $copy = self::Create(['name' => $p['name'] . ' (copy)', 'kind' => $p['kind'], 'design' => $p['design']]);
        $copy['notes'] = $p['notes'];
        $copy['order'] = self::Order(['service' => $p['order']['service'], 'material' => $p['order']['material'], 'color' => $p['order']['color'], 'quantity' => $p['order']['quantity']]);
        if ($p['model'] !== null && is_file($from = self::ModelFile($id, $p['model']['format'] ?? 'stl')))
        {
            copy($from, self::ModelFile($copy['id'], $p['model']['format'] ?? 'stl'));
            $copy['model'] = $p['model'];
            $copy['parts'] = $p['parts'] ?? [];
            $copy['edits'] = $p['edits'] ?? [];
        }
        self::Write($copy);
        return $copy;
    }

    public static function Delete(string $id): bool
    {
        if (!self::IsId($id) || !is_file(self::File($id)))
            return false;
        foreach (array_unique(Files::MODELS) as $format)
            @unlink(self::ModelFile($id, $format));
        Chats::Clear($id);
        return unlink(self::File($id));
    }

    /** Keeps the model file for a model project, as it came. $name = the file it came from (its extension = format). */
    public static function SaveModel(string $id, string $bytes, string $name): array
    {
        $p = self::Get($id);
        if ($p['kind'] !== 'model')
            throw new \InvalidArgumentException('Only a model project keeps a model file.');
        $format = Files::MODELS[strtolower(pathinfo($name, PATHINFO_EXTENSION))] ?? throw new \InvalidArgumentException('A model is an STL, 3MF, OBJ, STEP or zip file.');
        if (strlen($bytes) > Files::MAX_READ)
            throw new \InvalidArgumentException('The model is bigger than 60 MB.');
        Files::Check($format, $bytes);
        $file = self::ModelFile($id, $format);
        $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
        if (file_put_contents($tmp, $bytes) === false || !rename($tmp, $file))
        {
            @unlink($tmp);
            throw new \RuntimeException('The model could not be saved.');
        }
        foreach (array_unique(Files::MODELS) as $other)
            if ($other !== $format)
                @unlink(self::ModelFile($id, $other));
        $p['model'] = ['file' => Storage::Name(basename($name)), 'bytes' => strlen($bytes), 'format' => $format];
        $p['parts'] = [];
        $p['edits'] = []; // they were made for the old file's coordinates
        $p['updated'] = gmdate('Y-m-d\TH:i:s\Z');
        self::Write($p);
        return $p;
    }

    public static function ModelFile(string $id, string $format = 'stl'): string
    {
        if (!self::IsId($id) || !in_array($format, Files::MODELS, true))
            throw new NotFound('No such project.');
        return Storage::Folder('models') . '/' . $id . '.' . $format;
    }

    // A model's edits (model-edits.js checks each one; here only their kind and size): a list of up to 60 objects.
    private static function Edits(mixed $in): array
    {
        if (!is_array($in) || !array_is_list($in))
            throw new \InvalidArgumentException('The edits must be a list.');
        if (count($in) > 60)
            throw new \InvalidArgumentException('60 edits at most.');
        foreach ($in as $e)
            if (!is_array($e) || array_is_list($e) && $e !== [])
                throw new \InvalidArgumentException('Each edit is an object.');
        if (strlen(json_encode($in)) > 200000)
            throw new \InvalidArgumentException('The edits are too big.');
        return $in;
    }

    // What the page keeps about each part of a model, by its place in the file: [{name?, color?, hidden?}].
    private static function Parts(array $in): array
    {
        $out = [];
        foreach (array_slice(array_values($in), 0, 2000) as $part)
        {
            $part = is_array($part) ? $part : [];
            $keep = [];
            if (isset($part['name']) && is_string($part['name']) && trim($part['name']) !== '')
                $keep['name'] = Storage::Name($part['name']);
            if (isset($part['color']) && is_string($part['color']) && preg_match('/^#[0-9a-f]{6}$/i', $part['color']))
                $keep['color'] = strtolower($part['color']);
            if (!empty($part['hidden']))
                $keep['hidden'] = true;
            $out[] = (object)$keep;
        }
        return $out;
    }

    // ---- Checking what comes in -----------------------------------------------------------------------------------

    private static function Design(mixed $design): array
    {
        if (!is_array($design))
            throw new \InvalidArgumentException('A case or a build needs a design.');
        $json = json_encode($design, JSON_UNESCAPED_SLASHES);
        if ($json === false || strlen($json) > self::MAX_DESIGN)
            throw new \InvalidArgumentException('The design is too big.');
        return $design;
    }

    private static function Order(array $in): array
    {
        $order = [];
        foreach (self::ORDER_TEXT as $k => $max)
            $order[$k] = self::Text((string)($in[$k] ?? ''), $max);
        if ($order['orderedAt'] !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $order['orderedAt']))
            throw new \InvalidArgumentException('The order date must look like 2026-12-31.');
        if ($order['link'] !== '' && !preg_match('#^https?://#i', $order['link']))
            throw new \InvalidArgumentException('The order link must start with http:// or https://.');
        $q = (int)($in['quantity'] ?? 1);
        $order['quantity'] = max(1, min(1000, $q));
        $price = $in['price'] ?? null;
        $order['price'] = $price === null || $price === '' ? null : round(max(0, min(1e6, (float)$price)), 2);
        return $order;
    }

    // Text as kept: control characters out (newlines too, unless $lines), cut to $max bytes of whole UTF-8 characters.
    private static function Text(string $s, int $max, bool $lines = false): string
    {
        $s = preg_replace($lines ? '/[\x00-\x08\x0B-\x1F\x7F]+/' : '/[\x00-\x1F\x7F]+/', ' ', $s) ?? '';
        $s = substr(trim($s), 0, $max);
        while ($s !== '' && !preg_match('//u', $s))
            $s = substr($s, 0, -1);
        return $s;
    }

    // ---- Files ----------------------------------------------------------------------------------------------------

    private static function IsId(string $id): bool
    {
        return (bool)preg_match('/^[0-9a-f]{16}$/', $id);
    }

    private static function File(string $id): string
    {
        return Storage::Folder('projects') . '/' . $id . '.json';
    }

    private static function ReadFile(string $file): ?array
    {
        $p = is_file($file) ? json_decode((string)file_get_contents($file), true) : null;
        return is_array($p) && isset($p['id'], $p['name'], $p['kind']) ? $p : null;
    }

    private static function Write(array $p): void
    {
        $file = self::File($p['id']);
        $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
        if (file_put_contents($tmp, json_encode($p, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)) === false || !rename($tmp, $file))
        {
            @unlink($tmp);
            throw new \RuntimeException('The project could not be saved.');
        }
    }
}
