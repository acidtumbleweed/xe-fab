<?php

namespace XeFab;

use Phpxe\Desktop\Desktop;

/**
 * Files on the person's computer. Every path comes from a dialog they answered here (Open…, Export…), or from the file
 * manager through the install's openUrl (a .xefab or .stl file they opened with xe-fab). Only those three kinds are
 * ever read or written, and what is written is checked to be that kind first.
 */
final class Files
{
    public const MAX_READ = 60_000_000;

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

    /** Asks for an .xefab or .stl file to open. → ['name', 'kind', 'data' (base64)] or ['cancelled' => true]. */
    public static function Open(): array
    {
        if (!Desktop::IsDesktop())
            throw new \RuntimeException('Opening files this way needs the desktop app.');
        $path = Desktop::OpenFile([
            'title' => 'Open a design or a model',
            'filters' => [['name' => 'Designs and models', 'extensions' => ['xefab', 'stl']], self::FILTERS['xefab'], self::FILTERS['stl']],
        ]);
        return $path === null ? ['cancelled' => true] : self::Read($path);
    }

    /** Reads a file the person opened with xe-fab from the file manager. Only .xefab and .stl. */
    public static function Read(string $path): array
    {
        $kind = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        if (!in_array($kind, ['xefab', 'stl'], true))
            throw new \InvalidArgumentException('xe-fab opens .xefab and .stl files.');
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
