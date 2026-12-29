import ConnectDB from '@/lib/database';
import { isSameOrigin } from '@/lib/jarvis/policy';
import { getSession } from '@/lib/session';
import DeviceResult from '@/models/deviceResult';

const MAX_CHARS = 1_000_000;

/** POST /api/device/result  Body: { id, outcome }: what the user's browser or PC did (see lib/device). */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return Response.json({ message: 'Forbidden' }, { status: 403 });
  const session = await getSession();
  if (!session) return Response.json({ message: 'Please login first' }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (typeof body?.id !== 'string' || !/^[\w-]{36}$/.test(body.id) || typeof body.outcome?.ok !== 'boolean') {
    return Response.json({ message: 'Invalid result' }, { status: 400 });
  }
  const outcome = JSON.stringify(body.outcome);
  if (outcome.length > MAX_CHARS) return Response.json({ message: 'Result is too large' }, { status: 413 });

  await ConnectDB();
  await DeviceResult.create({ _id: body.id, userId: session.id, outcome });
  return new Response(null, { status: 204 });
}
