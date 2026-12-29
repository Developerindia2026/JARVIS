/**
 * Decides which Chrome tab a page opens in: one tab per site, unless the user asks for a new one.
 * No imports, so the rules are easy to test.
 */
type ToolResult = { isError?: boolean; content?: unknown };
export type CallTool = (name: string, input: Record<string, unknown>) => Promise<ToolResult>;

export type Tab = { index: number; current: boolean; url: string };

/** `problem`: the tab is there, but the page reported an error. Never open a second tab for it. */
export type OpenResult = { how: 'new' | 'reused' | 'focused'; problem?: string };

const LOAD_WAIT_MS = 10_000;

const NEW_TAB =
  /(?:^|\s)(?:new|naya|naye|nayi|another|separate|alag|dusra|dusre|multiple|two|three|\d+|नया|नए|नये|नई|अलग|दूसरे)\s+(?:se\s+)?(?:new\s+)?(?:tabs?|टैब)(?=\s|$|[,.!?।])/i;
// "kholo na" is only polite, "na kholo" is a no
const NEGATION = /(?:^|\s)(?:mat|nahi|nahin|na(?= \S)|not|no|don't|dont|never|without|bina|मत|नहीं|ना(?= \S)|बिना)(?=\s|$|[,.!?।])/i;

/** "play this on youtube on new tab" → true; "alag se new tab mat banao" → false */
export function wantsNewTab(message: string): boolean {
  const text = message.normalize('NFC');
  return NEW_TAB.test(text) && !NEGATION.test(text);
}

/** Tabs from the text of browser_tabs: `- 0: (current) [Title](https://...)` */
export function parseTabs(text: string): Tab[] {
  const tabs: Tab[] = [];
  for (const line of text.split('\n')) {
    const match = /^- (\d+):( \(current\))? \[.*\]\((\S*)\)(?: \[[^\]]*\])*\s*$/.exec(line);
    if (match) tabs.push({ index: Number(match[1]), current: Boolean(match[2]), url: match[3] });
  }
  return tabs;
}

/** Name of the site, so that youtube.com, www.youtube.com and m.youtube.com are the same. */
export function siteOf(url: string): string | null {
  if (!URL.canParse(url)) return null;
  const { protocol, hostname, pathname } = new URL(url);
  if (protocol !== 'http:' && protocol !== 'https:') return null;
  const host = hostname.replace(/^(?:www|m)\./, '');
  // These addresses redirect to a folder of another Google site
  if (host === 'google.com' && /^\/maps(?:\/|$)/.test(pathname)) return 'maps.google.com';
  if (host === 'docs.google.com' && /^\/spreadsheets(?:\/|$)/.test(pathname)) return 'sheets.google.com';
  return host;
}

const isBlank = (url: string) => /^(?:about:blank|chrome:\/\/(?:newtab|new-tab-page)\/?)$/.test(url);

function isHomePage(url: string): boolean {
  const { pathname, search, hash } = new URL(url);
  return pathname === '/' && !search && !hash;
}

export const textOf = (result: ToolResult) =>
  (Array.isArray(result.content) ? result.content : [])
    .map((part) => (part?.type === 'text' ? part.text : ''))
    .join('\n');

/** Chrome took the tab away from the extension; the page itself is open. */
export const isDetached = (problem?: string) => /page was closed before|detached the debugger/i.test(problem ?? '');

/** Throws only when nothing was opened yet, so the caller may then safely try another way. */
export async function openInTab(
  call: CallTool,
  url: string,
  { newTab = false, loadWaitMs = LOAD_WAIT_MS }: { newTab?: boolean; loadWaitMs?: number } = {}
): Promise<OpenResult> {
  const listed = await call('browser_tabs', { action: 'list' });
  if (listed.isError) throw new Error(textOf(listed) || 'Chrome did not answer.');
  const tabs = parseTabs(textOf(listed));

  /** Waits for the page, but not forever: a slow page is still loading in its tab. */
  const load = async (how: OpenResult['how'], tool: string, input: Record<string, unknown>): Promise<OpenResult> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const slow = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), loadWaitMs);
    });
    try {
      const result = await Promise.race([call(tool, input), slow]);
      return result?.isError ? { how, problem: textOf(result) } : { how };
    } catch (error) {
      // The request was sent, so the tab may exist
      return { how, problem: error instanceof Error ? error.message : String(error) };
    } finally {
      clearTimeout(timer);
    }
  };

  const select = async (tab: Tab) => !(await call('browser_tabs', { action: 'select', index: tab.index })).isError;
  const prefer = (matches: Tab[]) => matches.find((tab) => tab.current) ?? matches.at(-1);

  if (!newTab) {
    const site = siteOf(url);
    const same = prefer(tabs.filter((tab) => site !== null && siteOf(tab.url) === site));
    if (same && (await select(same))) {
      // "open youtube" while it is open: show it, and do not interrupt the video
      return isHomePage(url) ? { how: 'focused' } : load('reused', 'browser_navigate', { url });
    }
  }

  // Connecting to Chrome leaves one empty tab: use it
  const blank = prefer(tabs.filter((tab) => isBlank(tab.url)));
  if (blank && (await select(blank))) return load('new', 'browser_navigate', { url });
  return load('new', 'browser_tabs', { action: 'new', url });
}
