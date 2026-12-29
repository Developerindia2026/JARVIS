/** The one way Jarvis opens web pages, for instant commands and for the AI model. */
import { getBrowserTools } from '@/lib/mcp/playWright';
import { openInTab, type CallTool, type OpenResult } from '@/lib/mcp/tabs';
import * as computer from './computer';

/** `untracked`: opened by Windows, because Chrome control is not connected. */
export type SiteResult = OpenResult | { how: 'untracked'; problem?: undefined };

const shared = globalThis as typeof globalThis & { _jarvisOpening?: Promise<unknown> };

const callTool: CallTool = async (name, input) => {
  const execute = (await getBrowserTools())[name]?.execute as
    | ((input: object, options: object) => ReturnType<CallTool>)
    | undefined;
  if (!execute) throw new Error(`The browser has no tool "${name}".`);
  return execute(input, { toolCallId: 'open-site', messages: [] });
};

async function open(url: string, newTab: boolean): Promise<SiteResult> {
  // The second try reconnects after the Playwright server was restarted
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      return await openInTab(callTool, url, { newTab });
    } catch (error) {
      console.warn('[browser] Could not use the Jarvis tabs:', error);
      // An answer from Chrome ("not allowed", "no extension") will not change
      if (error instanceof Error && error.message.startsWith('### Error')) break;
    }
  }
  await computer.openUrl(url);
  return { how: 'untracked' };
}

export function openSite(input: string, newTab = false): Promise<SiteResult> {
  const url = computer.webUrl(input);
  // One at a time: two requests at once must not both find "no tab yet"
  const result = (shared._jarvisOpening ?? Promise.resolve()).then(() => open(url, newTab));
  shared._jarvisOpening = result.catch(() => {});
  return result;
}
