<?php

namespace XeFab;

use Phpxe\Desktop\Desktop;

/**
 * Files on the person's computer. Every path comes from a dialog they answered here (Open…, Export…), or from the file
 * manager through the install's openUrl (a design or model they opened with xe-fab). Only designs (.xefab) and models
 * (MODELS) are read, only STL, 3MF and designs are written, and every file is checked to be its kind by its content.
 */
final class Files
{
    public const MAX_READ = 60_000_000;

    /** The model files xe-fab opens, by extension → the format they are kept as. */
    public const MODELS = ['stl' => 'stl', '3mf' => '3mf', 'obj' => 'obj', 'step' => 'step', 'stp' => 'step', 'zip' => 'zip'];

    private const FILTERS = [
        'stl' => ['name' => 'STL model', 'extensions' => ['stl']],
        '3mf' => ['name' => '3MF model', 'extensions' => ['3mf']],
        'xefab' => ['name' => 'xe-fab design', 'extensions' => ['xefab']],
    ];

    /**
     * Asks where to save `$bytes` (a file of `$kind`), suggesting `$name`, and writes it there.
     * → ['path' => …] or ['cancelled' => true].
     */
    public static function Save(string $kind, string $name, string $bytes): array
    {
        $filter = self::FILTERS[$kind] ?? throw new \InvalidArgumentException('Only STL, 3MF and xe-fab files can be saved.');
        self::Check($kind, $bytes);
        if (!Desktop::IsDesktop())
            throw new \RuntimeException('Saving to a chosen place needs the desktop app.');
        $name = self::SafeName($name, $kind);
        $path = Desktop::SaveFile(['title' => 'Save ' . $filter['name'], 'name' => $name, 'filters' => [$filter]]);
        if ($path === null)
            return ['cancelled' => true];
        if (strtolower(pathinfo($path, PATHINFO_EXTENSION)) !== $kind)
            $path .= '.' . $kind;
        if (file_put_contents($path, $bytes) === false)
            throw new \RuntimeException('The file could not be written to ' . $path . '.');
        return ['path' => $path, 'bytes' => strlen($bytes)];
    }

    /** Asks for a design or a model to open. → ['name', 'kind', 'data' (base64)] or ['cancelled' => true]. */
    public static function Open(): array
    {
        if (!Desktop::IsDesktop())
            throw new \RuntimeException('Opening files this way needs the desktop app.');
        $path = Desktop::OpenFile([
            'title' => 'Open a design or a model',
            'filters' => [
                ['name' => 'Designs and models', 'extensions' => ['xefab', ...array_keys(self::MODELS)]],
                self::FILTERS['xefab'],
                ['name' => 'Models (STL, 3MF, OBJ, STEP, zip)', 'extensions' => array_keys(self::MODELS)],
            ],
        ]);
        return $path === null ? ['cancelled' => true] : self::Read($path);
    }

    /** Asks for pictures for the assistant. → ['images' => [data: URLs]] (up to 4) or ['cancelled' => true]. */
    public static function OpenImages(): array
    {
        if (!Desktop::IsDesktop())
            throw new \RuntimeException('Choosing pictures this way needs the desktop app.');
        $paths = Desktop::OpenFiles([
            'title' => 'Add pictures for the assistant',
            'filters' => [['name' => 'Pictures (JPEG, PNG, GIF, WebP)', 'extensions' => ['jpg', 'jpeg', 'png', 'gif', 'webp']]],
        ]);
        if ($paths === [])
            return ['cancelled' => true];
        $out = [];
        foreach (array_slice((array)$paths, 0, 4) as $path)
        {
            if (!is_file($path) || filesize($path) > 30_000_000)
                throw new \InvalidArgumentException(basename($path) . ' is missing or bigger than 30 MB.');
            $bytes = (string)file_get_contents($path);
            $type = match (true) {
                str_starts_with($bytes, "\xFF\xD8\xFF") => 'image/jpeg',
                str_starts_with($bytes, "\x89PNG\r\n\x1A\n") => 'image/png',
                str_starts_with($bytes, 'GIF8') => 'image/gif',
                str_starts_with($bytes, 'RIFF') && substr($bytes, 8, 4) === 'WEBP' => 'image/webp',
                default => throw new \InvalidArgumentException(basename($path) . ' isn\'t a JPEG, PNG, GIF or WebP picture.'),
            };
            // The page makes it smaller before it's sent on.
            $out[] = 'data:' . $type . ';base64,' . base64_encode($bytes);
        }
        return ['images' => $out];
    }

    /** Reads a file the person opened with xe-fab from the file manager. Only designs and models. */
    public static function Read(string $path): array
    {
        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        $kind = $ext === 'xefab' ? 'xefab' : (self::MODELS[$ext] ?? null);
        if ($kind === null)
            throw new \InvalidArgumentException('xe-fab opens designs (.xefab) and STL, 3MF, OBJ, STEP and zip files.');
        if (!is_file($path) || !is_readable($path))
            throw new NotFound('The file ' . basename($path) . ' is not there, or can\'t be read.');
        if (filesize($path) > self::MAX_READ)
            throw new \InvalidArgumentException('The file is bigger than 60 MB.');
        $bytes = (string)file_get_contents($path);
        self::Check($kind, $bytes);
        return ['name' => basename($path), 'path' => $path, 'kind' => $kind, 'data' => base64_encode($bytes)];
    }

    /** Throws unless $bytes are a file of $kind. */
    public static function Check(string $kind, string $bytes): void
    {
        match ($kind) {
            'stl' => self::CheckStl($bytes),
            '3mf' => str_starts_with($bytes, "PK\x03\x04") && str_contains($bytes, '3D/3dmodel.model') ? null : throw new \InvalidArgumentException('That is not a 3MF file.'),
            'obj' => preg_match('/^\s*v\s+-?[\d.]/m', $bytes) && preg_match('/^\s*f\s+\d/m', $bytes) ? null : throw new \InvalidArgumentException('That is not an OBJ file.'),
            'step' => preg_match('/^\s*ISO-10303-21\s*;/', $bytes) ? null : throw new \InvalidArgumentException('That is not a STEP file.'),
            'zip' => str_starts_with($bytes, "PK\x03\x04") ? null : throw new \InvalidArgumentException('That is not a zip file.'),
            'xefab' => is_array($d = json_decode($bytes, true)) && isset($d['xefab']) ? null : throw new \InvalidArgumentException('That is not an xe-fab design.'),
            default => throw new \InvalidArgumentException('Unknown kind of file.'),
        };
    }

    public static function CheckStl(string $bytes): void
    {
        $n = strlen($bytes);
        if ($n > self::MAX_READ)
            throw new \InvalidArgumentException('The STL file is bigger than 60 MB.');
        if ($n >= 84)
        {
            $count = unpack('V', substr($bytes, 80, 4))[1];
            if (84 + $count * 50 === $n && $count > 0)
                return;
        }
        if (preg_match('/^\s*solid/i', $bytes) && stripos($bytes, 'vertex') !== false)
            return;
        throw new \InvalidArgumentException('That is not an STL file.');
    }

    private static function SafeName(string $name, string $kind): string
    {
        $name = trim(preg_replace('#[/\\\\\x00-\x1F\x7F]+#', ' ', $name) ?? '');
        if ($name === '' || $name[0] === '.')
            $name = 'xe-fab';
        if (strtolower(pathinfo($name, PATHINFO_EXTENSION)) !== $kind)
            $name .= '.' . $kind;
        return substr($name, 0, 120);
    }
}
