/**
 * On a hosted server (Vercel) Jarvis cannot reach the user's computer by itself.
 * The server sends a `call` down the open reply stream, the page runs it, and
 * posts the outcome to /api/device/result:
 *   - `open` runs in the page itself (a new browser tab)
 *   - everything else runs in the Jarvis PC Agent (src/agent) on the user's computer
 */
export const AGENT_PORT = 47615;
export const AGENT_URL = `http://127.0.0.1:${AGENT_PORT}/`;

/** Increase it when src/agent or the code it uses changes. A running agent gets the new code at its next start. */
export const AGENT_VERSION = 4;

/**
 * The oldest agent this site still works with. Increase it only when the page or the server
 * cannot work with older agents: users of version 2 (no self-update) must then download again.
 */
export const MIN_AGENT_VERSION = 2;

/** Answer to `ping`. Version 2 sends only the version. */
export type AgentHello = { version: number; browserToken?: boolean; /** It belongs to the Windows app (desktop-agent) */ desktop?: boolean };

/** Is a Jarvis page open? The page reports it, and the Windows app asks before it reacts to a clap. */
export type PageState = { open: boolean };
/** Browsers slow down the timers of hidden pages to one per minute */
export const PAGE_VALID_MS = 90_000;

export type AgentOp = 'ping' | 'page' | 'status' | 'browser_token' | 'screen' | 'instant' | 'browser_tools' | 'tool' | 'confirm';
export type DeviceOp = AgentOp | 'open';

export type DeviceCall = { type: 'call'; id: string; op: DeviceOp; payload: Record<string, unknown> };
export type DeviceOutcome = { ok: true; value: unknown } | { ok: false; error: string };

/** Sent by the page with every message. */
export type DeviceInfo = {
  /** The PC agent answers */
  agent: boolean;
  /** The PC agent is waiting for the user's yes or no */
  pending: boolean;
  /** The user allowed everything at once, so the agent does not ask before each action */
  fullAccess: boolean;
};

export type ToolOutcome = { result: unknown; untrusted: boolean; confirmation: string | null };
export type ApprovedAction = { summary: string; result: string };
export type RemoteToolInfo = { name: string; description?: string; inputSchema: Record<string, unknown> };
