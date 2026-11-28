import { addDays, daysBetween, weekStart } from './dates';
import type { Exercise, Muscle, Session, SetEntry, WeighIn } from './types';

/**
 * Estimated 1RM, Epley (1985): w * (1 + reps / 30). One rep returns the weight.
 * Prediction equations lose accuracy as reps rise (Reynolds et al. 2006), so sets
 * beyond MAX_E1RM_REPS repetitions to failure return null instead of a number.
 */
export const MAX_E1RM_REPS = 12;

export function epley(weight: number, reps: number): number | null {
  if (!(weight > 0) || !(reps >= 1) || reps > MAX_E1RM_REPS) return null;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

/**
 * Epley on repetitions to failure, reps + RIR (the RIR-based scale of Zourdos et al.
 * 2016 and Helms et al. 2016). A set of 8 at 2 RIR counts as a 10-rep max.
 * With RIR unknown the set is treated as taken to failure, which underestimates.
 */
export function e1rm(weight: number, reps: number, rir: number | null | undefined): number | null {
  return epley(weight, reps + Math.max(0, rir ?? 0));
}

/** Sets that count as training: completed, with reps and a non-negative load. */
export function workingSets(sets: SetEntry[]): SetEntry[] {
  return sets.filter((s) => s.done && s.reps > 0 && s.weight >= 0);
}

export interface RepRecord {
  reps: number;
  weight: number;
  date: string;
  setId: string;
}

/**
 * Rep-max table for one exercise: for each rep count r from 1 to maxReps, the
 * heaviest weight lifted for at least r reps. Only rep counts actually performed
 * or implied by a heavier set appear. Ties keep the earliest date.
 */
export function repRecords(sets: SetEntry[], sessions: Map<string, Session>, maxReps = 15): RepRecord[] {
  const best: (RepRecord | undefined)[] = [];
  const ordered = workingSets(sets)
    .map((s) => ({ s, date: sessions.get(s.sessionId)?.date ?? '' }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.s.order - b.s.order);
  for (const { s, date } of ordered) {
    if (s.weight <= 0) continue;
    for (let r = 1; r <= Math.min(s.reps, maxReps); r++) {
      const cur = best[r];
      if (!cur || s.weight > cur.weight) best[r] = { reps: r, weight: s.weight, date, setId: s.id };
    }
  }
  return best.filter((r): r is RepRecord => !!r);
}

/** True when set beats every earlier set of the same exercise at the same or more reps. */
export function isRepPR(set: SetEntry, earlier: SetEntry[]): boolean {
  if (!set.done || set.weight <= 0 || set.reps <= 0) return false;
  return !workingSets(earlier).some(
    (s) => s.id !== set.id && s.exerciseId === set.exerciseId && s.reps >= set.reps && s.weight >= set.weight,
  );
}

export interface E1rmPoint {
  date: string;
  value: number;
}

/** Best estimated 1RM per session date for one exercise, oldest first. */
export function e1rmSeries(sets: SetEntry[], sessions: Map<string, Session>): E1rmPoint[] {
  const byDate = new Map<string, number>();
  for (const s of workingSets(sets)) {
    const date = sessions.get(s.sessionId)?.date;
    const v = e1rm(s.weight, s.reps, s.rir);
    if (!date || v == null) continue;
    byDate.set(date, Math.max(byDate.get(date) ?? 0, v));
  }
  return [...byDate].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value }));
}

/**
 * A set counts toward weekly volume when it is close to failure. Studies on volume
 * count sets taken to or near failure; 4 RIR is a common cut-off. Sets without RIR
 * are counted.
 */
export const HARD_SET_MAX_RIR = 4;

export function isHardSet(s: SetEntry): boolean {
  return s.done && (s.reps > 0 || (s.holdSec ?? 0) > 0) && (s.rir == null || s.rir <= HARD_SET_MAX_RIR);
}

/**
 * Fractional weekly sets per muscle: 1.0 for each primary muscle, 0.5 for each
 * secondary one (the counting used by Pelland et al. 2024). A muscle listed as both
 * counts once, as primary.
 */
export function weeklySets(
  sets: SetEntry[],
  sessions: Map<string, Session>,
  exercises: Map<string, Exercise>,
  week: string,
): Partial<Record<Muscle, number>> {
  const monday = weekStart(week);
  const out: Partial<Record<Muscle, number>> = {};
  for (const s of sets) {
    if (!isHardSet(s)) continue;
    const date = sessions.get(s.sessionId)?.date;
    const ex = exercises.get(s.exerciseId);
    if (!date || !ex || weekStart(date) !== monday) continue;
    for (const m of ex.primary) out[m] = (out[m] ?? 0) + 1;
    for (const m of ex.secondary) if (!ex.primary.includes(m)) out[m] = (out[m] ?? 0) + 0.5;
  }
  return out;
}

export interface TrendPoint {
  date: string;
  kg: number;
  trend: number;
}

/**
 * Exponentially smoothed bodyweight. Each weigh-in moves the trend a fraction of the
 * way toward it; the fraction grows with the days since the previous weigh-in, so
 * gaps are handled: k = 1 - (1 - alpha)^days. alpha = 0.1 per day as in Walker's
 * "Hacker's Diet" moving average. Several weigh-ins on one day are averaged first.
 */
export function bodyweightTrend(weighins: WeighIn[], alpha = 0.1): TrendPoint[] {
  const perDay = new Map<string, number[]>();
  for (const w of weighins) if (w.kg > 0) perDay.set(w.date, [...(perDay.get(w.date) ?? []), w.kg]);
  const days = [...perDay].sort(([a], [b]) => a.localeCompare(b));
  const out: TrendPoint[] = [];
  let prev: TrendPoint | undefined;
  for (const [date, vals] of days) {
    const kg = vals.reduce((a, b) => a + b, 0) / vals.length;
    let trend = kg;
    if (prev) {
      const k = 1 - Math.pow(1 - alpha, Math.max(1, daysBetween(prev.date, date)));
      trend = prev.trend + k * (kg - prev.trend);
    }
    prev = { date, kg, trend };
    out.push(prev);
  }
  return out;
}

/**
 * Change of the trend per week over the last `days` days, from the trend points at
 * the two ends of that window. Null without at least two points spanning a week.
 */
export function weeklyRate(points: TrendPoint[], days = 14): number | null {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  const from = addDays(last.date, -days);
  const first = points.find((p) => p.date >= from) ?? points[0];
  const span = daysBetween(first.date, last.date);
  if (span < 7) return null;
  return ((last.trend - first.trend) / span) * 7;
}
