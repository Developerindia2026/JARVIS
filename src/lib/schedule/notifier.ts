/**
 * Connects the server's clock with the open Jarvis tabs.
 * State is on globalThis, because Next.js loads the clock (instrumentation.ts)
 * and the API routes as separate bundles.
 */
import type { ScheduleItem } from './time';

export type DueEvent = {
  type: 'due';
  /** The tab confirms this id, otherwise the server speaks itself */
  deliveryId: string;
  item: ScheduleItem;
  text: string;
  missed: boolean;
};
export type ScheduleEvent = DueEvent | { type: 'changed' };

type Tab = (event: ScheduleEvent) => void;

type Shared = {
  tabs: Map<string, Set<Tab>>;
  waiting: Map<string, { userId: string; confirm: () => void }>;
  wake: (() => void) | null;
};

const holder = globalThis as typeof globalThis & { _jarvisSchedules?: Shared };
export const shared: Shared = (holder._jarvisSchedules ??= {
  tabs: new Map(),
  waiting: new Map(),
  wake: null,
});

/** Registers an open tab; returns the function that removes it. */
export function addTab(userId: string, tab: Tab): () => void {
  const tabs = shared.tabs.get(userId) ?? new Set();
  tabs.add(tab);
  shared.tabs.set(userId, tabs);
  shared.wake?.();
  return () => {
    tabs.delete(tab);
    if (!tabs.size && shared.tabs.get(userId) === tabs) shared.tabs.delete(userId);
  };
}

/** Updates all open tabs and lets the clock look for the next due time again. */
export function notifyChanged(userId: string): void {
  shared.tabs.get(userId)?.forEach((tab) => tab({ type: 'changed' }));
  shared.wake?.();
}

const CONFIRM_MS = 5_000;

/** Sends to the newest tab only, so two tabs do not speak at once. False: nobody confirmed. */
export function deliver(userId: string, event: DueEvent): Promise<boolean> {
  const tab = [...(shared.tabs.get(userId) ?? [])].at(-1);
  if (!tab) return Promise.resolve(false);
  return new Promise((resolve) => {
    const finish = (confirmed: boolean) => {
      clearTimeout(timer);
      shared.waiting.delete(event.deliveryId);
      resolve(confirmed);
    };
    const timer = setTimeout(() => finish(false), CONFIRM_MS);
    shared.waiting.set(event.deliveryId, { userId, confirm: () => finish(true) });
    tab(event);
  });
}

export function confirmDelivery(userId: string, deliveryId: string): void {
  const waiting = shared.waiting.get(deliveryId);
  if (waiting?.userId === userId) waiting.confirm();
}
