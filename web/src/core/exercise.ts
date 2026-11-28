import { weekStart } from './dates';
import { e1rm, isHardSet, MAX_E1RM_REPS, workingSets } from './metrics';
import { linearFit } from './stats';
import type { E1rmPoint } from './metrics';
import type { Session, SetEntry } from './types';
import { PLATEAU } from './analysis';
import { daysBetween } from './dates';

export interface ExerciseSession {
  sessionId: string;
  date: string;
  sets: SetEntry[];
  /** sum of load x reps over working sets, kg */
  tonnage: number;
  reps: number;
  hardSets: number;
  topWeight: number;
  /** best e1RM of the session, null when no set meets the e1RM rules */
  bestE1rm: number | null;
}

/** Working sets of one exercise grouped by session, oldest first. */
export function exerciseSessions(sets: SetEntry[], sessions: Map<string, Session>): ExerciseSession[] {
  const by = new Map<string, SetEntry[]>();
  for (const s of workingSets(sets)) if (sessions.has(s.sessionId)) by.set(s.sessionId, [...(by.get(s.sessionId) ?? []), s]);
  return [...by].map(([sessionId, list]) => {
    const sorted = list.sort((a, b) => a.order - b.order);
    const es = sorted.map((s) => e1rm(s.weight, s.reps, s.rir)).filter((v): v is number => v != null);
    return {
      sessionId, date: sessions.get(sessionId)!.date, sets: sorted,
      tonnage: sorted.reduce((a, s) => a + s.weight * s.reps, 0),
      reps: sorted.reduce((a, s) => a + s.reps, 0),
      hardSets: sorted.filter(isHardSet).length,
      topWeight: Math.max(...sorted.map((s) => s.weight)),
      bestE1rm: es.length ? Math.max(...es) : null,
    };
  }).sort((a, b) => a.date.localeCompare(b.date) || (sessions.get(a.sessionId)!.startedAt - sessions.get(b.sessionId)!.startedAt));
}

/** Hard sets and tonnage per calendar week (only weeks with sessions). */
export function weeklyVolume(rows: ExerciseSession[]): { week: string; hardSets: number; tonnage: number }[] {
  const by = new Map<string, { week: string; hardSets: number; tonnage: number }>();
  for (const r of rows) {
    const w = weekStart(r.date);
    const cur = by.get(w) ?? { week: w, hardSets: 0, tonnage: 0 };
    cur.hardSets += r.hardSets;
    cur.tonnage += r.tonnage;
    by.set(w, cur);
  }
  return [...by.values()].sort((a, b) => a.week.localeCompare(b.week));
}

export const REP_BINS = [[1, 5], [6, 10], [11, 15], [16, Infinity]] as const;
export const RIR_BINS = [[0, 0], [1, 2], [3, 4], [5, Infinity]] as const;
export const binLabel = ([lo, hi]: readonly [number, number]) => (hi === Infinity ? `${lo}+` : lo === hi ? String(lo) : `${lo}–${hi}`);

/** Count of working sets in each bin of reps or RIR; RIR also counts sets without one. */
export function distribution(sets: SetEntry[], key: 'reps' | 'rir'): { counts: number[]; unknown: number; total: number } {
  const bins = key === 'reps' ? REP_BINS : RIR_BINS;
  const counts = bins.map(() => 0);
  let unknown = 0;
  const ws = workingSets(sets);
  for (const s of ws) {
    const v = s[key];
    if (v == null) { unknown++; continue; }
    const i = bins.findIndex(([lo, hi]) => v >= lo && v <= hi);
    if (i >= 0) counts[i]++;
  }
  return { counts, unknown, total: ws.length };
}

/**
 * Reps to failure an e1RM predicts at a load, by inverting Epley: 30 * (e1rm / load - 1).
 * Null above MAX_E1RM_REPS, where the formula is not used, or for loads above the e1RM.
 */
export function repsAtLoad(est: number, load: number): number | null {
  if (!(est > 0) || !(load > 0) || load > est) return null;
  const r = load === est ? 1 : 30 * (est / load - 1);
  return r <= MAX_E1RM_REPS ? Math.max(1, r) : null;
}

/** Sets logged per day, for a calendar. */
export function setsPerDay(rows: ExerciseSession[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) out.set(r.date, (out.get(r.date) ?? 0) + r.sets.length);
  return out;
}

export interface SetDelta { reps: number | null; weight: number | null }

/**
 * Each set against the set in the same position in the previous session of the
 * exercise (null where that session had fewer sets), and whether the session's best
 * e1RM beat the previous one's.
 */
export function sessionDeltas(cur: ExerciseSession, prev: ExerciseSession | undefined): { sets: SetDelta[]; progressed: boolean } {
  const sets = cur.sets.map((s, i) => {
    const p = prev?.sets[i];
    return p ? { reps: s.reps - p.reps, weight: Math.round((s.weight - p.weight) * 100) / 100 } : { reps: null, weight: null };
  });
  const progressed = !!prev && cur.bestE1rm != null && prev.bestE1rm != null && cur.bestE1rm > prev.bestE1rm;
  return { sets, progressed };
}

/**
 * The plateau check's fitted line and its 95% slope interval drawn as a fan through the
 * mean point, over the same last sessions the check uses. Null below its minimum data.
 */
export function plateauFan(series: E1rmPoint[]) {
  const pts = series.slice(-PLATEAU.window);
  const n = pts.length;
  if (n < PLATEAU.minSessions || daysBetween(pts[0].date, pts[n - 1].date) < PLATEAU.minDays) return null;
  const xs = pts.map((p) => daysBetween(pts[0].date, p.date) / 7);
  const fit = linearFit(xs, pts.map((p) => p.value));
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = fit.intercept + fit.slope * mx;
  const at = (x: number, slope: number) => my + slope * (x - mx);
  const xEnd = xs[n - 1];
  return {
    from: pts[0].date, to: pts[n - 1].date,
    y0: at(0, fit.slope), y1: at(xEnd, fit.slope),
    lo0: Math.min(at(0, fit.low), at(0, fit.high)), hi0: Math.max(at(0, fit.low), at(0, fit.high)),
    lo1: Math.min(at(xEnd, fit.low), at(xEnd, fit.high)), hi1: Math.max(at(xEnd, fit.low), at(xEnd, fit.high)),
  };
}

/** e1RM series as percent change from its value on or after start, for comparing two lifts. */
export function relativeSeries(series: E1rmPoint[], start: string): E1rmPoint[] {
  const pts = series.filter((p) => p.date >= start);
  if (!pts.length) return [];
  return pts.map((p) => ({ date: p.date, value: ((p.value - pts[0].value) / pts[0].value) * 100 }));
}
