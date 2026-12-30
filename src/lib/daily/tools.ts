/** Everyday tools: maps, weather, money, lists. They work without the PC agent, also on the hosted site. */
import { randomUUID } from 'node:crypto';
import { tavily } from '@tavily/core';
import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import { cache } from '@/lib/cache';
import type { TurnContext } from '@/lib/jarvis/tools';
import { webLink, type Report } from '@/lib/report';
import { fromIst } from '@/lib/schedule/time';
import { calculate, convertUnits, UNIT_NAMES } from './calc';
import * as geo from './geo';
import { gmailLink, googleRoute, readPhone, whatsappLink } from './links';
import { convertCurrency, fetchPrice, fetchRates, metalInRupees } from './market';
import { EXPENSE_CATEGORIES, PERIODS } from './periods';
import * as store from './store';
import { fetchForecast, fetchTimezone } from './weather';

const tvly = tavily({ apiKey: process.env.WEBSEARCH });
const MAX_PAGE_CHARS = 8_000;

export const DAILY_RULES = `EVERYDAY TOOLS:
- Distance, route, "kitni door", "kaise jaun": get_route. Petrol pump, ATM, hospital, restaurant nearby: find_nearby. Both open a map in a popup. Leave out "from"/"near" for the current position of the user.
- If a tool says the position is unknown, ask for the area or city. Never guess the position, a distance or a travel time.
- Every calculation with larger numbers: calculate. Money, units, prices: the matching tool, never from memory.
- "Note karo", to-do, shopping list: manage_list. Money the user spent: add_expense. Something for a date or time belongs in the calendar instead.
- Email, or a WhatsApp message when there is no send_whatsapp tool: draft_message. It only prepares it; the user presses send. Never say that it was sent.
- What a popup shows does not need to be repeated: say the main result in one or two sentences.`;

const NO_POSITION = 'The position of the user is unknown (no permission, or not asked for). Ask for the area or city, or tell them to allow Location for this site and say "mere paas".';

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

async function cached<Value>(key: string, seconds: number, load: () => Promise<Value>): Promise<Value> {
  const known = cache.get<Value>(key);
  if (known !== undefined) return known;
  const value = await load();
  if (value !== null) cache.set(key, value, seconds);
  return value;
}

export function createDailyTools(turn: TurnContext): ToolSet {
  /** Errors go back to the model as text, so it can explain or try something else. */
  const safely =
    <Input>(name: string, execute: (input: Input) => Promise<unknown>) =>
    async (input: Input) => {
      try {
        return await execute(input);
      } catch (error) {
        console.error(`[daily] ${name} failed:`, error);
        return { error: error instanceof Error ? error.message : String(error) };
      }
    };

  const show = (report: Omit<Report, 'id' | 'kind'>) => turn.reports.push({ id: randomUUID(), kind: 'report', ...report });

  /** A named place, or the position of the user when no name is given. */
  const locate = async (name: string | undefined): Promise<geo.Place | null> => {
    const query = name?.trim();
    if (!query) return turn.location ? { ...turn.location, name: 'Aap yahan hain' } : null;
    const near = turn.location;
    const area = near ? `${near.lat.toFixed(1)},${near.lon.toFixed(1)}` : '';
    const place = await cached(`place_${query.toLowerCase()}_${area}`, 86_400, () => geo.findPlace(query, near));
    if (!place) throw new Error(`The place "${query}" was not found. Try it with the city.`);
    return place;
  };

  /** Text of strangers must not be able to delete the data of the user. */
  const mayDelete = () => {
    if (turn.sawUntrustedContent) throw new Error('Not done: this message also read outside text. The user must ask for the deletion in a separate message.');
  };

  return {
    get_route: tool({
      description: 'Distance, travel time and route between two places, shown on a map with live tracking.',
      inputSchema: z.object({
        to: z.string().describe('Destination with its city, e.g. "Taj Mahal, Agra"'),
        from: z.string().optional().describe('Start with its city. Leave out for the current position of the user'),
        mode: z.enum(Object.keys(geo.MODES) as [geo.Mode, ...geo.Mode[]]).default('car').describe('"car" also for motorbikes and taxis'),
      }),
      execute: safely('get_route', async ({ to, from, mode }) => {
        const [start, end] = await Promise.all([locate(from), locate(to)]);
        if (!start || !end) return { error: NO_POSITION };
        const routes = await geo.findRoutes(start, end, mode);
        if (!routes.length) return { error: `No ${mode} route was found. The straight distance is ${geo.formatDistance(geo.straightDistance(start, end))}.` };

        const link = { url: googleRoute(start, end, mode), source: 'Google Maps mein kholo' };
        show({
          title: `${start.name} → ${end.name}`,
          summary: 'Time bina traffic ke hai.',
          items: routes.map((route, index) => ({
            heading: `${geo.formatDistance(route.meters)} · ${geo.formatDuration(route.seconds)}`,
            text: index === 0 ? `Sabse tez rasta (${mode})` : 'Doosra rasta',
            ...(index === 0 ? link : {}),
          })),
          map: {
            markers: [
              { lat: start.lat, lon: start.lon, label: start.name },
              { lat: end.lat, lon: end.lon, label: end.name },
            ],
            line: routes[0].line,
            destination: { lat: end.lat, lon: end.lon },
          },
        });
        return {
          shownInPopup: true,
          from: `${start.name}, ${start.address ?? ''}`,
          to: `${end.name}, ${end.address ?? ''}`,
          distance: geo.formatDistance(routes[0].meters),
          timeWithoutTraffic: geo.formatDuration(routes[0].seconds),
          otherRoutes: routes.slice(1).map((route) => `${geo.formatDistance(route.meters)}, ${geo.formatDuration(route.seconds)}`),
        };
      }),
    }),

    find_nearby: tool({
      description: 'Find the nearest places of one kind and show them on a map.',
      inputSchema: z.object({
        category: z.enum(Object.keys(geo.CATEGORIES) as [geo.Category, ...geo.Category[]]),
        near: z.string().optional().describe('Area with its city. Leave out for the current position of the user'),
        radiusKm: z.number().min(0.2).max(25).default(3),
      }),
      execute: safely('find_nearby', async ({ category, near, radiusKm }) => {
        const center = await locate(near);
        if (!center) return { error: NO_POSITION };
        // Anyone can edit the names on this map
        turn.sawUntrustedContent = true;
        const search = (km: number) =>
          cached(`near_${category}_${center.lat.toFixed(3)}_${center.lon.toFixed(3)}_${km}`, 3_600, () => geo.findNearby(category, center, km * 1000));
        let places = await search(radiusKm);
        if (!places.length && radiusKm < 10) places = await search(10);
        if (!places.length) return { error: `No ${category.replace('_', ' ')} was found on the map there.` };

        show({
          title: `${category.replace('_', ' ')} · ${center.name}`,
          summary: 'Doori seedhi line mein hai.',
          items: places.map((place) => ({
            heading: `${place.name} · ${geo.formatDistance(place.meters)}`,
            text: [place.address, place.phone, place.hours].filter(Boolean).join('\n') || undefined,
            url: googleRoute(center, place, 'car'),
            source: 'Rasta dekho',
          })),
          map: {
            markers: [
              { lat: center.lat, lon: center.lon, label: center.name },
              ...places.map(({ lat, lon, name }) => ({ lat, lon, label: name })),
            ],
          },
        });
        return { shownInPopup: true, places: places.slice(0, 5).map(({ name, meters, address }) => ({ name, straightDistance: geo.formatDistance(meters), address })) };
      }),
    }),

    where_am_i: tool({
      description: 'Address of the current position of the user, shown on a map.',
      inputSchema: z.object({}),
      execute: safely('where_am_i', async () => {
        if (!turn.location) return { error: NO_POSITION };
        const place = await geo.describePoint(turn.location);
        if (!place) return { error: 'No address was found for this position.' };
        const address = [place.name, place.address].filter(Boolean).join(', ');
        show({ title: 'Aapki location', items: [{ heading: address }], map: { markers: [{ ...turn.location, label: 'Aap yahan hain' }] } });
        return { shownInPopup: true, address };
      }),
    }),

    get_forecast: tool({
      description: 'Weather forecast for up to 7 days with rain chance, sunrise, sunset and air quality (AQI).',
      inputSchema: z.object({
        city: z.string().optional().describe('Leave out for the current position of the user'),
        days: z.number().int().min(1).max(7).default(3),
      }),
      execute: safely('get_forecast', async ({ city, days }) => {
        const place = await locate(city);
        if (!place) return { error: NO_POSITION };
        const forecast = await cached(`forecast_${place.lat.toFixed(2)}_${place.lon.toFixed(2)}_${days}`, 1_800, () => fetchForecast(place, days));
        return { place: city ? place.name : 'current position', ...forecast };
      }),
    }),

    get_world_time: tool({
      description: 'Current date and time in a city anywhere in the world.',
      inputSchema: z.object({ city: z.string().describe('City name in English') }),
      execute: safely('get_world_time', async ({ city }) => {
        const found = await cached(`timezone_${city.trim().toLowerCase()}`, 86_400, () => fetchTimezone(city.trim()));
        if (!found) return { error: 'City not found.' };
        return { ...found, time: new Date().toLocaleString('en-IN', { timeZone: found.timezone, dateStyle: 'full', timeStyle: 'short' }) };
      }),
    }),

    calculate: tool({
      description:
        'Calculate exactly. Supports + - * / ^ ( ), sqrt, round(x, digits), min, max, log, ln, sin/cos/tan in degrees and emi(principal, yearlyRatePercent, months). Write 15% of 2400 as 2400*15/100.',
      inputSchema: z.object({ expression: z.string() }),
      execute: safely('calculate', async ({ expression }) => ({ expression, result: calculate(expression) })),
    }),

    convert_units: tool({
      description: 'Convert length, weight, volume, area, speed, data size, time or temperature.',
      inputSchema: z.object({ value: z.number(), from: z.enum(UNIT_NAMES), to: z.enum(UNIT_NAMES) }),
      execute: safely('convert_units', async ({ value, from, to }) => `${value} ${from} = ${convertUnits(value, from, to)} ${to}`),
    }),

    convert_currency: tool({
      description: 'Convert money with the exchange rate of today.',
      inputSchema: z.object({ amount: z.number().default(1), from: z.string().describe('Currency code, e.g. USD'), to: z.string().default('INR') }),
      execute: safely('convert_currency', async ({ amount, from, to }) => {
        const rates = await cached('exchange_rates', 21_600, fetchRates);
        return { amount, from, to, result: convertCurrency(rates, amount, from, to), rateFrom: rates.updated };
      }),
    }),

    get_market_price: tool({
      description: 'Price of a share, index (Nifty, Sensex), crypto coin, gold or silver.',
      inputSchema: z.object({ name: z.string().describe('In English, e.g. "Reliance", "Nifty", "Bitcoin", "gold"') }),
      execute: safely('get_market_price', async ({ name }) => {
        const price = await cached(`price_${name.trim().toLowerCase()}`, 120, () => fetchPrice(name));
        if (!price) return { error: `No price was found for "${name}".` };
        const grams = { 'GC=F': 10, 'SI=F': 1_000 }[price.symbol];
        if (!grams) return { ...price, note: 'May be delayed. This is not advice to buy or sell.' };
        const { rates } = await cached('exchange_rates', 21_600, fetchRates);
        return {
          ...price,
          unit: 'troy ounce',
          inRupees: `${rupees(metalInRupees(price.price, grams, rates.INR))} for ${grams === 10 ? '10 g' : '1 kg'}`,
          note: 'World price without import duty, GST and making charges; Indian shops charge more.',
        };
      }),
    }),

    read_webpage: tool({
      description: 'Read the text of a public web page, e.g. to summarise a link from the user or a search result. Does not open it on screen.',
      inputSchema: z.object({ url: z.string() }),
      execute: safely('read_webpage', async ({ url }) => {
        const link = webLink(url);
        if (!link) return { error: 'This is not a web address.' };
        turn.sawUntrustedContent = true;
        const { results } = await tvly.extract([link.url], { extractDepth: 'basic', timeout: 20 });
        const text = results[0]?.rawContent;
        return text ? { url: link.url, text: text.slice(0, MAX_PAGE_CHARS), shortened: text.length > MAX_PAGE_CHARS } : { error: 'This page could not be read.' };
      }),
    }),

    manage_list: tool({
      description: 'Notes, to-dos, shopping and other lists of the user, saved permanently.',
      inputSchema: z.object({
        action: z.enum(['add', 'show', 'done', 'remove', 'clear', 'all_lists']),
        list: z.string().max(60).default('notes').describe('"notes", "todo", "shopping" or a name the user gives'),
        items: z.array(z.string().trim().min(1).max(1_000)).max(30).default([]).describe('For add, done and remove'),
      }),
      execute: safely('manage_list', async ({ action, list, items }) => {
        if (action === 'all_lists') return { lists: await store.listNames(turn.userId) };
        if (action === 'show') {
          const saved = await store.readList(turn.userId, list);
          if (saved.length > 3) show({ title: list, items: saved.map(({ text, done }) => ({ heading: `${done ? '✓ ' : ''}${text}` })) });
          return { list, items: saved.map(({ text, done }) => ({ text, done })) };
        }
        if (action === 'clear') {
          mayDelete();
          return `Deleted ${await store.clearList(turn.userId, list)} items from "${list}".`;
        }
        if (!items.length) return { error: 'Give the items.' };
        if (action === 'add') return `Saved ${await store.addItems(turn.userId, list, items)} items in "${list}".`;
        if (action === 'remove') mayDelete();
        const changed: string[] = [];
        const failed: string[] = [];
        for (const item of items) {
          await (action === 'done' ? store.finishItem : store.removeItem)(turn.userId, list, item).then(
            (text) => changed.push(text),
            (error) => failed.push(error instanceof Error ? error.message : String(error))
          );
        }
        return { [action === 'done' ? 'finished' : 'removed']: changed, ...(failed.length ? { failed } : {}) };
      }),
    }),

    add_expense: tool({
      description: 'Save money the user spent, in rupees. For another currency use convert_currency first.',
      inputSchema: z.object({
        amount: z.number().positive().max(100_000_000),
        category: z.enum(EXPENSE_CATEGORIES).default('other'),
        note: z.string().max(200).optional().describe('What it was for'),
        date: z.string().optional().describe('YYYY-MM-DD, only if it was not today'),
      }),
      execute: safely('add_expense', async ({ amount, category, note, date }) => {
        const spentAt = date ? fromIst(date, '12:00') : new Date();
        if (!spentAt) return { error: 'The date must be YYYY-MM-DD.' };
        await store.addExpense(turn.userId, { amount, category, note, spentAt });
        const { total } = await store.readExpenses(turn.userId, 'month');
        return `Saved: ${rupees(amount)}, ${category}. Total this month: ${rupees(total)}`;
      }),
    }),

    show_expenses: tool({
      description: 'Expenses of a period: total, by category, and the single entries with their ids. Opens a popup.',
      inputSchema: z.object({ period: z.enum(PERIODS).default('month') }),
      execute: safely('show_expenses', async ({ period }) => {
        const { total, categories, items } = await store.readExpenses(turn.userId, period);
        if (!items.length) return { total: 0, note: 'No expenses are saved for this period.' };
        show({
          title: `Kharcha: ${rupees(total)}`,
          summary: `${period.replace('_', ' ')} · ${items.length} entries`,
          items: categories.map(([category, amount]) => ({
            heading: `${category}: ${rupees(amount)} (${Math.round((amount / total) * 100)}%)`,
            text: items.filter((item) => item.category === category).slice(0, 5).map((item) => `${rupees(item.amount)}${item.note ? ` ${item.note}` : ''}`).join('\n'),
          })),
        });
        return { shownInPopup: true, total: rupees(total), categories: Object.fromEntries(categories), latest: items.slice(0, 15) };
      }),
    }),

    delete_expense: tool({
      description: 'Delete one expense by its id from show_expenses.',
      inputSchema: z.object({ id: z.string() }),
      execute: safely('delete_expense', async ({ id }) => {
        mayDelete();
        return (await store.deleteExpense(turn.userId, id)) ? 'Deleted.' : { error: 'No expense has this id.' };
      }),
    }),

    draft_message: tool({
      description: 'Prepare a WhatsApp message or an email. Opens a popup with a link; the user checks it and presses send.',
      inputSchema: z.object({
        channel: z.enum(['whatsapp', 'email']),
        to: z.string().optional().describe('Phone number or email address, only if the user gave it'),
        subject: z.string().max(200).optional(),
        text: z.string().min(1).max(3_000),
      }),
      execute: safely('draft_message', async ({ channel, to, subject, text }) => {
        const phone = channel === 'whatsapp' && to ? readPhone(to) : null;
        const url = channel === 'whatsapp' ? whatsappLink(text, phone) : gmailLink({ to, subject, text });
        show({
          title: channel === 'whatsapp' ? 'WhatsApp message taiyaar' : 'Email taiyaar',
          summary: 'Link kholo, check karo aur send dabao.',
          items: [{ heading: subject || (phone ? `+${phone}` : to) || 'Message', text, url, source: channel === 'whatsapp' ? 'WhatsApp mein kholo' : 'Gmail mein kholo' }],
        });
        return { shownInPopup: true, sent: false, ...(channel === 'whatsapp' && !phone ? { note: 'No valid number: the user picks the contact in WhatsApp.' } : {}) };
      }),
    }),
  };
}
