import { addDays } from '../core/dates';
import type { WaterEntry } from '../core/types';

export const DEFAULT_CONTAINERS = [{ name: 'Glass', ml: 250 }, { name: 'Bottle', ml: 500 }];

/** Total millilitres on a day, ignoring deleted entries. */
export function waterOn(entries: WaterEntry[], date: string): number {
  return entries.filter((e) => e.date === date && !e.deleted).reduce((a, e) => a + e.ml, 0);
}

/** Millilitres per day, for days with water logged. */
export function waterByDay(entries: WaterEntry[]): Map<string, number> {
  const by = new Map<string, number>();
  for (const e of entries) if (!e.deleted) by.set(e.date, (by.get(e.date) ?? 0) + e.ml);
  return by;
}

export interface WaterStats {
  /** means over the days with water logged in the last 7 and 30 days (today included); null without any */
  avg7: number | null;
  days7: number;
  avg30: number | null;
  days30: number;
  best: { date: string; ml: number } | null;
  /** days in a row reaching the goal, ending today (or yesterday while today is not reached yet) */
  streak: number;
  bestStreak: number;
}

/**
 * Averages count only days with water logged: a day without entries is unknown, not 0 ml.
 * Streaks need a goal and count days at or above it.
 */
export function waterStats(entries: WaterEntry[], today: string, goal?: number | null): WaterStats {
  const by = waterByDay(entries);
  const mean = (days: number) => {
    const vals = [...by].filter(([d]) => d <= today && d > addDays(today, -days)).map(([, v]) => v);
    return { avg: vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null, n: vals.length };
  };
  const w7 = mean(7), w30 = mean(30);
  let best: WaterStats['best'] = null;
  for (const [date, ml] of by) if (date <= today && (!best || ml > best.ml)) best = { date, ml };
  let streak = 0, bestStreak = 0;
  if (goal && goal > 0) {
    const hit = (d: string) => (by.get(d) ?? 0) >= goal;
    let d = hit(today) ? today : addDays(today, -1);
    while (hit(d)) { streak++; d = addDays(d, -1); }
    const days = [...by.keys()].filter((x) => x <= today).sort();
    let run = 0, prev = '';
    for (const x of days) {
      if (!hit(x)) { run = 0; prev = x; continue; }
      run = prev && addDays(prev, 1) === x && hit(prev) ? run + 1 : 1;
      bestStreak = Math.max(bestStreak, run);
      prev = x;
    }
  }
  return { avg7: w7.avg, days7: w7.n, avg30: w30.avg, days30: w30.n, best, streak, bestStreak };
}
