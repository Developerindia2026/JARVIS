/** Periods and categories of the expense book. All days are India time. */
export const EXPENSE_CATEGORIES = ['food', 'groceries', 'travel', 'fuel', 'shopping', 'bills', 'rent', 'health', 'education', 'entertainment', 'other'] as const;
export const PERIODS = ['today', 'yesterday', 'week', 'month', 'last_month', 'year'] as const;
export type Period = (typeof PERIODS)[number];

const IST_MS = 5.5 * 60 * 60_000;

/** Start (included) and end (excluded). A week starts on Monday. */
export function periodRange(period: Period, now: Date): { from: Date; to: Date } {
  const ist = new Date(now.getTime() + IST_MS);
  const [year, month, day] = [ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()];
  const at = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d) - IST_MS);
  switch (period) {
    case 'today':
      return { from: at(year, month, day), to: at(year, month, day + 1) };
    case 'yesterday':
      return { from: at(year, month, day - 1), to: at(year, month, day) };
    case 'week': {
      const monday = day - ((ist.getUTCDay() + 6) % 7);
      return { from: at(year, month, monday), to: at(year, month, monday + 7) };
    }
    case 'month':
      return { from: at(year, month, 1), to: at(year, month + 1, 1) };
    case 'last_month':
      return { from: at(year, month - 1, 1), to: at(year, month, 1) };
    case 'year':
      return { from: at(year, 0, 1), to: at(year + 1, 0, 1) };
  }
}

/** Items that match what the user said: the exact text if there is one, otherwise every text that contains it. */
export function matchItems<Item extends { text: string }>(items: Item[], said: string): Item[] {
  const wanted = said.trim().toLowerCase();
  if (!wanted) return [];
  const exact = items.filter((item) => item.text.toLowerCase() === wanted);
  return exact.length ? exact : items.filter((item) => item.text.toLowerCase().includes(wanted));
}
