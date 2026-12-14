import * as pty from 'node-pty';
import { execSync } from 'child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, watch, statSync, symlinkSync, lstatSync } from 'fs';
import { open } from 'fs/promises';
import { join } from 'path';
import { homedir, tmpdir } from 'os';
import WebSocket from 'ws';
import type {
    AgentStatusBroadcastMessage,
    AgentDisconnectedMessage,
    RelayQuestionMessage,
    RelayTaskMessage,
    RelayReplyDeliveredMessage,
    SpawnerSubscribedMessage,
    Agent,
} from '../shared/types.js';

/**
 * Resolve a command name to its full path on Windows.
 */
function resolveCommand(command: string): string {
    if (process.platform !== 'win32') return command;
    try {
        const result = execSync(`where.exe ${command}`, { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
        const lines = result.split(/\r?\n/);
        return lines.find(l => l.endsWith('.cmd') || l.endsWith('.exe')) || lines[0] || command;
    } catch {
        return command;
    }
}

export interface SpawnerOptions {
    name: string;
    role: string;
    hubUrl: string;
    team: string;
    command: string;
    args: string[];
    systemPrompt?: string;
    dangerouslySkipPermissions?: boolean;
    additionalDirs?: string[];
    cwd?: string;
    /** Quiet mode: don't inject relay messages into PTY, suppress spawner logs.
     *  Messages are still received by the MCP HubClient inbox (check_inbox tool). */
    quiet?: boolean;
}

export class AgentSpawner {
    private ptyProcess: pty.IPty | null = null;
    private ws: WebSocket | null = null;
    private options: SpawnerOptions;
    private agentId: string | null = null;
    private teammates: Map<string, Agent> = new Map();
    private currentStatus: 'idle' | 'working' = 'idle';
    private ptyIdleTimer: ReturnType<typeof setTimeout> | null = null;
    private readonly PTY_IDLE_TIMEOUT = 10000; // 10s of PTY silence = idle
    private useJsonlDetection = false; // true for Claude/Codex (JSONL-based idle detection)
    private writeQueue: Array<{ text: string; label: string }> = [];
    private isWriting = false;
    private endTurnDebounce: ReturnType<typeof setTimeout> | null = null;
    private kimiAgentFile: string | null = null;
    private kimiHome: string | null = null;
    private lastWorkingSentAt = 0;
    private readonly WORKING_RESEND_INTERVAL = 5000; // re-send 'working' every 5s to handle race conditions

    constructor(options: SpawnerOptions) {
        this.options = options;
    }

    async start(): Promise<void> {
        this.autoConfigureMcp();

        // Inject system prompt BEFORE spawning (Kimi needs --agent-file at spawn time)
        if (this.options.systemPrompt) {
            this.injectSystemPrompt();
        }

        this.spawnCli();
        await this.connectToHub();

        // Start idle detection based on CLI type
        const cmd = this.options.command.toLowerCase();
        if (cmd === 'claude' || cmd.includes('claude')) {
            this.useJsonlDetection = true;
            this.watchClaudeTranscript();
        } else if (cmd === 'codex' || cmd.includes('codex')) {
            this.useJsonlDetection = true;
            this.watchCodexTranscript();
        } else {
            // Gemini, Kimi, and other CLIs: use PTY output timeout
            this.startPtyIdleTimer();
        }
    }

    /**
     * Inject system prompt using the correct mechanism for each CLI.
     * - Claude: --append-system-prompt flag (added to spawn args)
     * - Codex: writes codex.md in project root
     * - Gemini: writes .gemini/GEMINI.md in project root
     */
    private injectSystemPrompt(): void {
        const { command, systemPrompt } = this.options;
        if (!systemPrompt) return;
        const cmd = command.toLowerCase();

        if (cmd === 'claude' || cmd.includes('claude')) {
            // Claude: handled via spawn args in spawnCli()
            // Nothing to do here — args already added
        } else if (cmd === 'codex' || cmd.includes('codex')) {
            // Codex: write codex.md in project root (cwd)
            const codexMdPath = join(process.cwd(), 'codex.md');
            const marker = '<!-- vibehq-system-prompt -->';
            let existing = '';
            if (existsSync(codexMdPath)) {
                existing = readFileSync(codexMdPath, 'utf-8');
                // Remove previous VibHQ block if present
                const markerIdx = existing.indexOf(marker);
                if (markerIdx >= 0) {
                    existing = existing.substring(0, markerIdx).trimEnd();
                }
            }
            const vibehqBlock = `\n\n${marker}\n## VibHQ Agent Instructions\n\n${systemPrompt}\n`;
            writeFileSync(codexMdPath, existing + vibehqBlock);
            console.error(`[Spawner] System prompt written to ${codexMdPath}`);
        } else if (cmd === 'gemini' || cmd.includes('gemini')) {
            // Gemini: write .gemini/GEMINI.md in project root (cwd)
            const geminiDir = join(process.cwd(), '.gemini');
            if (!existsSync(geminiDir)) {
                mkdirSync(geminiDir, { recursive: true });
            }
            const geminiMdPath = join(geminiDir, 'GEMINI.md');
            const marker = '<!-- vibehq-system-prompt -->';
            let existing = '';
            if (existsSync(geminiMdPath)) {
                existing = readFileSync(geminiMdPath, 'utf-8');
                const markerIdx = existing.indexOf(marker);
                if (markerIdx >= 0) {
                    existing = existing.substring(0, markerIdx).trimEnd();
                }
            }
            const vibehqBlock = `\n\n${marker}\n## VibHQ Agent Instructions\n\n${systemPrompt}\n`;
            writeFileSync(geminiMdPath, existing + vibehqBlock);
            console.error(`[Spawner] System prompt written to ${geminiMdPath}`);
        } else if (cmd === 'kimi' || cmd.includes('kimi')) {
            // Kimi: use --agent-file with system_prompt_path for real system prompt injection
            const { name = 'agent' } = this.options;
            const safeName = name.replace(/\s/g, '_').toLowerCase();
            const tmpDir = join(tmpdir(), `vibehq-kimi-${safeName}`);
            if (!existsSync(tmpDir)) mkdirSync(tmpDir, { recursive: true });

            // Write system prompt markdown
            const promptPath = join(tmpDir, 'system-prompt.md');
            writeFileSync(promptPath, systemPrompt);

            // Write agent spec YAML that references the prompt
            const agentSpecPath = join(tmpDir, 'agent.yaml');
            const agentSpec = `version: 1\nagent:\n  extend: default\n  system_prompt_path: "${promptPath}"\n`;
            writeFileSync(agentSpecPath, agentSpec);

            // Store path so spawnCli can add --agent-file flag
            this.kimiAgentFile = agentSpecPath;
            console.error(`[Spawner] Kimi agent spec written to ${agentSpecPath}`);
        }
    }

    /**
     * Auto-configure MCP for the CLI being spawned.
     * Detects CLI type and writes config with matching name/role/hub.
     */
    private autoConfigureMcp(): void {
        const { name, role, hubUrl, team, command } = this.options;
        const cmd = command.toLowerCase();

        if (cmd === 'claude' || cmd.includes('claude')) {
            this.configureClaudeMcp(name, role, hubUrl, team);
        } else if (cmd === 'codex' || cmd.includes('codex')) {
            this.configureCodexMcp(name, role, hubUrl, team);
        } else if (cmd === 'gemini' || cmd.includes('gemini')) {
            this.configureGeminiMcp(name, role, hubUrl, team);
        } else if (cmd === 'kimi' || cmd.includes('kimi')) {
            this.configureKimiMcp(name, role, hubUrl, team);
        }
    }

    /**
     * Update ~/.claude.json project-scoped MCP config for Claude Code.
     * Claude Code stores MCP config at: projects["<cwd>"].mcpServers
     * Uses agent-specific key `vibehq_{name}` to avoid race conditions.
     */
    private configureClaudeMcp(name: string, role: string, hubUrl: string, team: string): void {
        const claudeJsonPath = join(homedir(), '.claude.json');
        if (!existsSync(claudeJsonPath)) return;

        let config: any;
        try { config = JSON.parse(readFileSync(claudeJsonPath, 'utf-8')); } catch { return; }
        if (!config.projects) config.projects = {};

        // Claude Code uses forward-slash path keys on Windows
        const cwd = this.options.cwd || process.cwd();
        const cwdForward = cwd.replace(/\\/g, '/');

        // Agent-specific key prevents concurrent spawn overwrites
        const serverKey = `vibehq_${name.toLowerCase().replace(/\s+/g, '_')}`;

        const teamServer = {
            type: 'stdio',
            command: 'vibehq-agent',
            args: ['--name', name, '--role', role, '--hub', hubUrl, '--team', team, '--cli', this.options.command],
            env: {},
        };

        // Update all matching project keys (both / and \ variants)
        let found = false;
        for (const key of Object.keys(config.projects)) {
            const normalizedKey = key.replace(/\\/g, '/').toLowerCase();
            if (normalizedKey === cwdForward.toLowerCase()) {
                if (!config.projects[key].mcpServers) config.projects[key].mcpServers = {};
                // Keep other vibehq_* entries — when multiple agents share the same cwd,
                // each CLI needs all entries present so it can start its own MCP server.
                // VIBEHQ_AGENT_NAME env var ensures mismatched servers exit immediately
                // (process.exit(0)), and acquireLock prevents duplicate instances.
                // Only remove legacy 'team' key.
                delete config.projects[key].mcpServers['team'];
                config.projects[key].mcpServers[serverKey] = teamServer;
                found = true;
            }
        }

        // If no matching project, create one with forward-slash path
        if (!found) {
            config.projects[cwdForward] = {
                allowedTools: [],
                mcpServers: { [serverKey]: teamServer },
                hasTrustDialogAccepted: true,
            };
        }

        writeFileSync(claudeJsonPath, JSON.stringify(config, null, 2));
    }

    /**
     * Update ~/.codex/config.toml for Codex CLI.
     * Uses agent-specific key `vibehq_{name}` to avoid race conditions.
     * Cleans ALL vibehq_* entries first (global config → only this agent's entry needed).
     */
    private configureCodexMcp(name: string, role: string, hubUrl: string, team: string): void {
        const configPath = join(homedir(), '.codex', 'config.toml');
        if (!existsSync(configPath)) return;

        let content = readFileSync(configPath, 'utf-8');

        // Agent-specific key
        const serverKey = `vibehq_${name.toLowerCase().replace(/\s+/g, '_')}`;

        // Keep other vibehq_* entries — VIBEHQ_AGENT_NAME env var ensures
        // each CLI only runs its own MCP server. Only remove legacy 'team' key.
        content = content.replace(/\[mcp_servers\.team\]\s*\n(?:(?!\[).*\n)*/g, '');

        // Remove existing entry for THIS agent (if any) to avoid duplicates
        const escapedKey = serverKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        content = content.replace(new RegExp(`\\[mcp_servers\\.${escapedKey}\\]\\s*\\n(?:(?!\\[).*\\n)*`, 'g'), '');
        content = content.trimEnd();

        // Append this agent's config
        const teamBlock = `\n\n[mcp_servers.${serverKey}]\ncommand = "vibehq-agent"\nargs = ["--name", "${name}", "--role", "${role}", "--hub", "${hubUrl}", "--team", "${team}", "--cli", "${this.options.command}"]\n`;
        content += teamBlock;

        writeFileSync(configPath, content);
    }

    /**
     * Update ~/.gemini/settings.json for Gemini CLI.
     * Global config — upsert only (VIBEHQ_AGENT_NAME env var handles dedup).
     */
    private configureGeminiMcp(name: string, role: string, hubUrl: string, team: string): void {
        const configPath = join(homedir(), '.gemini', 'settings.json');
        let config: any = {};

        if (existsSync(configPath)) {
            try { config = JSON.parse(readFileSync(configPath, 'utf-8')); } catch { config = {}; }
        }

        if (!config.mcpServers) config.mcpServers = {};

        // Agent-specific key
        const serverKey = `vibehq_${name.toLowerCase().replace(/\s+/g, '_')}`;

        // Remove legacy shared 'team' key only — keep other agents' entries.
        // Global config is shared by all CLI instances; VIBEHQ_AGENT_NAME env var
        // ensures each CLI only keeps its own MCP server alive.
        delete config.mcpServers.team;

        config.mcpServers[serverKey] = {
            command: 'vibehq-agent',
            args: ['--name', name, '--role', role, '--hub', hubUrl, '--team', team, '--cli', this.options.command],
        };

        writeFileSync(configPath, JSON.stringify(config, null, 2));
    }

    /**
     * Configure Kimi MCP via isolated HOME directory.
     * Kimi uses a global ~/.kimi/mcp.json — multiple agents sharing it causes
     * crashes (Kimi treats ANY MCP server failure as fatal).
     * Fix: give each Kimi instance its own HOME with only its MCP entry.
     */
    private configureKimiMcp(name: string, role: string, hubUrl: string, team: string): void {
        const safeName = name.replace(/\s/g, '_').toLowerCase();
        const fakeHome = join(tmpdir(), `vibehq-kimi-${safeName}`);
        const fakeKimiDir = join(fakeHome, '.kimi');
        mkdirSync(fakeKimiDir, { recursive: true });

        // Symlink real ~/.kimi/* into fake dir (auth tokens, logs, etc.) — skip mcp.json
        const realKimiDir = join(homedir(), '.kimi');
        if (existsSync(realKimiDir)) {
            for (const file of readdirSync(realKimiDir)) {
                if (file === 'mcp.json') continue;
                const src = join(realKimiDir, file);
                const dst = join(fakeKimiDir, file);
                if (!existsSync(dst)) {
                    try { symlinkSync(src, dst); } catch { }
                }
            }
        }

        // Symlink essential HOME directories so git, ssh, etc. still work
        for (const dotfile of ['.gitconfig', '.ssh', '.config', '.local', '.cache']) {
            const src = join(homedir(), dotfile);
            const dst = join(fakeHome, dotfile);
            if (existsSync(src) && !existsSync(dst)) {
                try { symlinkSync(src, dst); } catch { }
            }
        }

        // Write per-agent mcp.json with ONLY this agent's entry
        const serverKey = `vibehq_${safeName}`;
        const config = {
            mcpServers: {
                [serverKey]: {
                    command: 'vibehq-agent',
                    args: ['--name', name, '--role', role, '--hub', hubUrl, '--team', team, '--cli', this.options.command],
                },
            },
        };
        writeFileSync(join(fakeKimiDir, 'mcp.json'), JSON.stringify(config, null, 2));

        this.kimiHome = fakeHome;
        console.error(`[Spawner] Kimi isolated HOME: ${fakeHome}`);
    }

    private spawnCli(): void {
        const { command, args, systemPrompt } = this.options;
        const resolvedCommand = resolveCommand(command);
        const cols = process.stdout.columns || 80;
        const rows = process.stdout.rows || 24;
        const cmd = command.toLowerCase();

        // Build spawn args — append system prompt flag for Claude
        let spawnArgs = [...args];
        if (systemPrompt && (cmd === 'claude' || cmd.includes('claude'))) {
            spawnArgs.push('--append-system-prompt', systemPrompt);
        }
        // Add --dangerously-skip-permissions for Claude if enabled
        if (this.options.dangerouslySkipPermissions && (cmd === 'claude' || cmd.includes('claude'))) {
            spawnArgs.push('--dangerously-skip-permissions');
        }
        // Add --add-dir flags for Claude
        if (this.options.additionalDirs?.length && (cmd === 'claude' || cmd.includes('claude'))) {
            for (const dir of this.options.additionalDirs) {
                spawnArgs.push('--add-dir', dir);
            }
        }
        // Add --agent-file for Kimi if agent spec was generated
        if (this.kimiAgentFile && (cmd === 'kimi' || cmd.includes('kimi'))) {
            spawnArgs.push('--agent-file', this.kimiAgentFile);
        }
        // Add --yolo for Kimi if dangerouslySkipPermissions is enabled
        if (this.options.dangerouslySkipPermissions && (cmd === 'kimi' || cmd.includes('kimi'))) {
            spawnArgs.push('--yolo');
        }
        // Add --add-dir flags for Kimi
        if (this.options.additionalDirs?.length && (cmd === 'kimi' || cmd.includes('kimi'))) {
            for (const dir of this.options.additionalDirs) {
                spawnArgs.push('--add-dir', dir);
            }
        }

        this.ptyProcess = pty.spawn(resolvedCommand, spawnArgs, {
            name: 'xterm-color',
            cols,
            rows,
            cwd: this.options.cwd || process.cwd(),
            env: {
                ...process.env as { [key: string]: string },
                // Tell vibehq-agent which agent name THIS CLI instance owns.
                VIBEHQ_AGENT_NAME: this.options.name,
                // For Kimi: use isolated HOME so each instance reads only its own mcp.json
                ...(this.kimiHome ? { HOME: this.kimiHome } : {}),
            },
        });

        process.stdout.on('resize', () => {
            this.ptyProcess?.resize(
                process.stdout.columns || 80,
                process.stdout.rows || 24,
            );
        });

        if (process.stdin.isTTY) {
            process.stdin.setRawMode(true);
        }
        process.stdin.resume();

        // User stdin → PTY (direct passthrough)
        process.stdin.on('data', (data) => {
            this.ptyProcess?.write(data.toString());
        });

        // PTY output → user stdout (direct passthrough, no parsing)
        this.ptyProcess.onData((data: string) => {
            process.stdout.write(data);
            // Layer 3: PTY silence fallback for ALL CLIs
            // JSONL CLIs use longer timeout (30s) and don't auto-set 'working'
            // PTY-only CLIs use shorter timeout (10s) and do auto-set 'working'
            this.resetPtyIdleTimer();
        });

        this.ptyProcess.onExit(({ exitCode }) => {
            this.cleanup();
            process.exit(exitCode);
        });
    }

    private connectToHub(): Promise<void> {
        return new Promise((resolve, reject) => {
            this.ws = new WebSocket(this.options.hubUrl);

            this.ws.on('open', () => {
                // Subscribe as spawner — don't register as a new agent
                this.ws!.send(JSON.stringify({
                    type: 'spawner:subscribe',
                    name: this.options.name,
                    team: this.options.team,
                }));
            });

            this.ws.on('message', (raw) => {
                let msg: any;
                try { msg = JSON.parse(raw.toString()); } catch { return; }

                switch (msg.type) {
                    case 'spawner:subscribed':
                        this.handleSubscribed(msg);
                        resolve();
                        break;
                    case 'agent:status:broadcast':
                        this.handleStatusBroadcast(msg);
                        break;
                    case 'agent:disconnected':
                        this.handleDisconnected(msg);
                        break;
                    case 'relay:question':
                        this.handleQuestion(msg);
                        break;
                    case 'relay:task':
                        this.handleTask(msg);
                        break;
                    case 'relay:reply:delivered':
                        this.handleReplyDelivered(msg);
                        break;
                }
            });

            this.ws.on('close', () => {
                setTimeout(() => this.connectToHub().catch(() => { }), 3000);
            });

            this.ws.on('error', (err) => {
                if (!this.agentId) reject(err);
            });
        });
    }

    /**
     * Enqueue a message to be written to PTY.
     * Messages are serialized: only one writes at a time, with a 500ms gap between each.
     */
    private enqueueWrite(text: string, label: string): void {
        console.error(`[Spawner] Enqueuing write: ${label}`);
        this.writeQueue.push({ text, label });
        if (!this.isWriting) {
            this.processWriteQueue();
        }
    }

    /**
     * Process the write queue one message at a time.
     * Writes text to PTY in chunks (PTY buffer ~4096 bytes), then presses Enter.
     * Waits 500ms between messages to avoid interleaving.
     */
    private processWriteQueue(): void {
        if (this.writeQueue.length === 0) {
            this.isWriting = false;
            return;
        }

        this.isWriting = true;
        const { text, label } = this.writeQueue.shift()!;
        console.error(`[Spawner] Writing to PTY: ${label}`);

        const CHUNK_SIZE = 512;
        const chunks: string[] = [];

        for (let i = 0; i < text.length; i += CHUNK_SIZE) {
            chunks.push(text.substring(i, i + CHUNK_SIZE));
        }

        const writeChunk = (index: number) => {
            if (index >= chunks.length) {
                // All chunks written — wait longer for large messages before pressing Enter
                const enterDelay = Math.max(300, chunks.length * 100);
                setTimeout(() => {
                    this.ptyProcess?.write('\r');
                    // Wait 500ms before processing next message in queue
                    setTimeout(() => this.processWriteQueue(), 500);
                }, enterDelay);
                return;
            }
            this.ptyProcess?.write(chunks[index]);
            // Delay between chunks to let PTY buffer drain
            setTimeout(() => writeChunk(index + 1), 80);
        };

        writeChunk(0);
    }

    /**
     * Inject a teammate's question into the CLI's PTY.
     * In quiet mode, skip injection — messages are buffered in HubClient inbox.
     */
    private handleQuestion(msg: RelayQuestionMessage): void {
        if (this.options.quiet) return;
        console.error(`[Spawner] Received question from ${msg.fromAgent}`);
        const prompt = `[Team question from ${msg.fromAgent}]: ${msg.question} — Use the reply_to_team tool to respond to ${msg.fromAgent}.`;
        this.enqueueWrite(prompt, `question from ${msg.fromAgent}`);
    }

    /**
     * Inject a task assignment (fire-and-forget).
     * In quiet mode, skip injection — messages are buffered in HubClient inbox.
     */
    private handleTask(msg: RelayTaskMessage): void {
        if (this.options.quiet) return;
        console.error(`[Spawner] Received task from ${msg.fromAgent}`);
        const prompt = `[Task from ${msg.fromAgent}, priority: ${msg.priority}]: ${msg.task}`;
        this.enqueueWrite(prompt, `task from ${msg.fromAgent}`);
    }

    /**
     * Inject a teammate's reply into the CLI's PTY.
     * In quiet mode, skip injection — messages are buffered in HubClient inbox.
     */
    private handleReplyDelivered(msg: RelayReplyDeliveredMessage): void {
        if (this.options.quiet) return;
        console.error(`[Spawner] Received reply from ${msg.fromAgent}`);
        const prompt = `[Reply from ${msg.fromAgent}]: ${msg.message}`;
        this.enqueueWrite(prompt, `reply from ${msg.fromAgent}`);
    }

    // --- Hub handlers ---

    private handleSubscribed(msg: SpawnerSubscribedMessage): void {
        this.agentId = msg.name;
        this.teammates.clear();
        for (const agent of msg.teammates) {
            this.teammates.set(agent.id, agent);
        }
    }

    private handleStatusBroadcast(msg: AgentStatusBroadcastMessage): void {
        if (msg.agentId === this.agentId) return;
        const existing = this.teammates.get(msg.agentId);
        if (existing) {
            existing.status = msg.status;
        } else {
            this.teammates.set(msg.agentId, {
                id: msg.agentId, name: msg.name, role: '', capabilities: [], status: msg.status,
            });
        }
    }

    private handleDisconnected(msg: AgentDisconnectedMessage): void {
        this.teammates.delete(msg.agentId);
    }

    private sendToHub(msg: any): void {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify(msg));
        }
    }

    // =========================================================
    // Idle Detection
    // =========================================================

    /**
     * Send agent status to Hub (deduped: skips if status unchanged).
     */
    private sendStatus(status: 'idle' | 'working'): void {
        if (status === this.currentStatus) return;
        this.currentStatus = status;
        this.sendToHub({ type: 'agent:status', status });
    }

    /**
     * Force-send status even if it matches current local state.
     * Used to retry status updates that the hub may have dropped
     * (e.g., spawner sent 'working' before the MCP agent registered).
     */
    private forceSendStatus(status: 'idle' | 'working'): void {
        this.currentStatus = status;
        this.sendToHub({ type: 'agent:status', status });
    }

    /**
     * Claude Code JSONL transcript watcher.
     * Watches ~/.claude/projects/<encoded-path>/sessions/ for JSONL files.
     * Detects: turn_duration → idle, assistant message → working.
     */
    private watchClaudeTranscript(): void {
        // Use the configured cwd (from vibehq.config), not process.cwd()
        const cwd = this.options.cwd || this.options.args.find((_, i, arr) => i > 0 && arr[i - 1] === '--cwd') || process.cwd();
        // Claude Code encodes project paths by replacing path separators with dashes
        // Windows: D:\\testuse\\B -> D--testuse-B (: -> -, \\ -> -)
        // Unix:    /home/user/project -> -home-user-project (/ -> -)
        const encodedPath = cwd.replace(/[\\\\//:]/g, '-');
        // Claude Code v2.1+ stores sessions directly in the project directory (no /sessions/ subdir)
        const sessionsDir = join(homedir(), '.claude', 'projects', encodedPath);

        let watching = false;
        let currentFile = '';
        let fileOffset = 0;
        // Track spawn time so we only follow JSONL files created by THIS agent's session.
        // Without this, multiple Claude agents sharing the same cwd would all tail the
        // same "latest" file, causing cross-contaminated idle/working status detection.
        const spawnTime = Date.now();
        let lockedFile: string | null = null;

        const findLatestJsonl = (): string | null => {
            if (!existsSync(sessionsDir)) return null;

            // Once we've locked onto a file, stick with it (don't switch to another agent's file)
            if (lockedFile && existsSync(lockedFile)) return lockedFile;

            const files = readdirSync(sessionsDir)
                .filter(f => f.endsWith('.jsonl'))
                .map(f => {
                    const fullPath = join(sessionsDir, f);
                    const s = statSync(fullPath);
                    return { name: f, fullPath, ctimeMs: s.ctimeMs, mtime: s.mtimeMs };
                })
                // Only consider files created around or after this agent spawned (5s grace)
                .filter(f => f.ctimeMs >= spawnTime - 5000)
                .sort((a, b) => b.mtime - a.mtime);

            if (files.length > 0) {
                lockedFile = files[0].fullPath;
                return lockedFile;
            }

            // Fallback: if no post-spawn file found yet, return newest (bootstrapping)
            const allFiles = readdirSync(sessionsDir)
                .filter(f => f.endsWith('.jsonl'))
                .map(f => ({ name: f, mtime: statSync(join(sessionsDir, f)).mtimeMs }))
                .sort((a, b) => b.mtime - a.mtime);
            return allFiles.length > 0 ? join(sessionsDir, allFiles[0].name) : null;
        };

        const tailFile = async (filepath: string) => {
            try {
                const stat = statSync(filepath);
                if (stat.size <= fileOffset) return;

                const fh = await open(filepath, 'r');
                const buf = Buffer.alloc(stat.size - fileOffset);
                await fh.read(buf, 0, buf.length, fileOffset);
                await fh.close();
                fileOffset = stat.size;

                const lines = buf.toString('utf-8').split('\n').filter(l => l.trim());
                for (const line of lines) {
                    try {
                        const msg = JSON.parse(line);
                        // Claude v2.1+ JSONL format:
                        // type:'user' with userType:'external' = new user input -> working
                        // type:'system' with subtype:'turn_duration' = entire turn complete -> idle
                        //   (fires ONCE after all tool calls are done, unlike stop_reason:'end_turn'
                        //    which can fire multiple times during a single turn with tool use)
                        // Layer 1: turn_duration — most reliable, fires once per turn
                        if (msg.type === 'user' && msg.userType === 'external') {
                            this.sendStatus('working');
                            // Cancel any pending end_turn debounce
                            if (this.endTurnDebounce) {
                                clearTimeout(this.endTurnDebounce);
                                this.endTurnDebounce = null;
                            }
                        } else if (msg.type === 'system' && msg.subtype === 'turn_duration') {
                            // Cancel debounce — turn_duration is authoritative
                            if (this.endTurnDebounce) {
                                clearTimeout(this.endTurnDebounce);
                                this.endTurnDebounce = null;
                            }
                            this.sendStatus('idle');
                        } else if (msg.type === 'assistant' && msg.message?.stop_reason === 'end_turn') {
                            // Layer 2: end_turn with debounce (3s) — fallback when turn_duration is missing
                            if (this.endTurnDebounce) clearTimeout(this.endTurnDebounce);
                            this.endTurnDebounce = setTimeout(() => {
                                this.endTurnDebounce = null;
                                if (this.currentStatus === 'working') {
                                    this.sendStatus('idle');
                                }
                            }, 3000);
                        }
                    } catch {
                        // skip malformed lines
                    }
                }
            } catch {
                // file might be temporarily locked
            }
        };

        const startWatch = () => {
            if (watching) return;

            const latest = findLatestJsonl();
            if (latest) {
                currentFile = latest;
                fileOffset = statSync(latest).size; // start from end
                watching = true;
            }

            // Watch the sessions directory for new/modified files
            try {
                const dirToWatch = existsSync(sessionsDir) ? sessionsDir : join(homedir(), '.claude', 'projects', encodedPath);
                if (!existsSync(dirToWatch)) {
                    // Claude hasn't created dirs yet — retry later
                    setTimeout(startWatch, 5000);
                    return;
                }

                watch(dirToWatch, { recursive: true }, (_event, filename) => {
                    if (!filename || !filename.endsWith('.jsonl')) return;

                    const fullPath = join(sessionsDir, typeof filename === 'string' ? filename : '');
                    if (existsSync(fullPath)) {
                        // If we haven't locked onto a file yet, check if this is our session's file
                        if (!lockedFile) {
                            const s = statSync(fullPath);
                            if (s.ctimeMs >= spawnTime - 5000) {
                                lockedFile = fullPath;
                                currentFile = fullPath;
                                fileOffset = 0;
                            }
                        }
                        // Only tail our locked file (or currentFile during bootstrap)
                        if (lockedFile && fullPath !== lockedFile) return;
                        if (fullPath !== currentFile) {
                            currentFile = fullPath;
                            fileOffset = 0;
                        }
                        tailFile(fullPath);
                    }
                });

                watching = true;
            } catch {
                // fs.watch might fail on some systems — fall back to polling
                setInterval(() => {
                    const latest = findLatestJsonl();
                    if (latest) {
                        if (latest !== currentFile) {
                            currentFile = latest;
                            fileOffset = 0;
                        }
                        tailFile(latest);
                    }
                }, 3000);
            }
        };

        // Delay to let Claude Code create session files
        setTimeout(startWatch, 3000);
    }

    /**
     * Codex CLI JSONL transcript watcher.
     * Watches ~/.codex/sessions/YYYY/MM/DD/ for rollout-*.jsonl files.
     * Detects: task_started → working, task_complete → idle.
     */
    private watchCodexTranscript(): void {
        const sessionsDir = join(homedir(), '.codex', 'sessions');

        let watching = false;
        let currentFile = '';
        let fileOffset = 0;

        const findLatestJsonl = (): string | null => {
            if (!existsSync(sessionsDir)) return null;
            // Codex stores logs in YYYY/MM/DD/rollout-*.jsonl structure
            // Walk dates in reverse to find the most recent log
            try {
                const years = readdirSync(sessionsDir).filter(f => /^\d{4}$/.test(f)).sort().reverse();
                for (const year of years) {
                    const yearDir = join(sessionsDir, year);
                    const months = readdirSync(yearDir).filter(f => /^\d{2}$/.test(f)).sort().reverse();
                    for (const month of months) {
                        const monthDir = join(yearDir, month);
                        const days = readdirSync(monthDir).filter(f => /^\d{2}$/.test(f)).sort().reverse();
                        for (const day of days) {
                            const dayDir = join(monthDir, day);
                            const files = readdirSync(dayDir)
                                .filter(f => f.startsWith('rollout-') && f.endsWith('.jsonl'))
                                .map(f => ({ name: f, mtime: statSync(join(dayDir, f)).mtimeMs }))
                                .sort((a, b) => b.mtime - a.mtime);
                            if (files.length > 0) return join(dayDir, files[0].name);
                        }
                    }
                }
            } catch {
                // directory might not exist yet
            }
            return null;
        };

        const tailFile = async (filepath: string) => {
            try {
                const stat = statSync(filepath);
                if (stat.size <= fileOffset) return;

                const fh = await open(filepath, 'r');
                const buf = Buffer.alloc(stat.size - fileOffset);
                await fh.read(buf, 0, buf.length, fileOffset);
                await fh.close();
                fileOffset = stat.size;

                const lines = buf.toString('utf-8').split('\n').filter(l => l.trim());
                for (const line of lines) {
                    try {
                        const msg = JSON.parse(line);
                        // Codex event_msg types for turn lifecycle
                        if (msg.type === 'event_msg' && msg.payload?.type === 'task_started') {
                            this.sendStatus('working');
                        } else if (msg.type === 'event_msg' && msg.payload?.type === 'task_complete') {
                            this.sendStatus('idle');
                        }
                    } catch {
                        // skip malformed lines
                    }
                }
            } catch {
                // file might be temporarily locked
            }
        };

        const startWatch = () => {
            if (watching) return;

            const latest = findLatestJsonl();
            if (latest) {
                currentFile = latest;
                fileOffset = statSync(latest).size; // start from end
                watching = true;
            }

            // Poll for new/modified JSONL files
            // Codex creates new rollout files per session, so we poll to detect new ones
            setInterval(() => {
                const latest = findLatestJsonl();
                if (latest) {
                    if (latest !== currentFile) {
                        currentFile = latest;
                        fileOffset = 0;
                    }
                    tailFile(latest);
                }
            }, 2000);
        };

        // Delay to let Codex CLI create session files
        setTimeout(startWatch, 3000);
    }

    /**
     * PTY-based idle detection for Gemini, Kimi, and other CLIs.
     * Claude and Codex use JSONL-based detection instead.
     * If PTY output stops for N seconds, mark as idle.
     */
    private startPtyIdleTimer(): void {
        // Start the first idle timer immediately
        this.resetPtyIdleTimer();
    }

    private resetPtyIdleTimer(): void {
        if (this.ptyIdleTimer) clearTimeout(this.ptyIdleTimer);
        // For PTY-only CLIs: any output means working
        // For JSONL CLIs: don't override JSONL-based status, just reset the fallback timer
        if (!this.useJsonlDetection) {
            const now = Date.now();
            if (this.currentStatus === 'idle') {
                this.sendStatus('working');
                this.lastWorkingSentAt = now;
            } else if (now - this.lastWorkingSentAt >= this.WORKING_RESEND_INTERVAL) {
                // Periodic re-send: the MCP agent may not have been registered in the hub
                // when we first sent 'working', so the hub silently dropped it.
                // Re-sending every 5s ensures the status syncs once the agent exists.
                this.forceSendStatus('working');
                this.lastWorkingSentAt = now;
            }
        }
        // Start countdown to idle — longer for JSONL CLIs (fallback only)
        const timeout = this.useJsonlDetection ? 30000 : this.PTY_IDLE_TIMEOUT;
        this.ptyIdleTimer = setTimeout(() => {
            this.sendStatus('idle');
        }, timeout);
    }

    private cleanup(): void {
        if (this.ptyIdleTimer) clearTimeout(this.ptyIdleTimer);
        this.ws?.close();
        if (process.stdin.isTTY) {
            process.stdin.setRawMode(false);
        }
    }
}
