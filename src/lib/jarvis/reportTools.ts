/** Tools whose result opens as a popup on the page. */
import { randomUUID } from 'node:crypto';
import { tavily } from '@tavily/core';
import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import { cache } from '@/lib/cache';
import { webLink, type Report, type ReportItem } from '@/lib/report';
import { fetchNews } from './news';
import type { TurnContext } from './tools';

const tvly = tavily({ apiKey: process.env.WEBSEARCH });

export const REPORT_RULES = `POPUPS:
- News, headlines, "aaj kya hua": call get_news. It shows the headlines with sources in a popup.
- When the user asks for a report, comparison, plan or overview with several parts: call show_report with short sections.
- The popup already shows the details, so afterwards say only one or two sentences. Do not repeat the list.`;

async function searchNews(query: string): Promise<ReportItem[]> {
  const response = await tvly.search(query, {
    topic: 'news',
    timeRange: 'week',
    searchDepth: 'basic',
    maxResults: 8,
    timeout: 8,
    excludeDomains: ['facebook.com', 'x.com', 'instagram.com', 'youtube.com'],
  });
  return response.results.flatMap((result) => {
    const link = webLink(result.url);
    return link ? [{ heading: result.title.slice(0, 200), ...link }] : [];
  });
}

export function createReportTools(turn: TurnContext): ToolSet {
  return {
    get_news: tool({
      description: 'Find current news and show the headlines in a popup.',
      inputSchema: z.object({
        topic: z.string().optional().describe('Topic in English, e.g. "cricket". Leave out for the top headlines of India.'),
        title: z.string().max(80).describe('Popup title in the language of the user'),
      }),
      execute: async ({ topic, title }) => {
        turn.sawUntrustedContent = true;
        try {
          const key = `news_${topic?.trim().toLowerCase() ?? ''}`;
          let items = cache.get<ReportItem[]>(key);
          if (!items) {
            items = await fetchNews(topic?.trim()).catch((error) => {
              console.warn('[news] Feed failed, using web search:', error);
              return [];
            });
            if (!items.length) items = await searchNews(topic?.trim() || 'India top headlines');
            if (items.length) cache.set(key, items, 600);
          }
          if (!items.length) return { error: 'No news found.' };
          turn.reports.push({ id: randomUUID(), kind: 'news', title, items });
          return { shownInPopup: true, headlines: items.map((item) => item.heading) };
        } catch (error) {
          console.error('[news] Search failed:', error);
          return { error: 'News could not be loaded.' };
        }
      },
    }),

    show_report: tool({
      description: 'Show a structured report in a popup.',
      inputSchema: z.object({
        title: z.string().max(80),
        summary: z.string().max(400).optional(),
        sections: z
          .array(z.object({ heading: z.string().max(120), text: z.string().max(900), url: z.string().optional().describe('Source from a tool result') }))
          .min(1)
          .max(10),
      }),
      execute: async ({ title, summary, sections }) => {
        const items = sections.map(({ heading, text, url }) => ({ heading, text, ...webLink(url) }));
        turn.reports.push({ id: randomUUID(), kind: 'report', title, summary, items } satisfies Report);
        return { shownInPopup: true };
      },
    }),
  };
}
