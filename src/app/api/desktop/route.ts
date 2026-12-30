import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';

const FILE = 'Jarvis-Setup.exe';
/** The setup file is too large for the site itself (about 100 MB), so it is a release on GitHub. */
const RELEASE = `https://github.com/Developerindia2026/JARVIS/releases/latest/download/${FILE}`;

/** GET /api/desktop: downloads the Windows app. On the developer's computer: the one built there. */
export async function GET() {
  if (!process.env.VERCEL) {
    const file = path.join(/*turbopackIgnore: true*/ process.cwd(), 'desktop-agent', 'dist', FILE);
    const info = await fs.stat(file).catch(() => null);
    if (info) {
      return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(info.size),
          'Content-Disposition': `attachment; filename="${FILE}"`,
          'Cache-Control': 'no-store',
        },
      });
    }
  }

  const url = process.env.JARVIS_DESKTOP_URL?.trim() || RELEASE;
  const answer = await fetch(url, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(8_000) }).catch(() => null);
  if (!answer?.ok) return Response.json({ message: 'The desktop app is not available yet' }, { status: 404 });
  return Response.redirect(url, 302);
}

/** HEAD /api/desktop: is there a file to download? */
export async function HEAD() {
  const answer = await GET();
  await answer.body?.cancel();
  return new Response(null, { status: answer.status === 404 ? 404 : 200 });
}
