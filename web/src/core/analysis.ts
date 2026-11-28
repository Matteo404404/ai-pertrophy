import { addDays, daysBetween, weekStart } from './dates';
import { e1rm, isHardSet, type E1rmPoint } from './metrics';
import { linearFit, mean } from './stats';
import type { Exercise, Muscle, Session, SetEntry } from './types';

export const PLATEAU = { window: 8, minSessions: 6, minDays: 21 };

export type Trend =
  | { status: 'not_enough'; n: number; need: string }
  | { status: 'rising' | 'falling' | 'flat' | 'unclear'; n: number; perWeek: number; low: number; high: number; from: string; to: string };

/**
 * Plateau check on the last 8 session-best e1RMs of an exercise: slope per week by least
 * squares with a 95% interval. Rising or falling when the whole interval is above or
 * below zero; flat only when it includes zero and all 8 sessions are there; unclear
 * otherwise. Needs 6 sessions over at least 3 weeks.
 */
export function plateau(series: E1rmPoint[]): Trend {
  const pts = series.slice(-PLATEAU.window);
  const n = pts.length;
  if (n < PLATEAU.minSessions || daysBetween(pts[0].date, pts[n - 1].date) < PLATEAU.minDays) {
    return { status: 'not_enough', n, need: `${PLATEAU.minSessions} sessions over at least 3 weeks` };
  }
  const xs = pts.map((p) => daysBetween(pts[0].date, p.date) / 7);
  const fit = linearFit(xs, pts.map((p) => p.value));
  const status = fit.low > 0 ? 'rising' : fit.high < 0 ? 'falling' : n >= PLATEAU.window ? 'flat' : 'unclear';
  return { status, n, perWeek: fit.slope, low: fit.low, high: fit.high, from: pts[0].date, to: pts[n - 1].date };
}

export const RESPONSE = { minWeeks: 12 };

export type VolumeResponse =
  | { ok: false; weeks: number; lifts: string[] }
  | { ok: true; weeks: number; lifts: string[]; bins: { minSets: number; maxSets: number; meanChange: number; weeks: number }[]; pairs: { week: string; sets: number; change: number }[] };

/**
 * Weekly hard sets for a muscle next to how its main lifts moved the following week.
 * Main lifts: the two exercises with that muscle as primary that were trained in the
 * most weeks. For each week with sets, the change is the mean % change in weekly best
 * e1RM from that week to the next, over main lifts trained in both weeks. Weeks are
 * split into three groups by set count. Needs 12 such weeks. A description of your
 * history, not a dose-response estimate: other things changed between weeks too.
 */
export function volumeResponse(sets: SetEntry[], sessions: Map<string, Session>, exercises: Map<string, Exercise>, muscle: Muscle): VolumeResponse {
  const weekOf = (s: SetEntry) => { const d = sessions.get(s.sessionId)?.date; return d ? weekStart(d) : null; };
  const setsPerWeek = new Map<string, number>();
  const best = new Map<string, Map<string, number>>(); // exercise -> week -> best e1RM
  for (const s of sets) {
    const w = weekOf(s), ex = exercises.get(s.exerciseId);
    if (!w || !ex || !isHardSet(s)) continue;
    const credit = ex.primary.includes(muscle) ? 1 : ex.secondary.includes(muscle) ? 0.5 : 0;
    if (credit) setsPerWeek.set(w, (setsPerWeek.get(w) ?? 0) + credit);
    const v = e1rm(s.weight, s.reps, s.rir);
    if (ex.primary.includes(muscle) && v != null) {
      const m = best.get(ex.id) ?? new Map<string, number>();
      m.set(w, Math.max(m.get(w) ?? 0, v));
      best.set(ex.id, m);
    }
  }
  const lifts = mainLiftIds(best);
  const pairs: { week: string; sets: number; change: number }[] = [];
  for (const [w, n] of setsPerWeek) {
    const next = addDays(w, 7);
    const changes = lifts.map((id) => best.get(id)!).filter((m) => m.has(w) && m.has(next))
      .map((m) => ((m.get(next)! - m.get(w)!) / m.get(w)!) * 100);
    if (changes.length) pairs.push({ week: w, sets: n, change: mean(changes) });
  }
  const names = lifts.map((id) => exercises.get(id)?.name ?? id);
  if (pairs.length < RESPONSE.minWeeks) return { ok: false, weeks: pairs.length, lifts: names };
  const bySets = [...pairs].sort((a, b) => a.sets - b.sets);
  const bins = [0, 1, 2].map((i) => bySets.slice(Math.round((i * bySets.length) / 3), Math.round(((i + 1) * bySets.length) / 3)))
    .filter((g) => g.length)
    .map((g) => ({ minSets: g[0].sets, maxSets: g[g.length - 1].sets, meanChange: mean(g.map((p) => p.change)), weeks: g.length }));
  return { ok: true, weeks: pairs.length, lifts: names, bins, pairs: pairs.sort((a, b) => a.week.localeCompare(b.week)) };
}

/** The two exercises with the muscle as primary that have e1RM data in the most weeks. */
function mainLiftIds(best: Map<string, Map<string, number>>): string[] {
  return [...best].sort((a, b) => b[1].size - a[1].size).slice(0, 2).map(([id]) => id);
}

/** Main lifts of a muscle as volumeResponse picks them, by exercise id. */
export function mainLifts(sets: SetEntry[], sessions: Map<string, Session>, exercises: Map<string, Exercise>, muscle: Muscle): string[] {
  const best = new Map<string, Map<string, number>>();
  for (const s of sets) {
    const d = sessions.get(s.sessionId)?.date, ex = exercises.get(s.exerciseId);
    if (!d || !ex || !isHardSet(s) || !ex.primary.includes(muscle) || e1rm(s.weight, s.reps, s.rir) == null) continue;
    const m = best.get(ex.id) ?? new Map<string, number>();
    m.set(weekStart(d), 1);
    best.set(ex.id, m);
  }
  return mainLiftIds(best);
}

/**
 * One number per muscle for the body view: mean following-week e1RM change in the
 * highest-volume third of weeks minus that in the lowest third, in percentage points.
 * Null when the muscle lacks the 12 weeks volumeResponse needs.
 */
export function responseSpread(r: VolumeResponse): number | null {
  if (!r.ok || r.bins.length < 2) return null;
  return r.bins[r.bins.length - 1].meanChange - r.bins[0].meanChange;
}
