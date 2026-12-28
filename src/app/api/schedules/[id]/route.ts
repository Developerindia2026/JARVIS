import { isSameOrigin } from '@/lib/jarvis/policy';
import { deleteSchedule } from '@/lib/schedule/store';
import { getSession } from '@/lib/session';

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return Response.json({ message: 'Forbidden' }, { status: 403 });
  const session = await getSession();
  if (!session) return Response.json({ message: 'Please login first' }, { status: 401 });
  try {
    const item = await deleteSchedule(session.id, (await params).id);
    return item ? Response.json({ item }) : Response.json({ message: 'Schedule nahi mila' }, { status: 404 });
  } catch (error) {
    console.error('[schedules] Delete failed:', error);
    return Response.json({ message: 'Schedule delete nahi ho paya' }, { status: 500 });
  }
}
