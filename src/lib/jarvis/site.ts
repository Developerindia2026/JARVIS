/** The one way Jarvis opens web pages, for instant commands and for the AI model. */
import { getBrowserTools, isChromeConnected } from '@/lib/mcp/playWright';
import { isDetached, openInTab, parseTabs, siteOf, textOf, type CallTool, type OpenResult } from '@/lib/mcp/tabs';
import { reuseTab } from './chromeTabs';
import { siteNames } from './commands';
import * as computer from './computer';

/** `outside`: the tab is not under Playwright control, so the browser_* tools cannot see it. */
export type SiteResult = OpenResult & { outside?: boolean };

const shared = globalThis as typeof globalThis & {
  _jarvisOpening?: Promise<unknown>;
  /** Sites that Chrome takes away from the Playwright Extension, because another extension adds a frame */
  _jarvisDetachedSites?: Set<string>;
};
const detachedSites = (shared._jarvisDetachedSites ??= new Set());

const callTool: CallTool = async (name, input) => {
  const execute = (await getBrowserTools())[name]?.execute as
    | ((input: object, options: object) => ReturnType<CallTool>)
    | undefined;
  if (!execute) throw new Error(`The browser has no tool "${name}".`);
  return execute(input, { toolCallId: 'open-site', messages: [] });
};

/** Sites in the tabs under Playwright control. Null when Chrome is not connected: connecting takes long and asks the user. */
async function playwrightSites(): Promise<(string | null)[] | null> {
  if (!isChromeConnected()) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), 2_500);
  });
  try {
    const listed = await Promise.race([callTool('browser_tabs', { action: 'list' }), slow]);
    return listed && !listed.isError ? parseTabs(textOf(listed)).map((tab) => siteOf(tab.url)) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function open(url: string, newTab: boolean): Promise<SiteResult> {
  const site = siteOf(url) ?? '';
  const { pathname, search, hash } = new URL(url);
  const isHome = pathname === '/' && !search && !hash;
  const controlled = detachedSites.has(site) ? null : await playwrightSites();

  // A tab of this site that Playwright does not have: opened by the user, or taken away by Chrome
  if (!newTab && !controlled?.includes(site)) {
    try {
      const how = await reuseTab(site, siteNames(site), isHome ? null : url);
      if (how === 'focused' || how === 'reused') return { how, outside: true };
    } catch (error) {
      console.warn('[browser] Could not look for an open tab:', error);
    }
  }

  if (controlled) {
    try {
      const result = await openInTab(callTool, url, { newTab });
      if (!isDetached(result.problem)) return result;
      // The page did open; only the control over it is gone
      detachedSites.add(site);
      return { how: result.how, outside: true };
    } catch (error) {
      console.warn('[browser] Could not use the Jarvis tabs:', error);
    }
  }
  await computer.openUrl(url);
  return { how: 'new', outside: true };
}

export function openSite(input: string, newTab = false): Promise<SiteResult> {
  const url = computer.webUrl(input);
  // One at a time: two requests at once must not both find "no tab yet"
  const result = (shared._jarvisOpening ?? Promise.resolve()).then(() => open(url, newTab));
  shared._jarvisOpening = result.catch(() => {});
  return result;
}
