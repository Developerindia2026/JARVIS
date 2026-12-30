/** Keeps a file that was downloaded once working: it fetches the current agent from its own site at every start. */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { AGENT_MARK } from '@/lib/device/setup';
import { show } from './log';

const TIMEOUT_MS = 6_000;

/** The agent code of the site, or null (offline, or a protected preview that answers with a login page). */
async function download(site: string): Promise<string | null> {
  try {
    const response = await fetch(`${site}/jarvis-agent.cjs`, {
      cache: 'no-store',
      // Only the site itself may supply code
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const code = response.ok ? await response.text() : '';
    return code.startsWith(`${AGENT_MARK}\n`) ? code : null;
  } catch {
    return null;
  }
}

/** True when a newer agent was started and does the work instead of this one. */
export async function runLatest(site: string): Promise<boolean> {
  // The new agent does not look again, so two versions can never start each other forever
  if (process.env.JARVIS_AGENT_UPDATED) return false;
  const file = process.argv[1];
  const code = await download(site);
  if (!code) return false;
  try {
    if (code === (await fs.readFile(file, 'utf8'))) return false;
    // A half-written file must never be started
    await fs.writeFile(`${file}.new`, code);
    await fs.rename(`${file}.new`, file);
  } catch (error) {
    console.error('[agent] The update could not be saved:', error);
    return false;
  }
  show('Jarvis PC Agent was updated.');
  const child = spawn(process.execPath, [file, site], {
    stdio: 'inherit',
    env: { ...process.env, JARVIS_AGENT_UPDATED: '1' },
  });
  child.once('error', (error) => {
    show(String(error));
    process.exit(1);
  });
  child.once('exit', (code) => process.exit(code ?? 1));
  return true;
}
