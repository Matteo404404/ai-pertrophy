import { describe, expect, it } from 'vitest';
import type { DayMeal, FoodEntry, WaterEntry } from '../core/types';
import { breakdown, dayMeals, energySplit, extraTotals, mealEntries, mealForHour, mealRecord, remaining } from './meals';
import { waterStats } from './water';

const e = (id: string, meal: string, extra: Partial<FoodEntry> = {}): FoodEntry =>
  ({ id, date: '2026-01-05', name: id, grams: 100, kcal: 100, protein: 10, carbs: 10, fat: 2, meal, ...extra });

describe('meals of a day', () => {
  it('starts with the four defaults and overlays renames, hides and additions', () => {
    expect(dayMeals([], '2026-01-05').map((m) => m.name)).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snacks']);
    const recs: DayMeal[] = [
      { id: 'a', date: '2026-01-05', key: 'lunch', name: 'Late lunch', order: 1 },
      { id: 'b', date: '2026-01-05', key: 'snack', name: 'Snacks', order: 3, hidden: true },
      { id: 'c', date: '2026-01-05', key: 'pre', name: 'Pre-workout', order: 1.5 },
      { id: 'd', date: '2026-01-06', key: 'other', name: 'Other day', order: 0 },
    ];
    expect(dayMeals(recs, '2026-01-05').map((m) => m.name)).toEqual(['Breakfast', 'Late lunch', 'Pre-workout', 'Dinner']);
  });
  it('never hides a meal that holds food, and shows meal keys without a record', () => {
    const recs: DayMeal[] = [{ id: 'b', date: '2026-01-05', key: 'snack', name: 'Snacks', order: 3, hidden: true }];
    const names = dayMeals(recs, '2026-01-05', [e('x', 'snack'), e('y', 'trk-m9')]).map((m) => m.key);
    expect(names).toEqual(['breakfast', 'lunch', 'dinner', 'snack', 'trk-m9']);
  });
  it('makes a stable record for a default meal on first change', () => {
    const slot = dayMeals([], '2026-01-05')[0];
    expect(mealRecord(slot, '2026-01-05', { name: 'Early' })).toEqual({ id: 'meal-2026-01-05-breakfast', date: '2026-01-05', key: 'breakfast', name: 'Early', order: 0 });
  });
  it('keeps supplements out of meals and picks a meal for the hour', () => {
    expect(mealEntries([e('x', 'snack'), e('s', 'snack', { kind: 'supplement' })], 'snack').map((x) => x.id)).toEqual(['x']);
    const slots = dayMeals([], '2026-01-05');
    expect(mealForHour(slots, 8)).toBe('breakfast');
    expect(mealForHour(slots, 22)).toBe('snack');
    expect(mealForHour(slots.filter((s) => s.key !== 'dinner'), 19)).toBe('snack');
  });
});

describe('nutrients', () => {
  it('splits energy by macro grams', () => {
    expect(energySplit({ protein: 150, carbs: 250, fat: 70 })).toEqual({ protein: 27, carbs: 45, fat: 28, alcohol: 0 });
    expect(energySplit({ protein: 0, carbs: 0, fat: 0 })).toBeNull();
  });
  it('says what is left or over', () => {
    expect(remaining(120, 160)).toEqual({ left: 40, over: false });
    expect(remaining(172.4, 160)).toEqual({ left: 12, over: true });
  });
  it('sums imported nutrients without an app key and lists every nutrient present', () => {
    const list = [e('a', 'lunch', { nutrients: { 'x:Vitamin D (IU)': 4, sodium: 100 } }), e('b', 'lunch', { nutrients: { 'x:Vitamin D (IU)': 2.5 } })];
    expect(extraTotals(list)).toEqual([['Vitamin D (IU)', 6.5]]);
    const b = breakdown(list);
    expect(b.rows.map((r) => r.key)).toContain('sodium');
    expect(b.rows.find((r) => r.key === 'sodium')).toMatchObject({ value: 100, missing: 1 });
    expect(b.rows.map((r) => r.key)).not.toContain('iodine');
  });
});

describe('water', () => {
  const w = (date: string, ml: number): WaterEntry => ({ id: date + ml, date, ml });
  const log = [w('2026-01-01', 2600), w('2026-01-02', 2000), w('2026-01-02', 600), w('2026-01-03', 1000), w('2026-01-05', 2500), w('2026-01-06', 3000), w('2026-01-07', 500)];
  it('averages logged days only and finds the best day', () => {
    const s = waterStats(log, '2026-01-07', 2500);
    expect(s.days7).toBe(6);
    expect(s.avg7).toBe(Math.round((2600 + 2600 + 1000 + 2500 + 3000 + 500) / 6));
    expect(s.best).toEqual({ date: '2026-01-06', ml: 3000 });
  });
  it('counts streaks against the goal, keeping today open', () => {
    const s = waterStats(log, '2026-01-07', 2500);
    expect(s.streak).toBe(2); // 5 and 6 January; today is not reached yet
    expect(s.bestStreak).toBe(2); // 1-2 January and 5-6 January
    expect(waterStats(log, '2026-01-07').streak).toBe(0);
    expect(waterStats([], '2026-01-07', 2000)).toMatchObject({ avg7: null, best: null, streak: 0 });
  });
});
