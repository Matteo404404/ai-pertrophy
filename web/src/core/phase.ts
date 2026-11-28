import { addDays, daysBetween, weekStart } from './dates';
import { cardioMinutesBetween, mergeActivities } from './cardio';
import { isHardSet } from './metrics';
import type { AppData, Phase } from './types';

/** The phase covering a date; when phases overlap, the one that started last. */
export function activePhase(phases: Phase[], date: string): Phase | null {
  return phases.filter((p) => !p.deleted && p.start <= date && date <= p.end).sort((a, b) => b.start.localeCompare(a.start))[0] ?? null;
}

export function phaseWeek(p: Phase, date: string): { week: number; weeks: number } {
  return { week: Math.floor(daysBetween(p.start, date) / 7) + 1, weeks: Math.ceil((daysBetween(p.start, p.end) + 1) / 7) };
}

/** Energy target factor by phase type: cut 15% below expenditure, bulk 10% above. */
export const PHASE_ENERGY: Record<Phase['type'], number> = { cut: 0.85, bulk: 1.1, hypertrophy: 1, strength: 1, maintain: 1 };

export interface GoalResult { key: string; label: string; target: number; actual: number | null; met: boolean | null; unit: string }

/**
 * Weekly goals for the week containing date. Steps and protein count as met when the
 * mean over days with data reaches the target; cardio and sessions by the week's
 * total; the bodyweight rate when the trend's weekly rate is within 0.1 kg of it.
 * A goal without data is neither met nor missed (met: null).
 */
export function weeklyGoals(p: Phase, d: AppData, date: string, weightRate: number | null, stepsByDay: Map<string, number>): GoalResult[] {
  const mon = weekStart(date), sun = addDays(mon, 6);
  const inWeek = (x: string) => x >= mon && x <= sun;
  const g = p.goals, out: GoalResult[] = [];
  const meanOf = (vals: number[]) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null);
  if (g.stepsPerDay) {
    const a = meanOf([...stepsByDay].filter(([day]) => inWeek(day)).map(([, v]) => v));
    out.push({ key: 'steps', label: 'Steps per day', target: g.stepsPerDay, actual: a, met: a == null ? null : a >= g.stepsPerDay, unit: '' });
  }
  if (g.cardioMinPerWeek) {
    // Logged cardio and Health Connect cardio, each session once (the merge rules).
    const a = cardioMinutesBetween(mergeActivities(d.sessions.filter((s) => !s.deleted), d.cardio.filter((c) => !c.deleted), d.health.filter((h) => !h.deleted), d.settings.healthSources?.exercise), mon, sun);
    out.push({ key: 'cardio', label: 'Cardio minutes', target: g.cardioMinPerWeek, actual: a, met: a >= g.cardioMinPerWeek, unit: 'min' });
  }
  if (g.proteinPerDay) {
    const by = new Map<string, number>();
    for (const f of d.food) if (!f.deleted && inWeek(f.date)) by.set(f.date, (by.get(f.date) ?? 0) + f.protein);
    const a = meanOf([...by.values()]);
    out.push({ key: 'protein', label: 'Protein per day', target: g.proteinPerDay, actual: a, met: a == null ? null : a >= g.proteinPerDay, unit: 'g' });
  }
  if (g.sessionsPerWeek) {
    const a = d.sessions.filter((s) => !s.deleted && s.endedAt != null && inWeek(s.date)
      && d.sets.some((x) => x.sessionId === s.id && isHardSet(x))).length;
    out.push({ key: 'sessions', label: 'Sessions', target: g.sessionsPerWeek, actual: a, met: a >= g.sessionsPerWeek, unit: '' });
  }
  if (g.weightRatePerWeek != null) {
    out.push({ key: 'weight', label: 'Bodyweight rate', target: g.weightRatePerWeek, actual: weightRate,
      met: weightRate == null ? null : Math.abs(weightRate - g.weightRatePerWeek) <= 0.1, unit: 'kg/wk' });
  }
  return out;
}
