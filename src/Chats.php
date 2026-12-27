<?php

namespace XeFab;

/**
 * A project's conversation with the assistant: chats/<id>.json ({messages: [...]}) and its pictures in chats/<id>/.
 * A message: {id, role: user | assistant, text, at, images?: [file names], design?: {...} (what the assistant wrote,
 * checked by the page's normalize()), ideas?: [{title, pitch, prompt}], review?: true, stop?, cost?}.
 */
final class Chats
{
    public const MAX_IMAGE = 4_000_000;   // bytes of one picture
    public const MAX_MESSAGES = 400;

    public static function Messages(string $id): array
    {
        self::CheckId($id);
        $file = self::File($id);
        if (!is_file($file))
            return [];
        $data = json_decode((string)file_get_contents($file), true);
        return is_array($data['messages'] ?? null) ? array_values($data['messages']) : [];
    }

    /** Adds a message (an id and the time are given to it) and returns it. */
    public static function Add(string $id, array $message): array
    {
        $message = ['id' => Storage::Id(), 'at' => gmdate('c')] + $message;
        self::Change($id, fn(array $list) => [...$list, $message]);
        return $message;
    }

    /** Forgets the failed answers at the end (before the last message is asked again). */
    public static function DropFailed(string $id): void
    {
        self::Change($id, function (array $list) {
            while ($list && !empty($list[array_key_last($list)]['error']))
                array_pop($list);
            return $list;
        });
    }

    // The conversation read, changed by $fn and written back, under a lock (temp file + rename).
    private static function Change(string $id, callable $fn): void
    {
        self::CheckId($id);
        $file = self::File($id);
        $lock = fopen($file . '.lock', 'c');
        if ($lock === false)
            throw new \RuntimeException('The conversation could not be saved.');
        try
        {
            flock($lock, LOCK_EX);
            $list = array_slice(array_values($fn(self::Messages($id))), -self::MAX_MESSAGES);
            $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
            if (file_put_contents($tmp, json_encode(['messages' => $list], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)) === false || !rename($tmp, $file))
            {
                @unlink($tmp);
                throw new \RuntimeException('The conversation could not be saved.');
            }
        }
        finally
        {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }

    /** Forgets the conversation and its pictures. */
    public static function Clear(string $id): void
    {
        self::CheckId($id);
        @unlink(self::File($id));
        @unlink(self::File($id) . '.lock');
        $dir = self::Folder() . '/' . $id;
        foreach (glob($dir . '/*') ?: [] as $f)
            @unlink($f);
        @rmdir($dir);
    }

    /** Keeps a picture (a data: URL of a JPEG, PNG, GIF or WebP) → its file name. */
    public static function SaveImage(string $id, string $dataUrl): string
    {
        self::CheckId($id);
        [$type, $bytes] = self::Decode($dataUrl);
        $dir = self::Folder() . '/' . $id;
        if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir))
            throw new \RuntimeException('The picture could not be kept.');
        $name = Storage::Id() . '.' . ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/gif' => 'gif', 'image/webp' => 'webp'][$type];
        if (file_put_contents($dir . '/' . $name, $bytes) === false)
            throw new \RuntimeException('The picture could not be kept.');
        return $name;
    }

    /** A kept picture's path, or '' (names are only what SaveImage made). */
    public static function ImagePath(string $id, string $name): string
    {
        if (!self::IsId($id) || !preg_match('/^[0-9a-f]{16}\.(jpg|png|gif|webp)$/', $name))
            return '';
        $path = self::Folder() . '/' . $id . '/' . $name;
        return is_file($path) ? $path : '';
    }

    /** A picture for xe-agent: {media_type, data (base64)}. */
    public static function ForAgent(string $id, string $name): ?array
    {
        $path = self::ImagePath($id, $name);
        if ($path === '')
            return null;
        $type = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'gif' => 'image/gif', 'webp' => 'image/webp'][pathinfo($path, PATHINFO_EXTENSION)];
        return ['media_type' => $type, 'data' => base64_encode((string)file_get_contents($path))];
    }

    /** A data: URL → [media type, bytes], checked by what the bytes are. */
    public static function Decode(string $dataUrl): array
    {
        if (!preg_match('#^data:(image/(?:jpeg|png|gif|webp));base64,([A-Za-z0-9+/=]+)$#', $dataUrl, $m))
            throw new \InvalidArgumentException('A picture is a JPEG, PNG, GIF or WebP.');
        $bytes = base64_decode($m[2], true);
        if ($bytes === false || $bytes === '' || strlen($bytes) > self::MAX_IMAGE)
            throw new \InvalidArgumentException('That picture is too large (4 MB at most).');
        $real = match (true) {
            str_starts_with($bytes, "\xFF\xD8\xFF") => 'image/jpeg',
            str_starts_with($bytes, "\x89PNG\r\n\x1A\n") => 'image/png',
            str_starts_with($bytes, 'GIF8') => 'image/gif',
            str_starts_with($bytes, 'RIFF') && substr($bytes, 8, 4) === 'WEBP' => 'image/webp',
            default => '',
        };
        if ($real === '')
            throw new \InvalidArgumentException('That isn\'t a picture xe-fab can send (JPEG, PNG, GIF or WebP).');
        return [$real, $bytes];
    }

    private static function Folder(): string
    {
        return Storage::Folder('chats');
    }

    private static function File(string $id): string
    {
        return self::Folder() . '/' . $id . '.json';
    }

    private static function IsId(string $id): bool
    {
        return (bool)preg_match('/^[0-9a-f]{16}$/', $id);
    }

    private static function CheckId(string $id): void
    {
        if (!self::IsId($id))
            throw new \InvalidArgumentException('No such project.');
    }
}
