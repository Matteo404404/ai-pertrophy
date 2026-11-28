import { addDays, daysBetween } from './dates';
import type { Program, Session } from './types';
import { weekStart } from './dates';

export interface Planned {
  date: string;
  templateId: string;
  week: number;
  deload: boolean;
  /** the weekday the program put it on, when it was moved */
  from?: string;
  skipped?: boolean;
}

/** Every planned session of a program in date order, with moves and skips applied. A moved session keeps its week. */
export function plannedDays(p: Program): Planned[] {
  const moves = new Map((p.moves ?? []).map((m) => [m.from, m.to]));
  const out: Planned[] = [];
  for (let d = 0; d < p.weeks * 7; d++) {
    const date = addDays(p.start, d);
    const day = p.days.find((x) => x.dow === d % 7);
    if (!day) continue;
    const week = Math.floor(d / 7) + 1;
    const base = { templateId: day.templateId, week, deload: p.deloadWeek === week };
    if (!moves.has(date)) out.push({ date, ...base });
    else if (moves.get(date) == null) out.push({ date, ...base, skipped: true });
    else out.push({ date: moves.get(date)!, ...base, from: date });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** The session a program plans on a date (after moves), or null: rest day, skipped, or outside the program. */
export function plannedOn(p: Program, date: string): Planned | null {
  if (daysBetween(p.start, date) < 0) return null;
  return plannedDays(p).find((x) => x.date === date && !x.skipped) ?? null;
}

/** Move a planned session to another date, or skip it (to: null). Moving it back to its own day clears the move. */
export function moveSession(p: Program, from: string, to: string | null): Program {
  const original = (p.moves ?? []).find((m) => m.to === from)?.from ?? from;
  const rest = (p.moves ?? []).filter((m) => m.from !== original);
  return { ...p, moves: to === original ? rest : [...rest, { from: original, to }] };
}

export type PlanStatus = 'done' | 'missed' | 'today' | 'upcoming' | 'skipped';

/**
 * Done means a finished session from the planned template on that day. A past
 * planned day without one is missed; it is never counted as done.
 */
export function planStatus(pl: Planned, sessions: Session[], today: string): PlanStatus {
  if (pl.skipped) return 'skipped';
  const done = sessions.some((s) => s.endedAt != null && !s.deleted && s.date === pl.date && s.templateId === pl.templateId);
  if (done) return 'done';
  return pl.date < today ? 'missed' : pl.date === today ? 'today' : 'upcoming';
}

export function programSummary(p: Program, sessions: Session[], today: string) {
  const counts: Record<PlanStatus, number> = { done: 0, missed: 0, today: 0, upcoming: 0, skipped: 0 };
  for (const pl of plannedDays(p)) counts[planStatus(pl, sessions, today)]++;
  return { ...counts, total: counts.done + counts.missed + counts.today + counts.upcoming };
}

/** Per program week: planned (skips excluded), done and missed. Done needs a finished session; a missed day never counts. */
export function weeklyAdherence(p: Program, sessions: Session[], today: string) {
  const weeks = Array.from({ length: p.weeks }, (_, i) => ({ week: i + 1, start: addDays(p.start, i * 7), planned: 0, done: 0, missed: 0, skipped: 0 }));
  for (const pl of plannedDays(p)) {
    const w = weeks[pl.week - 1];
    const st = planStatus(pl, sessions, today);
    if (st === 'skipped') { w.skipped++; continue; }
    w.planned++;
    if (st === 'done') w.done++;
    if (st === 'missed') w.missed++;
  }
  return weeks;
}

/** End date (inclusive) of a program. */
export const programEnd = (p: Program) => addDays(p.start, p.weeks * 7 - 1);

/** A copy to run again: new id, starting next Monday, not active. */
export function duplicateProgram(p: Program, id: string, today: string): Program {
  return { ...p, id, name: `${p.name} (copy)`, start: addDays(weekStart(today), 7), active: false, moves: [], updatedAt: undefined };
}

/** Deload rule applied when a deload-week session starts: half the sets (at least 1), 2 more RIR. */
export function deloadItem<T extends { sets: number; rir?: number | null }>(item: T): T {
  return { ...item, sets: Math.max(1, Math.ceil(item.sets / 2)), rir: (item.rir ?? 2) + 2 };
}
