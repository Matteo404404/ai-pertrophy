import type { Exercise, Muscle, Template, TemplateItem } from './types';
import { parseRange } from './progression';

/** Labels 1, 2A, 2B ...: consecutive items sharing a superset group get letters. */
export function itemLabels(items: TemplateItem[]): string[] {
  const out: string[] = [];
  let n = 0;
  items.forEach((it, i) => {
    const prev = items[i - 1], next = items[i + 1];
    const inGroup = !!it.superset && ((prev && prev.superset === it.superset) || (next && next.superset === it.superset));
    const continues = inGroup && prev && prev.superset === it.superset;
    if (!continues) n++;
    if (!inGroup) return out.push(String(n));
    let letter = 0;
    for (let j = i - 1; j >= 0 && items[j].superset === it.superset; j--) letter++;
    out.push(`${n}${String.fromCharCode(65 + letter)}`);
  });
  return out;
}

/**
 * Summary of a template: working sets, total reps range (low and high end of each
 * item's range times its sets), mean RIR target over sets with one, and weekly-volume
 * sets per muscle (1 per primary, 0.5 per secondary, as in the volume view).
 */
export function breakdown(t: Template, exercises: Map<string, Exercise>) {
  let sets = 0, repsLo = 0, repsHi = 0, rirSum = 0, rirSets = 0;
  const muscles: Partial<Record<Muscle, number>> = {};
  for (const it of t.items) {
    sets += it.sets;
    const r = parseRange(it.reps);
    if (r) { repsLo += r[0] * it.sets; repsHi += r[1] * it.sets; }
    if (it.rir != null) { rirSum += it.rir * it.sets; rirSets += it.sets; }
    const ex = exercises.get(it.exerciseId);
    if (!ex) continue;
    for (const m of ex.primary) muscles[m] = (muscles[m] ?? 0) + it.sets;
    for (const m of ex.secondary) if (!ex.primary.includes(m)) muscles[m] = (muscles[m] ?? 0) + 0.5 * it.sets;
  }
  return { exercises: t.items.length, sets, repsLo, repsHi, avgRir: rirSets ? rirSum / rirSets : null, muscles };
}
