import { DEFAULT_MEALS, type DayMeal, type FoodEntry } from '../core/types';
import { dayTotals, NUTRIENTS, type DayTotals } from './core';

export const DEFAULT_MEAL_NAME: Record<string, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' };

export interface MealSlot {
  key: string;
  name: string;
  order: number;
  record?: DayMeal;
}

/**
 * The meals of a day, in order: the four default meals unless the day hides or renames
 * them, the meals added that day, and any meal key an entry uses that has no record
 * (an import), so no logged food is ever out of sight.
 */
export function dayMeals(meals: DayMeal[], date: string, entries: FoodEntry[] = []): MealSlot[] {
  const recs = new Map(meals.filter((m) => m.date === date && !m.deleted).map((m) => [m.key, m]));
  const out = new Map<string, MealSlot>();
  DEFAULT_MEALS.forEach((key, i) => out.set(key, { key, name: DEFAULT_MEAL_NAME[key], order: i }));
  for (const r of recs.values()) out.set(r.key, { key: r.key, name: r.name, order: r.order, record: r });
  for (const e of entries) {
    const key = e.meal ?? 'snack';
    if (!out.has(key)) out.set(key, { key, name: 'Meal', order: 99 });
  }
  const used = new Set(entries.filter((e) => e.kind !== 'supplement').map((e) => e.meal ?? 'snack'));
  return [...out.values()].filter((m) => !m.record?.hidden || used.has(m.key)).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

/** The record that renames, moves or hides a meal on a day; default meals get one on their first change. */
export function mealRecord(slot: MealSlot, date: string, patch: Partial<DayMeal>): DayMeal {
  return { id: slot.record?.id ?? `meal-${date}-${slot.key}`, date, key: slot.key, name: slot.name, order: slot.order, ...slot.record, ...patch };
}

/** Food entries of a meal; supplements are listed on their own. */
export const mealEntries = (entries: FoodEntry[], key: string) => entries.filter((e) => e.kind !== 'supplement' && (e.meal ?? 'snack') === key);

/** The meal the clock suggests among a day's meals: the default meal for the hour when it is shown, else the last one. */
export function mealForHour(slots: MealSlot[], hour: number): string {
  const want = hour < 11 ? 'breakfast' : hour < 15 ? 'lunch' : hour < 21 ? 'dinner' : 'snack';
  return slots.find((s) => s.key === want)?.key ?? slots.at(-1)?.key ?? 'snack';
}

// --- Nutrients ---

/** Nutrients without an app key (kept from imports as "x:Name (unit)"), summed over entries. */
export function extraTotals(entries: FoodEntry[]): [string, number][] {
  const sum = new Map<string, number>();
  for (const e of entries) for (const [k, v] of Object.entries(e.nutrients ?? {})) if (k.startsWith('x:') && v != null) sum.set(k, (sum.get(k) ?? 0) + v);
  return [...sum].map(([k, v]) => [k.slice(2), Math.round(v * 100) / 100] as [string, number]).sort((a, b) => a[0].localeCompare(b[0]));
}

/** Every nutrient with a value or a gap in these entries, in table order. */
export function breakdown(entries: FoodEntry[]): { totals: DayTotals; rows: { key: string; label: string; unit: string; value: number; missing: number }[] } {
  const totals = dayTotals(entries);
  const rows = NUTRIENTS.filter(([k]) => totals.values[k] > 0 || totals.missing[k] < totals.entries)
    .map(([key, label, unit]) => ({ key, label, unit, value: totals.values[key], missing: totals.missing[key] }));
  return { totals, rows };
}

/**
 * Share of energy from protein, carbohydrate, fat and alcohol, from grams (4, 4, 9 and 7
 * kcal per g), in whole percent. Uses the macro energy, not the label energy, so the
 * shares add up to 100 even when labels round.
 */
export function energySplit(v: { protein: number; carbs: number; fat: number; alcohol?: number | null }) {
  const kcal = { protein: v.protein * 4, carbs: v.carbs * 4, fat: v.fat * 9, alcohol: (v.alcohol ?? 0) * 7 };
  const total = kcal.protein + kcal.carbs + kcal.fat + kcal.alcohol;
  if (total <= 0) return null;
  const pct = (x: number) => Math.round((x / total) * 100);
  return { protein: pct(kcal.protein), carbs: pct(kcal.carbs), fat: pct(kcal.fat), alcohol: pct(kcal.alcohol) };
}

/** What is left of a target, or how far over it: "42 g left", "12 g over". */
export function remaining(eaten: number, target: number): { left: number; over: boolean } {
  const d = Math.round(target - eaten);
  return { left: Math.abs(d), over: d < 0 };
}

