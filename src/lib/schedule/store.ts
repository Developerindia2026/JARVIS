/** Saves, lists and deletes schedules. */
import { isValidObjectId, type Types } from 'mongoose';
import { z } from 'zod';
import ConnectDB from '@/lib/database';
import Schedule, { type ScheduleDoc } from '@/models/schedule';
import { notifyChanged } from './notifier';
import { KINDS, REPEATS, nextOccurrence, type ScheduleItem } from './time';

const WEEK_MS = 7 * 24 * 60 * 60_000;
const MAX_PER_USER = 200;

export const scheduleInput = z
  .object({
    title: z.string().trim().min(1, 'Title likhiye').max(200),
    at: z.coerce.date(),
    kind: z.enum(KINDS).default('reminder'),
    repeat: z.enum(REPEATS).default('none'),
    important: z.boolean().default(false),
    command: z.string().trim().max(500).optional(),
  })
  .refine((value) => value.kind !== 'task' || value.command, 'Jarvis ko kya karna hai, wo likhiye');

export type ScheduleInput = z.infer<typeof scheduleInput>;

/** Shown to the user as it is. */
export class ScheduleError extends Error {}

export function toItem(doc: ScheduleDoc & { _id: Types.ObjectId }): ScheduleItem {
  return {
    id: doc._id.toString(),
    title: doc.title,
    kind: doc.kind,
    important: doc.important,
    repeat: doc.repeat,
    at: doc.at.toISOString(),
    ...(doc.command ? { command: doc.command } : {}),
  };
}

export async function addSchedule(userId: string, input: ScheduleInput): Promise<ScheduleItem> {
  const at = nextOccurrence(input.at, input.repeat, new Date());
  if (!at) throw new ScheduleError('Ye time nikal chuka hai. Aage ka time dijiye.');

  await ConnectDB();
  if ((await Schedule.countDocuments({ userId })) >= MAX_PER_USER) {
    throw new ScheduleError(`Ek baar mein ${MAX_PER_USER} schedules hi ho sakte hain.`);
  }
  const doc = await Schedule.create({
    ...input,
    command: input.kind === 'task' ? input.command : undefined,
    userId,
    startsAt: input.at,
    at,
    expireAt: input.repeat === 'none' ? new Date(at.getTime() + WEEK_MS) : undefined,
  });
  notifyChanged(userId);
  return toItem(doc);
}

export async function listSchedules(userId: string): Promise<ScheduleItem[]> {
  await ConnectDB();
  return (await Schedule.find({ userId }).sort({ at: 1 }).lean()).map(toItem);
}

export async function deleteSchedule(userId: string, id: string): Promise<ScheduleItem | null> {
  if (!isValidObjectId(id)) return null;
  await ConnectDB();
  const doc = await Schedule.findOneAndDelete({ _id: id, userId }).lean();
  if (doc) notifyChanged(userId);
  return doc && toItem(doc);
}
