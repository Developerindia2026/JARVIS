/** Jarvis starts talking by itself when voice mode is on and the user stays quiet. */
import { camera } from './vision/camera';
import type { HistoryItem } from './jarvisClient';

/** Each unanswered check-in makes the next one later; after the last one Jarvis waits for the user. */
export const QUIET_MS = [45_000, 3 * 60_000, 8 * 60_000];

const OFF_KEY = 'jarvis-checkin-off';

export function isCheckinOn(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) !== '1';
  } catch {
    // The choice cannot be read, so send no picture
    return false;
  }
}

export function setCheckinOn(on: boolean): void {
  try {
    if (on) localStorage.removeItem(OFF_KEY);
    else localStorage.setItem(OFF_KEY, '1');
  } catch {}
}

const LINES = [
  [
    'Hello Sir, kaisa chal raha hai?',
    'Boss, aap ruk kyun gaye? Koi chinta ki baat hai?',
    'Main yahin hoon, Sir. Kuch madad chahiye?',
    'Kya soch rahe hain, Boss?',
  ],
  ['Sir, sab theek hai na?', 'Boss, thoda break le lijiye, paani pi lijiye.', 'Koi kaam ho to bata dijiye, Sir.'],
  ['Theek hai Sir, main chup rehta hoon. Zaroorat ho to bas bol dijiye.'],
];

const pick = (lines: string[]) => lines[Math.floor(Math.random() * lines.length)];

/** What Jarvis says, or null to stay quiet (nobody is there, or the user is busy). */
export async function checkIn(count: number, history: HistoryItem[], signal: AbortSignal): Promise<string | null> {
  if (!isCheckinOn()) return null;
  const line = pick(LINES[Math.min(count, LINES.length - 1)]);
  // Without a camera there is nothing to judge, so no AI model is needed
  if (camera.state() !== 'on') return line;
  const image = await camera.takePicture();
  if (!image || signal.aborted) return line;
  try {
    const response = await fetch('/api/checkin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image, count, history: history.slice(-4) }),
      signal,
    });
    if (!response.ok) return line;
    return ((await response.json()) as { text: string | null }).text;
  } catch {
    return line;
  }
}
