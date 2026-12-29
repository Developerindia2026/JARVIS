/** Browser side of device calls: opens tabs, and passes the rest to the PC agent on this computer. */
import { agentLauncher } from './setup';
import { AGENT_URL, AGENT_VERSION, type AgentOp, type DeviceCall, type DeviceInfo, type DeviceOutcome, type ToolOutcome } from './protocol';

const ENABLED_KEY = 'jarvis-pc-agent';

let connected = false;
let pending = false;
let outdated = false;

/** Chrome asks for permission on the first contact, so only contact the agent after the user chose it. */
export function isAgentEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) === '1';
  } catch {
    return connected;
  }
}

async function askAgent(op: AgentOp, payload: object = {}, signal?: AbortSignal): Promise<DeviceOutcome> {
  const init: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, payload }),
    signal,
  };
  let request: Request;
  try {
    // Chrome 142+: tells the browser that this address is on the same computer
    request = new Request(AGENT_URL, { ...init, targetAddressSpace: 'loopback' } as RequestInit);
  } catch {
    request = new Request(AGENT_URL, init);
  }
  const response = await fetch(request);
  if (!response.ok) throw new Error('The PC agent was started for another site.');
  return response.json();
}

async function ping(timeoutMs: number): Promise<boolean> {
  const outcome = await askAgent('ping', {}, AbortSignal.timeout(timeoutMs)).catch(() => null);
  outdated = Boolean(outcome?.ok && (outcome.value as { version?: number }).version !== AGENT_VERSION);
  connected = Boolean(outcome?.ok) && !outdated;
  return connected;
}

/** Saves the file that starts the PC agent for this site. */
export async function downloadAgent(): Promise<void> {
  const response = await fetch('/jarvis-agent.cjs', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`The PC agent is missing on this site (${response.status}).`);
  const file = new Blob([agentLauncher(location.origin, await response.text())], { type: 'application/octet-stream' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'jarvis-pc-agent.cmd';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** An agent answers, but it was downloaded before the last update of the site. */
export const isAgentOutdated = () => outdated;

/** Called by a button. Waits long enough for the user to answer Chrome's question. */
export async function connectAgent(): Promise<boolean> {
  if (!(await ping(60_000))) return false;
  try {
    localStorage.setItem(ENABLED_KEY, '1');
  } catch {}
  return true;
}

/** True when the agent was connected before and answers now. */
export async function isAgentConnected(): Promise<boolean> {
  return isAgentEnabled() ? ping(1_500) : false;
}

export async function deviceInfo(): Promise<DeviceInfo> {
  const info = { agent: await isAgentConnected(), pending };
  // Any message answers or drops the waiting action
  pending = false;
  return info;
}

export async function agentStatus<Status>(): Promise<Status | null> {
  if (!connected) return null;
  const outcome = await askAgent('status', {}, AbortSignal.timeout(4_000)).catch(() => null);
  return outcome?.ok ? (outcome.value as Status) : null;
}

/** Tabs opened by this page, one per site. */
const tabs = new Map<string, Window>();

function openTab(input: unknown, newTab: boolean): boolean {
  const url = new URL(String(input));
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Only web pages can be opened.');

  const known = tabs.get(url.hostname);
  if (known && !known.closed && !newTab) {
    // "open youtube" while it is open: do not interrupt the video
    if (url.pathname !== '/' || url.search) known.location.href = url.href;
    known.focus();
    return true;
  }
  const tab = window.open(url.href, '_blank');
  if (!tab) return false;
  // The opened site must not be able to change this page
  try {
    tab.opener = null;
  } catch {}
  tabs.set(url.hostname, tab);
  return true;
}

/** Runs one call of the server and reports the outcome. */
export async function runDeviceCall(
  { id, op, payload }: DeviceCall,
  signal: AbortSignal,
  onBlocked: (url: string) => void
): Promise<void> {
  let outcome: DeviceOutcome;
  try {
    if (op === 'open') {
      const opened = openTab(payload.url, payload.newTab === true);
      if (!opened) onBlocked(String(payload.url));
      outcome = { ok: true, value: { opened } };
    } else {
      outcome = await askAgent(op, payload, signal);
      if (op === 'tool' && outcome.ok && (outcome.value as ToolOutcome).confirmation) pending = true;
    }
  } catch (error) {
    outcome = { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  if (signal.aborted) return;
  await fetch('/api/device/result', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, outcome }),
    signal,
  }).catch((error) => console.error('[device] Could not report the result:', error));
}
