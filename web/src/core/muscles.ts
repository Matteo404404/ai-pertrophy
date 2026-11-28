import { addDays, weekStart } from './dates';
import { isHardSet } from './metrics';
import { MUSCLES, type Exercise, type Muscle, type Session, type SetEntry } from './types';

export type MuscleCounts = Partial<Record<Muscle, number>>;

/** Fractional set credit of one hard set: 1 per primary muscle, 0.5 per secondary one. */
export function credit(ex: Exercise): MuscleCounts {
  const out: MuscleCounts = {};
  for (const m of ex.primary) out[m] = 1;
  for (const m of ex.secondary) if (!ex.primary.includes(m)) out[m] = 0.5;
  return out;
}

/** Mondays from the week of first through the week of last, oldest first. */
export function weeksBetween(first: string, last: string): string[] {
  const out: string[] = [];
  for (let w = weekStart(first); w <= weekStart(last); w = addDays(w, 7)) out.push(w);
  return out;
}

export interface MuscleWeek {
  week: string;
  /** weekly hard sets, 1 / 0.5 rule */
  sets: MuscleCounts;
  /** days in the week with at least one full set credited to the muscle */
  days: MuscleCounts;
  sessions: number;
}

/**
 * Weekly hard sets and training days per muscle for every week from the first logged
 * session to the week of `until`; weeks without training are included with zeros. A day
 * counts for a muscle when its hard sets that day add up to at least 1 (one primary set
 * or two secondary ones), so a single set as a helper does not count as training it.
 */
export function muscleWeeks(sets: SetEntry[], sessions: Map<string, Session>, exercises: Map<string, Exercise>, until: string): MuscleWeek[] {
  const perDay = new Map<string, MuscleCounts>();
  const sessionWeeks = new Map<string, Set<string>>();
  let first: string | null = null;
  for (const s of sets) {
    const sess = sessions.get(s.sessionId), ex = exercises.get(s.exerciseId);
    if (!sess || !ex || !isHardSet(s) || sess.date > until) continue;
    if (!first || sess.date < first) first = sess.date;
    const w = weekStart(sess.date);
    sessionWeeks.set(w, (sessionWeeks.get(w) ?? new Set()).add(sess.id));
    const day = perDay.get(sess.date) ?? {};
    for (const [m, c] of Object.entries(credit(ex)) as [Muscle, number][]) day[m] = (day[m] ?? 0) + c;
    perDay.set(sess.date, day);
  }
  if (!first) return [];
  const weeks = new Map(weeksBetween(first, until).map((w) => [w, { week: w, sets: {}, days: {}, sessions: sessionWeeks.get(w)?.size ?? 0 } as MuscleWeek]));
  for (const [date, counts] of perDay) {
    const row = weeks.get(weekStart(date));
    if (!row) continue;
    for (const [m, c] of Object.entries(counts) as [Muscle, number][]) {
      row.sets[m] = (row.sets[m] ?? 0) + c;
      if (c >= 1) row.days[m] = (row.days[m] ?? 0) + 1;
    }
  }
  return [...weeks.values()];
}

export interface ExerciseShare {
  exerciseId: string;
  sets: number;
  share: number;
}

/** Exercises that gave a muscle its hard sets between from and to (inclusive), with their share of the total. */
export function exerciseShare(sets: SetEntry[], sessions: Map<string, Session>, exercises: Map<string, Exercise>, muscle: Muscle, from: string, to: string): ExerciseShare[] {
  const by = new Map<string, number>();
  for (const s of sets) {
    const d = sessions.get(s.sessionId)?.date, ex = exercises.get(s.exerciseId);
    if (!d || d < from || d > to || !ex || !isHardSet(s)) continue;
    const c = credit(ex)[muscle];
    if (c) by.set(ex.id, (by.get(ex.id) ?? 0) + c);
  }
  const total = [...by.values()].reduce((a, b) => a + b, 0);
  return [...by].map(([exerciseId, n]) => ({ exerciseId, sets: n, share: n / total })).sort((a, b) => b.sets - a.sets);
}

/** Mean of one measure per muscle over the given weeks (weeks without training count as zero). */
export function meanOver(rows: MuscleWeek[], key: 'sets' | 'days'): MuscleCounts {
  const out: MuscleCounts = {};
  if (!rows.length) return out;
  for (const m of MUSCLES) {
    const v = rows.reduce((a, r) => a + (r[key][m] ?? 0), 0) / rows.length;
    if (v) out[m] = v;
  }
  return out;
}
