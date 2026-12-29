'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { agentStatus } from '@/lib/device/client';
import { formatWhen, type ScheduleItem } from '@/lib/schedule/time';

type Status = {
  available: boolean;
  cpu: number;
  memory: number;
  drives: { name: string; used: number; freeMb: number }[];
};

export type LogEntry = { id: string; time: string; text: string };

export function Panel({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`hud-panel ${className}`}>
      <h2 className="hud-label">{title}</h2>
      {children}
    </section>
  );
}

function Meter({ label, value, note, warn }: { label: string; value: number; note?: string; warn?: boolean }) {
  return (
    <div className={warn ? 'text-amber-400' : 'text-cyan-300'}>
      <div className="mb-1 flex justify-between font-mono text-[11px]">
        <span>{label}</span>
        <span>{note ?? `${value}%`}</span>
      </div>
      <div className="hud-meter" role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ transform: `scaleX(${value / 100})` }} />
      </div>
    </div>
  );
}

function Clock() {
  // Empty on the server: its clock would not match the browser
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  return (
    <div className="min-h-[62px]">
      <p className="font-mono text-3xl font-light tabular-nums text-cyan-50">
        {now?.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
      </p>
      <p className="mt-1 text-xs text-cyan-200/60">
        {now?.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      </p>
    </div>
  );
}

const freeSpace = (mb: number) => (mb < 1024 ? `${mb} MB free` : `${(mb / 1024).toFixed(1)} GB free`);

export function LeftPanels() {
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    const load = async () => {
      // Hidden on small screens and in background tabs: no need to ask
      if (document.hidden || !window.matchMedia('(min-width: 1280px)').matches) return;
      try {
        const response = await fetch('/api/status');
        if (!response.ok) return;
        const server = (await response.json()) as Status;
        // On a hosted server only the PC agent knows this computer
        setStatus(server.available ? server : await agentStatus<Status>());
      } catch {
        // Shown again after the next successful request
      }
    };
    void load();
    const timer = setInterval(load, 5_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <Panel title="Local time">
        <Clock />
      </Panel>
      {status?.available && (
        <Panel title="System">
          <div className="space-y-3">
            <Meter label="CPU" value={status.cpu} warn={status.cpu > 90} />
            <Meter label="MEMORY" value={status.memory} warn={status.memory > 90} />
            {status.drives.map((drive) => (
              <Meter key={drive.name} label={`DISK ${drive.name}`} value={drive.used} note={freeSpace(drive.freeMb)} warn={drive.freeMb < 1024} />
            ))}
          </div>
        </Panel>
      )}
    </>
  );
}

export function RightPanels({ schedules, log }: { schedules: ScheduleItem[]; log: LogEntry[] }) {
  return (
    <>
      <Panel title="Upcoming">
        {schedules.length === 0 ? (
          <p className="text-xs text-cyan-200/60">Koi schedule set nahi hai.</p>
        ) : (
          <ul className="space-y-2.5">
            {schedules.slice(0, 5).map((item) => (
              <li key={item.id} className={`border-l-2 pl-2.5 ${item.important ? 'border-amber-400' : 'border-cyan-400/50'}`}>
                <p className="truncate text-sm text-cyan-50">{item.title}</p>
                <p className="font-mono text-[11px] text-cyan-200/60">{formatWhen(item.at)}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Activity" className="min-h-0 flex-1 overflow-hidden">
        {log.length === 0 ? (
          <p className="text-xs text-cyan-200/60">Jarvis ke kaam yahan dikhenge.</p>
        ) : (
          <ol className="space-y-1.5 font-mono text-[11px] text-cyan-100/80">
            {log.map((entry) => (
              <li key={entry.id} className="jv-in flex gap-2">
                <span className="shrink-0 text-amber-400/90">{entry.time}</span>
                <span className="min-w-0 break-words">{entry.text}</span>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </>
  );
}
