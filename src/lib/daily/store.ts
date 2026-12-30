/** Lists (notes, to-dos, shopping) and the expense book of the user. */
import { isValidObjectId } from 'mongoose';
import ConnectDB from '@/lib/database';
import Expense, { type ExpenseDoc } from '@/models/expense';
import ListItem from '@/models/listItem';
import { matchItems, periodRange, type Period } from './periods';

const MAX_ITEMS = 500;

/** Shown to the AI model as it is. */
export class DailyError extends Error {}

const listName = (list: string) => list.trim().toLowerCase();

export async function addItems(userId: string, list: string, texts: string[]): Promise<number> {
  await ConnectDB();
  if ((await ListItem.countDocuments({ userId })) + texts.length > MAX_ITEMS) {
    throw new DailyError(`Only ${MAX_ITEMS} items can be saved. Delete old ones first.`);
  }
  return (await ListItem.insertMany(texts.map((text) => ({ userId, list: listName(list), text })))).length;
}

export async function readList(userId: string, list: string) {
  await ConnectDB();
  const items = await ListItem.find({ userId, list: listName(list) }).sort({ createdAt: 1 }).lean();
  return items.map(({ _id, text, done }) => ({ id: _id.toString(), text, done }));
}

export async function listNames(userId: string): Promise<string[]> {
  await ConnectDB();
  return ListItem.distinct('list', { userId });
}

/** Finds the one item the user means. */
async function findItem(userId: string, list: string, said: string) {
  const found = matchItems(await readList(userId, list), said);
  if (!found.length) throw new DailyError(`Nothing in "${list}" matches "${said}".`);
  if (found.length > 1) throw new DailyError(`Several items match: ${found.map((item) => item.text).join('; ')}. Use the full text.`);
  return found[0];
}

export async function finishItem(userId: string, list: string, said: string): Promise<string> {
  const item = await findItem(userId, list, said);
  await ListItem.updateOne({ _id: item.id, userId }, { done: true });
  return item.text;
}

export async function removeItem(userId: string, list: string, said: string): Promise<string> {
  const item = await findItem(userId, list, said);
  await ListItem.deleteOne({ _id: item.id, userId });
  return item.text;
}

export async function clearList(userId: string, list: string): Promise<number> {
  await ConnectDB();
  return (await ListItem.deleteMany({ userId, list: listName(list) })).deletedCount;
}

type NewExpense = { amount: number; category: ExpenseDoc['category']; note?: string; spentAt: Date };

export async function addExpense(userId: string, expense: NewExpense): Promise<void> {
  await ConnectDB();
  await Expense.create({ ...expense, userId });
}

export async function readExpenses(userId: string, period: Period) {
  await ConnectDB();
  const { from, to } = periodRange(period, new Date());
  const items = await Expense.find({ userId, spentAt: { $gte: from, $lt: to } }).sort({ spentAt: -1 }).lean();
  const byCategory = new Map<string, number>();
  for (const { category, amount } of items) byCategory.set(category, (byCategory.get(category) ?? 0) + amount);
  return {
    total: items.reduce((sum, { amount }) => sum + amount, 0),
    categories: [...byCategory].sort((a, b) => b[1] - a[1]),
    items: items.map(({ _id, amount, category, note, spentAt }) => ({ id: _id.toString(), amount, category, note, spentAt })),
  };
}

export async function deleteExpense(userId: string, id: string): Promise<boolean> {
  if (!isValidObjectId(id)) return false;
  await ConnectDB();
  return (await Expense.deleteOne({ _id: id, userId })).deletedCount === 1;
}
