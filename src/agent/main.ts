/**
 * Jarvis PC Agent: lets the hosted Jarvis site control this Windows computer.
 * Usage: node jarvis-agent.cjs https://your-jarvis-site.com
 *
 * It runs the same code and the same safety rules (policy.ts) as a local Jarvis server.
 * Built into public/jarvis-agent.cjs by scripts/build-agent.mjs.
 */
import './workspace';
import './log';
import http from 'node:http';
import { asSchema, type ToolSet } from 'ai';
import type { z } from 'zod';
import { AGENT_VERSION, PAGE_VALID_MS, type PageState, type AgentHello, type AgentOp, type ApprovedAction, type DeviceOutcome, type RemoteToolInfo, type ToolOutcome } from '@/lib/device/protocol';
import { parseInstantCommand } from '@/lib/jarvis/commands';
import { prepareTabs } from '@/lib/jarvis/chromeTabs';
import { captureScreen, loadApps } from '@/lib/jarvis/computer';
import { takePending } from '@/lib/jarvis/confirmations';
import { runInstantCommand } from '@/lib/jarvis/instant';
import { systemStatus } from '@/lib/jarvis/status';
import { createComputerTools, type TurnContext } from '@/lib/jarvis/tools';
import { getBrowserTools, hasBrowserToken, saveBrowserToken } from '@/lib/mcp/playWright';
import { isAllowed, PORT, readSite } from './guard';
import { LOG_FILE, show } from './log';
import { stopOlderAgent } from './replace';
import { runLatest } from './update';

const USER = 'this-computer';
const MAX_BODY = 1_000_000;

type Payload = Record<string, unknown>;

/** The current request of the user. Kept between calls, so warnings about untrusted text stay in force. */
let current: { id: string; turn: TurnContext; tools: ToolSet } | null = null;

function turnFor(payload: Payload) {
  const id = String(payload.turnId);
  if (current?.id !== id) {
    const turn: TurnContext = {
      userId: USER,
      sawUntrustedContent: false,
      confirmation: null,
      newTabAllowed: payload.newTabAllowed === true,
      fullAccess: payload.fullAccess === true,
      reports: [],
    };
    current = { id, turn, tools: createComputerTools(turn) };
  }
  if (payload.untrusted === true) current.turn.sawUntrustedContent = true;
  return current;
}

async function runTool(payload: Payload): Promise<ToolOutcome> {
  const { turn, tools } = turnFor(payload);
  const name = String(payload.name);
  const options = { toolCallId: name, messages: [], context: {} } as never;
  const before = turn.confirmation;
  let result: unknown;

  if (Object.hasOwn(tools, name)) {
    const input = (tools[name].inputSchema as z.ZodType).parse(payload.input);
    result = await tools[name].execute!(input as never, options);
  } else {
    const browser = await getBrowserTools();
    if (!Object.hasOwn(browser, name)) throw new Error(`Unknown tool "${name}".`);
    // Web pages are written by strangers
    turn.sawUntrustedContent = true;
    const answer = (await browser[name].execute!(payload.input as never, options)) as { isError?: boolean; content?: unknown };
    const text = (Array.isArray(answer.content) ? answer.content : [])
      .map((part) => (part?.type === 'text' ? part.text : ''))
      .join('\n');
    result = answer.isError ? { error: text } : text;
  }
  return {
    result,
    untrusted: turn.sawUntrustedContent,
    confirmation: turn.confirmation === before ? null : turn.confirmation,
  };
}

async function confirm(payload: Payload): Promise<ApprovedAction | null> {
  const action = takePending(USER);
  if (!action || payload.decision !== 'yes') return null;
  console.log(`[agent] Approved: ${action.summary}`);
  const result = await action.run().catch((error) => `Failed: ${error instanceof Error ? error.message : String(error)}`);
  return { summary: action.summary, result };
}

let pageSeenAt = 0;

const OPS: Record<AgentOp, (payload: Payload) => Promise<unknown>> = {
  ping: async (): Promise<AgentHello> => ({ version: AGENT_VERSION, browserToken: await hasBrowserToken(), desktop: Boolean(process.env.JARVIS_DESKTOP) }),
  page: async ({ open }): Promise<PageState> => {
    if (typeof open === 'boolean') pageSeenAt = open ? Date.now() : 0;
    return { open: Date.now() - pageSeenAt < PAGE_VALID_MS };
  },
  browser_token: async ({ token }) => saveBrowserToken(String(token)),
  status: systemStatus,
  screen: captureScreen,
  instant: async ({ message }) => {
    const command = parseInstantCommand(String(message));
    return command && runInstantCommand(command, true);
  },
  browser_tools: async (): Promise<RemoteToolInfo[]> =>
    Promise.all(
      Object.entries(await getBrowserTools()).map(async ([name, definition]) => ({
        name,
        description: typeof definition.description === 'string' ? definition.description : undefined,
        inputSchema: (await asSchema(definition.inputSchema).jsonSchema) as Record<string, unknown>,
      }))
    ),
  tool: runTool,
  confirm,
};

async function readBody(request: http.IncomingMessage): Promise<{ op?: unknown; payload?: Payload }> {
  let body = '';
  request.setEncoding('utf8');
  for await (const chunk of request) {
    body += chunk;
    if (body.length > MAX_BODY) throw new Error('Request is too large.');
  }
  return JSON.parse(body);
}

const site = readSite(process.argv[2]);
if (!site) {
  show('Usage: node jarvis-agent.cjs https://your-jarvis-site.com');
  process.exit(1);
}

const server = http.createServer(async (request, response) => {
  if (!isAllowed(request.headers, site)) {
    response.writeHead(403).end();
    return;
  }
  response.setHeader('Access-Control-Allow-Origin', request.headers.origin!);
  response.setHeader('Vary', 'Origin');
  if (request.method === 'OPTIONS') {
    response.setHeader('Access-Control-Allow-Methods', 'POST');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    response.setHeader('Access-Control-Allow-Private-Network', 'true');
    response.writeHead(204).end();
    return;
  }
  if (request.method !== 'POST' || request.headers['content-type'] !== 'application/json') {
    response.writeHead(405).end();
    return;
  }

  let outcome: DeviceOutcome;
  try {
    const { op, payload = {} } = await readBody(request);
    if (typeof op !== 'string' || !Object.hasOwn(OPS, op)) throw new Error('Unknown request.');
    // The token itself is never logged
    if (op !== 'ping' && op !== 'status' && op !== 'page') console.log(`[agent] ${op} ${payload.name ?? payload.message ?? ''}`);
    outcome = { ok: true, value: (await OPS[op as AgentOp](payload)) ?? null };
  } catch (error) {
    console.error('[agent] Failed:', error);
    outcome = { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(outcome));
});

let replaced = false;
server.on('error', async (error: NodeJS.ErrnoException) => {
  // Usually an older version in a forgotten window
  if (error.code === 'EADDRINUSE' && !replaced) {
    replaced = true;
    if (await stopOlderAgent().catch(() => false)) {
      show('The older Jarvis PC Agent was stopped.');
      setTimeout(() => server.listen(PORT, '127.0.0.1'), 500);
      return;
    }
  }
  show(error.code === 'EADDRINUSE' ? `Another program uses port ${PORT}.` : String(error));
  process.exit(1);
});
server.on('listening', () => {
  show(`Jarvis PC Agent is running for ${site}`);
  show('Keep this window open. Close it to stop Jarvis from controlling this computer.');
  show(`Log: ${LOG_FILE}`);
  if (process.platform !== 'win32') return;
  // Everything slow happens now, not at the first command. This does not open anything in Chrome.
  prepareTabs();
  void loadApps().catch(() => {});
  void getBrowserTools().catch(() => {});
});
// The downloaded file may be old: it continues with the code the site has now
void runLatest(site).then((started) => {
  if (!started) server.listen(PORT, '127.0.0.1');
});
