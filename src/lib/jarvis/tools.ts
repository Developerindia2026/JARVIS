/** Tools that let the AI model work on this computer. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import type { Point } from '@/lib/daily/geo';
import type { Report } from '@/lib/report';
import { MEDIA_ACTIONS, SETTINGS_PAGES } from './commands';
import * as computer from './computer';
import { askFirst } from './confirmations';
import * as policy from './policy';
import { openSite } from './site';
import { sendWhatsApp } from './whatsapp';

/** State of one request, shared by all tools. */
export type TurnContext = {
  userId: string;
  /** Web pages or outside files were read: their text may contain planted instructions. */
  sawUntrustedContent: boolean;
  /** Set when an action is waiting for the user's yes; ends the turn. */
  confirmation: string | null;
  /** The user asked for a new tab in this message; the AI model cannot decide that itself. */
  newTabAllowed: boolean;
  /** The user gave full permission: nothing waits for a yes. What policy.ts forbids stays forbidden. */
  fullAccess: boolean;
  /** Position of the user, only when the message needs it and the browser may share it */
  location?: Point;
  /** Popups to show; emptied by the agent */
  reports: Report[];
};

const MAX_READ_CHARS = 24_000;

/** `Start-Process "https://..."` would open one more tab, and ask the user for it. */
const OPENS_WEBSITE = /^\s*(?:start|start-process|saps|explorer|cmd|chrome|msedge)\b[^|;\n]*https?:\/\//i;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function createComputerTools(turn: TurnContext): ToolSet {
  /** Runs the action now, or keeps it until the user says yes. */
  async function perform(needsYes: boolean, summary: string, run: () => Promise<string>) {
    if (turn.fullAccess || (!needsYes && !turn.sawUntrustedContent)) return run();
    // One question at a time: a second action must not replace the one being asked about
    if (turn.confirmation) return 'Not done: another action is already waiting for the user.';
    askFirst(turn.userId, { summary, run });
    turn.confirmation = summary;
    return 'Not done yet: waiting for the user to confirm.';
  }

  /** Tool errors go back to the model as text, so it can try something else. */
  const safely =
    <Input>(execute: (input: Input) => Promise<unknown>) =>
    async (input: Input) => {
      try {
        return await execute(input);
      } catch (error) {
        return { error: errorText(error) };
      }
    };

  const write = async (file: string, content: string, exists: boolean) =>
    perform(
      policy.writeNeedsConfirmation(file, exists),
      `${exists ? 'File badalni hai' : 'Nayi file banani hai'}: ${file}`,
      async () => {
        const backup = await computer.writeTextFile(file, content);
        return `Saved ${file}.${backup ? ` Old version: ${backup}` : ''}`;
      }
    );

  // The model sometimes repeats a call; the page is opened once per message
  const opened = new Set<string>();
  const openPage = async (input: string) => {
    const url = computer.webUrl(input);
    if (opened.has(url)) return `${url} is already open. Do not open it again.`;
    const { how, problem, outside } = await openSite(url, turn.newTabAllowed);
    opened.add(url);
    if (problem) return { tab: 'open', url, problem, note: 'The tab exists. Do not open it again.' };
    const done = {
      new: 'Opened in a new tab',
      reused: 'Opened in the tab that already had this site',
      focused: 'This site was already open; its tab is now in front',
    }[how];
    const note = outside ? ' The browser_* tools cannot see this tab; only if the user wants you to click or type there, call browser_navigate with this address first.' : '';
    return `${done}: ${url}. Done, do not open it again.${note}`;
  };

  // A repeated call must not send the message twice
  const messaged = new Set<string>();

  return {
    open_website: tool({
      description:
        'Open a website. Uses the tab that already has this site, otherwise a new tab; opens an extra tab only if the user asked for one. Call it once per site.',
      inputSchema: z.object({ url: z.string() }),
      execute: safely(async ({ url }) => openPage(url)),
    }),

    play_youtube: tool({
      description:
        'Play a song or video on YouTube, in the YouTube tab that is already open. Call it once. Take the title from the conversation when the user says "this song".',
      inputSchema: z.object({ query: z.string().describe('Song or video title, with the artist if known') }),
      execute: safely(async ({ query }) => openPage(await computer.findYouTubeVideo(query))),
    }),

    send_whatsapp: tool({
      description:
        'Open WhatsApp Web and send a message to a contact, group or phone number. Does everything by itself: finds the chat, types, sends and checks. Call it once per recipient.',
      inputSchema: z.object({
        to: z.string().min(1).max(100).describe('Name as the user said it, without "ko"/"to", in the script they used; or a phone number'),
        text: z.string().min(1).max(4_000).describe('The exact words of the user for the message. Never put the name of the recipient, a greeting or an emoji in front or behind. "mummy ko msg bhejo ki main late aaunga" → "main late aaunga"'),
      }),
      execute: safely(async ({ to, text }) =>
        perform(false, `WhatsApp message bhejna hai ${to} ko: "${text}"`, async () => {
          const key = `${to.trim().toLowerCase()}\n${text}`;
          if (messaged.has(key)) return 'Already handled. Do not send it again.';
          messaged.add(key);
          const result = await sendWhatsApp(to.trim(), text);
          if (result.sent === false) messaged.delete(key);
          return JSON.stringify(result);
        })
      ),
    }),

    open_app: tool({
      description: 'Open an installed Windows app by name, e.g. "Notepad".',
      inputSchema: z.object({ name: z.string() }),
      execute: safely(async ({ name }) => {
        const opened = await computer.openApp(name);
        return opened ? `Opened ${opened}` : { error: `No installed app matches "${name}".` };
      }),
    }),

    open_path: tool({
      description: 'Show a folder in File Explorer, or open a file in its default app.',
      inputSchema: z.object({ path: z.string() }),
      execute: safely(async ({ path: input }) => {
        const target = await policy.safePath(input);
        const info = await fs.stat(target);
        return perform(info.isFile() && policy.isRunnableFile(target), `Program chalana hai: ${target}`, async () => {
          await computer.openInExplorer(target);
          return `Opened ${target}`;
        });
      }),
    }),

    open_settings: tool({
      description: 'Open a Windows Settings page.',
      inputSchema: z.object({ page: z.enum(Object.keys(SETTINGS_PAGES) as [string, ...string[]]) }),
      execute: safely(async ({ page }) => {
        await computer.openInExplorer(SETTINGS_PAGES[page]);
        return `Opened ${page} settings`;
      }),
    }),

    media_control: tool({
      description: 'Change the volume or control the music/video that is playing.',
      inputSchema: z.object({ action: z.enum(MEDIA_ACTIONS) }),
      execute: safely(async ({ action }) => {
        await computer.pressMediaKey(action);
        return `Sent ${action}`;
      }),
    }),

    power: tool({
      description: 'Lock, sleep, shut down or restart the computer.',
      inputSchema: z.object({ action: z.enum(['lock', 'sleep', 'shutdown', 'restart']) }),
      execute: safely(async ({ action }) =>
        perform(action !== 'lock', `Computer ${action} karna hai`, async () => {
          await computer.power(action);
          return `Started ${action}`;
        })
      ),
    }),

    take_screenshot: tool({
      description: 'Save a screenshot in the Pictures folder. You cannot see the image.',
      inputSchema: z.object({}),
      execute: safely(async () => `Saved ${await computer.takeScreenshot()}`),
    }),

    system_info: tool({
      description: 'Computer name, Windows version, CPU, free memory, disk space and battery.',
      inputSchema: z.object({}),
      execute: safely(async () => computer.systemInfo()),
    }),

    list_directory: tool({
      description: 'List the files and folders in a folder.',
      inputSchema: z.object({ path: z.string() }),
      execute: safely(async ({ path: input }) => {
        const folder = await policy.safePath(input);
        const entries = await fs.readdir(folder, { withFileTypes: true });
        return {
          folder,
          total: entries.length,
          entries: entries.slice(0, 150).map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name)),
        };
      }),
    }),

    search_files: tool({
      description: 'Find files by name, or by text inside them (inside: true).',
      inputSchema: z.object({
        folder: z.string().describe('Where to search, e.g. "~", "D:\\", "Documents" or "." for the JARVIS project'),
        query: z.string().min(2),
        inside: z.boolean().default(false),
      }),
      execute: safely(async ({ folder, query, inside }) => {
        const root = await policy.safePath(folder);
        if (inside && !policy.isInside(policy.PROJECT_ROOT, root)) turn.sawUntrustedContent = true;
        return computer.searchFiles(root, query, inside);
      }),
    }),

    read_file: tool({
      description: 'Read a text file. Use startLine to continue a long file.',
      inputSchema: z.object({ path: z.string(), startLine: z.number().int().min(1).default(1) }),
      execute: safely(async ({ path: input, startLine }) => {
        const file = await policy.safePath(input);
        const info = await fs.stat(file);
        if (!info.isFile()) return { error: 'This is not a file.' };
        if (info.size > 5_000_000) return { error: 'File is larger than 5 MB.' };
        const content = await fs.readFile(file, 'utf8');
        if (content.includes('\0')) return { error: 'This is not a text file.' };

        if (!policy.isInside(policy.PROJECT_ROOT, file)) turn.sawUntrustedContent = true;
        const lines = content.split('\n');
        const rest = lines.slice(startLine - 1).join('\n');
        const text = rest.slice(0, MAX_READ_CHARS);
        return {
          file,
          totalLines: lines.length,
          text,
          ...(rest.length > text.length ? { continueAtLine: startLine + text.split('\n').length - 1 } : {}),
        };
      }),
    }),

    write_file: tool({
      description: 'Create a file or replace all of its content. Prefer edit_file for existing files.',
      inputSchema: z.object({ path: z.string(), content: z.string() }),
      execute: safely(async ({ path: input, content }) => {
        const file = await policy.safePath(input);
        const info = await fs.stat(file).catch(() => null);
        if (info?.isDirectory()) return { error: 'This is a folder.' };
        return write(file, content, info !== null);
      }),
    }),

    edit_file: tool({
      description: 'Replace one exact piece of text in a file. Read the file first.',
      inputSchema: z.object({
        path: z.string(),
        oldText: z.string().min(1).describe('Exact text; must occur once in the file'),
        newText: z.string(),
      }),
      execute: safely(async ({ path: input, oldText, newText }) => {
        const file = await policy.safePath(input);
        const content = await fs.readFile(file, 'utf8');
        // Models write \n; Windows files often use \r\n
        const crlf = content.includes('\r\n');
        const adapt = (text: string) => (crlf ? text.replace(/\r?\n/g, '\r\n') : text);
        const parts = content.split(adapt(oldText));
        if (parts.length !== 2) {
          return { error: parts.length === 1 ? 'oldText was not found.' : 'oldText occurs more than once; include more lines.' };
        }
        return write(file, parts.join(adapt(newText)), true);
      }),
    }),

    create_folder: tool({
      description: 'Create a folder.',
      inputSchema: z.object({ path: z.string() }),
      execute: safely(async ({ path: input }) => {
        const folder = await policy.safePath(input);
        return perform(policy.writeNeedsConfirmation(folder, false), `Folder banana hai: ${folder}`, async () => {
          await fs.mkdir(folder, { recursive: true });
          return `Created ${folder}`;
        });
      }),
    }),

    move_path: tool({
      description: 'Move or rename a file or folder.',
      inputSchema: z.object({ from: z.string(), to: z.string() }),
      execute: safely(async ({ from, to }) => {
        const source = await policy.safePath(from);
        const target = await policy.safePath(to);
        if (policy.isIrreplaceable(source)) return { error: 'This folder must not be moved.' };
        await fs.access(source);
        if (await fs.stat(target).catch(() => null)) return { error: `${target} already exists.` };
        return perform(true, `Move karna hai: ${source} → ${target}`, async () => {
          await fs.mkdir(path.dirname(target), { recursive: true });
          await fs.rename(source, target).catch(async (error: NodeJS.ErrnoException) => {
            if (error.code !== 'EXDEV') throw error;
            // Another drive: copy, then keep the original recoverable
            await fs.cp(source, target, { recursive: true, errorOnExist: true, force: false });
            await computer.moveToRecycleBin(source);
          });
          return `Moved to ${target}`;
        });
      }),
    }),

    delete_path: tool({
      description: 'Move a file or folder to the Recycle Bin.',
      inputSchema: z.object({ path: z.string() }),
      execute: safely(async ({ path: input }) => {
        const target = await policy.safePath(input);
        if (policy.isIrreplaceable(target)) return { error: 'This folder must not be deleted.' };
        const info = await fs.stat(target);
        return perform(true, `${info.isDirectory() ? 'Poora folder' : 'File'} Recycle Bin mein daalna hai: ${target}`, async () => {
          await computer.moveToRecycleBin(target);
          return `Moved to the Recycle Bin: ${target}`;
        });
      }),
    }),

    run_command: tool({
      description:
        'Run a Windows PowerShell 5.1 command. Only for things the other tools cannot do.',
      inputSchema: z.object({
        command: z.string().max(4_000),
        folder: z.string().default('~').describe('Working folder'),
      }),
      execute: safely(async ({ command, folder }) => {
        if (OPENS_WEBSITE.test(command)) return { error: 'Use open_website for web pages, not a command.' };
        const cwd = await policy.safePath(folder);
        return perform(true, `Command chalana hai (${cwd}):\n\`\`\`powershell\n${command}\n\`\`\``, async () => {
          const result = await computer.runPowerShell(command, { cwd, timeoutMs: 60_000 });
          const state = result.timedOut ? 'Stopped after 60 seconds' : `Exit code ${result.exitCode}`;
          return `${state}\n${result.output || '(no output)'}`;
        });
      }),
    }),
  };
}
