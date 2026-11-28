import { daysBetween } from './dates';
import type { CycleEntry } from './types';

/**
 * Day of the current cycle (day 1 = the last logged period start) and the lengths of
 * past cycles between consecutive starts. The average needs at least 2 complete cycles.
 */
export function cycleInfo(entries: CycleEntry[], today: string) {
  const starts = [...new Set(entries.filter((e) => !e.deleted && e.date <= today).map((e) => e.date))].sort();
  if (!starts.length) return null;
  const lengths = starts.slice(1).map((d, i) => daysBetween(starts[i], d));
  const recent = lengths.slice(-6);
  return {
    day: daysBetween(starts[starts.length - 1], today) + 1,
    lastStart: starts[starts.length - 1],
    lengths,
    average: recent.length >= 2 ? recent.reduce((a, b) => a + b, 0) / recent.length : null,
    averageOf: recent.length,
  };
}
