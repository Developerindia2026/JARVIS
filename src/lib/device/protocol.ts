/**
 * On a hosted server (Vercel) Jarvis cannot reach the user's computer by itself.
 * The server sends a `call` down the open reply stream, the page runs it, and
 * posts the outcome to /api/device/result:
 *   - `open` runs in the page itself (a new browser tab)
 *   - everything else runs in the Jarvis PC Agent (src/agent) on the user's computer
 */
export const AGENT_PORT = 47615;
export const AGENT_URL = `http://127.0.0.1:${AGENT_PORT}/`;

/** Increase it when src/agent or the code it uses changes: the page then asks for a new download. */
export const AGENT_VERSION = 2;

export type AgentOp = 'ping' | 'status' | 'instant' | 'browser_tools' | 'tool' | 'confirm';
export type DeviceOp = AgentOp | 'open';

export type DeviceCall = { type: 'call'; id: string; op: DeviceOp; payload: Record<string, unknown> };
export type DeviceOutcome = { ok: true; value: unknown } | { ok: false; error: string };

/** Sent by the page with every message. */
export type DeviceInfo = {
  /** The PC agent answers */
  agent: boolean;
  /** The PC agent is waiting for the user's yes or no */
  pending: boolean;
};

export type ToolOutcome = { result: unknown; untrusted: boolean; confirmation: string | null };
export type ApprovedAction = { summary: string; result: string };
export type RemoteToolInfo = { name: string; description?: string; inputSchema: Record<string, unknown> };
