import type { SetEntry } from './types';

/** "6-10", "8–12" or "10" to [low, high]. */
export function parseRange(text?: string | null): [number, number] | null {
  const m = String(text ?? '').match(/(\d+)\s*(?:[-–to]+\s*(\d+))?/);
  if (!m) return null;
  const lo = Number(m[1]), hi = Number(m[2] ?? m[1]);
  return lo > 0 && hi >= lo ? [lo, hi] : null;
}

export interface Suggestion {
  weight: number;
  reps: number;
  /** the rule, in words, as shown to the user */
  rule: string;
  /** the sets it used */
  basis: SetEntry[];
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/**
 * Double progression on the heaviest sets of the last session of an exercise:
 * - every one reached the top of the range with at least the target RIR: add one step
 *   of load and start again at the bottom of the range;
 * - the top was reached but closer to failure than the target: keep the load;
 * - a set fell below the bottom of the range: keep the load and aim for the bottom;
 * - otherwise keep the load and aim for one more rep than the weakest set.
 * Sets without RIR count as meeting the target.
 */
export function suggestNext(last: SetEntry[], range: [number, number], rirTarget: number, step: number): Suggestion | null {
  const done = last.filter((s) => s.done && s.reps > 0);
  if (!done.length) return null;
  const [lo, hi] = range;
  const weight = Math.max(...done.map((s) => s.weight));
  const top = done.filter((s) => s.weight === weight);
  const minReps = Math.min(...top.map((s) => s.reps));
  const easyEnough = top.every((s) => s.rir == null || s.rir >= rirTarget);
  const r = `${lo}–${hi} reps at ${rirTarget} RIR`;
  if (minReps >= hi && easyEnough) {
    return { weight: weight + step, reps: lo, basis: top,
      rule: `All ${top.length} sets at ${fmt(weight)} kg reached ${hi} reps (top of ${r}), so add ${fmt(step)} kg and start again at ${lo} reps.` };
  }
  if (minReps >= hi) {
    return { weight, reps: hi, basis: top,
      rule: `You reached ${hi} reps but with fewer than ${rirTarget} reps in reserve, so stay at ${fmt(weight)} kg until ${hi} reps feel like ${rirTarget} RIR.` };
  }
  if (minReps < lo) {
    return { weight, reps: lo, basis: top,
      rule: `A set fell below ${lo} reps (range ${r}), so keep ${fmt(weight)} kg and aim for ${lo}.` };
  }
  return { weight, reps: minReps + 1, basis: top,
    rule: `Inside the range (${r}): keep ${fmt(weight)} kg and add a rep to your weakest set, ${minReps} → ${minReps + 1}.` };
}
