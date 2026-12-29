import { isComputerAccessAllowed } from '@/lib/jarvis/policy';
import type { ExtensionState } from '@/lib/mcp/extension';
import { isExtensionInstalled } from '@/lib/mcp/playWright';
import { getSession } from '@/lib/session';

/** GET /api/extension: does the user's Chrome have the Playwright Extension? */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ message: 'Please login first' }, { status: 401 });

  // Only on the user's own computer can the server look into Chrome's folder
  const state: ExtensionState = !isComputerAccessAllowed(request, session.email)
    ? 'unknown'
    : (await isExtensionInstalled())
      ? 'installed'
      : 'missing';
  return Response.json({ state }, { headers: { 'Cache-Control': 'no-store' } });
}
