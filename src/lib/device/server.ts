/** Server side of device calls: runs actions on the user's computer through the open page. */
import { randomUUID } from 'node:crypto';
import { dynamicTool, jsonSchema, tool, type ToolSet } from 'ai';
import { z } from 'zod';
import ConnectDB from '@/lib/database';
import type { InstantCommand } from '@/lib/jarvis/commands';
import { findYouTubeVideo, webUrl } from '@/lib/jarvis/computer';
import { webTarget } from '@/lib/jarvis/instant';
import { isFullAccess } from '@/lib/jarvis/policy';
import { createComputerTools, type TurnContext } from '@/lib/jarvis/tools';
import DeviceResult from '@/models/deviceResult';
import type { DeviceCall, DeviceInfo, DeviceOp, DeviceOutcome, RemoteToolInfo, ToolOutcome } from './protocol';

// Below the tool limit of the AI model (65 s in agent.ts)
const CALL_TIMEOUT_MS = 62_000;

export type Device = DeviceInfo & {
  call: <Value>(op: DeviceOp, payload?: Record<string, unknown>) => Promise<Value>;
};

export function readDeviceInfo(value: unknown): DeviceInfo {
  const info = value as Partial<DeviceInfo> | null | undefined;
  const agent = info?.agent === true && process.env.JARVIS_COMPUTER_ACCESS !== 'off';
  return { agent, pending: agent && info?.pending === true, fullAccess: info?.fullAccess === true && isFullAccess() };
}

export function createDevice(
  info: DeviceInfo,
  userId: string,
  send: (call: DeviceCall) => void,
  signal: AbortSignal
): Device {
  return {
    ...info,
    async call<Value>(op: DeviceOp, payload: Record<string, unknown> = {}) {
      await ConnectDB();
      const id = randomUUID();
      send({ type: 'call', id, op, payload });

      const deadline = Date.now() + CALL_TIMEOUT_MS;
      let wait = 100;
      while (Date.now() < deadline) {
        signal.throwIfAborted();
        await new Promise((resolve) => setTimeout(resolve, wait));
        wait = Math.min(wait * 1.2, 500);
        const found = await DeviceResult.findOneAndDelete({ _id: id, userId }).lean();
        if (!found) continue;
        const outcome = JSON.parse(found.outcome) as DeviceOutcome;
        if (!outcome.ok) throw new Error(outcome.error);
        return outcome.value as Value;
      }
      throw new Error('The computer did not answer in time.');
    },
  };
}

const openPage = (device: Device, url: string, newTab: boolean) =>
  device.call<{ opened: boolean }>('open', { url, newTab });

const NEEDS_AGENT =
  'Iske liye aapke computer par Jarvis PC Agent chalna chahiye, Sir. Upar puzzle button dabakar use connect kar lijiye.';

/** Runs an instant command on the user's computer. Null: ask the AI model. */
export async function runRemoteCommand(command: InstantCommand, message: string, device: Device): Promise<string | null> {
  // The agent reads the sentence itself, and applies its own rules
  if (device.agent) return device.call<string | null>('instant', { message });

  const target = await webTarget(command);
  if (target) {
    const { opened } = await openPage(device, target.url, target.newTab);
    return opened
      ? target.reply
      : 'Browser ne naya tab block kar diya, Sir. Neeche wale button se kholiye, aur is site ke liye pop-ups allow kar dijiye, phir ye apne aap khulega.';
  }
  // "start planning my trip" also looks like an app name, so the AI model decides
  return command.type === 'open_app' ? null : NEEDS_AGENT;
}

/** Without the PC agent the page can still open tabs. */
export function createPageTools(device: Device, turn: TurnContext): ToolSet {
  const open = async (input: string) => {
    const url = webUrl(input);
    const { opened } = await openPage(device, url, turn.newTabAllowed);
    return opened
      ? `Opened ${url}. Done, do not open it again.`
      : `The browser blocked the new tab. A button to open ${url} is shown to the user; ask them to press it and to allow pop-ups for this site.`;
  };
  return {
    open_website: tool({
      description: 'Open a website in the browser of the user. Call it once per site.',
      inputSchema: z.object({ url: z.string() }),
      execute: async ({ url }) => open(url),
    }),
    play_youtube: tool({
      description: 'Play a song or video on YouTube in the browser of the user. Call it once.',
      inputSchema: z.object({ query: z.string().describe('Song or video title, with the artist if known') }),
      execute: async ({ query }) => open(await findYouTubeVideo(query)),
    }),
  };
}

function runner(device: Device, turn: TurnContext, turnId: string) {
  return async (name: string, input: unknown): Promise<unknown> => {
    try {
      const outcome = await device.call<ToolOutcome>('tool', {
        turnId,
        name,
        input,
        untrusted: turn.sawUntrustedContent,
        newTabAllowed: turn.newTabAllowed,
        fullAccess: turn.fullAccess,
      });
      if (outcome.untrusted) turn.sawUntrustedContent = true;
      if (outcome.confirmation) turn.confirmation = outcome.confirmation;
      return outcome.result;
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  };
}

/** The same tools as on a local server, but they run in the PC agent. */
export function createRemoteTools(device: Device, turn: TurnContext) {
  const run = runner(device, turn, randomUUID());
  const computerTools = Object.fromEntries(
    Object.entries(createComputerTools(turn)).map(([name, definition]) => [
      name,
      { ...definition, execute: (input: unknown) => run(name, input) } as ToolSet[string],
    ])
  );

  const browserTools = async (): Promise<ToolSet> => {
    const infos = await device.call<RemoteToolInfo[]>('browser_tools');
    return Object.fromEntries(
      infos.map(({ name, description, inputSchema }) => [
        name,
        dynamicTool({ description, inputSchema: jsonSchema(inputSchema), execute: (input) => run(name, input) }),
      ])
    );
  };
  return { computerTools, browserTools };
}
