import { addDays, daysBetween, weekStart } from './dates';
import { e1rm, HARD_SET_MAX_RIR } from './metrics';
import type { Exercise, Muscle, Phase, Session, SetEntry } from './types';

const doneSet = (s: SetEntry) => s.done && !s.deleted && (s.reps > 0 || (s.holdSec ?? 0) > 0);
const volumeOf = (s: SetEntry) => s.weight * s.reps;

// --- Weekly volume, frequency and intensity ---

export const RIR_BANDS = [['0', 0, 0], ['1-2', 1, 2], ['3-4', 3, 4], ['5+', 5, Infinity]] as const;
export const REP_BANDS = [['1-5', 1, 5], ['6-10', 6, 10], ['11-15', 11, 15], ['16+', 16, Infinity]] as const;

export interface WeekStats {
  week: string;
  sessions: number;
  hardSets: number;
  tonnage: number;
  reps: number;
  /** hard sets per muscle (1 primary, 0.5 secondary) */
  muscleSets: Partial<Record<Muscle, number>>;
  /** days in the week each muscle was trained as a primary muscle */
  muscleDays: Partial<Record<Muscle, number>>;
  rir: Record<string, number>;
  /** sets without RIR logged */
  rirUnknown: number;
  repRange: Record<string, number>;
}

/** One row per Monday-first week from the first to the last week given, empty weeks included. */
export function weeklyStats(sets: SetEntry[], sessions: Map<string, Session>, exercises: Map<string, Exercise>, from: string, to: string): WeekStats[] {
  const weeks = new Map<string, WeekStats>();
  for (let w = weekStart(from); w <= to; w = addDays(w, 7)) {
    weeks.set(w, { week: w, sessions: 0, hardSets: 0, tonnage: 0, reps: 0, muscleSets: {}, muscleDays: {}, rir: Object.fromEntries(RIR_BANDS.map((b) => [b[0], 0])),
      rirUnknown: 0, repRange: Object.fromEntries(REP_BANDS.map((b) => [b[0], 0])) });
  }
  const sessionDays = new Map<string, Set<string>>();
  const muscleDays = new Map<string, Map<Muscle, Set<string>>>();
  for (const s of sets) {
    if (!doneSet(s)) continue;
    const date = sessions.get(s.sessionId)?.date;
    if (!date || date < from || date > to) continue;
    const w = weeks.get(weekStart(date));
    if (!w) continue;
    (sessionDays.get(w.week) ?? sessionDays.set(w.week, new Set()).get(w.week)!).add(s.sessionId);
    const ex = exercises.get(s.exerciseId);
    w.tonnage += volumeOf(s);
    w.reps += s.reps;
    if (s.rir == null) w.rirUnknown++;
    else w.rir[RIR_BANDS.find((b) => s.rir! >= b[1] && s.rir! <= b[2])![0]]++;
    if (s.reps > 0) w.repRange[REP_BANDS.find((b) => s.reps >= b[1] && s.reps <= b[2])![0]]++;
    if (s.rir == null || s.rir <= HARD_SET_MAX_RIR) {
      w.hardSets++;
      if (ex) {
        for (const m of ex.primary) w.muscleSets[m] = (w.muscleSets[m] ?? 0) + 1;
        for (const m of ex.secondary) if (!ex.primary.includes(m)) w.muscleSets[m] = (w.muscleSets[m] ?? 0) + 0.5;
      }
    }
    if (ex) {
      const md = muscleDays.get(w.week) ?? muscleDays.set(w.week, new Map()).get(w.week)!;
      for (const m of ex.primary) (md.get(m) ?? md.set(m, new Set()).get(m)!).add(date);
    }
  }
  for (const w of weeks.values()) {
    w.sessions = sessionDays.get(w.week)?.size ?? 0;
    for (const [m, d] of muscleDays.get(w.week) ?? []) w.muscleDays[m] = d.size;
  }
  return [...weeks.values()];
}

/**
 * Weeks in a row with at least `target` sessions. The current week counts once it
 * reaches the target; until then the streak runs to last week.
 */
export function weekStreak(sessionDates: string[], target: number, today: string): { current: number; best: number } {
  const per = new Map<string, number>();
  for (const d of new Set(sessionDates)) per.set(weekStart(d), (per.get(weekStart(d)) ?? 0) + 1);
  const hit = (w: string) => (per.get(w) ?? 0) >= target;
  let w = weekStart(today);
  if (!hit(w)) w = addDays(w, -7);
  let current = 0;
  while (hit(w)) { current++; w = addDays(w, -7); }
  let best = 0, run = 0;
  const weeks = [...per.keys()].sort();
  if (weeks.length) for (let x = weeks[0]; x <= weekStart(today); x = addDays(x, 7)) { run = hit(x) ? run + 1 : 0; best = Math.max(best, run); }
  return { current, best };
}

// --- Density ---

export interface Density {
  sets: number;
  minutes: number;
  minutesPerSet: number | null;
  /** gaps between consecutive sets in seconds, from the times sets were checked */
  restSec: number[];
  medianRestSec: number | null;
}

/** Minutes per set and the rest gaps of one session. Needs check times for gaps; gaps over 15 minutes are left out as pauses. */
export function density(session: Session, sets: SetEntry[]): Density {
  const done = sets.filter((s) => s.sessionId === session.id && doneSet(s));
  const minutes = session.endedAt ? (session.endedAt - session.startedAt) / 60_000 : 0;
  const ats = done.map((s) => s.at).filter((t): t is number => t != null).sort((a, b) => a - b);
  const restSec = ats.slice(1).map((t, i) => Math.round((t - ats[i]) / 1000)).filter((g) => g > 0 && g <= 900);
  const sorted = [...restSec].sort((a, b) => a - b);
  const median = sorted.length ? (sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) : null;
  return { sets: done.length, minutes, minutesPerSet: done.length && minutes > 0 ? minutes / done.length : null, restSec, medianRestSec: median };
}

// --- Session summary ---

export interface SessionTotals { sets: number; reps: number; volume: number; exercises: number; minutes: number }

export function sessionTotals(session: Session, sets: SetEntry[]): SessionTotals {
  const done = sets.filter((s) => s.sessionId === session.id && doneSet(s));
  return {
    sets: done.length, reps: done.reduce((a, s) => a + s.reps, 0), volume: done.reduce((a, s) => a + volumeOf(s), 0),
    exercises: new Set(done.map((s) => s.exerciseId)).size, minutes: session.endedAt ? Math.round((session.endedAt - session.startedAt) / 60_000) : 0,
  };
}

/** The last finished session of the same template before this one (by start time), or null. */
export function previousOfTemplate(session: Session, sessions: Session[]): Session | null {
  if (!session.templateId) return null;
  return sessions.filter((s) => s.templateId === session.templateId && s.id !== session.id && s.endedAt != null && !s.deleted && s.startedAt < session.startedAt)
    .sort((a, b) => b.startedAt - a.startedAt)[0] ?? null;
}

// --- Records ---

export interface RecordRef { value: number; date: string; sessionId: string; setId?: string }
export interface ExerciseRecords {
  e1rm: RecordRef | null;
  heaviest: RecordRef | null;
  setVolume: RecordRef | null;
  sessionVolume: RecordRef | null;
  longestHold: RecordRef | null;
  /** best reps at each load, heaviest load first */
  repsAtLoad: { weight: number; reps: number; date: string; sessionId: string }[];
}

type Dated = { s: SetEntry; date: string };
const dated = (sets: SetEntry[], sessions: Map<string, Session>): Dated[] =>
  sets.filter(doneSet).map((s) => ({ s, date: sessions.get(s.sessionId)?.date ?? '' })).filter((x) => x.date)
    .sort((a, b) => a.date.localeCompare(b.date) || (sessions.get(a.s.sessionId)?.startedAt ?? 0) - (sessions.get(b.s.sessionId)?.startedAt ?? 0) || a.s.order - b.s.order);

/** Every record of one exercise; ties keep the first time it was reached. */
export function exerciseRecords(sets: SetEntry[], sessions: Map<string, Session>): ExerciseRecords {
  const out: ExerciseRecords = { e1rm: null, heaviest: null, setVolume: null, sessionVolume: null, longestHold: null, repsAtLoad: [] };
  const better = (cur: RecordRef | null, v: number | null) => v != null && v > 0 && (!cur || v > cur.value);
  const perSession = new Map<string, { v: number; date: string }>();
  const atLoad = new Map<number, ExerciseRecords['repsAtLoad'][number]>();
  for (const { s, date } of dated(sets, sessions)) {
    const ref = (value: number) => ({ value, date, sessionId: s.sessionId, setId: s.id });
    const e = s.reps > 0 ? e1rm(s.weight, s.reps, s.rir) : null;
    if (better(out.e1rm, e)) out.e1rm = ref(e!);
    if (s.reps > 0 && better(out.heaviest, s.weight)) out.heaviest = ref(s.weight);
    if (better(out.setVolume, volumeOf(s))) out.setVolume = ref(volumeOf(s));
    if (better(out.longestHold, s.holdSec ?? null)) out.longestHold = ref(s.holdSec!);
    if (s.reps > 0 && s.weight > 0) { const cur = atLoad.get(s.weight); if (!cur || s.reps > cur.reps) atLoad.set(s.weight, { weight: s.weight, reps: s.reps, date, sessionId: s.sessionId }); }
    const ps = perSession.get(s.sessionId) ?? { v: 0, date };
    ps.v += volumeOf(s);
    perSession.set(s.sessionId, ps);
  }
  for (const [sessionId, { v, date }] of [...perSession].sort((a, b) => a[1].date.localeCompare(b[1].date))) if (better(out.sessionVolume, v)) out.sessionVolume = { value: v, date, sessionId };
  out.repsAtLoad = [...atLoad.values()].sort((a, b) => b.weight - a.weight);
  return out;
}

export type RecordKind = 'e1rm' | 'heaviest' | 'setVolume' | 'longestHold';
export const RECORD_LABEL: Record<RecordKind, string> = { e1rm: 'Best e1RM', heaviest: 'Heaviest load', setVolume: 'Best set volume', longestHold: 'Longest hold' };
export interface RecordEvent { kind: RecordKind; exerciseId: string; value: number; previous: number | null; date: string; sessionId: string; setId: string }

/**
 * Every time a record was beaten, oldest first. The first time an exercise is done
 * sets a baseline, not a record, so a new exercise does not flood the timeline.
 */
export function recordTimeline(sets: SetEntry[], sessions: Map<string, Session>): RecordEvent[] {
  const best = new Map<string, number>();
  const seenSession = new Map<string, string>();
  const out: RecordEvent[] = [];
  for (const { s, date } of dated(sets, sessions)) {
    const first = !seenSession.has(s.exerciseId) || seenSession.get(s.exerciseId) === s.sessionId;
    seenSession.set(s.exerciseId, seenSession.get(s.exerciseId) ?? s.sessionId);
    const vals: [RecordKind, number | null][] = [
      ['e1rm', s.reps > 0 ? e1rm(s.weight, s.reps, s.rir) : null], ['heaviest', s.reps > 0 ? s.weight : null],
      ['setVolume', volumeOf(s) || null], ['longestHold', s.holdSec ?? null],
    ];
    for (const [kind, v] of vals) {
      if (v == null || v <= 0) continue;
      const key = s.exerciseId + ':' + kind;
      const prev = best.get(key) ?? null;
      if (prev == null || v > prev) {
        best.set(key, v);
        if (!first && prev != null) out.push({ kind, exerciseId: s.exerciseId, value: v, previous: prev, date, sessionId: s.sessionId, setId: s.id });
      }
    }
  }
  return out;
}

/** Records beaten in one session, the best per exercise and kind. */
export function sessionRecords(events: RecordEvent[], sessionId: string): RecordEvent[] {
  const by = new Map<string, RecordEvent>();
  for (const e of events) if (e.sessionId === sessionId) by.set(e.exerciseId + e.kind, e);
  return [...by.values()];
}

// --- Period summary ---

export interface ExerciseChange { exerciseId: string; first: number; last: number; changePct: number; sessions: number; verdict: 'progressed' | 'stalled' | 'regressed' }

/**
 * Per exercise with at least `minSessions` sessions in the period: best e1RM of the
 * first and last session, change in percent; within ±1% counts as stalled. Exercises
 * with fewer sessions are left out, not judged.
 */
export function periodChanges(sets: SetEntry[], sessions: Map<string, Session>, from: string, to: string, minSessions = 2): ExerciseChange[] {
  const per = new Map<string, Map<string, { v: number; t: number }>>();
  for (const s of sets) {
    const ses = sessions.get(s.sessionId);
    if (!doneSet(s) || !ses || ses.date < from || ses.date > to) continue;
    const v = e1rm(s.weight, s.reps, s.rir);
    if (v == null) continue;
    const m = per.get(s.exerciseId) ?? per.set(s.exerciseId, new Map()).get(s.exerciseId)!;
    const cur = m.get(s.sessionId);
    m.set(s.sessionId, { v: Math.max(cur?.v ?? 0, v), t: ses.startedAt });
  }
  const out: ExerciseChange[] = [];
  for (const [exerciseId, m] of per) {
    if (m.size < minSessions) continue;
    const list = [...m.values()].sort((a, b) => a.t - b.t);
    const first = list[0].v, last = list[list.length - 1].v;
    const changePct = ((last - first) / first) * 100;
    out.push({ exerciseId, first, last, changePct, sessions: m.size, verdict: changePct > 1 ? 'progressed' : changePct < -1 ? 'regressed' : 'stalled' });
  }
  return out.sort((a, b) => b.changePct - a.changePct);
}

/**
 * Weekly hard sets per muscle aimed at, by phase type. These are the ranges commonly
 * used in practice (about 10-20 sets to grow, 6-12 to keep or build strength), not
 * personal targets.
 */
export function muscleTarget(phase?: Phase | null): [number, number] {
  return !phase || phase.type === 'hypertrophy' || phase.type === 'bulk' ? [10, 20] : [6, 12];
}

/** Mean weekly sets per muscle over the weeks given, against the target band. */
export function muscleBalance(weeks: WeekStats[], target: [number, number]): { muscle: Muscle; perWeek: number; status: 'under' | 'in' | 'over' }[] {
  if (!weeks.length) return [];
  const sum = new Map<Muscle, number>();
  for (const w of weeks) for (const [m, v] of Object.entries(w.muscleSets) as [Muscle, number][]) sum.set(m, (sum.get(m) ?? 0) + v);
  return [...sum].map(([muscle, v]) => {
    const perWeek = v / weeks.length;
    return { muscle, perWeek, status: perWeek < target[0] ? 'under' as const : perWeek > target[1] ? 'over' as const : 'in' as const };
  }).sort((a, b) => b.perWeek - a.perWeek);
}

/** Start date of a named period ending today. */
export function periodStart(kind: '4w' | '3m' | 'year', today: string): string {
  return kind === '4w' ? addDays(weekStart(today), -21) : kind === '3m' ? addDays(today, -91) : addDays(today, -364);
}

export const weeksBetween = (from: string, to: string) => Math.max(1, Math.ceil((daysBetween(from, to) + 1) / 7));

// --- Holds ---

/**
 * Next target for a hold exercise: when every hold of the last session reached the
 * target time, add 5 seconds; otherwise keep the target. Without a target, aim 5 s
 * past the shortest last hold.
 */
export function suggestHold(last: SetEntry[], targetSec?: number | null): { sec: number; rule: string } | null {
  const holds = last.filter((s) => s.done && (s.holdSec ?? 0) > 0).map((s) => s.holdSec!);
  if (!holds.length) return null;
  const min = Math.min(...holds);
  if (!targetSec) return { sec: Math.round(min + 5), rule: `No target set: aim 5 s past your shortest last hold (${Math.round(min)} s).` };
  if (min >= targetSec) return { sec: targetSec + 5, rule: `Every hold reached ${targetSec} s last time, so aim for ${targetSec + 5} s.` };
  return { sec: targetSec, rule: `Your shortest hold was ${Math.round(min)} s: keep aiming for ${targetSec} s.` };
}
