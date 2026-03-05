// ============================================================
// CLI Entry: vibehq-telegram — Telegram Bridge
// ============================================================

import { TelegramBridge } from '../src/telegram/bridge.js';
import type { TelegramBridgeOptions } from '../src/telegram/bridge.js';

function parseArgs(): TelegramBridgeOptions {
    const args = process.argv.slice(2);

    let token = process.env.VIBEHQ_TELEGRAM_TOKEN || '';
    let chatId = parseInt(process.env.VIBEHQ_TELEGRAM_CHAT_ID || '', 10);
    let hubUrl = process.env.VIBEHQ_HUB_URL || 'ws://localhost:3001';
    let name = process.env.VIBEHQ_TELEGRAM_NAME || 'Human';
    let team = 'default';
    let defaultTarget: string | undefined;

    for (let i = 0; i < args.length; i++) {
        switch (args[i]) {
            case '--token':
                token = args[++i];
                break;
            case '--chat-id':
                chatId = parseInt(args[++i], 10);
                break;
            case '--hub':
                hubUrl = args[++i];
                break;
            case '--name':
                name = args[++i];
                break;
            case '--team':
                team = args[++i];
                break;
            case '--default-target':
                defaultTarget = args[++i];
                break;
            case '-h':
            case '--help':
                console.log(`
Usage: vibehq-telegram [options]

Start the Telegram ↔ Hub bridge

Options:
  --token <string>          Telegram bot token (or VIBEHQ_TELEGRAM_TOKEN)
  --chat-id <number>        Authorized Telegram chat ID (or VIBEHQ_TELEGRAM_CHAT_ID)
  --hub <url>               Hub WebSocket URL (default: ws://localhost:3001)
  --name <string>           Agent name in Hub (default: "Human")
  --team <string>           Team name (default: "default")
  --default-target <name>   Default agent for plain text messages
  -h, --help                Show help
`);
                process.exit(0);
        }
    }

    if (!token) {
        console.error('Error: Telegram bot token required (--token or VIBEHQ_TELEGRAM_TOKEN)');
        process.exit(1);
    }

    if (!chatId || isNaN(chatId)) {
        console.error('Error: Chat ID required (--chat-id or VIBEHQ_TELEGRAM_CHAT_ID)');
        process.exit(1);
    }

    return { botToken: token, chatId, hubUrl, agentName: name, team, defaultTarget };
}

const options = parseArgs();
const bridge = new TelegramBridge(options);

bridge.start().catch((err) => {
    console.error('[Telegram] Fatal:', err);
    process.exit(1);
});

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\n[Telegram] Shutting down...');
    bridge.stop();
    process.exit(0);
});

process.on('SIGTERM', () => {
    bridge.stop();
    process.exit(0);
});
