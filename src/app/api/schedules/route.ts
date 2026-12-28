import { isSameOrigin } from '@/lib/jarvis/policy';
import { addSchedule, listSchedules, scheduleInput, ScheduleError } from '@/lib/schedule/store';
import { getSession } from '@/lib/session';

/** GET /api/schedules: the user's schedules, soonest first */
export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ message: 'Please login first' }, { status: 401 });
  try {
    return Response.json({ items: await listSchedules(session.id) });
  } catch (error) {
    console.error('[schedules] List failed:', error);
    return Response.json({ message: 'Schedules load nahi ho paye' }, { status: 500 });
  }
}

/** POST /api/schedules  Body: { title, at, kind?, repeat?, important?, command? } */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return Response.json({ message: 'Forbidden' }, { status: 403 });
  const session = await getSession();
  if (!session) return Response.json({ message: 'Please login first' }, { status: 401 });

  const parsed = scheduleInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: parsed.error.issues[0].message }, { status: 400 });
  try {
    return Response.json({ item: await addSchedule(session.id, parsed.data) }, { status: 201 });
  } catch (error) {
    if (error instanceof ScheduleError) return Response.json({ message: error.message }, { status: 400 });
    console.error('[schedules] Save failed:', error);
    return Response.json({ message: 'Schedule save nahi ho paya' }, { status: 500 });
  }
}
