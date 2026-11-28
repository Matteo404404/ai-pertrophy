import { addDays } from '../core/dates';
import type { FoodEntry, MealPlan, Meal } from '../core/types';

type Template = MealPlan['entries'][number];

/** Strip identity and sync fields so an entry can be logged again on another day. */
export function asTemplate(e: FoodEntry): Template {
  const { id: _id, date: _date, updatedAt: _u, deleted: _d, ...rest } = e;
  return rest;
}

/** New entries (without ids) for a date, optionally all into one meal. */
export function copyTo(entries: Template[], date: string, meal?: Meal): Omit<FoodEntry, 'id'>[] {
  return entries.map((e) => ({ ...e, date, ...(meal ? { meal } : {}) }));
}

/** Foods logged most often in the last `days` days, most frequent first. */
export function frequentFoods(entries: FoodEntry[], today: string, n = 8, days = 60): string[] {
  const from = addDays(today, -days);
  const count = new Map<string, number>();
  for (const e of entries) if (e.foodId && !e.deleted && e.date >= from && e.date <= today) count.set(e.foodId, (count.get(e.foodId) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([k]) => k);
}
