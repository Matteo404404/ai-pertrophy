import { describe, expect, it } from 'vitest';
import { addDays, weekStart } from './dates';
import {
  bodyweightTrend, e1rm, e1rmSeries, epley, isHardSet, isRepPR, repRecords, weeklyRate, weeklySets,
} from './metrics';
import type { Exercise, Session, SetEntry } from './types';

const session = (id: string, date: string): Session => ({ id, date, startedAt: 0 });
const set = (p: Partial<SetEntry> & { id: string; sessionId: string }): SetEntry => ({
  exerciseId: 'bench', order: 0, weight: 100, reps: 5, rir: null, done: true, ...p,
});

describe('dates', () => {
  it('finds the Monday of a week', () => {
    expect(weekStart('2026-11-28')).toBe('2026-11-23'); // Saturday
    expect(weekStart('2026-11-23')).toBe('2026-11-23'); // Monday
    expect(weekStart('2026-11-29')).toBe('2026-11-23'); // Sunday
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('estimated 1RM', () => {
  it('uses Epley', () => {
    expect(epley(100, 1)).toBe(100);
    expect(epley(100, 10)).toBeCloseTo(133.33, 2);
    expect(epley(100, 13)).toBeNull();
    expect(epley(0, 5)).toBeNull();
  });
  it('adds RIR to reps', () => {
    expect(e1rm(100, 8, 2)).toBeCloseTo(epley(100, 10)!, 6);
    expect(e1rm(100, 8, null)).toBeCloseTo(epley(100, 8)!, 6);
    expect(e1rm(100, 10, 3)).toBeNull(); // 13 reps to failure is out of range
  });
});

describe('records', () => {
  const sessions = new Map([['a', session('a', '2026-01-01')], ['b', session('b', '2026-01-08')]]);
  const sets = [
    set({ id: '1', sessionId: 'a', weight: 100, reps: 5 }),
    set({ id: '2', sessionId: 'a', weight: 90, reps: 8, order: 1 }),
    set({ id: '3', sessionId: 'b', weight: 105, reps: 3 }),
    set({ id: '4', sessionId: 'b', weight: 200, reps: 1, done: false }),
  ];
  it('builds a rep-max table counting sets of at least r reps', () => {
    const recs = repRecords(sets, sessions, 10);
    const w = Object.fromEntries(recs.map((r) => [r.reps, r.weight]));
    expect(w).toEqual({ 1: 105, 2: 105, 3: 105, 4: 100, 5: 100, 6: 90, 7: 90, 8: 90 });
    expect(recs.find((r) => r.reps === 3)!.date).toBe('2026-01-08');
  });
  it('flags a set that beats all earlier sets at the same or more reps', () => {
    expect(isRepPR(set({ id: 'n', sessionId: 'b', weight: 95, reps: 8 }), sets)).toBe(true);
    expect(isRepPR(set({ id: 'n', sessionId: 'b', weight: 90, reps: 8 }), sets)).toBe(false);
    expect(isRepPR(set({ id: 'n', sessionId: 'b', weight: 99, reps: 4 }), sets)).toBe(false);
  });
  it('keeps the best e1RM per day', () => {
    const s = e1rmSeries(sets, sessions);
    expect(s.map((p) => p.date)).toEqual(['2026-01-01', '2026-01-08']);
    expect(s[0].value).toBeCloseTo(116.67, 2); // 100 x 5 beats 90 x 8 (114)
  });
});

describe('weekly fractional sets', () => {
  const exercises = new Map<string, Exercise>([
    ['bench', { id: 'bench', name: 'Bench', primary: ['chest'], secondary: ['triceps', 'front_delts'] }],
    ['row', { id: 'row', name: 'Row', primary: ['upper_back', 'lats'], secondary: ['biceps', 'lats'] }],
  ]);
  const sessions = new Map([
    ['mon', session('mon', '2026-11-23')], ['sun', session('sun', '2026-11-29')],
    ['next', session('next', '2026-11-30')],
  ]);
  const sets = [
    set({ id: '1', sessionId: 'mon' }), set({ id: '2', sessionId: 'mon', rir: 2 }),
    set({ id: '3', sessionId: 'sun', exerciseId: 'row' }),
    set({ id: '4', sessionId: 'sun', rir: 6 }), // too far from failure
    set({ id: '5', sessionId: 'next' }), // next week
    set({ id: '6', sessionId: 'mon', done: false }),
  ];
  it('counts primary as 1 and secondary as 0.5, once per muscle', () => {
    expect(weeklySets(sets, sessions, exercises, '2026-11-26')).toEqual({
      chest: 2, triceps: 1, front_delts: 1, upper_back: 1, lats: 1, biceps: 0.5,
    });
  });
  it('defines hard sets by RIR', () => {
    expect(isHardSet(set({ id: 'x', sessionId: 'mon', rir: 4 }))).toBe(true);
    expect(isHardSet(set({ id: 'x', sessionId: 'mon', rir: 5 }))).toBe(false);
  });
});

describe('bodyweight trend', () => {
  it('smooths toward new weigh-ins and handles gaps', () => {
    const pts = bodyweightTrend([
      { id: 'a', date: '2026-01-01', kg: 80 },
      { id: 'b', date: '2026-01-02', kg: 81 },
      { id: 'c', date: '2026-01-02', kg: 79 }, // same day, averaged to 80
      { id: 'd', date: '2026-01-12', kg: 78 },
    ]);
    expect(pts.map((p) => p.trend)).toEqual([80, 80, expect.any(Number)]);
    // 10-day gap: k = 1 - 0.9^10 = 0.6513
    expect(pts[2].trend).toBeCloseTo(80 - 2 * (1 - 0.9 ** 10), 6);
  });
  it('reports a weekly rate only over at least a week', () => {
    const start = '2026-01-01';
    const pts = bodyweightTrend(
      Array.from({ length: 29 }, (_, i) => ({ id: String(i), date: addDays(start, i), kg: 80 - i * 0.05 })),
    );
    const rate = weeklyRate(pts)!;
    expect(rate).toBeLessThan(0);
    expect(rate).toBeGreaterThan(-0.35 - 0.05); // the trend lags the true -0.35 kg/week
    expect(weeklyRate(pts.slice(0, 3))).toBeNull();
  });
});
