import type { Session, SetEntry } from './types';

export type Chip = { text: string; tone: 'good' | 'warn' | 'neutral' };

/**
 * Last finished session and how it compares with the previous session of the same
 * template (or the same name): change in volume load (kg × reps over done sets).
 */
export function lastTraining(sessions: Session[], sets: SetEntry[]) {
  const done = sessions.filter((s) => s.endedAt != null && !s.deleted).sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt);
  const last = done[0];
  if (!last) return null;
  const of = (s: Session) => sets.filter((x) => x.sessionId === s.id && x.done && !x.deleted);
  const volume = (s: Session) => of(s).reduce((a, x) => a + x.weight * x.reps, 0);
  const same = (s: Session) => (last.templateId ? s.templateId === last.templateId : !!last.name && s.name === last.name);
  const prev = done.slice(1).find(same);
  const v = volume(last), pv = prev ? volume(prev) : null;
  return {
    session: last, sets: of(last).length, exercises: new Set(of(last).map((x) => x.exerciseId)).size,
    minutes: Math.round(((last.endedAt ?? last.startedAt) - last.startedAt) / 60000), volume: v,
    changePct: pv ? ((v - pv) / pv) * 100 : null, previous: prev ?? null,
  };
}

/** Energy against target: on track within 10%, over above 110%; today below 90% is "remaining", a past day "under". */
export function calorieChip(eaten: number, target: number, isToday: boolean): Chip {
  if (eaten > target * 1.1) return { text: 'Over', tone: 'warn' };
  if (eaten >= target * 0.9) return { text: 'On track', tone: 'good' };
  return isToday ? { text: `${Math.round(target - eaten)} left`, tone: 'neutral' } : { text: 'Under', tone: 'warn' };
}

/** A macro is hit from 95% to 110% of target, over above that, else the remainder is shown. */
export function macroChip(actual: number, target: number): Chip {
  if (actual > target * 1.1) return { text: 'Over', tone: 'warn' };
  if (actual >= target * 0.95) return { text: 'Hit', tone: 'good' };
  return { text: `${Math.round(target - actual)} g left`, tone: 'neutral' };
}

/** Weekly trend rate against the phase goal (within 0.1 kg is on track), or described when there is no goal. */
export function weightChip(rate: number | null, goal: number | null | undefined): Chip | null {
  if (rate == null) return null;
  if (goal != null) {
    if (Math.abs(rate - goal) <= 0.1) return { text: 'On track', tone: 'good' };
    return { text: rate > goal ? 'Above goal' : 'Below goal', tone: 'warn' };
  }
  if (Math.abs(rate) < 0.1) return { text: 'Maintaining', tone: 'neutral' };
  return { text: rate > 0 ? 'Gaining' : 'Losing', tone: 'neutral' };
}

/** A count against a goal: met, or how much is left. */
export function goalChip(actual: number, goal: number, unit = ''): Chip {
  return actual >= goal ? { text: 'Met', tone: 'good' } : { text: `${Math.round(goal - actual).toLocaleString()}${unit} to go`, tone: 'neutral' };
}

export const CARDS = ['training', 'records', 'food', 'calories', 'macros', 'weight', 'steps', 'cardio', 'goals', 'sleep'] as const;
export type CardId = (typeof CARDS)[number];

/** Saved order first (unknown ids dropped), then any new cards; hidden ones removed. */
export function cardOrder(saved?: { order: string[]; hidden: string[] } | null): CardId[] {
  const known = (saved?.order ?? []).filter((c): c is CardId => (CARDS as readonly string[]).includes(c));
  return [...known, ...CARDS.filter((c) => !known.includes(c))].filter((c) => !saved?.hidden.includes(c));
}
