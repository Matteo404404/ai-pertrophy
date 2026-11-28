import type { CardioRound } from './types';

/** A round plan: work and rest per round; no rest follows the last round. */
export interface RoundPlan { rounds: number; workSec: number; restSec: number }

export const planSeconds = (p: RoundPlan) => Math.max(0, p.rounds * p.workSec + (p.rounds - 1) * p.restSec);

export function roundsFromPlan(p: RoundPlan): CardioRound[] {
  return Array.from({ length: p.rounds }, (_, i) => ({ workSec: p.workSec, restSec: i < p.rounds - 1 && p.restSec > 0 ? p.restSec : null, values: null }));
}

/** Minutes of a list of rounds, rounded up to the next minute. */
export const roundsMinutes = (rs: CardioRound[]) => Math.ceil(rs.reduce((a, r) => a + r.workSec + (r.restSec ?? 0), 0) / 60);

export interface TimerState { phase: 'work' | 'rest' | 'done'; round: number; secLeft: number }

/** Where the timer is after elapsedMs: derived from time only, so it is right again whenever the app is looked at. */
export function timerAt(p: RoundPlan, elapsedMs: number): TimerState {
  const e = Math.max(0, elapsedMs) / 1000;
  let t = 0;
  for (let i = 0; i < p.rounds; i++) {
    if (e < t + p.workSec) return { phase: 'work', round: i + 1, secLeft: Math.ceil(t + p.workSec - e) };
    t += p.workSec;
    if (i < p.rounds - 1) {
      if (e < t + p.restSec) return { phase: 'rest', round: i + 1, secLeft: Math.ceil(t + p.restSec - e) };
      t += p.restSec;
    }
  }
  return { phase: 'done', round: p.rounds, secLeft: 0 };
}

export type Cue = 'work' | 'rest' | 'tick' | 'done';

/**
 * Every sound of a plan as seconds from its start: a cue where each work or rest phase
 * begins, a tick on each of the last three seconds of a phase, and one at the end. The
 * whole list is scheduled on the audio clock when the timer starts, so the sounds do not
 * depend on timers that a phone slows down with the screen off.
 */
export function cueSchedule(p: RoundPlan): { at: number; cue: Cue }[] {
  const out: { at: number; cue: Cue }[] = [];
  let t = 0;
  const phase = (len: number, cue: 'work' | 'rest') => {
    if (len <= 0) return;
    out.push({ at: t, cue });
    for (const k of [3, 2, 1]) if (len > k) out.push({ at: t + len - k, cue: 'tick' });
    t += len;
  };
  for (let i = 0; i < p.rounds; i++) {
    phase(p.workSec, 'work');
    if (i < p.rounds - 1) phase(p.restSec, 'rest');
  }
  out.push({ at: t, cue: 'done' });
  return out;
}

/** Elapsed time of a timer that can be paused: time banked before plus the current run. */
export const timerElapsed = (s: { base: number; startedAt: number | null }, now: number) => s.base + (s.startedAt != null ? now - s.startedAt : 0);

/** Mean of one per-round value over the rounds that have it. */
export function roundMean(rs: CardioRound[], key: string): number | null {
  const v = rs.map((r) => r.values?.[key]).filter((x): x is number => typeof x === 'number');
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
