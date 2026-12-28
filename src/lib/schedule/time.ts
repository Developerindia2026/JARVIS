/** Dates and texts for schedules. Pure functions; all wall-clock times are India time. */
export const REPEATS = ['none', 'daily', 'weekly', 'monthly', 'yearly'] as const;
export type Repeat = (typeof REPEATS)[number];
export const KINDS = ['alarm', 'reminder', 'event', 'task'] as const;
export type Kind = (typeof KINDS)[number];

/** A schedule as the browser and the AI model see it. */
export type ScheduleItem = {
  id: string;
  title: string;
  kind: Kind;
  important: boolean;
  repeat: Repeat;
  /** Next time it is due (ISO) */
  at: string;
  /** For kind "task": what Jarvis should do then */
  command?: string;
};

const IST_MS = 5.5 * 60 * 60_000; // India has no daylight saving time
const DAY_MS = 24 * 60 * 60_000;

/** "2026-12-29" + "17:00" → Date, or null for impossible values such as 31 February. */
export function fromIst(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const utc = new Date(`${date}T${time}:00Z`);
  if (Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 16) !== `${date}T${time}`) return null;
  return new Date(utc.getTime() - IST_MS);
}

/** Date → { date: "2026-12-29", time: "17:00" } in India time. */
export function toIst(value: Date): { date: string; time: string } {
  const iso = new Date(value.getTime() + IST_MS).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/** First repetition after `after`. Counts from the original date, so "31st" stays the 31st. */
export function nextOccurrence(start: Date, repeat: Repeat, after: Date): Date | null {
  if (start > after) return start;
  if (repeat === 'none') return null;
  if (repeat === 'daily' || repeat === 'weekly') {
    const step = repeat === 'daily' ? DAY_MS : 7 * DAY_MS;
    return new Date(start.getTime() + (Math.floor((after.getTime() - start.getTime()) / step) + 1) * step);
  }

  const first = new Date(start.getTime() + IST_MS);
  const now = new Date(after.getTime() + IST_MS);
  const step = repeat === 'monthly' ? 1 : 12;
  const passed = (now.getUTCFullYear() - first.getUTCFullYear()) * 12 + now.getUTCMonth() - first.getUTCMonth();
  for (let months = Math.max(0, Math.floor(passed / step) * step); ; months += step) {
    const next = new Date(first);
    next.setUTCDate(1);
    next.setUTCMonth(first.getUTCMonth() + months);
    const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
    next.setUTCDate(Math.min(first.getUTCDate(), lastDay));
    const result = new Date(next.getTime() - IST_MS);
    if (result > after) return result;
  }
}

export function formatWhen(value: Date | string): string {
  return new Date(value).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** What Jarvis says when a schedule is due. */
export function announcement(item: Pick<ScheduleItem, 'title' | 'kind' | 'important' | 'at'>, missed: boolean): string {
  if (missed) return `Sir, ek schedule miss ho gaya tha: ${item.title}. Iska time tha ${formatWhen(item.at)}.`;
  if (item.kind === 'alarm') return `Sir, alarm ka time ho gaya: ${item.title}.`;
  if (item.kind === 'task') return `Sir, scheduled kaam ka time ho gaya: ${item.title}.`;
  if (item.kind === 'event') return `Sir, aaj ${item.important ? 'important din' : 'calendar mein'} hai: ${item.title}.`;
  return `Sir, ${item.important ? 'important ' : ''}yaad dila raha hoon: ${item.title}.`;
}
