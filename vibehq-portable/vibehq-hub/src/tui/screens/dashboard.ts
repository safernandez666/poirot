// ============================================================
// Screen: Dashboard — Live monitoring TUI
// ============================================================

import WebSocket from 'ws';
import { existsSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import { c, padRight, cursor, screen, getWidth, stripAnsi, truncateVisible } from '../renderer.js';
import type { Agent, TeamUpdate } from '../../shared/types.js';

interface AgentConfig {
    name: string;
    role: string;
    cli: string;
    cwd: string;
}

interface DashboardConfig {
    team: string;
    hub: { port: number };
    agents: AgentConfig[];
}

export class DashboardScreen {
    private agents: Map<string, Agent & { team?: string }> = new Map();
    private updates: TeamUpdate[] = [];
    private ws: WebSocket | null = null;
    private config: DashboardConfig;
    private interval: ReturnType<typeof setInterval> | null = null;
    private startTime = Date.now();
    private destroyed = false; // Prevents reconnect after cleanup

    constructor(config: DashboardConfig) {
        this.config = config;
    }

    start(): Promise<void> {
        this.destroyed = false;
        return new Promise((resolve) => {
            const hubUrl = `ws://localhost:${this.config.hub.port}`;
            this.connectWithRetry(hubUrl);

            // Refresh every 2s
            this.interval = setInterval(() => {
                if (!this.destroyed) this.render();
            }, 2000);

            // Keyboard handler — stored so we can remove it
            const keyHandler = (key: string) => {
                if (key === 'q' || key === '\x03') {
                    // q or Ctrl+C → return to main menu
                    process.stdin.removeListener('data', keyHandler);
                    if (process.stdin.isTTY) {
                        process.stdin.setRawMode(false);
                        process.stdin.pause();
                    }
                    this.cleanup();
                    resolve(); // Return to caller (main menu)
                } else if (key === 'r') {
                    this.render();
                }
            };

            if (process.stdin.isTTY) {
                process.stdin.setRawMode(true);
                process.stdin.resume();
                process.stdin.setEncoding('utf8');
                process.stdin.on('data', keyHandler);
            }

            process.stdout.write(cursor.hide);
            this.render();
        });
    }

    private connectWithRetry(hubUrl: string): void {
        if (this.destroyed) return; // Stop reconnecting after cleanup

        try {
            this.ws = new WebSocket(hubUrl);
            this.ws.on('open', () => {
                if (this.destroyed) { this.ws?.close(); return; }
                this.ws!.send(JSON.stringify({ type: 'viewer:connect', team: this.config.team }));
                this.render();
            });
            this.ws.on('message', (raw) => {
                if (this.destroyed) return;
                try { this.handleMessage(JSON.parse(raw.toString())); } catch { }
            });
            this.ws.on('close', () => {
                if (!this.destroyed) {
                    setTimeout(() => this.connectWithRetry(hubUrl), 2000);
                }
            });
            this.ws.on('error', () => {
                if (!this.destroyed) {
                    setTimeout(() => this.connectWithRetry(hubUrl), 2000);
                }
            });
        } catch {
            if (!this.destroyed) {
                setTimeout(() => this.connectWithRetry(hubUrl), 2000);
            }
        }
    }

    private handleMessage(msg: any): void {
        switch (msg.type) {
            case 'agent:status:broadcast':
                this.agents.set(msg.agentId, {
                    id: msg.agentId,
                    name: msg.name,
                    role: msg.role || '',
                    capabilities: [],
                    status: msg.status,
                    cli: msg.cli,
                });
                this.render();
                break;
            case 'agent:disconnected':
                this.agents.delete(msg.agentId);
                this.render();
                break;
            case 'team:update:broadcast':
                this.updates.push(msg.update);
                if (this.updates.length > 50) this.updates.shift();
                this.render();
                break;
            case 'viewer:state':
                if (msg.teamUpdates && Array.isArray(msg.teamUpdates)) {
                    // Prepend historical updates (avoid duplicates)
                    for (const u of msg.teamUpdates) {
                        if (!this.updates.some(e => e.timestamp === u.timestamp && e.from === u.from)) {
                            this.updates.push(u);
                        }
                    }
                    if (this.updates.length > 50) this.updates.splice(0, this.updates.length - 50);
                }
                this.render();
                break;
        }
    }

    private render(): void {
        if (this.destroyed) return;
        const W = getWidth();
        const inner = W - 2;
        const now = new Date().toLocaleTimeString('en-US', { hour12: false });
        const connected = this.ws?.readyState === WebSocket.OPEN;
        const team = this.config.team;
        const uptime = this.formatUptime();
        const sharedDir = join(homedir(), '.vibehq', 'teams', team, 'shared');
        const bc = c.cyan;

        // Helper: wrap content in box borders, pad/truncate to exactly inner width
        const bline = (content: string): string => {
            const vis = stripAnsi(content).length;
            if (vis > inner) {
                const truncated = truncateVisible(content, inner);
                const tVis = stripAnsi(truncated).length;
                return `${bc}│${c.reset}${truncated}${' '.repeat(Math.max(0, inner - tVis))}${bc}│${c.reset}\n`;
            }
            return `${bc}│${c.reset}${content}${' '.repeat(inner - vis)}${bc}│${c.reset}\n`;
        };
        const sep = () => `${bc}├${'─'.repeat(inner)}┤${c.reset}\n`;

        let out = screen.clear;

        // ═══ Header ═══
        const statusDot = connected ? `${c.green}●${c.reset}` : `${c.yellow}○${c.reset}`;
        const statusLabel = connected ? 'Connected' : 'Connecting';
        const statusColor = connected ? c.green : c.yellow;

        out += `${bc}╭${'─'.repeat(inner)}╮${c.reset}\n`;
        out += bline('');
        out += bline(`   ${c.bold}${c.brightCyan}⚡ Poirot Factory${c.reset}  ${c.dim}team:${c.reset} ${c.bold}${c.white}${team}${c.reset}${' '.repeat(Math.max(1, inner - 30 - team.length - now.length))}${c.gray}${now}${c.reset}   `);
        out += bline(`   ${statusDot} ${statusColor}${statusLabel}${c.reset}  ${c.dim}uptime: ${uptime}${c.reset}`);
        out += bline('');
        out += sep();

        // ═══ Agents ═══
        // Responsive columns: name(11) + cli(10) + status(10) + prefix(4) = 35 fixed
        const roleW = Math.max(10, inner - 37);

        out += bline(` ${c.bold}${c.white} AGENTS${c.reset}`);
        out += bline('');
        out += bline(`  ${c.dim}${padRight('NAME', 12)}${padRight('ROLE', roleW)}${padRight('CLI', 10)}STATUS${c.reset}`);
        out += bline(`  ${c.dim}${'─'.repeat(inner - 4)}${c.reset}`);

        const onlineNames = new Set(Array.from(this.agents.values()).map(a => a.name));

        for (const agent of this.agents.values()) {
            const statusColor2 = agent.status === 'idle' ? c.green : agent.status === 'working' ? c.yellow : c.magenta;
            const dot = `${statusColor2}●${c.reset}`;
            const cli = agent.cli || this.config.agents.find(a => a.name === agent.name)?.cli || '?';
            const roleTrunc = (agent.role || '—').length > roleW ? (agent.role || '—').substring(0, roleW - 1) + '…' : (agent.role || '—');
            out += bline(`  ${dot} ${c.bold}${padRight(agent.name, 11)}${c.reset}${padRight(roleTrunc, roleW)}${padRight(`[${cli}]`, 10)}${statusColor2}${agent.status}${c.reset}`);
        }

        for (const a of this.config.agents) {
            if (!onlineNames.has(a.name)) {
                const roleTrunc = a.role.length > roleW ? a.role.substring(0, roleW - 1) + '…' : a.role;
                out += bline(`  ${c.dim}○ ${padRight(a.name, 11)}${padRight(roleTrunc, roleW)}${padRight(`[${a.cli}]`, 10)}offline${c.reset}`);
            }
        }

        if (this.agents.size === 0 && this.config.agents.length === 0) {
            out += bline(`  ${c.dim}No agents configured${c.reset}`);
        }

        out += bline('');
        out += sep();

        // ═══ Team Updates ═══
        out += bline(` ${c.bold}${c.white} TEAM UPDATES${c.reset}`);
        out += bline('');

        if (this.updates.length === 0) {
            out += bline(`  ${c.dim}No updates yet${c.reset}`);
        } else {
            const maxMsg = Math.max(10, inner - 20);
            for (const u of this.updates.slice(-6)) {
                const time = new Date(u.timestamp).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });
                const plain = stripAnsi(u.message);
                const msg = plain.length > maxMsg ? plain.substring(0, maxMsg - 1) + '…' : u.message;
                out += bline(`  ${c.gray}${time}${c.reset}  ${c.bold}${padRight(u.from, 8)}${c.reset} ${msg}`);
            }
        }

        out += bline('');
        out += sep();

        // ═══ Shared Files ═══
        out += bline(` ${c.bold}${c.white} SHARED FILES${c.reset}`);
        out += bline('');

        try {
            if (existsSync(sharedDir)) {
                const files = readdirSync(sharedDir);
                if (files.length === 0) {
                    out += bline(`  ${c.dim}No shared files${c.reset}`);
                } else {
                    const nameW = Math.max(15, inner - 28);
                    for (const f of files.slice(0, 6)) {
                        const stat = statSync(join(sharedDir, f));
                        const size = stat.size < 1024 ? `${stat.size}B` : `${(stat.size / 1024).toFixed(1)}KB`;
                        const modified = stat.mtime.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });
                        const fname = f.length > nameW ? f.substring(0, nameW - 1) + '…' : f;
                        out += bline(`  ${c.green}📄${c.reset} ${padRight(fname, nameW)}${c.dim}${padRight(size, 10)}${modified}${c.reset}`);
                    }
                    if (files.length > 6) {
                        out += bline(`  ${c.dim}…and ${files.length - 6} more${c.reset}`);
                    }
                }
            } else {
                out += bline(`  ${c.dim}No shared files${c.reset}`);
            }
        } catch {
            out += bline(`  ${c.dim}Unable to read shared directory${c.reset}`);
        }

        out += bline('');
        out += sep();

        // ═══ Footer ═══
        out += bline(`  ${c.dim}[r]${c.reset} refresh     ${c.dim}[q]${c.reset} back to menu`);
        out += `${bc}╰${'─'.repeat(inner)}╯${c.reset}\n`;

        process.stdout.write(out);
    }

    private formatUptime(): string {
        const s = Math.floor((Date.now() - this.startTime) / 1000);
        if (s < 60) return `${s}s`;
        if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
        return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
    }

    private cleanup(): void {
        this.destroyed = true; // Stop all reconnect timers
        if (this.interval) { clearInterval(this.interval); this.interval = null; }
        if (this.ws) {
            try { this.ws.close(); } catch { }
            this.ws = null;
        }
        process.stdout.write(cursor.show + screen.clear);
    }
}
