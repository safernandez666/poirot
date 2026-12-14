// ============================================================
// MCP Tool: check_inbox — retrieve pending messages
// ============================================================

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { HubClient } from '../hub-client.js';

export function registerCheckInbox(server: McpServer, hubClient: HubClient): void {
    server.tool(
        'check_inbox',
        'Check for pending messages from teammates (questions, task assignments, and replies). Messages are cleared after reading. Use this to see if anyone has sent you something since your last check.',
        {},
        async () => {
            const messages = hubClient.getInbox();

            if (messages.length === 0) {
                return {
                    content: [{
                        type: 'text' as const,
                        text: JSON.stringify({ status: 'empty', message: 'No pending messages.' }),
                    }],
                };
            }

            return {
                content: [{
                    type: 'text' as const,
                    text: JSON.stringify({
                        status: 'messages',
                        count: messages.length,
                        messages,
                    }, null, 2),
                }],
            };
        },
    );
}
