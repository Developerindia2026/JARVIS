import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

/** Outcome of a device call. In the database, because another server instance may be waiting for it. */
const deviceResultSchema = new Schema({
  _id: { type: String, required: true },
  userId: { type: String, required: true },
  /** JSON of DeviceOutcome */
  outcome: { type: String, required: true },
  createdAt: { type: Date, default: Date.now, expires: 300 },
});

export type DeviceResultDoc = InferSchemaType<typeof deviceResultSchema>;

const DeviceResult: Model<DeviceResultDoc> =
  (mongoose.models.DeviceResult as Model<DeviceResultDoc>) ||
  mongoose.model<DeviceResultDoc>('DeviceResult', deviceResultSchema);

export default DeviceResult;
