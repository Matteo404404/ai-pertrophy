import type { CardioEntry, HealthRecord, Session } from './types';

export type Activity =
  | { kind: 'session'; date: string; at: number; session: Session }
  | { kind: 'cardio'; date: string; at: number; cardio: CardioEntry }
  | { kind: 'watch'; date: string; at: number; record: HealthRecord };

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/**
 * One list of training for History. A Health Connect exercise session is left out
 * when it is the same training as something logged here:
 * - it overlaps a logged workout for at least half of its own duration, or
 * - a cardio entry on the same day starts within 30 minutes of it, or, without a
 *   start time, lasts within 15% of its duration.
 */
export function mergeActivities(sessions: Session[], cardio: CardioEntry[], watch: HealthRecord[]): Activity[] {
  const out: Activity[] = [
    ...sessions.filter((s) => s.endedAt != null).map((s) => ({ kind: 'session' as const, date: s.date, at: s.startedAt, session: s })),
    ...cardio.map((c) => ({ kind: 'cardio' as const, date: c.date, at: c.start ?? 0, cardio: c })),
  ];
  for (const r of watch) {
    if (r.kind !== 'exercise' || r.start == null || r.end == null) continue;
    const dur = Math.max(1, r.end - r.start);
    const inWorkout = sessions.some((s) => s.endedAt != null && overlap(r.start!, r.end!, s.startedAt, s.endedAt) >= dur / 2);
    const inCardio = cardio.some((c) => c.date === r.date && (c.start != null
      ? Math.abs(c.start - r.start!) <= 30 * 60_000
      : Math.abs(c.minutes * 60_000 - dur) <= 0.15 * dur));
    if (!inWorkout && !inCardio) out.push({ kind: 'watch', date: r.date, at: r.start, record: r });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
}
