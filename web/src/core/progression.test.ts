import { describe, expect, it } from 'vitest';
import { parseRange, suggestNext } from './progression';
import type { SetEntry } from './types';

const set = (weight: number, reps: number, rir: number | null = 2, i = 0): SetEntry =>
  ({ id: String(i) + weight + reps, sessionId: 's', exerciseId: 'e', order: i, weight, reps, rir, done: true });

describe('double progression', () => {
  it('parses rep ranges', () => {
    expect(parseRange('6-10')).toEqual([6, 10]);
    expect(parseRange('8–12')).toEqual([8, 12]);
    expect(parseRange('10')).toEqual([10, 10]);
    expect(parseRange('')).toBeNull();
  });
  it('adds load when every top set reached the top at the target RIR', () => {
    const s = suggestNext([set(80, 10, 2), set(80, 10, 3, 1), set(70, 12, 2, 2)], [6, 10], 2, 2.5)!;
    expect(s).toMatchObject({ weight: 82.5, reps: 6 });
    expect(s.basis).toHaveLength(2); // the lighter back-off set is not used
    expect(s.rule).toContain('add 2.5 kg');
  });
  it('keeps the load when the top was reached too close to failure', () => {
    expect(suggestNext([set(80, 10, 0)], [6, 10], 2, 2.5)).toMatchObject({ weight: 80, reps: 10 });
  });
  it('aims for the bottom after a set below the range, else one more rep', () => {
    expect(suggestNext([set(80, 7), set(80, 5, 2, 1)], [6, 10], 2, 2.5)).toMatchObject({ weight: 80, reps: 6 });
    expect(suggestNext([set(80, 8), set(80, 7, 2, 1)], [6, 10], 2, 2.5)).toMatchObject({ weight: 80, reps: 8 });
    expect(suggestNext([], [6, 10], 2, 2.5)).toBeNull();
  });
  it('treats a missing RIR as meeting the target', () => {
    expect(suggestNext([set(60, 12, null)], [8, 12], 2, 1)).toMatchObject({ weight: 61, reps: 8 });
  });
});
