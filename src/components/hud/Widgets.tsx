'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Clock3, CloudSun, Cpu, Wind } from 'lucide-react';
import { agentStatus } from '@/lib/device/client';
import type { CityWeather } from '@/lib/daily/weather';
import { getJson } from '@/lib/http';

type Status = {
  available: boolean;
  cpu: number;
  memory: number;
  drives: { name: string; used: number; freeMb: number }[];
};

const STATUS_MS = 6_000;
const WEATHER_MS = 15 * 60_000;

/** Calls `load` now, then regularly while the page is visible, and at once when an old value comes into view again. */
function useRegularly(load: () => Promise<void>, everyMs: number): void {
  const loadRef = useRef(load);
  useEffect(() => {
    let last = 0;
    const check = () => {
      if (document.hidden || Date.now() - last < everyMs - 500) return;
      last = Date.now();
      // Kept as it is until the next successful request
      void loadRef.current().catch(() => {});
    };
    const first = setTimeout(check, 0);
    const timer = setInterval(check, everyMs);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [everyMs]);
}

function Panel({ title, Icon, children }: { title: string; Icon: typeof Cpu; children: ReactNode }) {
  return (
    <section className="hud-panel min-w-0">
      <h2 className="hud-label">
        <Icon size={14} className="shrink-0" /> <span className="truncate">{title}</span>
      </h2>
      {children}
    </section>
  );
}

function ClockWidget() {
  // Empty on the server: its clock would not match the browser
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // Exactly at the change of the minute, instead of every second
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(new Date());
      timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 20);
    };
    timer = setTimeout(tick, 0);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Panel title="Time" Icon={Clock3}>
      <p className="min-h-8 text-2xl leading-8 tabular-nums xl:min-h-10 xl:text-4xl xl:leading-10">
        {now?.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })}
      </p>
      <p className="mt-1 min-h-4 truncate text-xs text-stone-400">
        {now?.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
      </p>
    </Panel>
  );
}

function Meter({ label, value, note, warn }: { label: string; value: number; note?: string; warn?: boolean }) {
  return (
    <div>
      <div className="mb-1 flex justify-between gap-2 text-xs">
        <span className="text-stone-300">{label}</span>
        <span className="truncate tabular-nums">{note ?? `${value}%`}</span>
      </div>
      <div className={`hud-meter ${warn ? 'text-red-500' : 'text-orange-500'}`} role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ transform: `scaleX(${value / 100})` }} />
      </div>
    </div>
  );
}

const freeSpace = (mb: number) => (mb < 1024 ? `${mb} MB free` : `${Math.round(mb / 1024)} GB free`);

function SystemWidget() {
  const [status, setStatus] = useState<Status | null>(null);
  const [asked, setAsked] = useState(false);
  // A hosted server cannot see this computer; only the PC agent can. Asked once, not every few seconds.
  const hosted = useRef(false);
  useRegularly(async () => {
    let found: Status | null = null;
    if (!hosted.current) {
      found = await getJson<Status>('/api/status');
      hosted.current = !found.available;
    }
    if (hosted.current) found = await agentStatus<Status>();
    setStatus(found);
    setAsked(true);
  }, STATUS_MS);

  return (
    <Panel title="System" Icon={Cpu}>
      {status?.available ? (
        <div className="space-y-2.5">
          <Meter label="CPU" value={status.cpu} warn={status.cpu > 90} />
          <Meter label="RAM" value={status.memory} warn={status.memory > 90} />
          {status.drives.map((drive) => (
            <div key={drive.name} className="hidden xl:block">
              <Meter label={`Disk ${drive.name}`} value={drive.used} note={freeSpace(drive.freeMb)} warn={drive.freeMb < 1024} />
            </div>
          ))}
        </div>
      ) : (
        <p className="min-h-13 text-xs leading-relaxed text-stone-400">{asked ? 'PC connect karo, tab yahan CPU aur RAM dikhega.' : ''}</p>
      )}
    </Panel>
  );
}

const AIR: [highest: number, label: string, color: string][] = [
  [50, 'Achhi', '#4ade80'],
  [100, 'Theek-thaak', '#facc15'],
  [150, 'Sensitive logon ke liye kharab', '#fb923c'],
  [200, 'Kharab', '#f87171'],
  [300, 'Bahut kharab', '#c084fc'],
  [Infinity, 'Khatarnak', '#fb7185'],
];
const WEATHER: Record<string, string> = {
  clear: 'Saaf aasman', 'partly cloudy': 'Halke badal', cloudy: 'Badal', fog: 'Kohra', drizzle: 'Boonda-baandi', rain: 'Baarish',
  snow: 'Barf', 'rain showers': 'Baarish', 'snow showers': 'Barf', thunderstorm: 'Aandhi-toofan',
};

function WeatherWidgets() {
  const [weather, setWeather] = useState<CityWeather | null>(null);
  useRegularly(async () => setWeather(await getJson<CityWeather>('/api/weather')), WEATHER_MS);
  const aqi = weather?.aqi;
  const [, level, color] = AIR.find(([highest]) => (aqi ?? 0) <= highest)!;

  return (
    <>
      <Panel title="Delhi AQI" Icon={Wind}>
        <p className="flex items-baseline gap-2 text-2xl leading-8 tabular-nums xl:text-4xl xl:leading-10">
          {aqi ?? '--'}
          {aqi !== undefined && <span className="hidden text-xs text-stone-400 xl:inline">US AQI</span>}
        </p>
        <p className="mt-1 flex min-h-4 items-center gap-1.5 text-xs text-stone-300">
          {aqi !== undefined && (
            <>
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
              <span className="truncate" title={level}>{level}</span>
            </>
          )}
        </p>
        {weather?.pm25 !== undefined && <p className="mt-1 hidden text-xs text-stone-400 xl:block">PM2.5: {Math.round(weather.pm25)} µg/m³</p>}
      </Panel>
      <Panel title="Delhi mausam" Icon={CloudSun}>
        <p className="text-2xl leading-8 tabular-nums xl:text-4xl xl:leading-10">{weather ? `${Math.round(weather.temperature)}°C` : '--'}</p>
        <p className="mt-1 min-h-4 truncate text-xs text-stone-300">{weather && (WEATHER[weather.weather] ?? weather.weather)}</p>
        {weather && (
          <p className="mt-1 hidden text-xs text-stone-400 xl:block">
            Feels {Math.round(weather.feelsLike)}° · Nami {weather.humidity}% · Hawa {Math.round(weather.wind)} km/h
          </p>
        )}
      </Panel>
    </>
  );
}

export default function Widgets() {
  return (
    <>
      <ClockWidget />
      <SystemWidget />
      <WeatherWidgets />
    </>
  );
}
