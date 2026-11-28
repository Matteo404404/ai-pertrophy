import type { ProgressionRule, SetEntry } from './types';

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
  /** reps in reserve to aim for, when the rule sets one */
  rir?: number;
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

export interface WeekContext { week: number; weeks: number; deloadWeek?: number | null }

/** RIR for a week of a ramp from `from` to `to` across the weeks before the deload week. */
export function rampRir(from: number, to: number, ctx: WeekContext): number {
  const n = Math.max(1, ctx.deloadWeek && ctx.deloadWeek <= ctx.weeks ? ctx.weeks - 1 : ctx.weeks);
  const w = Math.min(Math.max(1, ctx.week), n);
  return Math.round(from + ((to - from) * (w - 1)) / Math.max(1, n - 1));
}

/**
 * The next sets under a program's rule for this exercise and week. The deload week
 * keeps the load at the bottom of the range (sets are halved and RIR raised when it
 * starts). Without a rule, double progression with the template's range.
 */
export function ruleSuggestion(rule: ProgressionRule | null | undefined, last: SetEntry[], range: [number, number], rirTarget: number, step: number, ctx?: WeekContext | null): Suggestion | null {
  const done = last.filter((s) => s.done && s.reps > 0);
  if (!done.length) return null;
  const top = Math.max(...done.map((s) => s.weight));
  if (ctx && ctx.deloadWeek === ctx.week) {
    return { weight: top, reps: range[0], rir: rirTarget + 2, basis: done.filter((s) => s.weight === top),
      rule: `Deload week ${ctx.week}: same load (${fmt(top)} kg), half the sets, ${range[0]} reps with 2 more reps in reserve.` };
  }
  if (rule?.kind === 'load') {
    const basis = done.filter((s) => s.weight === top);
    const reps = Math.min(...basis.map((s) => s.reps));
    return { weight: top + rule.step, reps, rir: rirTarget, basis,
      rule: `Fixed load step: add ${fmt(rule.step)} kg to last time's ${fmt(top)} kg and keep ${reps} reps.` };
  }
  if (rule?.kind === 'rir' && ctx) {
    const rir = rampRir(rule.from, rule.to, ctx);
    const s = suggestNext(done, range, rir, step);
    return s && { ...s, rir, rule: `Week ${ctx.week}: reps in reserve ramp from ${rule.from} to ${rule.to}, so aim for ${rir} RIR. ${s.rule}` };
  }
  const lo = rule?.kind === 'double' && rule.low ? rule.low : range[0];
  const hi = rule?.kind === 'double' && rule.high ? rule.high : range[1];
  const s = suggestNext(done, [lo, Math.max(lo, hi)], rirTarget, rule?.kind === 'double' && rule.step ? rule.step : step);
  return s && { ...s, rir: rirTarget };
}
