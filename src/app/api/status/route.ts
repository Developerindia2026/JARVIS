import { isComputerAccessAllowed } from '@/lib/jarvis/policy';
import { systemStatus } from '@/lib/jarvis/status';
import { getSession } from '@/lib/session';

/** GET /api/status: real load of this computer for the side panel */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ message: 'Please login first' }, { status: 401 });
  if (!isComputerAccessAllowed(request, session.email)) return Response.json({ available: false });
  return Response.json(await systemStatus());
}
