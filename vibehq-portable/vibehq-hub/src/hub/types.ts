// ============================================================
// Hub-specific Types
// ============================================================

import { WebSocket } from 'ws';
import type { Agent } from '../shared/types.js';

/**
 * An agent with its associated WebSocket connection.
 * Used internally by the Hub server.
 */
export interface ConnectedAgent extends Agent {
    ws: WebSocket;
    team: string;
    connectedAt: number;  // Timestamp for selecting most recent duplicate
}

/**
 * A viewer (e.g. VibeHQ frontend) connection.
 */
export interface ConnectedViewer {
    ws: WebSocket;
}
