import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isComputerAccessAllowed } from '@/lib/jarvis/policy';
import { getSession } from '@/lib/session';

type Usage = { idle: number; total: number };
const store = globalThis as typeof globalThis & { _jarvisCpu?: Usage };

function cpuTimes(): Usage {
  return os.cpus().reduce(
    (sum, { times }) => ({
      idle: sum.idle + times.idle,
      total: sum.total + times.user + times.nice + times.sys + times.irq + times.idle,
    }),
    { idle: 0, total: 0 }
  );
}

/** GET /api/status: real load of this computer for the side panel */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ message: 'Please login first' }, { status: 401 });
  if (!isComputerAccessAllowed(request, session.email)) return Response.json({ available: false });

  const now = cpuTimes();
  const before = store._jarvisCpu ?? { idle: 0, total: 0 };
  store._jarvisCpu = now;
  const elapsed = now.total - before.total;

  const roots = [...new Set([os.homedir(), process.cwd()].map((folder) => path.parse(folder).root))];
  const drives = await Promise.all(
    roots.map(async (root) => {
      const { bavail, blocks, bsize } = await fs.statfs(root);
      return { name: root.slice(0, 2), used: Math.round((1 - bavail / blocks) * 100), freeMb: Math.round((bavail * bsize) / 1024 ** 2) };
    })
  ).catch(() => []);

  return Response.json({
    available: true,
    cpu: elapsed > 0 ? Math.round((1 - (now.idle - before.idle) / elapsed) * 100) : 0,
    memory: Math.round((1 - os.freemem() / os.totalmem()) * 100),
    drives,
  });
}
