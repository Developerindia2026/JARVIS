/** Browser side of device calls: opens tabs, and passes the rest to the PC agent on this computer. */
import { agentLauncher } from './setup';
import { AGENT_URL, AGENT_VERSION, MIN_AGENT_VERSION, type AgentHello, type AgentOp, type DeviceCall, type DeviceInfo, type DeviceOutcome, type ToolOutcome } from './protocol';

const ENABLED_KEY = 'jarvis-pc-agent';

let connected = false;
let pending = false;
let hello: AgentHello | null = null;

const ASK_FIRST_KEY = 'jarvis-ask-first';

/** Full access: Jarvis does not ask before each risky action. The user can turn it off in the popup. */
export function isFullAccess(): boolean {
  try {
    return localStorage.getItem(ASK_FIRST_KEY) !== '1';
  } catch {
    // The choice cannot be read, so ask
    return false;
  }
}

export function setFullAccess(on: boolean): void {
  try {
    if (on) localStorage.removeItem(ASK_FIRST_KEY);
    else localStorage.setItem(ASK_FIRST_KEY, '1');
  } catch {}
}

/** Chrome asks for permission on the first contact, so only contact the agent after the user chose it. */
export function isAgentEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) === '1';
  } catch {
    return connected;
  }
}

/** From now on the page looks for the agent by itself. */
export function enableAgent(): void {
  try {
    localStorage.setItem(ENABLED_KEY, '1');
  } catch {}
}

/** This computer has the Windows app, which brings the agent along. */
export const hasDesktopApp = () => hello?.desktop === true;

async function askAgent(op: AgentOp, payload: object = {}, signal?: AbortSignal): Promise<DeviceOutcome> {
  const init: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, payload }),
    signal,
    // The last report of a page that is being closed
    keepalive: op === 'page',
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

const PAGE_REPORT_MS = 20_000;

/** Tells the agent that a Jarvis page is open, so the Windows app leaves claps to it. Returns the clean-up. */
export function reportPage(): () => void {
  const report = (open: boolean) => {
    if (isAgentEnabled()) void askAgent('page', { open }, open ? AbortSignal.timeout(4_000) : undefined).catch(() => {});
  };
  const leave = () => report(false);
  const back = () => report(true);
  report(true);
  const timer = setInterval(back, PAGE_REPORT_MS);
  window.addEventListener('pagehide', leave);
  window.addEventListener('pageshow', back);
  return () => {
    clearInterval(timer);
    window.removeEventListener('pagehide', leave);
    window.removeEventListener('pageshow', back);
  };
}

async function ping(timeoutMs: number): Promise<boolean> {
  const outcome = await askAgent('ping', {}, AbortSignal.timeout(timeoutMs)).catch(() => null);
  hello = outcome?.ok ? (outcome.value as AgentHello) : null;
  connected = hello !== null && hello.version >= MIN_AGENT_VERSION;
  return connected;
}

/** Something answers at the address of the agent, but this page may not read it: an agent of another site. */
const isOtherSite = () =>
  fetch(AGENT_URL, { mode: 'no-cors', signal: AbortSignal.timeout(2_000) }).then(
    () => true,
    () => false
  );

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

/** An agent answers, but it is too old for this site. */
export const isAgentOutdated = () => hello !== null && hello.version < MIN_AGENT_VERSION;

/** The agent works, but was downloaded before agents could update themselves. */
export const isAgentOld = () => connected && hello!.version < AGENT_VERSION;

/** Chrome connects without the "Allow" page of the extension. */
export const hasAgentBrowserToken = () => hello?.browserToken === true;

export async function sendBrowserToken(token: string): Promise<void> {
  const outcome = await askAgent('browser_token', { token }, AbortSignal.timeout(20_000));
  if (!outcome.ok) throw new Error(outcome.error);
}

export type ConnectResult = 'connected' | 'missing' | 'other-site' | 'outdated';

/** The agent needs a few seconds to start, and longer when it updates itself. */
const START_WAIT_MS = 20_000;

/** Called by a button. Waits for an agent that is just starting, and for the user to answer Chrome's question. */
export async function connectAgent(): Promise<ConnectResult> {
  const deadline = Date.now() + START_WAIT_MS;
  for (;;) {
    if (await ping(60_000)) break;
    if (isAgentOutdated()) return 'outdated';
    if (Date.now() >= deadline) return (await isOtherSite()) ? 'other-site' : 'missing';
    await new Promise((resolve) => setTimeout(resolve, 700));
  }
  enableAgent();
  return 'connected';
}

/** True when the agent was connected before and answers now. */
export async function isAgentConnected(): Promise<boolean> {
  return isAgentEnabled() ? ping(1_500) : false;
}

export async function deviceInfo(): Promise<DeviceInfo> {
  const info = { agent: await isAgentConnected(), pending, fullAccess: isFullAccess() };
  // Any message answers or drops the waiting action
  pending = false;
  return info;
}

/** What is on the screen (JPEG, base64), or null without an agent that can see it. */
export async function agentScreen(): Promise<string | null> {
  if (!(await isAgentConnected())) return null;
  const outcome = await askAgent('screen', {}, AbortSignal.timeout(20_000)).catch(() => null);
  return outcome?.ok && typeof outcome.value === 'string' ? outcome.value : null;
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
