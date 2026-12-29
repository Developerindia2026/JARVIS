/**
 * Runs inside the server from its start (see instrumentation.ts).
 * Finds due schedules, removes or moves them in the database, and tells the user:
 * through the open Jarvis tab, or with the Windows voice when no tab answers.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ConnectDB from '@/lib/database';
import { parseInstantCommand } from '@/lib/jarvis/commands';
import { runPowerShell } from '@/lib/jarvis/computer';
import { runInstantCommand } from '@/lib/jarvis/instant';
import { speakToWav } from '@/lib/voice/engine';
import Schedule from '@/models/schedule';
import { deliver, shared } from './notifier';
import { toItem } from './store';
import { announcement, nextOccurrence, type ScheduleItem } from './time';

// On Vercel another instance may save a schedule without waking this clock
const MAX_SLEEP_MS = process.env.VERCEL ? 10_000 : 60_000;
const MISSED_AFTER_MS = 2 * 60_000;

/**
 * People who used Jarvis on this computer. The database may also hold other
 * accounts; their schedules must not be spoken (or removed) here.
 */
const USERS_FILE = path.join(process.env.JARVIS_DATA_DIR || path.join(os.homedir(), '.jarvis'), 'schedule-users.json');

async function readLocalUsers(): Promise<string[]> {
  try {
    const users: unknown = JSON.parse(await fs.readFile(USERS_FILE, 'utf8'));
    return Array.isArray(users) ? users.filter((user) => typeof user === 'string') : [];
  } catch {
    return [];
  }
}

export async function rememberLocalUser(userId: string): Promise<void> {
  const users = await readLocalUsers();
  if (users.includes(userId)) return;
  await fs.mkdir(path.dirname(USERS_FILE), { recursive: true });
  await fs.writeFile(USERS_FILE, JSON.stringify([...users, userId]));
}

/** Plays Jarvis's own voice through Windows. */
async function speakAloud(text: string): Promise<void> {
  const file = path.join(os.tmpdir(), `jarvis-${randomUUID()}.wav`);
  try {
    await fs.writeFile(file, await speakToWav(text));
    const result = await runPowerShell('(New-Object System.Media.SoundPlayer $env:JARVIS_FILE).PlaySync()', {
      vars: { JARVIS_FILE: file },
      timeoutMs: 60_000,
    });
    if (result.exitCode !== 0) throw new Error(result.output);
  } catch (error) {
    console.error('[schedule] Jarvis voice failed, using the Windows voice:', error);
    await speakWithWindows(text);
  } finally {
    await fs.rm(file, { force: true }).catch(() => {});
  }
}

async function speakWithWindows(text: string): Promise<void> {
  const result = await runPowerShell(
    `Add-Type -AssemblyName System.Speech
$s=New-Object System.Speech.Synthesis.SpeechSynthesizer
$v=$s.GetInstalledVoices()|?{$_.Enabled -and $_.VoiceInfo.Culture.Name -like '*-IN'}|Select-Object -First 1
if($v){$s.SelectVoice($v.VoiceInfo.Name)}
$s.Speak($env:JARVIS_TEXT)`,
    { vars: { JARVIS_TEXT: text }, timeoutMs: 60_000 }
  );
  if (result.exitCode !== 0) console.error('[schedule] Windows voice failed:', result.output);
}

/** No tab is open: speak here, and run the task if it does not need the AI model. */
async function handleWithoutTab(item: ScheduleItem, text: string): Promise<void> {
  if (process.platform !== 'win32') return;
  let spoken = text;
  if (item.command) {
    const command = parseInstantCommand(item.command);
    const reply = command && (await runInstantCommand(command, process.env.JARVIS_COMPUTER_ACCESS !== 'off').catch(() => null));
    spoken += ` ${reply ?? 'Ye kaam karne ke liye Jarvis ka page khula hona chahiye.'}`;
  }
  await speakAloud(spoken);
}

/** Handles everything that is due; returns the time until the next look. */
async function check(): Promise<number> {
  const localUsers = await readLocalUsers();
  const online = [...shared.tabs.keys()];
  const users = [...new Set([...localUsers, ...online])];
  if (!users.length) return MAX_SLEEP_MS;

  await ConnectDB();
  const now = new Date();
  const missedBefore = new Date(now.getTime() - MISSED_AFTER_MS);
  const due = await Schedule.find({
    $or: [
      { userId: { $in: users }, at: { $lte: now, $gt: missedBefore } },
      // Missed while the server was off: keep until the user opens Jarvis
      { userId: { $in: online }, at: { $lte: missedBefore } },
    ],
  })
    .sort({ at: 1 })
    .limit(20)
    .lean();

  for (const doc of due) {
    // `at` in the filter: only one server or check can claim it
    const claim = { _id: doc._id, at: doc.at };
    const next = nextOccurrence(doc.startsAt, doc.repeat, now);
    const claimed = next ? await Schedule.findOneAndUpdate(claim, { at: next }) : await Schedule.findOneAndDelete(claim);
    if (!claimed) continue;

    shared.tabs.get(doc.userId)?.forEach((tab) => tab({ type: 'changed' }));
    const item = toItem(doc);
    const missed = doc.at <= missedBefore;
    const text = announcement(item, missed);
    void deliver(doc.userId, { type: 'due', deliveryId: randomUUID(), item, text, missed })
      .then((confirmed) => {
        if (!confirmed && !missed && localUsers.includes(doc.userId)) return handleWithoutTab(item, text);
      })
      .catch((error) => console.error('[schedule] Could not announce:', error));
  }

  const upcoming = await Schedule.findOne({ userId: { $in: users }, at: { $gt: now } }).sort({ at: 1 }).select('at').lean();
  const wait = upcoming ? upcoming.at.getTime() - Date.now() : MAX_SLEEP_MS;
  return Math.min(Math.max(wait, 0) + 50, MAX_SLEEP_MS);
}

export function startClock(): void {
  if (shared.wake) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let again = false;

  const run = async () => {
    clearTimeout(timer);
    if (running) {
      again = true;
      return;
    }
    running = true;
    let wait = MAX_SLEEP_MS;
    try {
      wait = await check();
    } catch (error) {
      console.error('[schedule] Check failed, trying again in a minute:', error);
    }
    running = false;
    timer = setTimeout(run, again ? 0 : wait);
    again = false;
  };
  shared.wake = () => void run();
  void run();
}
