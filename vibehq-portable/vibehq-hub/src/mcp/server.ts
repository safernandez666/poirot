// ============================================================
// MCP Server — Per-CLI MCP server (stdio transport)
// ============================================================

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { HubClient } from './hub-client.js';
import { existsSync, writeFileSync, unlinkSync, readFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

// Single instance lock to prevent duplicate MCP servers
import { execSync } from 'child_process';

/**
 * Check if a PID is alive AND is actually a vibehq-agent process.
 * Prevents false positives from PID recycling (macOS recycles PIDs quickly).
 */
function isOurProcess(pid: number): boolean {
    try {
        process.kill(pid, 0); // check if alive
    } catch {
        return false; // process is dead
    }
    // PID is alive — verify it's actually a vibehq-agent, not a recycled PID
    try {
        const cmd = process.platform === 'win32'
            ? `wmic process where processid=${pid} get commandline 2>nul`
            : `ps -p ${pid} -o command= 2>/dev/null`;
        const output = execSync(cmd, { encoding: 'utf-8', timeout: 2000 }).trim();
        return output.includes('vibehq-agent');
    } catch {
        return false; // can't verify — treat as stale
    }
}

function acquireLock(name: string): boolean {
    const lockFile = join(tmpdir(), `vibehq-agent-${name}.lock`);
    try {
        if (existsSync(lockFile)) {
            const pidStr = readFileSync(lockFile, 'utf-8').trim();
            const pid = parseInt(pidStr, 10);
            if (!isNaN(pid) && isOurProcess(pid)) {
                console.error(`[Agent] Lock held by live vibehq-agent PID ${pid} for "${name}"`);
                return false;
            }
            // Stale lock — previous process is dead or not ours, clean up
            console.error(`[Agent] Removing stale lock for "${name}" (PID ${pidStr})`);
            try { unlinkSync(lockFile); } catch { }
        }
        writeFileSync(lockFile, process.pid.toString(), { flag: 'wx' });
        console.error(`[Agent] Acquired lock: ${lockFile}`);
        // Clean up lock on exit
        process.on('exit', () => {
            try { unlinkSync(lockFile); } catch { }
        });
        process.on('SIGINT', () => {
            try { unlinkSync(lockFile); } catch { }
            process.exit(0);
        });
        process.on('SIGTERM', () => {
            try { unlinkSync(lockFile); } catch { }
            process.exit(0);
        });
        return true;
    } catch (err) {
        console.error(`[Agent] Failed to acquire lock: ${err}`);
        return false;
    }
}
import { registerListTeammates } from './tools/list-teammates.js';
import { registerAskTeammate } from './tools/ask-teammate.js';
import { registerAssignTask } from './tools/assign-task.js';
import { registerCheckStatus } from './tools/check-status.js';
import { registerReplyToTeam } from './tools/reply-to-team.js';
import { registerShareFile, registerReadSharedFile, registerListSharedFiles } from './tools/share-file.js';
import { registerPostUpdate, registerGetTeamUpdates } from './tools/team-updates.js';
import { registerCreateTask, registerAcceptTask, registerUpdateTask, registerCompleteTask, registerListTasks } from './tools/task-lifecycle.js';
import { registerPublishArtifact, registerListArtifacts } from './tools/artifact.js';
import { registerPublishContract, registerSignContract, registerCheckContract } from './tools/contract.js';
import { registerCheckInbox } from './tools/check-inbox.js';

export interface AgentOptions {
    name: string;
    role: string;
    hubUrl: string;
    team?: string;
    askTimeout?: number;
    cli?: string;
}

export async function startAgent(options: AgentOptions): Promise<void> {
    const { name, role, hubUrl, team = 'default', askTimeout = 120000, cli } = options;

    // Prevent EPIPE errors on stdout/stderr from crashing the process.
    // When the CLI (Kimi) closes the stdio pipe, writes to these streams throw EPIPE.
    // Without this, EPIPE triggers uncaughtException → console.error → EPIPE again → 100% CPU spin loop.
    process.stdout.on('error', () => { });
    process.stderr.on('error', () => { });

    // Exit cleanly when the CLI closes stdin (EOF = pipe closed).
    // This releases the lock file so reconnection can start a fresh process.
    process.stdin.on('end', () => process.exit(0));

    console.error(`[Agent] Starting with cli="${cli}"`);

    // If VIBEHQ_AGENT_NAME is set (by the spawner), only the matching agent
    // should run. CLIs with isolated HOME (Kimi) won't hit this; it's a safety
    // net for CLIs with per-project config (Claude) where entries can accumulate.
    const expectedName = process.env.VIBEHQ_AGENT_NAME;
    if (expectedName && expectedName.toLowerCase() !== name.toLowerCase()) {
        console.error(`[Agent] Skipping "${name}" — this CLI owns "${expectedName}"`);
        process.exit(0);
    }

    // Single instance check.
    // Skip for CLIs with isolated HOME (Kimi) — each instance only has its own
    // MCP entry, so duplicates are impossible. Kimi also SIGKILL's MCP servers on
    // reconnection, leaving stale lock files that block new instances.
    const skipLock = cli === 'kimi';
    if (!skipLock && !acquireLock(name)) {
        console.error(`[Agent] Another instance of "${name}" is already running. Exiting.`);
        process.exit(0);
    }

    // Create MCP server
    const server = new McpServer({
        name: `agent-hub-${name}`,
        version: '0.1.0',
    });

    // Create Hub client
    const hub = new HubClient(hubUrl, name, role, team, askTimeout, cli);

    // Enable auto-status: reports working/idle based on MCP tool call activity.
    // Supplements PTY-based detection for CLIs like Kimi/Gemini where PTY output
    // doesn't reliably indicate activity (server-side processing produces no output).
    hub.enableAutoStatus();

    // Register all MCP tools
    registerListTeammates(server, hub);
    registerAskTeammate(server, hub);
    registerAssignTask(server, hub);
    registerCheckStatus(server, hub);
    registerReplyToTeam(server, hub);
    registerShareFile(server, team);
    registerReadSharedFile(server, team);
    registerListSharedFiles(server, team);
    registerPostUpdate(server, hub);
    registerGetTeamUpdates(server, hub);

    // V2: Task lifecycle
    registerCreateTask(server, hub);
    registerAcceptTask(server, hub);
    registerUpdateTask(server, hub);
    registerCompleteTask(server, hub);
    registerListTasks(server, hub);

    // V2: Artifact system
    registerPublishArtifact(server, hub, team);
    registerListArtifacts(server, hub);

    // V2: Contract sign-off
    registerPublishContract(server, hub);
    registerSignContract(server, hub);
    registerCheckContract(server, hub);

    // Inbox
    registerCheckInbox(server, hub);


    // Start MCP stdio transport FIRST — this lets the CLI (Kimi, etc.) complete
    // the MCP handshake immediately. Hub connection happens in the background.
    // Without this, CLIs with MCP timeouts (Kimi) kill the process if the hub
    // is slow to respond, because the handshake never arrives.
    try {
        const transport = new StdioServerTransport();
        await server.connect(transport);
        console.error(`[Agent] MCP server "${name}" (team: ${team}) connected and ready`);

        // When the CLI closes the MCP connection (e.g., Kimi drops the stdio pipe
        // due to inactivity or reconnection), exit cleanly so the lock file is
        // released. Without this, the old process stays alive (kept by the hub WS)
        // and blocks new instances from acquiring the lock.
        server.server.onclose = () => {
            try { console.error(`[Agent] MCP transport closed, exiting cleanly`); } catch { }
            process.exit(0);
        };

        // Keepalive: ping the CLI every 30s to prevent idle-timeout disconnects.
        // Kimi kills MCP servers after ~60s of inactivity (tool_call_timeout_ms).
        // Regular pings keep the stdio pipe active and prevent the timeout.
        setInterval(async () => {
            try { await server.server.ping(); } catch { }
        }, 30000);
    } catch (err) {
        console.error(`[Agent] Failed to start MCP server:`, err);
        process.exit(1);
    }

    // Connect to Hub in the background — retry indefinitely
    // Tools that need the hub will silently no-op until connected.
    const connectToHub = async () => {
        while (true) {
            try {
                await hub.connect();
                console.error(`[Agent] Connected to Hub at ${hubUrl}`);
                return;
            } catch (err) {
                console.error(`[Agent] Hub not available at ${hubUrl}, retrying in 3s...`);
                await new Promise(r => setTimeout(r, 3000));
            }
        }
    };
    connectToHub();

    // Keep alive — never crash the process, let the CLI handle restarts.
    // Wrapped in try/catch to prevent EPIPE → console.error → EPIPE infinite loop
    // when the CLI has closed stderr.
    process.on('uncaughtException', (err) => {
        try { console.error(`[Agent] Uncaught exception (recovered):`, err); } catch { }
    });
    process.on('unhandledRejection', (err) => {
        try { console.error(`[Agent] Unhandled rejection (recovered):`, err); } catch { }
    });
}
