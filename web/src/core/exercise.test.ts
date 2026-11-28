import { describe, expect, it } from 'vitest';
import { distribution, exerciseSessions, plateauFan, relativeSeries, repsAtLoad, sessionDeltas, setsPerDay, weeklyVolume } from './exercise';
import type { Session, SetEntry } from './types';

let n = 0;
const S = new Map<string, Session>([
  ['a', { id: 'a', date: '2026-11-02', startedAt: 1 }],
  ['b', { id: 'b', date: '2026-11-05', startedAt: 2 }],
  ['c', { id: 'c', date: '2026-11-10', startedAt: 3 }],
]);
const set = (sessionId: string, weight: number, reps: number, rir: number | null = 2, done = true): SetEntry =>
  ({ id: 's' + n++, sessionId, exerciseId: 'x', order: n, weight, reps, rir, done });
const sets = [set('a', 100, 8), set('a', 100, 7), set('b', 102.5, 8), set('b', 102.5, 8), set('b', 90, 5, 6), set('c', 105, 6, null), set('c', 60, 20, 0), set('c', 50, 3, 1, false)];
const rows = exerciseSessions(sets, S);

describe('exerciseSessions', () => {
  it('groups working sets by session with tonnage, reps, hard sets and best e1RM', () => {
    expect(rows.map((r) => r.date)).toEqual(['2026-11-02', '2026-11-05', '2026-11-10']);
    expect(rows[0].tonnage).toBe(1500);
    expect(rows[1].hardSets).toBe(2); // the 6 RIR set is not hard
    expect(rows[2].sets).toHaveLength(2); // the unfinished set is dropped
    expect(rows[0].bestE1rm).toBeCloseTo(100 * (1 + 10 / 30));
    expect(rows[2].bestE1rm).toBeCloseTo(105 * 1.2); // the 20-rep set has no e1RM
  });
});

describe('weeklyVolume', () => {
  it('sums by calendar week', () => {
    expect(weeklyVolume(rows)).toEqual([
      { week: '2026-11-02', hardSets: 4, tonnage: 1500 + 2 * 820 + 450 },
      { week: '2026-11-09', hardSets: 2, tonnage: 630 + 1200 },
    ]);
  });
});

describe('distribution', () => {
  it('bins reps and RIR, counting unknown RIR apart', () => {
    expect(distribution(sets, 'reps')).toEqual({ counts: [1, 5, 0, 1], unknown: 0, total: 7 });
    expect(distribution(sets, 'rir')).toEqual({ counts: [1, 4, 0, 1], unknown: 1, total: 7 });
  });
});

describe('repsAtLoad', () => {
  it('inverts Epley and stays inside its range', () => {
    expect(repsAtLoad(120, 100)).toBeCloseTo(6);
    expect(repsAtLoad(120, 120)).toBe(1);
    expect(repsAtLoad(120, 130)).toBeNull();
    expect(repsAtLoad(120, 60)).toBeNull(); // 30 reps
  });
});

describe('setsPerDay and sessionDeltas', () => {
  it('counts sets per day', () => {
    expect(setsPerDay(rows).get('2026-11-05')).toBe(3);
  });
  it('compares sets by position and flags a higher best e1RM', () => {
    const d = sessionDeltas(rows[1], rows[0]);
    expect(d.sets.map((s) => [s.reps, s.weight])).toEqual([[0, 2.5], [1, 2.5], [null, null]]);
    expect(d.progressed).toBe(true);
    expect(sessionDeltas(rows[0], undefined).progressed).toBe(false);
  });
});

describe('plateauFan', () => {
  const series = (vals: number[]) => vals.map((value, i) => ({ date: new Date(Date.UTC(2026, 0, 1 + i * 4)).toISOString().slice(0, 10), value }));
  it('needs the plateau minimum', () => {
    expect(plateauFan(series([100, 101, 102]))).toBeNull();
  });
  it('draws the fit through the data with the interval around it', () => {
    const f = plateauFan(series([100, 101, 102, 103, 104, 105, 106, 107]))!;
    expect(f.y0).toBeCloseTo(100);
    expect(f.y1).toBeCloseTo(107);
    expect(f.lo1).toBeLessThanOrEqual(f.y1 + 1e-9);
    expect(f.hi1).toBeGreaterThanOrEqual(f.y1 - 1e-9);
  });
});

describe('relativeSeries', () => {
  it('expresses values as percent change from the first on or after start', () => {
    expect(relativeSeries([{ date: '2026-01-01', value: 90 }, { date: '2026-02-01', value: 100 }, { date: '2026-03-01', value: 110 }], '2026-01-15'))
      .toEqual([{ date: '2026-02-01', value: 0 }, { date: '2026-03-01', value: 10 }]);
  });
});
