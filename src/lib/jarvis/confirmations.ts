/** Actions that wait for the user's "haan". Kept in memory, one per user. */
export type PendingAction = {
  /** Exactly what will happen, built from the real arguments (not by the AI model). */
  summary: string;
  run: () => Promise<string>;
};

const EXPIRES_MS = 2 * 60_000;

// On globalThis, so hot reload in development does not lose it
const store = globalThis as typeof globalThis & {
  _jarvisPending?: Map<string, PendingAction & { expires: number }>;
};
const pending = (store._jarvisPending ??= new Map());

export function askFirst(userId: string, action: PendingAction): void {
  pending.set(userId, { ...action, expires: Date.now() + EXPIRES_MS });
}

/** Returns the waiting action and forgets it, so it can only run once. */
export function takePending(userId: string): PendingAction | null {
  const action = pending.get(userId);
  pending.delete(userId);
  return action && action.expires > Date.now() ? action : null;
}
