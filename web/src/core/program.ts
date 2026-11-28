import { addDays, daysBetween } from './dates';
import type { Program, Session } from './types';

export interface Planned {
  date: string;
  templateId: string;
  week: number;
  deload: boolean;
}

/** The session a program plans on a date, or null (rest day or outside the program). */
export function plannedOn(p: Program, date: string): Planned | null {
  const d = daysBetween(p.start, date);
  if (d < 0 || d >= p.weeks * 7) return null;
  const day = p.days.find((x) => x.dow === d % 7);
  if (!day) return null;
  const week = Math.floor(d / 7) + 1;
  return { date, templateId: day.templateId, week, deload: p.deloadWeek === week };
}

export type PlanStatus = 'done' | 'missed' | 'today' | 'upcoming';

/**
 * Done means a finished session from the planned template on that day. A past
 * planned day without one is missed; it is never counted as done.
 */
export function planStatus(pl: Planned, sessions: Session[], today: string): PlanStatus {
  const done = sessions.some((s) => s.endedAt != null && !s.deleted && s.date === pl.date && s.templateId === pl.templateId);
  if (done) return 'done';
  return pl.date < today ? 'missed' : pl.date === today ? 'today' : 'upcoming';
}

export function programSummary(p: Program, sessions: Session[], today: string) {
  const counts: Record<PlanStatus, number> = { done: 0, missed: 0, today: 0, upcoming: 0 };
  for (let i = 0; i < p.weeks * 7; i++) {
    const pl = plannedOn(p, addDays(p.start, i));
    if (pl) counts[planStatus(pl, sessions, today)]++;
  }
  return { ...counts, total: counts.done + counts.missed + counts.today + counts.upcoming };
}

/** Deload rule applied when a deload-week session starts: half the sets (at least 1), 2 more RIR. */
export function deloadItem<T extends { sets: number; rir?: number | null }>(item: T): T {
  return { ...item, sets: Math.max(1, Math.ceil(item.sets / 2)), rir: (item.rir ?? 2) + 2 };
}
