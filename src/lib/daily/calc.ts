/** Exact arithmetic for the AI model, which guesses at larger numbers. No eval: only what is listed here runs. */

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  round: (value, digits = 0) => Math.round(value * 10 ** digits) / 10 ** digits,
  floor: Math.floor,
  ceil: Math.ceil,
  min: Math.min,
  max: Math.max,
  log: Math.log10,
  ln: Math.log,
  sin: (degrees) => Math.sin((degrees * Math.PI) / 180),
  cos: (degrees) => Math.cos((degrees * Math.PI) / 180),
  tan: (degrees) => Math.tan((degrees * Math.PI) / 180),
  /** Monthly payment of a loan */
  emi: (principal, yearlyRate, months) => {
    const rate = yearlyRate / 1200;
    return rate === 0 ? principal / months : (principal * rate * (1 + rate) ** months) / ((1 + rate) ** months - 1);
  },
};
const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E };
const MAX_CHARS = 300;

export function calculate(expression: string): number {
  if (expression.length > MAX_CHARS) throw new Error('The expression is too long.');
  const text = expression.toLowerCase().replace(/×/g, '*').replace(/÷/g, '/').replace(/\*\*/g, '^');
  const tokens = text.match(/\d+(?:\.\d+)?|\.\d+|[a-z]+|[-+*/^(),]|\S/g) ?? [];
  let position = 0;
  const take = (token: string) => tokens[position] === token && ++position > 0;
  const expect = (token: string) => {
    if (!take(token)) throw new Error(`Expected "${token}" in the expression.`);
  };

  const sum = (): number => {
    let value = product();
    for (;;) {
      if (take('+')) value += product();
      else if (take('-')) value -= product();
      else return value;
    }
  };
  const product = (): number => {
    let value = signed();
    for (;;) {
      if (take('*')) value *= signed();
      else if (take('/')) value /= signed();
      else return value;
    }
  };
  // -2^2 is -4, and 2^-1 works
  const signed = (): number => (take('-') ? -signed() : take('+') ? signed() : power());
  const power = (): number => {
    const base = atom();
    return take('^') ? base ** signed() : base;
  };
  const atom = (): number => {
    if (take('(')) {
      const value = sum();
      expect(')');
      return value;
    }
    const token = tokens[position++] ?? 'the end';
    if (/^[\d.]/.test(token)) return Number(token);
    if (Object.hasOwn(CONSTANTS, token)) return CONSTANTS[token];
    if (Object.hasOwn(FUNCTIONS, token)) {
      expect('(');
      const args = [sum()];
      while (take(',')) args.push(sum());
      expect(')');
      return FUNCTIONS[token](...args);
    }
    throw new Error(`"${token}" is not supported.`);
  };

  const value = sum();
  if (position < tokens.length) throw new Error(`"${tokens[position]}" is not expected there.`);
  if (!Number.isFinite(value)) throw new Error('This has no finite result.');
  // Hides 0.1 + 0.2 = 0.30000000000000004
  return Number(value.toPrecision(12));
}

/** Size of each unit in the first unit of its group */
const UNITS: Record<string, Record<string, number>> = {
  length: { m: 1, mm: 0.001, cm: 0.01, km: 1000, inch: 0.0254, ft: 0.3048, yard: 0.9144, mile: 1609.344 },
  weight: { kg: 1, mg: 1e-6, g: 0.001, quintal: 100, tonne: 1000, oz: 0.028349523125, lb: 0.45359237, tola: 0.0116638038 },
  volume: { l: 1, ml: 0.001, cup: 0.24, tbsp: 0.015, tsp: 0.005, gallon: 3.785411784 },
  area: { sqm: 1, sqft: 0.09290304, sqyard: 0.83612736, acre: 4046.8564224, hectare: 10000, sqkm: 1e6 },
  speed: { kmh: 1, mph: 1.609344, ms: 3.6, knot: 1.852 },
  data: { mb: 1, kb: 1 / 1024, gb: 1024, tb: 1024 ** 2 },
  time: { min: 1, sec: 1 / 60, hour: 60, day: 1440, week: 10080 },
};
const TEMPERATURES = ['celsius', 'fahrenheit', 'kelvin'];
export const UNIT_NAMES = [...Object.values(UNITS).flatMap(Object.keys), ...TEMPERATURES] as [string, ...string[]];

export function convertUnits(value: number, from: string, to: string): number {
  if (TEMPERATURES.includes(from) && TEMPERATURES.includes(to)) {
    const celsius = from === 'celsius' ? value : from === 'kelvin' ? value - 273.15 : ((value - 32) * 5) / 9;
    const result = to === 'celsius' ? celsius : to === 'kelvin' ? celsius + 273.15 : (celsius * 9) / 5 + 32;
    return Number(result.toFixed(4));
  }
  const group = Object.values(UNITS).find((units) => Object.hasOwn(units, from) && Object.hasOwn(units, to));
  if (!group) throw new Error(`${from} cannot be converted to ${to}.`);
  return Number(((value * group[from]) / group[to]).toPrecision(8));
}
