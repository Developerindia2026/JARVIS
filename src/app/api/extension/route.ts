import { isComputerAccessAllowed, isSameOrigin } from '@/lib/jarvis/policy';
import type { ExtensionAnswer } from '@/lib/mcp/extension';
import { hasBrowserToken, isExtensionInstalled, saveBrowserToken } from '@/lib/mcp/playWright';
import { getSession } from '@/lib/session';

/**
 * Every Vercel deployment also has an address of its own. A PC agent downloaded there would
 * not work on the real site, so the page points to the production address instead.
 */
function productionSite(request: Request): string | undefined {
  const { VERCEL_URL, VERCEL_BRANCH_URL, VERCEL_PROJECT_PRODUCTION_URL } = process.env;
  const host = request.headers.get('host');
  const temporary = host !== null && (host === VERCEL_URL || host === VERCEL_BRANCH_URL);
  return temporary && VERCEL_PROJECT_PRODUCTION_URL && VERCEL_PROJECT_PRODUCTION_URL !== host
    ? `https://${VERCEL_PROJECT_PRODUCTION_URL}`
    : undefined;
}

/** GET /api/extension: does the user's Chrome have the Playwright Extension? */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ message: 'Please login first' }, { status: 401 });

  // Only on the user's own computer can the server look into Chrome's folder
  const answer: ExtensionAnswer = !isComputerAccessAllowed(request, session.email)
    ? { state: 'unknown', browserToken: false, productionSite: productionSite(request) }
    : { state: (await isExtensionInstalled()) ? 'installed' : 'missing', browserToken: await hasBrowserToken() };
  return Response.json(answer, { headers: { 'Cache-Control': 'no-store' } });
}

/** POST /api/extension  Body: { token }: keeps the token of the extension. Only on the user's own computer. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return Response.json({ message: 'Forbidden' }, { status: 403 });
  const session = await getSession();
  if (!session) return Response.json({ message: 'Please login first' }, { status: 401 });
  if (!isComputerAccessAllowed(request, session.email)) return Response.json({ message: 'Forbidden' }, { status: 403 });

  const body = await request.json().catch(() => null);
  try {
    await saveBrowserToken(typeof body?.token === 'string' ? body.token : '');
    return new Response(null, { status: 204 });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : 'Invalid token' }, { status: 400 });
  }
}
