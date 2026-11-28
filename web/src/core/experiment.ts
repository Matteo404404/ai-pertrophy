import { daily, dedupSleep, mergeWeighins, summarizeSleep } from '../health/core';
import { addDays, daysBetween } from './dates';
import { e1rmSeries } from './metrics';
import { mean, welch } from './stats';
import type { AppData } from './types';

export const OUTCOMES: [string, string, string][] = [
  ['sleep', 'Sleep (hours asleep)', 'h'], ['restingHr', 'Resting heart rate', 'bpm'], ['hrv', 'HRV (RMSSD)', 'ms'],
  ['steps', 'Steps per day', 'steps'], ['weight', 'Bodyweight', 'kg'], ['kcal', 'Energy eaten (logged days)', 'kcal'],
];

/** The daily (or per-session, for e1RM) values of an outcome. */
export function outcomeValues(outcome: string, d: AppData): { date: string; value: number }[] {
  const pref = d.settings.healthSources ?? {};
  if (outcome === 'sleep') return dedupSleep(d.health, pref.sleep).map(summarizeSleep).map((n) => ({ date: n.record.date, value: n.asleepMs / 3_600_000 }));
  if (outcome === 'restingHr' || outcome === 'hrv') return [...daily(d.health, outcome, pref[outcome])].map(([date, value]) => ({ date, value }));
  if (outcome === 'steps') return [...daily(d.health, outcome)].map(([date, value]) => ({ date, value }));
  if (outcome === 'weight') {
    const by = new Map<string, number[]>();
    for (const w of mergeWeighins(d.weighins)) by.set(w.date, [...(by.get(w.date) ?? []), w.kg]);
    return [...by].map(([date, v]) => ({ date, value: mean(v) }));
  }
  if (outcome === 'kcal') {
    const by = new Map<string, number>();
    for (const f of d.food) by.set(f.date, (by.get(f.date) ?? 0) + f.kcal);
    return [...by].map(([date, value]) => ({ date, value }));
  }
  if (outcome.startsWith('e1rm:')) {
    const id = outcome.slice(5);
    return e1rmSeries(d.sets.filter((s) => s.exerciseId === id), new Map(d.sessions.map((s) => [s.id, s])));
  }
  return [];
}

export const EXPERIMENT_MIN = 5;

export type Comparison =
  | { ok: false; nBefore: number; nDuring: number }
  | { ok: true; nBefore: number; nDuring: number; before: number; during: number; diff: number; low: number; high: number; beforeFrom: string; beforeTo: string };

/**
 * Compare the experiment period with the period of the same length just before it:
 * mean of each, the difference (during - before) and a Welch 95% interval. Needs 5
 * values in each period. A before/after comparison, not a controlled trial.
 */
export function compare(values: { date: string; value: number }[], start: string, end: string): Comparison {
  const len = daysBetween(start, end) + 1;
  const beforeFrom = addDays(start, -len), beforeTo = addDays(start, -1);
  const a = values.filter((v) => v.date >= beforeFrom && v.date <= beforeTo).map((v) => v.value);
  const b = values.filter((v) => v.date >= start && v.date <= end).map((v) => v.value);
  if (a.length < EXPERIMENT_MIN || b.length < EXPERIMENT_MIN) return { ok: false, nBefore: a.length, nDuring: b.length };
  const w = welch(a, b);
  return { ok: true, nBefore: a.length, nDuring: b.length, before: mean(a), during: mean(b), diff: w.diff, low: w.low, high: w.high, beforeFrom, beforeTo };
}
