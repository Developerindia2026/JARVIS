/** Forecast and air quality from Open-Meteo: free, no key. */
import type { Point } from './geo';

const CONDITIONS: [number, string][] = [
  [0, 'clear'], [2, 'partly cloudy'], [3, 'cloudy'], [48, 'fog'], [57, 'drizzle'], [67, 'rain'],
  [77, 'snow'], [82, 'rain showers'], [86, 'snow showers'], [99, 'thunderstorm'],
];
/** WMO weather code → words */
export const describeWeather = (code: number) => CONDITIONS.find(([highest]) => code <= highest)?.[1] ?? 'unknown';

export function describeAir(aqi: number): string {
  const levels: [number, string][] = [[50, 'good'], [100, 'moderate'], [150, 'unhealthy for sensitive people'], [200, 'unhealthy'], [300, 'very unhealthy']];
  return levels.find(([highest]) => aqi <= highest)?.[1] ?? 'hazardous';
}

async function getJson(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error(`Weather: status ${response.status}`);
  return response.json();
}

export async function fetchForecast({ lat, lon }: Point, days: number) {
  const place = `latitude=${lat}&longitude=${lon}&timezone=auto`;
  const [{ daily }, air] = await Promise.all([
    getJson(
      `https://api.open-meteo.com/v1/forecast?${place}&forecast_days=${days}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset`
    ),
    getJson(`https://air-quality-api.open-meteo.com/v1/air-quality?${place}&current=us_aqi,pm2_5`).catch(() => null),
  ]);
  const aqi: number | undefined = air?.current?.us_aqi;
  return {
    days: (daily.time as string[]).map((date, i) => ({
      date,
      weather: describeWeather(daily.weather_code[i]),
      min: `${daily.temperature_2m_min[i]}°C`,
      max: `${daily.temperature_2m_max[i]}°C`,
      rainChance: `${daily.precipitation_probability_max[i] ?? 0}%`,
      sunrise: String(daily.sunrise[i]).slice(11),
      sunset: String(daily.sunset[i]).slice(11),
    })),
    airQualityNow: typeof aqi === 'number' ? { usAqi: aqi, level: describeAir(aqi), pm25: air.current.pm2_5 } : undefined,
  };
}

export async function fetchTimezone(city: string): Promise<{ city: string; country?: string; timezone: string } | null> {
  const data = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`);
  const found = data.results?.[0];
  return found?.timezone ? { city: found.name, country: found.country, timezone: found.timezone } : null;
}

export type CityWeather = {
  temperature: number;
  feelsLike: number;
  humidity: number;
  wind: number;
  weather: string;
  /** Missing when only the air quality service does not answer */
  aqi?: number;
  pm25?: number;
};

const DELHI: Point = { lat: 28.6139, lon: 77.209 };
const FRESH_MS = 15 * 60_000;
let known: { at: number; value: CityWeather } | null = null;
let loading: Promise<CityWeather> | null = null;

async function loadDelhi(): Promise<CityWeather> {
  const place = `latitude=${DELHI.lat}&longitude=${DELHI.lon}&timezone=auto`;
  const [{ current }, air] = await Promise.all([
    getJson(`https://api.open-meteo.com/v1/forecast?${place}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code`),
    getJson(`https://air-quality-api.open-meteo.com/v1/air-quality?${place}&current=us_aqi,pm2_5`).catch(() => null),
  ]);
  return {
    temperature: current.temperature_2m,
    feelsLike: current.apparent_temperature,
    humidity: current.relative_humidity_2m,
    wind: current.wind_speed_10m,
    weather: describeWeather(current.weather_code),
    aqi: air?.current?.us_aqi ?? undefined,
    pm25: air?.current?.pm2_5 ?? undefined,
  };
}

/** For the widgets. One request to the service in 15 minutes, for all users; an old value is better than none. */
export async function delhiWeather(): Promise<CityWeather> {
  if (known && Date.now() - known.at < FRESH_MS) return known.value;
  loading ??= loadDelhi()
    .then((value) => {
      known = { at: Date.now(), value };
      return value;
    })
    .finally(() => (loading = null));
  // Answered at once with the old value; the new one is ready for the next request
  if (known) {
    loading.catch(() => {});
    return known.value;
  }
  return loading;
}
