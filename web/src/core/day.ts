import { addDays, weekStart } from './dates';
import { cardioMinutes, type Activity } from './cardio';
import type { FoodEntry } from './types';

export interface DayMark {
  training: boolean;
  cardio: boolean;
  other: boolean;
  food: boolean;
}

/** What each day holds, for the calendar: logged or recorded training, cardio, other sessions, food. */
export function dayMarks(acts: Activity[], food: FoodEntry[]): Map<string, DayMark> {
  const out = new Map<string, DayMark>();
  const get = (d: string) => out.get(d) ?? (out.set(d, { training: false, cardio: false, other: false, food: false }), out.get(d)!);
  for (const a of acts) {
    const m = get(a.date);
    if (a.kind === 'session' || (a.kind === 'watch' && a.category === 'strength')) m.training = true;
    else if (cardioMinutes(a) > 0) m.cardio = true;
    else m.other = true;
  }
  for (const f of food) if (!f.deleted) get(f.date).food = true;
  return out;
}

/** The first day of the month before or after a date's month. */
export function shiftMonth(date: string, dir: -1 | 1): string {
  const [y, m] = date.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + dir, 1));
  return d.toISOString().slice(0, 10);
}

/** The six Monday-first weeks shown for the month of a date: 42 days. */
export function monthGrid(date: string): string[] {
  const first = weekStart(date.slice(0, 8) + '01');
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}
