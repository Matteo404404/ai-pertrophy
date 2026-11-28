import { daysBetween } from './dates';
import type { E1rmPoint } from './metrics';
import { linearFit } from './stats';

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
