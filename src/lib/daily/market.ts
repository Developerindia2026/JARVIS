/** Exchange rates and prices of shares, indexes, crypto and metals. Free sources, no key; prices may be delayed. */

const HEADERS = { 'User-Agent': 'Mozilla/5.0 jarvis-assistant/1.0' };
const OUNCE_GRAMS = 31.1034768;
const SYMBOLS: Record<string, string> = {
  nifty: '^NSEI', 'nifty 50': '^NSEI', sensex: '^BSESN', 'bank nifty': '^NSEBANK',
  gold: 'GC=F', sona: 'GC=F', silver: 'SI=F', chandi: 'SI=F', 'crude oil': 'CL=F',
  bitcoin: 'BTC-INR', btc: 'BTC-INR', ethereum: 'ETH-INR', eth: 'ETH-INR',
};

async function getJson(url: string) {
  const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error(`${new URL(url).hostname}: status ${response.status}`);
  return response.json();
}

export type Rates = { rates: Record<string, number>; updated: string };

/** Units of each currency for one US dollar */
export async function fetchRates(): Promise<Rates> {
  const data = await getJson('https://open.er-api.com/v6/latest/USD');
  if (data.result !== 'success') throw new Error('Exchange rates are not available.');
  return { rates: data.rates, updated: data.time_last_update_utc };
}

export function convertCurrency({ rates }: Rates, amount: number, from: string, to: string): number {
  const [source, target] = [from, to].map((code) => {
    const rate = Object.hasOwn(rates, code.toUpperCase()) ? rates[code.toUpperCase()] : undefined;
    if (!rate) throw new Error(`Unknown currency "${code}". Use a code such as INR or USD.`);
    return rate;
  });
  return Number(((amount / source) * target).toPrecision(8));
}

async function findSymbol(name: string): Promise<string | null> {
  const known = SYMBOLS[name.trim().toLowerCase()];
  if (known) return known;
  const data = await getJson(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(name)}&quotesCount=1&newsCount=0`);
  return data.quotes?.[0]?.symbol ?? null;
}

export async function fetchPrice(name: string) {
  const symbol = await findSymbol(name);
  if (!symbol) return null;
  const data = await getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`);
  const meta = data.chart?.result?.[0]?.meta;
  if (typeof meta?.regularMarketPrice !== 'number') return null;
  const previous: number | undefined = meta.chartPreviousClose;
  return {
    name: (meta.longName ?? meta.shortName ?? symbol) as string,
    symbol,
    price: meta.regularMarketPrice as number,
    currency: meta.currency as string,
    changePercent: previous ? Number((((meta.regularMarketPrice - previous) / previous) * 100).toFixed(2)) : undefined,
    time: new Date(meta.regularMarketTime * 1000).toISOString(),
  };
}

/** World price of gold (10 g) or silver (1 kg) in rupees, without duty, GST and making charges. */
export const metalInRupees = (dollarsPerOunce: number, grams: number, rupeesPerDollar: number) =>
  Math.round((dollarsPerOunce / OUNCE_GRAMS) * grams * rupeesPerDollar);
