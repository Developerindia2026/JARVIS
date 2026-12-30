// Run with: npm test
import assert from 'node:assert/strict';
import test from 'node:test';
import { calculate, convertUnits } from '../src/lib/daily/calc.ts';
import { formatDistance, formatDuration, readPoint, sortNearby, straightDistance } from '../src/lib/daily/geo.ts';
import { gmailLink, googleRoute, readPhone, whatsappLink } from '../src/lib/daily/links.ts';
import { readLocationNeed } from '../src/lib/daily/locationIntent.ts';
import { convertCurrency, metalInRupees } from '../src/lib/daily/market.ts';
import { matchItems, periodRange } from '../src/lib/daily/periods.ts';
import { describeAir, describeWeather } from '../src/lib/daily/weather.ts';

test('calculator', () => {
  const cases = {
    '2+3*4': 14, '(2+3)*4': 20, '-2^2': -4, '2^-1': 0.5, '2^3^2': 512, '0.1+0.2': 0.3, '10-4-3': 3,
    '2400*15/100': 360, 'sqrt(144)': 12, 'round(10/3, 2)': 3.33, 'max(3, 9, 4)': 9, 'sin(30)': 0.5, '6 × 7 ÷ 2': 21,
    'round(emi(1000000, 9, 240), 0)': 8997, 'emi(1200, 0, 12)': 100,
  };
  for (const [text, expected] of Object.entries(cases)) assert.equal(calculate(text), expected, text);
  for (const text of ['', '2+', '1/0', '2 3', 'process', 'constructor(1)', '__proto__', '15% of 200', '1;2', '('.repeat(400)]) {
    assert.throws(() => calculate(text), undefined, text);
  }
});

test('units', () => {
  assert.equal(convertUnits(1, 'mile', 'km'), 1.609344);
  assert.equal(convertUnits(100, 'celsius', 'fahrenheit'), 212);
  assert.equal(convertUnits(0, 'kelvin', 'celsius'), -273.15);
  assert.equal(convertUnits(1, 'gb', 'mb'), 1024);
  assert.throws(() => convertUnits(1, 'kg', 'km'));
  assert.throws(() => convertUnits(1, 'celsius', 'km'));
});

test('distances and places', () => {
  const delhi = { lat: 28.6129, lon: 77.2295 };
  const agra = { lat: 27.1751, lon: 78.0421 };
  assert.ok(Math.abs(straightDistance(delhi, agra) - 178_500) < 2_000);
  assert.equal(formatDistance(347), '350 m');
  assert.equal(formatDistance(4_260), '4.3 km');
  assert.equal(formatDuration(9_258), '2 h 34 min');
  assert.deepEqual(readPoint({ lat: 28, lon: 77, extra: 1 }), { lat: 28, lon: 77 });
  for (const bad of [null, {}, { lat: '28', lon: 77 }, { lat: 91, lon: 0 }, { lat: NaN, lon: 0 }]) assert.equal(readPoint(bad), undefined);

  const near = sortNearby(
    [
      { lat: 28.63, lon: 77.23, tags: { name: 'Far' } },
      { lat: 28.614, lon: 77.2295, tags: { name: 'Near' } },
      { center: { lat: 28.61401, lon: 77.2295 }, tags: { name: 'Near' } },
      { tags: { name: 'No position' } },
      { lat: 28.62, lon: 77.2295 },
    ],
    delhi,
    'atm'
  );
  assert.deepEqual(near.map(({ name }) => name), ['Near', 'atm', 'Far']);
});

test('when the position is needed', () => {
  const cases = {
    'mere paas petrol pump dikhao': 'ask',
    'nearest ATM': 'ask',
    'Taj Mahal kitni door hai': 'ask',
    'yahan se Agra ka rasta batao': 'ask',
    'main kahan hoon': 'ask',
    'मेरे पास अस्पताल': 'ask',
    'Delhi se Agra kitni door hai': 'known',
    'distance from Mumbai to Pune': 'known',
    'aaj mausam kaisa hai': 'known',
    'youtube kholo': null,
    'explain machine learning': null,
    'mujhe password yaad dilana': null,
  };
  for (const [text, expected] of Object.entries(cases)) assert.equal(readLocationNeed(text), expected, text);
});

test('links', () => {
  assert.equal(readPhone('098765 43210'), '919876543210');
  assert.equal(readPhone('+1 (415) 555-2671'), '14155552671');
  assert.equal(readPhone('Rahul'), null);
  assert.equal(whatsappLink('kal 5 baje & chai?', '919876543210'), 'https://wa.me/919876543210?text=kal%205%20baje%20%26%20chai%3F');
  assert.equal(new URL(gmailLink({ to: 'a@b.com', subject: 'Leave & rest', text: 'Hi\nSir' })).searchParams.get('su'), 'Leave & rest');
  assert.equal(new URL(googleRoute({ lat: 1, lon: 2 }, { lat: 3, lon: 4 }, 'walking')).searchParams.get('travelmode'), 'walking');
});

test('money', () => {
  const rates = { rates: { USD: 1, INR: 90, EUR: 0.9 }, updated: '' };
  assert.equal(convertCurrency(rates, 100, 'usd', 'INR'), 9000);
  assert.equal(convertCurrency(rates, 9, 'EUR', 'INR'), 900);
  assert.throws(() => convertCurrency(rates, 1, 'constructor', 'INR'));
  assert.equal(metalInRupees(3110.34768, 10, 90), 90_000);
});

test('expense periods are Indian days', () => {
  // 1 January 2027, 02:00 in India is still 31 December in UTC
  const now = new Date('2026-12-31T20:30:00Z');
  const range = (period) => Object.values(periodRange(period, now)).map((date) => date.toISOString());
  assert.deepEqual(range('today'), ['2026-12-31T18:30:00.000Z', '2027-01-01T18:30:00.000Z']);
  assert.deepEqual(range('last_month'), ['2026-11-30T18:30:00.000Z', '2026-12-31T18:30:00.000Z']);
  assert.deepEqual(range('week'), ['2026-12-27T18:30:00.000Z', '2027-01-03T18:30:00.000Z']);
});

test('list items and weather words', () => {
  const items = ['Milk', 'Milk powder', 'Bread'].map((text) => ({ text }));
  assert.deepEqual(matchItems(items, 'milk'), [{ text: 'Milk' }]);
  assert.equal(matchItems(items, 'mil').length, 2);
  assert.equal(matchItems(items, ' ').length, 0);
  assert.equal(describeWeather(61), 'rain');
  assert.equal(describeAir(154), 'unhealthy');
});
