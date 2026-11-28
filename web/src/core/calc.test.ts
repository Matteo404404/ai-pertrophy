import { describe, expect, it } from 'vitest';
import { oneRm, platesPerSide, warmups } from './calc';

describe('calculators', () => {
  it('estimates 1RM with Epley and Brzycki', () => {
    const r = oneRm(100, 5)!;
    expect(r.epley).toBeCloseTo(116.67, 2);
    expect(r.brzycki).toBeCloseTo(112.5, 2);
    expect(oneRm(100, 8, 2)!.epley).toBeCloseTo(133.33, 2);
    expect(oneRm(100, 11, 2)).toBeNull();
  });
  it('loads plates per side', () => {
    expect(platesPerSide(100, 20)).toEqual({ perSide: [25, 15], loaded: 100, remainder: 0 });
    expect(platesPerSide(61, 20)).toEqual({ perSide: [20], loaded: 60, remainder: 1 });
    expect(platesPerSide(102.5, 20, [20, 10, 1.25])).toEqual({ perSide: [20, 20, 1.25], loaded: 102.5, remainder: 0 });
    expect(platesPerSide(15, 20).remainder).toBe(-5);
  });
  it('ramps warm-ups to the working weight', () => {
    expect(warmups(100)).toEqual([{ weight: 20, reps: 10 }, { weight: 40, reps: 8 }, { weight: 60, reps: 5 }, { weight: 80, reps: 3 }]);
    expect(warmups(40)).toEqual([{ weight: 20, reps: 10 }, { weight: 22.5, reps: 5 }, { weight: 30, reps: 3 }]);
    expect(warmups(20)).toEqual([]);
  });
});
