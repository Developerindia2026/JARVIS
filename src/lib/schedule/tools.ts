/** Lets the AI model manage the calendar from chat and voice. */
import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import { askFirst } from '@/lib/jarvis/confirmations';
import type { TurnContext } from '@/lib/jarvis/tools';
import { addSchedule, deleteSchedule, listSchedules, scheduleInput, ScheduleError } from './store';
import { formatWhen, fromIst, KINDS, REPEATS } from './time';

export const SCHEDULE_RULES = `CALENDAR AND ALARMS:
- You have a calendar. When the user mentions something to remember for a date or time (alarm, meeting, birthday, bill, "yaad dilana"), save it with add_schedule right away. Work out dates such as "kal" or "next Monday" from the current date below.
- If only the time is missing for an alarm or meeting, ask for it. Birthdays and other whole-day dates need no time.
- Birthdays and anniversaries: kind "event", repeat "yearly", important true. Something you must DO at that time ("subah 9 baje youtube kholna"): kind "task" with command.
- After saving, repeat the title, day and time from the tool result in one short sentence.
- Before deleting, use list_schedules to find the id.`;

export function createScheduleTools(turn: TurnContext): ToolSet {
  const explain = (error: unknown) => {
    if (error instanceof ScheduleError) return { error: error.message };
    console.error('[schedule] Tool failed:', error);
    return { error: 'The calendar database could not be reached.' };
  };

  return {
    add_schedule: tool({
      description: 'Save an alarm, reminder, calendar date or timed task. Jarvis speaks it aloud when it is due.',
      inputSchema: z.object({
        title: z.string().describe('Short, in the words of the user'),
        inMinutes: z.number().positive().max(60 * 24 * 31).optional().describe('For "10 minute baad"; then leave date and time out'),
        date: z.string().optional().describe('YYYY-MM-DD, India time'),
        time: z.string().optional().describe('HH:mm, 24-hour, India time. Leave out for whole-day dates'),
        kind: z.enum(KINDS).default('reminder'),
        repeat: z.enum(REPEATS).default('none'),
        important: z.boolean().default(false),
        command: z.string().optional().describe('Only for kind "task": the command Jarvis runs then'),
      }),
      execute: async ({ inMinutes, date, time, ...rest }) => {
        const at = inMinutes ? new Date(Date.now() + inMinutes * 60_000) : date ? fromIst(date, time ?? '09:00') : null;
        if (!at) return { error: 'Give inMinutes, or a valid date (YYYY-MM-DD) and time (HH:mm).' };
        const parsed = scheduleInput.safeParse({ ...rest, at });
        if (!parsed.success) return { error: parsed.error.issues[0].message };

        const save = async () => {
          const item = await addSchedule(turn.userId, parsed.data);
          return `Saved: "${item.title}", ${formatWhen(item.at)}, repeat: ${item.repeat}`;
        };
        // A web page or file must not be able to plant something that runs later
        if (turn.sawUntrustedContent) {
          if (turn.confirmation) return 'Not done: another action is already waiting for the user.';
          const summary = `Schedule save karna hai: ${rest.title}, ${formatWhen(at)}${rest.command ? `, kaam: ${rest.command}` : ''}`;
          askFirst(turn.userId, { summary, run: save });
          turn.confirmation = summary;
          return 'Not done yet: waiting for the user to confirm.';
        }
        return save().catch(explain);
      },
    }),

    list_schedules: tool({
      description: 'All saved alarms, reminders, dates and tasks, soonest first.',
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const items = await listSchedules(turn.userId);
          return items.slice(0, 50).map((item) => ({ ...item, at: formatWhen(item.at) }));
        } catch (error) {
          return explain(error);
        }
      },
    }),

    delete_schedule: tool({
      description: 'Delete one schedule by its id.',
      inputSchema: z.object({ id: z.string() }),
      execute: async ({ id }) => {
        try {
          const item = await deleteSchedule(turn.userId, id);
          return item ? `Deleted: "${item.title}"` : { error: 'No schedule has this id.' };
        } catch (error) {
          return explain(error);
        }
      },
    }),
  };
}
