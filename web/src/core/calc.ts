import { MAX_E1RM_REPS } from './metrics';

/** Epley and Brzycki estimates on reps to failure (reps + RIR); null beyond 12 reps. */
export function oneRm(weight: number, reps: number, rir = 0): { epley: number; brzycki: number } | null {
  const r = reps + Math.max(0, rir);
  if (!(weight > 0) || r < 1 || r > MAX_E1RM_REPS) return null;
  return { epley: r === 1 ? weight : weight * (1 + r / 30), brzycki: (weight * 36) / (37 - r) };
}

export const DEFAULT_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

/**
 * Plates for each side of a bar to reach a target, heaviest first, from the plates
 * available (as many pairs as needed). remainder > 0 when the target cannot be hit.
 */
export function platesPerSide(target: number, bar: number, plates: number[] = DEFAULT_PLATES) {
  let side = Math.round(((target - bar) / 2) * 1000) / 1000;
  const out: number[] = [];
  if (side < 0) return { perSide: out, loaded: bar, remainder: Math.round((target - bar) * 1000) / 1000 };
  for (const p of [...plates].sort((a, b) => b - a)) {
    while (side >= p - 1e-9) { out.push(p); side = Math.round((side - p) * 1000) / 1000; }
  }
  const loaded = bar + 2 * out.reduce((a, b) => a + b, 0);
  return { perSide: out, loaded, remainder: Math.round((target - loaded) * 1000) / 1000 };
}

/**
 * Warm-up ramp before a working weight, a common scheme: empty bar x 10, then 40%,
 * 60% and 80% of the working weight for 8, 5 and 3 reps, rounded down to the load
 * step and never below the bar. Steps that would repeat a lower weight are dropped.
 */
export function warmups(working: number, bar = 20, step = 2.5): { weight: number; reps: number }[] {
  const out = [{ weight: bar, reps: 10 }];
  for (const [pct, reps] of [[0.4, 8], [0.6, 5], [0.8, 3]] as const) {
    const w = Math.max(bar, Math.floor((working * pct) / step) * step);
    if (w > out[out.length - 1].weight && w < working) out.push({ weight: w, reps });
  }
  return working > bar ? out : [];
}
