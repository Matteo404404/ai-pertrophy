import { describe, expect, it } from 'vitest';
import { bodyFatPoints, weightSummary } from './bodyweight';
import { addDays } from './dates';
import { bodyweightTrend } from './metrics';
import type { WeighIn } from './types';

const T = '2026-11-28';
const w = (offset: number, kg: number): WeighIn => ({ id: 'w' + offset, date: addDays(T, offset), kg });

describe('weight summary', () => {
  it('counts weigh-in days in 30 days, per week over 28 days, and the all-time change', () => {
    const list = Array.from({ length: 60 }, (_, i) => w(-59 + i, 80 + (i % 2 ? 0.4 : -0.4))).filter((_, i) => i % 3 !== 0); // two days in three
    const s = weightSummary(bodyweightTrend(list), T);
    expect(s.days30).toBe(list.filter((x) => x.date >= addDays(T, -29)).length);
    expect(s.perWeek).toBeCloseTo(list.filter((x) => x.date >= addDays(T, -27)).length / 4, 5);
    expect(s.allTime!.days).toBeGreaterThan(50);
    expect(s.allTime!.kg).toBeCloseTo(s.trend! - list[0].kg, 5);
  });
  it('measures the swing around the previous trend, only with 14 weigh-ins', () => {
    const flat = Array.from({ length: 30 }, (_, i) => w(-29 + i, i % 2 ? 80.5 : 79.5));
    const s = weightSummary(bodyweightTrend(flat), T);
    expect(s.swing!.n).toBe(29);
    expect(s.swing!.sd).toBeGreaterThan(0.4);
    expect(s.swing!.sd).toBeLessThan(0.6);
    expect(weightSummary(bodyweightTrend(flat.slice(0, 10)), T).swing).toBeNull();
  });
  it('gives a weekly rate from the smoothed trend and nothing for a single weigh-in', () => {
    const rising = Array.from({ length: 29 }, (_, i) => w(-28 + i, 80 + i * 0.1));
    const s = weightSummary(bodyweightTrend(rising), T);
    expect(s.rate14!).toBeGreaterThan(0.3);
    expect(s.rate14!).toBeLessThan(0.7);
    const one = weightSummary(bodyweightTrend([w(0, 80)]), T);
    expect(one).toMatchObject({ rate14: null, allTime: null, swing: null, perWeek: null, days30: 1 });
    expect(weightSummary([], T).trend).toBeNull();
  });
});

describe('body fat checkpoints', () => {
  it('merges logged values and Health Connect readings, logged first', () => {
    const p = bodyFatPoints(
      [{ id: 'm', date: '2026-11-01', site: 'body_fat', value: 15, unit: '%' }, { id: 'x', date: '2026-11-02', site: 'waist', value: 80, unit: 'cm' }],
      [{ id: 'h1', kind: 'bodyFat', date: '2026-11-01', value: 16, source: 'health-connect' }, { id: 'h2', kind: 'bodyFat', date: '2026-10-01', value: 17, source: 'health-connect' }]);
    expect(p).toEqual([{ date: '2026-10-01', pct: 17, source: 'health-connect' }, { date: '2026-11-01', pct: 15, source: 'logged' }]);
  });
});
