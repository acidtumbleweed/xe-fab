<?php

namespace XeFab;

use Phpxe\Desktop\Desktop;
use XeAgent\Client\XeAgent;

require_once __DIR__ . '/XeAgent.php';

/** xe-fab's link to xe-agent: says hello with xe-fab's tasks, and tells the page what to show. */
final class AgentStatus
{
    public const APP_ID = 'com.acidtumbleweed.xefab';

    private ?XeAgent $ai = null;
    private ?string $status = null;
    private bool $tried = false;

    /** The tasks xe-fab announces. Pictures go with any of them (xe-agent then picks an agent that can see). */
    public static function Tasks(): array
    {
        return [
            ['name' => 'design', 'label' => 'Design or change a case from a description and pictures', 'description' => 'Writes the whole case design (JSON checked by xe-fab) in a conversation about the project.', 'effort' => 'high'],
            ['name' => 'build', 'label' => 'Make figures, game pieces and kit parts from shapes', 'description' => 'Writes the recipe of shapes (JSON checked and made by xe-fab) for things made from scratch: figures, miniatures, dolls, game pieces, model kits, holders.', 'effort' => 'high'],
            ['name' => 'ideas', 'label' => 'Suggest ideas for a project', 'description' => 'A few different directions for a project, each one a starting point the person can pick.', 'effort' => 'medium'],
            ['name' => 'edit', 'label' => 'Change a model made elsewhere', 'description' => 'Adds to and cuts from an imported part (fill a pocket, move a mount, add a boss, engrave), placed from views, sections and its measurements, and answers questions about printing and ordering it.', 'effort' => 'high'],
            ['name' => 'review', 'label' => 'Check its work against pictures of it', 'description' => 'Looks at renders of the case it designed, the part it made or the model it changed, and corrects what doesn\'t match.', 'effort' => 'medium', 'needs' => ['vision']],
        ];
    }

    public static function KeyFile(): string
    {
        return (Desktop::IsDesktop() ? Desktop::DataDir() : Storage::Folder('agent')) . '/xe-agent.key';
    }

    /** Says hello to xe-agent (quietly nothing when it isn't running). */
    public function Connect(): void
    {
        $this->tried = true;
        $this->ai = null;
        $this->status = null;
        try
        {
            $this->ai = XeAgent::Connect(self::APP_ID, 'xe-fab', self::Tasks(), self::KeyFile(), 'Designs cases for Arduino, ESP32 and Raspberry Pi projects, makes figures, game pieces and kit parts from shapes, and changes 3D models made elsewhere, to be printed or ordered.');
            $this->status = $this->ai?->Status();
        }
        catch (\Throwable)
        {
            $this->ai = null;
            $this->status = null;
        }
    }

    /** {state: on | pending | off, label, vision}: what the page shows. */
    public function ForPage(): array
    {
        if (!$this->tried)
            $this->Connect();
        $vision = false;
        if ($this->status === 'allowed')
        {
            try
            {
                $vision = (bool)($this->ai?->Check()['abilities']['vision'] ?? false);
            }
            catch (\Throwable)
            {
            }
        }
        return match ($this->status) {
            'allowed' => ['state' => 'on', 'label' => 'AI: connected', 'vision' => $vision],
            'pending' => ['state' => 'pending', 'label' => 'AI: allow xe-fab in xe-agent', 'vision' => false],
            'blocked' => ['state' => 'off', 'label' => 'AI: blocked in xe-agent', 'vision' => false],
            default => ['state' => 'off', 'label' => 'AI: xe-agent isn\'t running', 'vision' => false],
        };
    }

    /** The connection, made now if this request hasn't tried yet; an error when there's none. */
    public function Agent(): XeAgent
    {
        if (!$this->tried)
            $this->Connect();
        if ($this->ai === null)
            throw new AgentUnavailable('xe-agent isn\'t running: start it, then press Connect.');
        if ($this->status === 'pending')
            throw new AgentUnavailable('xe-fab is waiting to be allowed in xe-agent\'s window.');
        if ($this->status === 'blocked')
            throw new AgentUnavailable('xe-fab is blocked in xe-agent.');
        return $this->ai;
    }
}

