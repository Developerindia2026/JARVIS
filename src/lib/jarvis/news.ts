/** Headlines from the Google News feed: free, no key, sorted by importance. */
import type { ReportItem } from '@/lib/report';

const LOCALE = 'hl=en-IN&gl=IN&ceid=IN:en';
const MAX_ITEMS = 10;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(\w+));/gi, (match, decimal?: string, hex?: string, name?: string) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? match;
      const code = decimal ? Number(decimal) : parseInt(hex!, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : match;
    })
    .trim();
}

export function parseNewsFeed(xml: string): ReportItem[] {
  const items: ReportItem[] = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const read = (tag: string) => decode(new RegExp(`<${tag}(?: [^>]*)?>([\\s\\S]*?)</${tag}>`).exec(item)?.[1] ?? '');
    const source = read('source');
    const title = read('title');
    const heading = source && title.endsWith(` - ${source}`) ? title.slice(0, -source.length - 3) : title;
    const url = read('link');
    const date = new Date(read('pubDate'));
    // Very short titles are index pages ("Desert Vipers"), not news
    if (!url.startsWith('https://') || heading.split(/\s+/).length < 4) continue;
    items.push({ heading: heading.slice(0, 200), url, source, ...(Number.isNaN(date.getTime()) ? {} : { date: date.toISOString() }) });
    if (items.length === MAX_ITEMS) break;
  }
  return items;
}

/** Without a topic: today's top stories in India. */
export async function fetchNews(topic?: string): Promise<ReportItem[]> {
  const path = topic ? `rss/search?q=${encodeURIComponent(`${topic} when:3d`)}&${LOCALE}` : `rss?${LOCALE}`;
  const response = await fetch(`https://news.google.com/${path}`, { signal: AbortSignal.timeout(6_000) });
  if (!response.ok) throw new Error(`News feed: status ${response.status}`);
  return parseNewsFeed(await response.text());
}
