// ============================================================
// Telegram Bridge — Bidirectional Hub ↔ Telegram relay
// ============================================================

import { Bot } from 'grammy';
import { HubClient } from '../mcp/hub-client.js';
import type {
    RelayQuestionMessage,
    RelayTaskMessage,
    RelayReplyDeliveredMessage,
    TeamUpdate,
    TaskState,
    ArtifactMeta,
    ContractState,
} from '../shared/types.js';

export interface TelegramBridgeOptions {
    botToken: string;
    chatId: number;
    hubUrl: string;
    agentName: string;
    team: string;
    defaultTarget?: string;
}

const MAX_TG_LENGTH = 4096;

export class TelegramBridge {
    private bot: Bot;
    private hub: HubClient;
    private chatId: number;
    private defaultTarget: string | undefined;

    constructor(private options: TelegramBridgeOptions) {
        this.chatId = options.chatId;
        this.defaultTarget = options.defaultTarget;

        this.bot = new Bot(options.botToken);
        this.hub = new HubClient(
            options.hubUrl,
            options.agentName,
            'Human Bridge',
            options.team,
            120000,
            'telegram',
        );
    }

    async start(): Promise<void> {
        this.setupBotHandlers();
        this.setupHubListeners();

        // Connect to Hub (retries internally on failure)
        try {
            await this.hub.connect();
            console.log(`[Telegram] Connected to Hub as "${this.options.agentName}" in team "${this.options.team}"`);
        } catch {
            console.error('[Telegram] Could not connect to Hub, will retry in background...');
        }

        // Mark as idle so messages are delivered immediately
        this.hub.updateStatus('idle');

        // Start Telegram polling
        this.bot.start({
            onStart: () => {
                console.log(`[Telegram] Bot started. Authorized chat: ${this.chatId}`);
                if (this.defaultTarget) {
                    console.log(`[Telegram] Default target: ${this.defaultTarget}`);
                }
            },
        });
    }

    async stop(): Promise<void> {
        this.bot.stop();
    }

    // ─── Hub → Telegram ─────────────────────────────────────

    private setupHubListeners(): void {
        this.hub.on('relay:question', (msg: RelayQuestionMessage) => {
            this.sendToTelegram(`❓ <b>[Pregunta de ${msg.fromAgent}]</b>\n${this.escapeHtml(msg.question)}`);
        });

        this.hub.on('relay:task', (msg: RelayTaskMessage) => {
            this.sendToTelegram(`📋 <b>[Tarea de ${msg.fromAgent}]</b> (${msg.priority})\n${this.escapeHtml(msg.task)}`);
        });

        this.hub.on('relay:reply', (msg: RelayReplyDeliveredMessage) => {
            this.sendToTelegram(`💬 <b>${msg.fromAgent}:</b>\n${this.escapeHtml(msg.message)}`);
        });

        this.hub.on('team:update', (update: TeamUpdate) => {
            this.sendToTelegram(`📢 <b>[Update - ${update.from}]</b>\n${this.escapeHtml(update.message)}`);
        });

        this.hub.on('task:created', (task: TaskState) => {
            this.sendToTelegram(`🆕 <b>[Nueva Tarea]</b> ${this.escapeHtml(task.title)} → ${task.assignee}`);
        });

        this.hub.on('task:status', (task: TaskState) => {
            this.sendToTelegram(`📌 <b>[Tarea]</b> ${this.escapeHtml(task.title)} → ${task.status}`);
        });

        this.hub.on('artifact:changed', (artifact: ArtifactMeta, action: string) => {
            this.sendToTelegram(`📄 <b>[Artifact ${action}]</b> ${artifact.filename}: ${this.escapeHtml(artifact.summary)}`);
        });

        this.hub.on('contract:status', (contract: ContractState) => {
            const signed = contract.signatures.map(s => s.signer).join(', ') || 'ninguno';
            const pending = contract.requiredSigners.filter(
                s => !contract.signatures.some(sig => sig.signer === s)
            ).join(', ') || 'ninguno';
            this.sendToTelegram(
                `📝 <b>[Contrato]</b> ${contract.specPath}\nFirmaron: ${signed}\nPendiente: ${pending}`
            );
        });
    }

    // ─── Telegram → Hub ─────────────────────────────────────

    private setupBotHandlers(): void {
        // Security: only process messages from authorized chat
        this.bot.use(async (ctx, next) => {
            if (ctx.chat?.id === this.chatId) {
                return next();
            }
            // Silently ignore unauthorized chats
        });

        this.bot.command('ask', async (ctx) => {
            const text = ctx.match;
            const spaceIdx = text.indexOf(' ');
            if (spaceIdx === -1) {
                return ctx.reply('Uso: /ask <agente> <pregunta>');
            }
            const agent = text.slice(0, spaceIdx);
            const question = text.slice(spaceIdx + 1);
            console.log(`[Telegram] DEBUG /ask — agent="${agent}", question="${question}", ws_open=${(this.hub as any).ws?.readyState === 1}`);
            this.hub.ask(agent, question);
            await ctx.reply(`→ Pregunta enviada a ${agent}`);
        });

        this.bot.command('reply', async (ctx) => {
            const text = ctx.match;
            const spaceIdx = text.indexOf(' ');
            if (spaceIdx === -1) {
                return ctx.reply('Uso: /reply <agente> <mensaje>');
            }
            const agent = text.slice(0, spaceIdx);
            const message = text.slice(spaceIdx + 1);
            this.hub.reply(agent, message);
            await ctx.reply(`→ Reply enviado a ${agent}`);
        });

        this.bot.command('assign', async (ctx) => {
            const text = ctx.match;
            const spaceIdx = text.indexOf(' ');
            if (spaceIdx === -1) {
                return ctx.reply('Uso: /assign <agente> <tarea>');
            }
            const agent = text.slice(0, spaceIdx);
            const task = text.slice(spaceIdx + 1);
            this.hub.assign(agent, task);
            await ctx.reply(`→ Tarea asignada a ${agent}`);
        });

        this.bot.command('update', async (ctx) => {
            const text = ctx.match;
            if (!text) return ctx.reply('Uso: /update <mensaje>');
            this.hub.postUpdate(text);
            await ctx.reply('→ Update publicado');
        });

        this.bot.command('status', async (ctx) => {
            const teammates = this.hub.getTeammates();
            if (teammates.length === 0) {
                return ctx.reply('No hay teammates conectados.');
            }
            const lines = teammates.map(t => {
                const icon = t.status === 'idle' ? '🟢' : t.status === 'working' ? '🟡' : '🔴';
                return `${icon} <b>${t.name}</b> (${t.role}) — ${t.status}`;
            });
            await this.sendToTelegram(`👥 <b>Team Status</b>\n\n${lines.join('\n')}`);
        });

        this.bot.command('tasks', async (ctx) => {
            const tasks = await this.hub.listTasks('active');
            if (tasks.length === 0) {
                return ctx.reply('No hay tareas activas.');
            }
            const lines = tasks.map(t => {
                const icon = t.status === 'done' ? '✅' : t.status === 'in_progress' ? '🔄' : t.status === 'blocked' ? '🚫' : '⏳';
                return `${icon} <b>${t.title}</b> → ${t.assignee} [${t.status}]`;
            });
            await this.sendToTelegram(`📋 <b>Tareas Activas</b>\n\n${lines.join('\n')}`);
        });

        this.bot.command('inbox', async (ctx) => {
            const messages = this.hub.getInbox();
            if (messages.length === 0) {
                return ctx.reply('Inbox vacío.');
            }
            const lines = messages.map(m => `• [${m.type}] <b>${m.from}</b>: ${this.escapeHtml(m.message)}`);
            await this.sendToTelegram(`📥 <b>Inbox</b>\n\n${lines.join('\n')}`);
        });

        this.bot.command('help', async (ctx) => {
            await ctx.reply(
                [
                    '<b>Comandos disponibles:</b>',
                    '/ask &lt;agente&gt; &lt;pregunta&gt; — Preguntar a un agente',
                    '/reply &lt;agente&gt; &lt;mensaje&gt; — Responder a un agente',
                    '/assign &lt;agente&gt; &lt;tarea&gt; — Asignar tarea',
                    '/update &lt;mensaje&gt; — Publicar update al equipo',
                    '/status — Ver estado del equipo',
                    '/tasks — Ver tareas activas',
                    '/inbox — Ver mensajes pendientes',
                    '',
                    this.defaultTarget
                        ? `Texto sin comando → se envía a <b>${this.defaultTarget}</b>`
                        : 'Configurá --default-target para enviar texto directo a un agente',
                ].join('\n'),
                { parse_mode: 'HTML' }
            );
        });

        // Plain text → default target
        this.bot.on('message:text', async (ctx) => {
            const text = ctx.message.text;
            if (text.startsWith('/')) return; // unknown command, ignore

            if (this.defaultTarget) {
                this.hub.reply(this.defaultTarget, text);
            } else {
                await ctx.reply('No hay default target configurado. Usá /ask <agente> <pregunta> o iniciá con --default-target');
            }
        });
    }

    // ─── Helpers ─────────────────────────────────────────────

    private async sendToTelegram(html: string): Promise<void> {
        try {
            // Split long messages
            if (html.length <= MAX_TG_LENGTH) {
                await this.bot.api.sendMessage(this.chatId, html, { parse_mode: 'HTML' });
            } else {
                // Chunk by max length, trying to split on newlines
                let remaining = html;
                while (remaining.length > 0) {
                    let chunk: string;
                    if (remaining.length <= MAX_TG_LENGTH) {
                        chunk = remaining;
                        remaining = '';
                    } else {
                        const splitAt = remaining.lastIndexOf('\n', MAX_TG_LENGTH);
                        const idx = splitAt > MAX_TG_LENGTH / 2 ? splitAt : MAX_TG_LENGTH;
                        chunk = remaining.slice(0, idx);
                        remaining = remaining.slice(idx);
                    }
                    await this.bot.api.sendMessage(this.chatId, chunk, { parse_mode: 'HTML' });
                }
            }
        } catch (err: any) {
            console.error('[Telegram] Failed to send message:', err.message);
        }
    }

    private escapeHtml(text: string): string {
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }
}
