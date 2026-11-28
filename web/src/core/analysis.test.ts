import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import { plateau } from './analysis';
import { linearFit, t975, welch } from './stats';

const series = (vals: number[], every = 4) => vals.map((value, i) => ({ date: addDays('2026-09-01', i * every), value }));

describe('statistics', () => {
  it('fits a line with an interval', () => {
    const f = linearFit([0, 1, 2, 3, 4], [1, 3, 5, 7, 9]);
    expect(f.slope).toBeCloseTo(2, 9);
    expect(f.high - f.low).toBeCloseTo(0, 9); // a perfect fit has no spread
    expect(t975(10)).toBe(2.228);
  });
  it('gives a Welch interval for a difference of means', () => {
    const w = welch([7, 7.5, 6.5, 7, 7.2], [7.8, 8, 7.6, 8.2, 7.9]);
    expect(w.diff).toBeCloseTo(0.86, 2);
    expect(w.low).toBeGreaterThan(0);
  });
});

describe('plateau', () => {
  it('needs 6 sessions over 3 weeks', () => {
    expect(plateau(series([100, 101, 102]))).toMatchObject({ status: 'not_enough', n: 3 });
    expect(plateau(series([100, 101, 102, 103, 104, 105], 2)).status).toBe('not_enough'); // only 10 days
  });
  it('calls a steady climb rising with its weekly slope', () => {
    const t = plateau(series([100, 101, 102.2, 102.9, 104.1, 105, 106.1, 106.8]));
    expect(t.status).toBe('rising');
    if (t.status === 'rising') expect(t.perWeek).toBeCloseTo(1.7, 0);
  });
  it('calls it flat only with the full window and an interval across zero', () => {
    expect(plateau(series([100, 101, 99.5, 100.5, 100, 99.8, 100.7, 100.1])).status).toBe('flat');
    expect(plateau(series([100, 101, 99.5, 100.5, 100, 99.8], 5)).status).toBe('unclear');
  });
});
