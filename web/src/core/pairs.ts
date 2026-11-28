import { daily, dedupSleep, summarizeSleep } from '../health/core';
import { e1rmSeries } from './metrics';
import type { AppData } from './types';

export const PAIRS_MIN = 5;

export interface PairRow {
  date: string;
  e1rm: number;
  sleepH: number | null;
  restingHr: number | null;
  hrv: number | null;
}

/**
 * For each session of an exercise: its best e1RM next to the sleep of the night before
 * (the night that ended on the session day), and resting heart rate and HRV of that
 * day. Paired values only; no correlation or cause is computed. Shown once 5 sessions
 * have at least one recovery value.
 */
export function recoveryPairs(d: AppData, exerciseId: string): { ok: boolean; rows: PairRow[]; withData: number } {
  const pref = d.settings.healthSources ?? {};
  const sessions = new Map(d.sessions.map((s) => [s.id, s]));
  const series = e1rmSeries(d.sets.filter((s) => s.exerciseId === exerciseId), sessions);
  const sleep = new Map(dedupSleep(d.health, pref.sleep).map(summarizeSleep).map((n) => [n.record.date, n.asleepMs / 3_600_000]));
  const rhr = daily(d.health, 'restingHr', pref.restingHr);
  const hrv = daily(d.health, 'hrv', pref.hrv);
  const rows = series.map((p) => ({ date: p.date, e1rm: p.value, sleepH: sleep.get(p.date) ?? null, restingHr: rhr.get(p.date) ?? null, hrv: hrv.get(p.date) ?? null }));
  const withData = rows.filter((r) => r.sleepH != null || r.restingHr != null || r.hrv != null).length;
  return { ok: withData >= PAIRS_MIN, rows: rows.reverse(), withData };
}
