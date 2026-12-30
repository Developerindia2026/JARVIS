import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';
import { EXPENSE_CATEGORIES } from '@/lib/daily/periods';

const expenseSchema = new Schema(
  {
    userId: { type: String, required: true },
    /** Rupees */
    amount: { type: Number, required: true, min: 0.01 },
    category: { type: String, enum: EXPENSE_CATEGORIES, default: 'other' },
    note: { type: String, trim: true, maxlength: 200 },
    spentAt: { type: Date, required: true },
  },
  { timestamps: true }
);

expenseSchema.index({ userId: 1, spentAt: -1 });

export type ExpenseDoc = InferSchemaType<typeof expenseSchema>;

const Expense: Model<ExpenseDoc> =
  (mongoose.models.Expense as Model<ExpenseDoc>) || mongoose.model<ExpenseDoc>('Expense', expenseSchema);

export default Expense;
