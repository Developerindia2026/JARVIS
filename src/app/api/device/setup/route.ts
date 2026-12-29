import { agentLauncher } from '@/lib/device/setup';
import { getSession } from '@/lib/session';

/** GET /api/device/setup: starts the Jarvis PC Agent, and lets only this site use it. */
export async function GET(request: Request) {
  if (!(await getSession())) return Response.json({ message: 'Please login first' }, { status: 401 });

  const protocol = request.headers.get('x-forwarded-proto')?.split(',')[0].trim() || new URL(request.url).protocol.replace(':', '');
  const script = agentLauncher(`${protocol}://${request.headers.get('host') ?? ''}`);
  if (!script) return Response.json({ message: 'Unsupported address' }, { status: 400 });
  return new Response(script, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="jarvis-pc-agent.cmd"',
      'Cache-Control': 'no-store',
    },
  });
}
