import { isSameOrigin } from '@/lib/jarvis/policy';
import { confirmDelivery } from '@/lib/schedule/notifier';
import { getSession } from '@/lib/session';

/** The tab is speaking the announcement, so the server does not have to. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return Response.json({ message: 'Forbidden' }, { status: 403 });
  const session = await getSession();
  if (!session) return Response.json({ message: 'Please login first' }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (typeof body?.deliveryId === 'string') confirmDelivery(session.id, body.deliveryId);
  return new Response(null, { status: 204 });
}
