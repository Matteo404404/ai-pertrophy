import type { Exercise, Limitation } from './types';

/** Limitations in force on a date: from <= date and (no end or date <= to). */
export function activeOn(limits: Limitation[], date: string): Limitation[] {
  return limits.filter((l) => !l.deleted && l.from <= date && (!l.to || date <= l.to));
}

/** Limitations that concern an exercise: the exercise itself or any of its muscles. */
export function limitsFor(ex: Exercise | undefined, limits: Limitation[], date: string): Limitation[] {
  if (!ex) return [];
  return activeOn(limits, date).filter((l) =>
    l.kind === 'exercise' ? l.exerciseId === ex.id : !!l.muscle && (ex.primary.includes(l.muscle) || ex.secondary.includes(l.muscle)));
}
