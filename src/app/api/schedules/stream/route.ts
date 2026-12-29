import { isComputerAccessAllowed } from '@/lib/jarvis/policy';
import { rememberLocalUser, startClock } from '@/lib/schedule/clock';
import { addTab, type ScheduleEvent } from '@/lib/schedule/notifier';
import { getSession } from '@/lib/session';

// Then the page connects again by itself
export const maxDuration = 300;

/** Server-sent events. A push also reaches background tabs, whose timers Chrome slows down. */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ message: 'Please login first' }, { status: 401 });

  if (isComputerAccessAllowed(request, session.email)) {
    await rememberLocalUser(session.id).catch((error) => console.error('[schedules] Could not remember user:', error));
  }

  // Vercel has no server start (instrumentation.ts), but it runs as long as this stream is open
  if (process.env.VERCEL) startClock();

  const encoder = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };
      const removeTab = addTab(session.id, (event: ScheduleEvent) => send(`data: ${JSON.stringify(event)}\n\n`));
      const heartbeat = setInterval(() => send(': ok\n\n'), 25_000);
      stop = () => {
        clearInterval(heartbeat);
        removeTab();
      };
      request.signal.addEventListener('abort', () => stop());
      send(': connected\n\n');
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' },
  });
}
