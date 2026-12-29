/** Who may talk to the PC agent: only pages of the one site it was started for. */
import type { IncomingHttpHeaders } from 'node:http';
import { AGENT_PORT } from '@/lib/device/protocol';

/** Another port is only for tests, so they do not disturb a running agent. */
export const PORT = Number(process.env.JARVIS_AGENT_PORT) || AGENT_PORT;

export function isAllowed(headers: IncomingHttpHeaders, site: string): boolean {
  // The host check stops other sites that point their own domain at 127.0.0.1
  return headers.host === `127.0.0.1:${PORT}` && headers.origin === site;
}

/** "https://jarvis.example.com/" → "https://jarvis.example.com". Plain http only on this computer. */
export function readSite(input: string | undefined): string | null {
  if (!input || !URL.canParse(input)) return null;
  const { protocol, hostname, origin } = new URL(input);
  const local = hostname === 'localhost' || hostname === '127.0.0.1';
  return protocol === 'https:' || (protocol === 'http:' && local) ? origin : null;
}
