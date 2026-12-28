'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlarmClock, Bell, Bot, CalendarDays, CalendarHeart, ChevronLeft, ChevronRight, Repeat2, Star, Trash2, X } from 'lucide-react';
import type { DueEvent, ScheduleEvent } from '@/lib/schedule/notifier';
import { formatWhen, fromIst, toIst, type Kind, type Repeat, type ScheduleItem } from '@/lib/schedule/time';

type SchedulerProps = {
  /** Receives the list whenever it changes, for the side panel */
  onItemsChange: (items: ScheduleItem[]) => void;
  /** Speaks a text aloud; false when the browser does not allow sound yet */
  onAnnounce: (text: string) => boolean;
  /** Runs a scheduled task as if the user had asked for it */
  onCommand: (command: string) => void;
};

const KIND: Record<Kind, { label: string; hint: string; Icon: typeof Bell; placeholder: string; repeat: Repeat; important: boolean }> = {
  alarm: { label: 'Alarm', hint: 'Bajega aur bolega', Icon: AlarmClock, placeholder: 'Subah uthna', repeat: 'none', important: false },
  reminder: { label: 'Reminder', hint: 'Meeting, bill, dawai', Icon: Bell, placeholder: 'Client meeting', repeat: 'none', important: false },
  event: { label: 'Important date', hint: 'Birthday, anniversary', Icon: CalendarHeart, placeholder: 'Mummy ka birthday', repeat: 'yearly', important: true },
  task: { label: 'Jarvis task', hint: 'Time par khud karega', Icon: Bot, placeholder: 'Subah ka music', repeat: 'none', important: false },
};
const REPEAT_LABEL: Record<Repeat, string> = {
  none: 'Ek baar',
  daily: 'Roz',
  weekly: 'Har hafte',
  monthly: 'Har mahine',
  yearly: 'Har saal',
};
const ALARM_REPEAT_MS = 20_000;
const ALARM_ROUNDS = 3;
const FIELD =
  'w-full rounded-xl border border-cyan-400/20 bg-[#06131a] px-3 py-2 text-sm text-cyan-50 outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20';

type Form = { kind: Kind; title: string; date: string; time: string; repeat: Repeat; important: boolean; command: string };

function emptyForm(kind: Kind, date?: string): Form {
  const soon = toIst(new Date(Date.now() + 60 * 60_000));
  return {
    kind,
    title: '',
    date: date ?? soon.date,
    time: kind === 'event' ? '09:00' : soon.time,
    repeat: KIND[kind].repeat,
    important: KIND[kind].important,
    command: '',
  };
}

async function request(path: string, method: string, body?: unknown): Promise<void> {
  const response = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.message || 'Kuch galat ho gaya. Dobara try karo.');
  }
}

/** Three short beeps. */
function ring() {
  try {
    const audio = new AudioContext();
    for (let index = 0; index < 3; index += 1) {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = 880;
      volume.gain.value = 0.15;
      tone.connect(volume).connect(audio.destination);
      tone.start(audio.currentTime + index * 0.35);
      tone.stop(audio.currentTime + index * 0.35 + 0.2);
      if (index === 2) tone.onended = () => void audio.close();
    }
  } catch {
    // The voice still announces it
  }
}

/** The 42 days (6 weeks from Monday) shown for a month such as "2026-12". */
function monthDays(month: string): string[] {
  const first = new Date(`${month}-01T00:00:00Z`);
  const offset = (first.getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) =>
    new Date(first.getTime() + (index - offset) * 86_400_000).toISOString().slice(0, 10)
  );
}

function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

export default function Scheduler({ onItemsChange, onAnnounce, onCommand }: SchedulerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<ScheduleItem[]>([]);
  const [due, setDue] = useState<DueEvent[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [today, setToday] = useState('');
  const [month, setMonth] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/schedules');
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const { items: loaded } = await response.json();
      setItems(loaded);
      onItemsChange(loaded);
    } catch (loadError) {
      console.warn('Schedules could not be loaded:', loadError);
    }
  }, [onItemsChange]);

  useEffect(() => {
    const events = new EventSource('/api/schedules/stream');
    events.onopen = () => void refresh(); // also after a lost connection
    events.onmessage = (message) => {
      const event = JSON.parse(message.data) as ScheduleEvent;
      if (event.type === 'changed') {
        void refresh();
        return;
      }
      setDue((previous) => [...previous, event]);
      if (event.item.kind === 'alarm' && !event.missed) ring();
      if (onAnnounce(event.text)) {
        void request('/api/schedules/ack', 'POST', { deliveryId: event.deliveryId }).catch(() => {});
        if (event.item.command && !event.missed) onCommand(event.item.command);
      }
    };
    return () => events.close();
  }, [onAnnounce, onCommand, refresh]);

  // An alarm repeats until it is dismissed
  const current = due[0];
  useEffect(() => {
    if (current?.item.kind !== 'alarm' || current.missed) return;
    let round = 1;
    const timer = setInterval(() => {
      round += 1;
      if (round > ALARM_ROUNDS) {
        clearInterval(timer);
        return;
      }
      ring();
      onAnnounce(current.text);
    }, ALARM_REPEAT_MS);
    return () => clearInterval(timer);
  }, [current, onAnnounce]);

  const byDay = useMemo(() => {
    const days = new Map<string, ScheduleItem[]>();
    for (const item of items) {
      const { date } = toIst(new Date(item.at));
      days.set(date, [...(days.get(date) ?? []), item]);
    }
    return days;
  }, [items]);

  function openDialog() {
    const now = toIst(new Date()).date;
    setToday(now);
    setMonth(now.slice(0, 7));
    setForm(emptyForm('reminder'));
    setError('');
    void refresh();
    dialogRef.current?.showModal();
  }

  function choose(kind: Kind) {
    setForm((previous) => {
      const next = emptyForm(kind, previous?.date);
      return { ...next, title: previous?.title ?? '' };
    });
    titleRef.current?.focus();
  }

  const update = (change: Partial<Form>) => setForm((previous) => previous && { ...previous, ...change });

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form || saving) return;
    setSaving(true);
    setError('');
    try {
      const at = fromIst(form.date, form.time);
      if (!at) throw new Error('Date aur time sahi bhariye.');
      await request('/api/schedules', 'POST', {
        title: form.title,
        kind: form.kind,
        repeat: form.repeat,
        important: form.important,
        at: at.toISOString(),
        ...(form.kind === 'task' ? { command: form.command } : {}),
      });
      setForm(emptyForm(form.kind, form.date));
      await refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Save nahi ho paya.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(item: ScheduleItem) {
    setError('');
    try {
      await request(`/api/schedules/${item.id}`, 'DELETE');
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : 'Delete nahi ho paya.');
    }
    await refresh();
  }

  const dismiss = (event: DueEvent) =>
    setDue((previous) => previous.filter((item) => item.deliveryId !== event.deliveryId));

  async function snooze(event: DueEvent) {
    try {
      await request('/api/schedules', 'POST', {
        title: event.item.title,
        kind: event.item.kind === 'alarm' ? 'alarm' : 'reminder',
        important: event.item.important,
        at: new Date(Date.now() + 5 * 60_000).toISOString(),
      });
      dismiss(event);
    } catch (snoozeError) {
      setError(snoozeError instanceof Error ? snoozeError.message : 'Snooze nahi ho paya.');
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        aria-label="Schedules"
        title="Schedule, alarm aur calendar"
        className="relative flex h-9 items-center justify-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/10 px-2.5 text-sm font-semibold text-cyan-300 shadow-sm transition hover:-translate-y-0.5 hover:bg-cyan-400/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:px-4"
      >
        <CalendarDays size={17} />
        <span className="hidden sm:inline">Schedule</span>
        {items.length > 0 && (
          <span className="rounded-full bg-cyan-600 px-1.5 text-[11px] leading-[18px] text-white">{items.length}</span>
        )}
      </button>

      {/* CALENDAR POPUP */}
      <dialog
        ref={dialogRef}
        aria-labelledby="schedule-title"
        className="m-auto max-h-[92dvh] w-[min(980px,calc(100vw-1.5rem))] overflow-y-auto rounded-lg bg-[#06131a] p-4 text-cyan-50 shadow-2xl backdrop:bg-black/60 sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 id="schedule-title" className="text-lg font-bold text-cyan-50">
              Schedule aur calendar
            </h2>
            <p className="text-xs text-cyan-200/60">Bol kar bhi set hota hai: &ldquo;Jarvis, kal 5 baje meeting yaad dilana&rdquo;</p>
          </div>
          <button type="button" onClick={() => dialogRef.current?.close()} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cyan-400/10 text-cyan-100">
            <X size={18} />
          </button>
        </div>

        {/* What can be added */}
        <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(Object.keys(KIND) as Kind[]).map((kind) => {
            const { label, hint, Icon } = KIND[kind];
            const active = form?.kind === kind;
            return (
              <button
                key={kind}
                type="button"
                onClick={() => choose(kind)}
                aria-pressed={active}
                className={`rounded-md border p-3 text-left transition ${active ? 'border-cyan-400 bg-cyan-400/10' : 'border-cyan-400/20 bg-cyan-400/5 hover:border-cyan-400'}`}
              >
                <Icon size={19} className="mb-1.5 text-cyan-300" />
                <span className="block text-sm font-semibold text-cyan-50">{label}</span>
                <span className="block text-xs text-cyan-200/60">{hint}</span>
              </button>
            );
          })}
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {/* Month */}
          <section aria-label="Calendar">
            <div className="mb-2 flex items-center justify-between">
              <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month" className="rounded-full p-2 text-cyan-200/60 hover:bg-cyan-400/10">
                <ChevronLeft size={18} />
              </button>
              <h3 className="text-sm font-semibold text-cyan-50">
                {month && new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}
              </h3>
              <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month" className="rounded-full p-2 text-cyan-200/60 hover:bg-cyan-400/10">
                <ChevronRight size={18} />
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
                <span key={day} className="py-1 text-[11px] font-semibold text-cyan-200/60">
                  {day}
                </span>
              ))}
              {month &&
                monthDays(month).map((day) => {
                  const entries = byDay.get(day) ?? [];
                  const important = entries.some((item) => item.important);
                  const selected = form?.date === day;
                  return (
                    <button
                      key={day}
                      type="button"
                      disabled={day < today}
                      onClick={() => update({ date: day })}
                      aria-pressed={selected}
                      aria-label={`${day}${entries.length ? `, ${entries.length} schedule` : ''}`}
                      title={entries.map((item) => item.title).join('\n') || undefined}
                      className={`relative flex aspect-square flex-col items-center justify-center rounded-xl text-sm transition disabled:opacity-35 ${
                        selected
                          ? 'bg-cyan-600 font-bold text-white'
                          : `text-cyan-100 hover:bg-cyan-400/15 ${day === today ? 'ring-1 ring-cyan-400' : ''} ${day.startsWith(month) ? '' : 'opacity-50'}`
                      }`}
                    >
                      {Number(day.slice(8))}
                      {important ? (
                        <Star size={10} className="absolute bottom-1 fill-amber-400 text-amber-400" />
                      ) : (
                        entries.length > 0 && <span className="absolute bottom-1.5 h-1.5 w-1.5 rounded-full bg-cyan-600" />
                      )}
                    </button>
                  );
                })}
            </div>
          </section>

          {/* New schedule */}
          {form && (
            <form onSubmit={save} className="space-y-3">
              <h3 className="text-sm font-semibold text-cyan-50">Naya: {KIND[form.kind].label}</h3>
              <label className="block text-xs text-cyan-200/60">
                Kya yaad dilana hai?
                <input ref={titleRef} className={FIELD} value={form.title} maxLength={200} required placeholder={KIND[form.kind].placeholder} onChange={(event) => update({ title: event.target.value })} />
              </label>
              {form.kind === 'task' && (
                <label className="block text-xs text-cyan-200/60">
                  Jarvis us time kya kare?
                  <input className={FIELD} value={form.command} maxLength={500} required placeholder="youtube pe bhajan chalao" onChange={(event) => update({ command: event.target.value })} />
                </label>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs text-cyan-200/60">
                  Date
                  <input type="date" className={FIELD} value={form.date} min={today} required onChange={(event) => update({ date: event.target.value })} />
                </label>
                <label className="block text-xs text-cyan-200/60">
                  Time
                  <input type="time" className={FIELD} value={form.time} required onChange={(event) => update({ time: event.target.value })} />
                </label>
              </div>
              <div className="flex items-end gap-3">
                <label className="block flex-1 text-xs text-cyan-200/60">
                  Repeat
                  <select className={FIELD} value={form.repeat} onChange={(event) => update({ repeat: event.target.value as Repeat })}>
                    {(Object.keys(REPEAT_LABEL) as Repeat[]).map((repeat) => (
                      <option key={repeat} value={repeat}>
                        {REPEAT_LABEL[repeat]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex h-[38px] items-center gap-2 text-sm text-cyan-100">
                  <input type="checkbox" className="accent-cyan-400" checked={form.important} onChange={(event) => update({ important: event.target.checked })} />
                  <Star size={14} className="fill-amber-400 text-amber-400" /> Important
                </label>
              </div>
              {error && (
                <p role="alert" className="text-sm text-red-500">
                  {error}
                </p>
              )}
              <button type="submit" disabled={saving} className="w-full rounded-xl bg-[#0e7490] py-2.5 text-sm font-semibold text-white transition hover:bg-[#0e7490] disabled:opacity-60">
                {saving ? 'Save ho raha hai...' : 'Schedule set karo'}
              </button>
            </form>
          )}
        </div>

        {/* Already set */}
        <h3 className="mb-2 mt-6 text-sm font-semibold text-cyan-50">Set kiye hue ({items.length})</h3>
        {items.length === 0 ? (
          <p className="rounded-md bg-cyan-400/5 p-4 text-sm text-cyan-200/60">Abhi kuch set nahi hai.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const { Icon, label } = KIND[item.kind];
              return (
                <li key={item.id} className="flex items-start gap-3 rounded-md border border-cyan-400/20 bg-cyan-400/5 p-3">
                  <Icon size={18} className="mt-0.5 shrink-0 text-cyan-300" aria-label={label} />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-semibold text-cyan-50">
                      {item.important && <Star size={12} className="mr-1 inline fill-amber-400 text-amber-400" aria-label="Important" />}
                      {item.title}
                    </p>
                    <p className="text-xs text-cyan-200/60">{formatWhen(item.at)}</p>
                    {item.command && <p className="truncate text-xs text-cyan-200/60">→ {item.command}</p>}
                    {item.repeat !== 'none' && (
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-cyan-300">
                        <Repeat2 size={12} /> {REPEAT_LABEL[item.repeat]}
                      </p>
                    )}
                  </div>
                  <button type="button" onClick={() => void remove(item)} aria-label={`Delete ${item.title}`} className="rounded-full p-1.5 text-cyan-200/60 hover:bg-red-500/10 hover:text-red-500">
                    <Trash2 size={15} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </dialog>

      {/* DUE NOW */}
      {current && (
        <dialog
          key={current.deliveryId}
          ref={(element) => {
            if (element && !element.open) element.showModal();
          }}
          onClose={() => dismiss(current)}
          aria-labelledby="due-title"
          className="m-auto w-[min(400px,calc(100vw-2rem))] rounded-lg bg-[#06131a] p-6 text-center text-cyan-50 shadow-2xl backdrop:bg-black/70"
        >
          <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-cyan-400/15 text-cyan-300">
            <AlarmClock size={28} />
          </span>
          <p className="text-xs font-semibold uppercase tracking-wide text-cyan-200/60">
            {current.missed ? 'Miss ho gaya tha' : KIND[current.item.kind].label}
          </p>
          <h2 id="due-title" className="my-1 break-words text-xl font-bold text-cyan-50">
            {current.item.title}
          </h2>
          <p className="mb-5 text-sm text-cyan-200/60">{formatWhen(current.item.at)}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void snooze(current)} className="flex-1 rounded-xl bg-cyan-400/10 py-2.5 text-sm font-semibold text-cyan-100">
              5 min baad
            </button>
            <button type="button" autoFocus onClick={() => dismiss(current)} className="flex-1 rounded-xl bg-[#0e7490] py-2.5 text-sm font-semibold text-white">
              Theek hai
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
