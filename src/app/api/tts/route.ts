import { isSameOrigin } from '@/lib/jarvis/policy';
import { getSession } from '@/lib/session';
import { loadVoice, speakToWav } from '@/lib/voice/engine';

const MAX_CHARS = 700;

/** POST /api/tts  Body: { text } → WAV. Without text it only loads the voice. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return Response.json({ message: 'Forbidden' }, { status: 403 });
  if (!(await getSession())) return Response.json({ message: 'Please login first' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const text = typeof body?.text === 'string' ? body.text.trim().slice(0, MAX_CHARS) : '';
  try {
    if (!text) {
      await loadVoice();
      return new Response(null, { status: 204 });
    }
    return new Response(new Uint8Array(await speakToWav(text)), {
      headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    // The page then uses the browser's own voice
    console.error('[tts] Voice failed:', error);
    return Response.json({ message: 'Voice is not available' }, { status: 503 });
  }
}
