import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

/** One line of a list of the user: notes, to-dos, shopping. */
const listItemSchema = new Schema(
  {
    userId: { type: String, required: true },
    list: { type: String, required: true, trim: true, lowercase: true, maxlength: 60 },
    text: { type: String, required: true, trim: true, maxlength: 1_000 },
    done: { type: Boolean, default: false },
  },
  { timestamps: true }
);

listItemSchema.index({ userId: 1, list: 1, createdAt: 1 });

export type ListItemDoc = InferSchemaType<typeof listItemSchema>;

const ListItem: Model<ListItemDoc> =
  (mongoose.models.ListItem as Model<ListItemDoc>) || mongoose.model<ListItemDoc>('ListItem', listItemSchema);

export default ListItem;
