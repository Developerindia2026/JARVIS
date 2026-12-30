/** Who may talk to the PC agent: only pages of the one site it was started for. */
import type { IncomingHttpHeaders } from 'node:http';
import { AGENT_PORT } from '@/lib/device/protocol';

/** Another port is only for tests, so they do not disturb a running agent. */
export const PORT = Number(process.env.JARVIS_AGENT_PORT) || AGENT_PORT;

export function isAllowed(headers: IncomingHttpHeaders, site: string): boolean {
  // The host check stops other sites that point their own domain at 127.0.0.1
  if (headers.host !== `127.0.0.1:${PORT}` || !headers.origin) return false;
  return headers.origin === site || sameLocalSite(headers.origin, site);
}

/** http://localhost:3000 and http://127.0.0.1:3000 are the same development server. */
function sameLocalSite(origin: string, site: string): boolean {
  const local = (url: string) => /^http:\/\/(?:localhost|127\.0\.0\.1)(:\d+)?$/.exec(url);
  const [a, b] = [local(origin), local(site)];
  return a !== null && b !== null && a[1] === b[1];
}

/** "https://jarvis.example.com/" → "https://jarvis.example.com". Plain http only on this computer. */
export function readSite(input: string | undefined): string | null {
  if (!input || !URL.canParse(input)) return null;
  const { protocol, hostname, origin } = new URL(input);
  const local = hostname === 'localhost' || hostname === '127.0.0.1';
  return protocol === 'https:' || (protocol === 'http:' && local) ? origin : null;
}
