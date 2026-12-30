/** The Windows app opened this page because it heard a double clap ("#desktop-wake"). */
const KEY = 'jarvis-woken';
const VALID_MS = 30_000;

export function markWoken(): void {
  try {
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {}
}

/** True once. An old mark does not count: the microphone must not start by surprise. */
export function takeWoken(): boolean {
  try {
    const at = Number(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    return Date.now() - at < VALID_MS;
  } catch {
    return false;
  }
}
