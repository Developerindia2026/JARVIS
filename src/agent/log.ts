/**
 * Messages go to a file. A click into a Windows console window pauses every program
 * that writes to it, so the agent would stop answering until the user presses a key.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { format } from 'node:util';

export const LOG_FILE = path.join(os.homedir(), '.jarvis', 'agent', 'agent.log');

fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
fs.writeFileSync(LOG_FILE, '');

const write = (...values: unknown[]) => {
  try {
    fs.appendFileSync(LOG_FILE, `${new Date().toLocaleTimeString()} ${format(...values)}\n`);
  } catch {
    // Without a log the agent still works
  }
};
console.log = console.info = console.warn = console.error = write;

/** Shown in the window. Only for the start and for fatal errors. */
export function show(text: string): void {
  process.stdout.write(`${text}\n`);
  write(text);
}
