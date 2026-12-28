import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';
import { KINDS, REPEATS } from '@/lib/schedule/time';

const scheduleSchema = new Schema(
  {
    userId: { type: String, required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    kind: { type: String, enum: KINDS, default: 'reminder' },
    important: { type: Boolean, default: false },
    repeat: { type: String, enum: REPEATS, default: 'none' },
    /** First date; repetitions are counted from here */
    startsAt: { type: Date, required: true },
    /** Next time it is due */
    at: { type: Date, required: true },
    command: { type: String, trim: true, maxlength: 500 },
    /** Safety net: MongoDB deletes one-time entries a week after they were due */
    expireAt: { type: Date },
  },
  { timestamps: true }
);

scheduleSchema.index({ userId: 1, at: 1 });
scheduleSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

export type ScheduleDoc = InferSchemaType<typeof scheduleSchema>;

const Schedule: Model<ScheduleDoc> =
  (mongoose.models.Schedule as Model<ScheduleDoc>) || mongoose.model<ScheduleDoc>('Schedule', scheduleSchema);

export default Schedule;
