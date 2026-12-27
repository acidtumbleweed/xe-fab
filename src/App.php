<?php

namespace XeFab;

use Acidtumbleweed\Phpxe\Assembly\AssemblyLoader;
use Acidtumbleweed\Phpxe\Assembly\Pipeline\Import\PhpImporter;
use Phpxe\Desktop\Desktop;

/**
 * xe-fab's requests: the page (/ and /open?path=…, where the file manager sends files) and a small JSON API.
 *
 *   GET    /projects                         the library (without designs)
 *   POST   /projects                         {name, kind: case|build|model, design? (a build's recipe too)} → the project
 *   GET    /projects/<id>                    one project, with its design
 *   POST   /projects/<id>                    {name?, status?, notes?, order?, design?, parts?, edits?} → the project
 *   DELETE /projects/<id>
 *   POST   /projects/<id>/duplicate          → the copy
 *   GET    /projects/<id>/model              a model project's file, as it came (STL, 3MF, OBJ, STEP or zip)
 *   POST   /projects/<id>/model?name=<file>  the model file's bytes (its name's extension = its format) → the project
 *   POST   /files/save?kind=stl|3mf|xefab&name=<suggested>   the file's bytes; asks where → {path} | {cancelled}
 *   POST   /files/open                       asks for a design or a model → {name, kind, data} | {cancelled}
 *   POST   /files/import                     {path}: a file opened from the file manager → {name, kind, data}
 *   POST   /files/images                     asks for pictures → {images: [data: URLs]} | {cancelled}
 *
 * The assistant (xe-agent; AgentStatus, Assistant, Chats):
 *   GET    /agent                            {state: on | pending | off, label, vision}
 *   POST   /agent/connect                    says hello to xe-agent again → the same
 *   GET    /projects/<id>/chat               the conversation: [messages]
 *   POST   /projects/<id>/chat               {text, images: [data: URLs], views: [data: URLs, not kept], mode: chat | ideas | look,
 *                                              a case's design, problems, boards; a build's recipe (as design), problems, parts;
 *                                              a model's parts (bounds, flats), edits}
 *                                             → {mine, reply} (reply.design = a design to check and apply; reply.ideas)
 *   POST   /projects/<id>/chat/review        {renders: [data: URLs], and the same context} → the reply (good, design or edits)
 *   DELETE /projects/<id>/chat               forgets it
 *   GET    /projects/<id>/chat/<file>        a picture from the conversation
 *
 * Errors are {error} with 400 (what was sent), 404 (no such thing) or 503 (no xe-agent to ask).
 */
final class App
{
    public function __construct(private string $build)
    {
    }

    public function Handle(string $method, string $path): void
    {
        $id = '([0-9a-f]{16})';
        $agent = new AgentStatus();

        if ($path === '/agent')
        {
            self::Json(fn() => $agent->ForPage());
            return;
        }
        if ($method === 'POST' && $path === '/agent/connect')
        {
            $agent->Connect();
            self::Json(fn() => $agent->ForPage());
            return;
        }
        if (preg_match("#^/projects/$id/chat$#", $path, $m))
        {
            match ($method) {
                'GET' => self::Json(fn() => Projects::Get($m[1]) ? Chats::Messages($m[1]) : []),
                'POST' => self::Json(function () use ($agent, $m) {
                    $b = self::Body();
                    [$mine, $reply] = Assistant::Say($agent, $m[1], (string)($b['text'] ?? ''), array_values((array)($b['images'] ?? [])), $b);
                    return ['mine' => $mine, 'reply' => $reply];
                }),
                'DELETE' => self::Json(function () use ($m) { Projects::Get($m[1]); Chats::Clear($m[1]); return ['ok' => true]; }),
                default => self::Json(fn() => self::NotFound('No such request.')),
            };
            return;
        }
        if ($method === 'POST' && preg_match("#^/projects/$id/chat/review$#", $path, $m))
        {
            self::Json(function () use ($agent, $m) {
                $b = self::Body();
                return Assistant::Review($agent, $m[1], array_values((array)($b['renders'] ?? $b['render'] ?? [])), $b);
            });
            return;
        }
        if ($method === 'GET' && preg_match("#^/projects/$id/chat/([0-9a-f]{16}\.(?:jpg|png|gif|webp))$#", $path, $m))
        {
            $file = Chats::ImagePath($m[1], $m[2]);
            if ($file === '')
            {
                http_response_code(404);
                return;
            }
            header('Content-Type: ' . ['jpg' => 'image/jpeg', 'png' => 'image/png', 'gif' => 'image/gif', 'webp' => 'image/webp'][pathinfo($file, PATHINFO_EXTENSION)]);
            header('X-Content-Type-Options: nosniff');
            header('Cache-Control: private, max-age=31536000, immutable');
            header('Content-Length: ' . filesize($file));
            readfile($file);
            return;
        }
        if ($method === 'POST' && $path === '/files/images')
        {
            self::Json(fn() => Files::OpenImages());
            return;
        }

        if ($path === '/projects')
        {
            match ($method) {
                'GET' => self::Json(fn() => Projects::All()),
                'POST' => self::Json(fn() => Projects::Create(self::Body())),
                default => self::Json(fn() => self::NotFound('No such request.')),
            };
            return;
        }
        if (preg_match("#^/projects/$id$#", $path, $m))
        {
            match ($method) {
                'GET' => self::Json(fn() => Projects::Get($m[1])),
                'POST' => self::Json(fn() => Projects::Update($m[1], self::Body())),
                'DELETE' => self::Json(fn() => Projects::Delete($m[1]) ? ['ok' => true] : self::NotFound('No such project.')),
                default => self::Json(fn() => self::NotFound('No such request.')),
            };
            return;
        }
        if ($method === 'POST' && preg_match("#^/projects/$id/duplicate$#", $path, $m))
        {
            self::Json(fn() => Projects::Duplicate($m[1]));
            return;
        }
        if (preg_match("#^/projects/$id/model$#", $path, $m))
        {
            if ($method === 'POST')
            {
                self::Json(fn() => Projects::SaveModel($m[1], self::Raw(), (string)($_GET['name'] ?? 'model.stl')));
                return;
            }
            try
            {
                $p = Projects::Get($m[1]);
            }
            catch (NotFound)
            {
                http_response_code(404);
                return;
            }
            $file = $p['model'] === null ? '' : Projects::ModelFile($m[1], $p['model']['format'] ?? 'stl');
            if ($file === '' || !is_file($file))
            {
                http_response_code(404);
                return;
            }
            header('Content-Type: application/octet-stream');
            header('X-Content-Type-Options: nosniff');
            header('Content-Length: ' . filesize($file));
            readfile($file);
            return;
        }
        if ($method === 'POST' && $path === '/files/save')
        {
            self::Json(fn() => Files::Save((string)($_GET['kind'] ?? ''), (string)($_GET['name'] ?? ''), self::Raw()));
            return;
        }
        if ($method === 'POST' && $path === '/files/open')
        {
            self::Json(fn() => Files::Open());
            return;
        }
        if ($method === 'POST' && $path === '/files/import')
        {
            self::Json(fn() => Files::Read((string)(self::Body()['path'] ?? '')));
            return;
        }

        if ($method !== 'GET' || ($path !== '/' && $path !== '/index.php' && $path !== '/open'))
        {
            http_response_code(404);
            echo 'Not found.';
            return;
        }
        // /open?path=…: the page brings the file into the library through /files/import (GET itself reads nothing).
        $opening = $path === '/open' ? (string)($_GET['path'] ?? '') : '';
        (new AssemblyLoader($this->build, new PhpImporter()))->Context('index')
            ->Set('desktop', Desktop::IsDesktop() ? 'yes' : 'no')
            ->Set('opening', $opening)
            ->Execute();
    }

    private static function Body(): array
    {
        $body = json_decode(self::Raw(), true);
        return is_array($body) ? $body : [];
    }

    private static function Raw(): string
    {
        return (string)file_get_contents('php://input', false, null, 0, Files::MAX_READ + 1);
    }

    private static function NotFound(string $message): never
    {
        throw new NotFound($message);
    }

    /** Runs $answer and prints it as JSON; a thrown error becomes {error} with 400 (or 404 for NotFound). */
    private static function Json(callable $answer): void
    {
        header('Content-Type: application/json');
        try
        {
            echo json_encode($answer(), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        }
        catch (NotFound $e)
        {
            http_response_code(404);
            echo json_encode(['error' => $e->getMessage()]);
        }
        catch (AgentUnavailable $e)
        {
            http_response_code(503);
            echo json_encode(['error' => $e->getMessage()]);
        }
        catch (\Throwable $e)
        {
            http_response_code(400);
            echo json_encode(['error' => $e->getMessage()]);
        }
    }
}
