import type { WaterEntry } from '../core/types';

/** Total millilitres on a day, ignoring deleted entries. */
export function waterOn(entries: WaterEntry[], date: string): number {
  return entries.filter((e) => e.date === date && !e.deleted).reduce((a, e) => a + e.ml, 0);
}
