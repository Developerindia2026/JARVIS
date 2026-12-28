/** Content of the report popup (news, headlines, research). */
export type ReportItem = { heading: string; text?: string; url?: string; source?: string; date?: string };
export type Report = { id: string; kind: 'news' | 'report'; title: string; summary?: string; items: ReportItem[] };

/** Only web links; anything else (javascript:, file:) is dropped. */
export function webLink(value: string | undefined): { url: string; source: string } | null {
  try {
    const url = new URL(value ?? '');
    return /^https?:$/.test(url.protocol) ? { url: url.href, source: url.hostname.replace(/^www\./, '') } : null;
  } catch {
    return null;
  }
}
