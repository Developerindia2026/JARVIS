import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createMCPClient } from '@ai-sdk/mcp';
import type { ToolSet } from 'ai';
import { childEnv, stopNodeOnPort } from '@/lib/jarvis/computer';
import { EXTENSION_ID } from './extension';

/**
 * Controls the user's own Chrome through the "Playwright Extension".
 *
 * Jarvis starts the Playwright MCP server by itself on the first browser task
 * and keeps the connection open, so later tasks start immediately.
 *
 * Optional settings in .env:
 *   PLAYWRIGHT_MCP_URL=http://127.0.0.1:8931/mcp
 *   PLAYWRIGHT_MCP_EXTENSION_TOKEN=...   (shown by the extension; skips its "Allow" page.
 *                                         Usually pasted once in the popup instead, see saveBrowserToken)
 *   PLAYWRIGHT_MCP_PROFILE_DIR_NAME=Profile 1   (found automatically when empty)
 */
const DEFAULT_MCP_URL = 'http://127.0.0.1:8931/mcp';
const MCP_PACKAGE = '@playwright/mcp@0.0.88';
const MAX_RESULT_CHARS = 14_000;

/** Only what Jarvis needs: fewer tools make the model faster, and none of these run arbitrary code. */
const ALLOWED_TOOLS = new Set([
  'browser_navigate',
  'browser_navigate_back',
  'browser_snapshot',
  'browser_click',
  'browser_hover',
  'browser_type',
  'browser_fill_form',
  'browser_press_key',
  'browser_select_option',
  'browser_tabs',
  'browser_wait_for',
  'browser_handle_dialog',
]);

type Client = Awaited<ReturnType<typeof createMCPClient>>;
/** `runCode` is for fixed scripts of Jarvis only (runInPage). The AI model never gets it. */
type Connection = { client: Client; tools: ToolSet; runCode?: ToolSet[string] };
type BrowserResult = { isError?: boolean; content?: unknown };
type Run = (input: object, options: object) => Promise<BrowserResult>;

const RUN_CODE = 'browser_run_code_unsafe';

const shared = globalThis as typeof globalThis & {
  _jarvisBrowser?: Promise<Connection> | null;
  _jarvisConnection?: Connection | null;
  _jarvisBrowserUsedAt?: number;
  _jarvisChromeReady?: boolean;
  /** Chrome did not accept the connection although a token was sent: probably a new token was made */
  _jarvisTokenFailed?: boolean;
};

const TOKEN_FILE = path.join(os.homedir(), '.jarvis', 'browser-token');

async function readToken(): Promise<string | null> {
  const configured = process.env.PLAYWRIGHT_MCP_EXTENSION_TOKEN?.trim();
  return configured || (await fs.readFile(TOKEN_FILE, 'utf8').catch(() => '')).trim() || null;
}

/** With the token of the extension Jarvis connects to Chrome without its "Allow" page. */
export async function hasBrowserToken(): Promise<boolean> {
  return !shared._jarvisTokenFailed && (await readToken()) !== null;
}

/** Keeps the token the user copied from the extension, and restarts the browser connection with it. */
export async function saveBrowserToken(input: string): Promise<boolean> {
  // The extension copies "PLAYWRIGHT_MCP_EXTENSION_TOKEN=..."
  const token = input.trim().replace(/^PLAYWRIGHT_MCP_EXTENSION_TOKEN=/, '').trim();
  if (!/^[\w-]{40,64}$/.test(token)) throw new Error('This is not the token of the Playwright Extension.');
  await fs.mkdir(path.dirname(TOKEN_FILE), { recursive: true });
  await fs.writeFile(TOKEN_FILE, token, { mode: 0o600 });
  shared._jarvisTokenFailed = false;

  // A server that is already running does not know the token
  if (shared._jarvisConnection) forget(shared._jarvisConnection);
  shared._jarvisBrowser = null;
  const url = serverUrl();
  if (await isRunning(url)) await stopNodeOnPort(Number(url.port || 80), 'playwright.mcp.*--extension');
  void getBrowserTools().catch((error) => console.error('[browser] Could not restart:', error));
  return true;
}

export class BrowserUnavailableError extends Error {
  name = 'BrowserUnavailableError';
}

/** True while the user is in the middle of a browser task ("ab pehle wale pe click karo"). */
export function browserUsedRecently(): boolean {
  return Date.now() - (shared._jarvisBrowserUsedAt ?? 0) < 5 * 60_000;
}

/** Has the user's Chrome answered through this connection? Before that, the first call opens an "Allow" page. */
export function isChromeConnected(): boolean {
  return Boolean(shared._jarvisConnection && shared._jarvisChromeReady);
}

function serverUrl(): URL {
  const raw = process.env.PLAYWRIGHT_MCP_URL?.trim() || DEFAULT_MCP_URL;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BrowserUnavailableError('PLAYWRIGHT_MCP_URL is not a valid URL.');
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) {
    throw new BrowserUnavailableError('PLAYWRIGHT_MCP_URL must be a plain http(s) URL.');
  }
  return url;
}

/** Any HTTP answer means the server is up (a plain GET is answered with 400). */
async function isRunning(url: URL): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1_000) });
    await response.body?.cancel();
    return true;
  } catch {
    return false;
  }
}

/** The Chrome profile that has the Playwright Extension installed, or null. */
async function findExtensionProfile(): Promise<string | null> {
  const configured = process.env.PLAYWRIGHT_MCP_PROFILE_DIR_NAME?.trim();
  const userData = path.join(process.env.LOCALAPPDATA ?? '', 'Google', 'Chrome', 'User Data');
  const folders = await fs.readdir(userData).catch(() => [] as string[]);
  for (const folder of folders) {
    if (configured ? folder !== configured : folder !== 'Default' && !/^Profile \d+$/.test(folder)) continue;
    const found = await fs.stat(path.join(userData, folder, 'Extensions', EXTENSION_ID)).catch(() => null);
    if (found) return folder;
  }
  return null;
}

async function findProfile(): Promise<string> {
  return process.env.PLAYWRIGHT_MCP_PROFILE_DIR_NAME?.trim() || (await findExtensionProfile()) || 'Default';
}

/** Is the extension installed in Chrome on the computer that runs this server? */
export async function isExtensionInstalled(): Promise<boolean> {
  return (await findExtensionProfile()) !== null;
}

async function startServer(url: URL): Promise<void> {
  // The Windows app brings the server along; otherwise npx downloads it once
  const bundled = process.env.JARVIS_PLAYWRIGHT_CLI;
  const npx = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js');
  const token = await readToken();
  const args = [
    ...(bundled ? [bundled] : [/*turbopackIgnore: true*/ npx, '-y', MCP_PACKAGE]), '--extension',
    '--profile-dir-name', await findProfile(),
    '--host', '127.0.0.1', '--port', url.port || '80',
  ];
  console.info('[browser] Starting the Playwright MCP server');
  const child = spawn(process.execPath, args, {
    cwd: process.env.TEMP,
    windowsHide: true,
    stdio: 'ignore',
    env: childEnv({
      ...(token ? { PLAYWRIGHT_MCP_EXTENSION_TOKEN: token } : {}),
      // There process.execPath is Jarvis.exe, which only then works like Node.js
      ...(bundled ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
    }),
  });
  let failed = false;
  child.once('error', () => (failed = true));
  child.once('exit', () => (failed = true));
  child.unref();

  const deadline = Date.now() + 30_000; // the first start downloads the package
  while (Date.now() < deadline && !failed) {
    if (await isRunning(url)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new BrowserUnavailableError('The Playwright MCP server did not start.');
}

function shorten(result: unknown): unknown {
  const content = (result as { content?: unknown })?.content;
  if (!Array.isArray(content)) return result;
  return {
    ...(result as object),
    content: content.map((part) =>
      part?.type === 'text' && part.text.length > MAX_RESULT_CHARS
        ? { ...part, text: `${part.text.slice(0, MAX_RESULT_CHARS)}\n[page shortened]` }
        : part
    ),
  };
}

function forget(connection: Connection): void {
  // A late error of an old connection must not drop the new one
  if (shared._jarvisConnection !== connection) return;
  shared._jarvisConnection = null;
  shared._jarvisChromeReady = false;
  shared._jarvisBrowser = null;
  void connection.client.close().catch(() => {});
}

async function connect(): Promise<Connection> {
  const url = serverUrl();
  if (!(await isRunning(url))) {
    if (!/^(?:127\.0\.0\.1|localhost)$/.test(url.hostname) || process.env.VERCEL) {
      throw new BrowserUnavailableError(`No Playwright MCP server at ${url.host}.`);
    }
    await startServer(url);
  }

  let client: Client | undefined;
  try {
    client = await createMCPClient({ transport: { type: 'http', url: url.href } });
    const all = await client.tools();
    const connection: Connection = { client, tools: {} };
    for (const [name, definition] of Object.entries(all)) {
      if (!ALLOWED_TOOLS.has(name) && name !== RUN_CODE) continue;
      const execute = definition.execute;
      const wrapped = {
        ...definition,
        execute: async (input: never, options: never) => {
          shared._jarvisBrowserUsedAt = Date.now();
          try {
            const result = (await execute(input, options)) as { isError?: boolean };
            if (!result?.isError) {
              shared._jarvisChromeReady = true;
              shared._jarvisTokenFailed = false;
            }
            else if (/extension|browser has been closed/i.test(JSON.stringify(result)) && !/detached the debugger/.test(JSON.stringify(result))) {
              // Never connected with this token: the page then asks for the token again
              if (!shared._jarvisChromeReady && (await readToken())) shared._jarvisTokenFailed = true;
              shared._jarvisChromeReady = false;
            }
            return shorten(result);
          } catch (error) {
            // The session ended (the server was closed): reconnect next time. A cancelled
            // request is no reason: reconnecting loses the tabs and opens an "Allow" page.
            const { abortSignal } = options as { abortSignal?: AbortSignal };
            if (!abortSignal?.aborted) forget(connection);
            throw error;
          }
        },
      } as ToolSet[string];
      if (name === RUN_CODE) connection.runCode = wrapped;
      else connection.tools[name] = wrapped;
    }
    if (!Object.keys(connection.tools).length) {
      throw new Error('The server has no browser tools.');
    }
    shared._jarvisConnection = connection;
    return connection;
  } catch (error) {
    await client?.close().catch(() => {});
    console.error('[browser] Connection failed:', error);
    throw new BrowserUnavailableError('Could not connect to the Playwright MCP server.');
  }
}

/** Reuses one connection for all requests. */
export async function getBrowserTools(): Promise<ToolSet> {
  shared._jarvisBrowser ??= connect().catch((error) => {
    shared._jarvisBrowser = null;
    throw error;
  });
  return (await shared._jarvisBrowser).tools;
}

const options = { toolCallId: 'jarvis', messages: [] };

/** One browser tool, called by Jarvis itself. */
export async function callBrowser(name: string, input: Record<string, unknown>): Promise<BrowserResult> {
  const execute = (await getBrowserTools())[name]?.execute as Run | undefined;
  if (!execute) throw new Error(`The browser has no tool "${name}".`);
  return execute(input, options);
}

/** Runs a script of Jarvis with the current tab as `page`. Never pass code from the AI model or a web page. */
export async function runInPage<Value>(code: string): Promise<Value> {
  await getBrowserTools();
  const execute = shared._jarvisConnection?.runCode?.execute as Run | undefined;
  if (!execute) throw new BrowserUnavailableError('The Playwright MCP server cannot run scripts.');
  // Encoded, so that the answer is found in the text and cannot be confused with the script
  const answer = await execute({ code: `async (page) => 'JARVIS<' + encodeURIComponent(JSON.stringify(await (${code})(page))) + '>'` }, options);
  const text = (Array.isArray(answer.content) ? answer.content : []).map((part) => part?.text ?? '').join('\n');
  const found = /JARVIS<(%7B[^>]*)>/.exec(text);
  if (answer.isError || !found) throw new Error(`The page did not answer: ${text.slice(0, 300)}`);
  return JSON.parse(decodeURIComponent(found[1])) as Value;
}
