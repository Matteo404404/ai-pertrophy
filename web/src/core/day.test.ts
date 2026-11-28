import { describe, expect, it } from 'vitest';
import { mergeActivities } from './cardio';
import { dayMarks, monthGrid, shiftMonth } from './day';

describe('calendar', () => {
  it('marks training, cardio, other sessions and food per day', () => {
    const t = Date.parse('2026-11-20T10:00:00Z');
    const acts = mergeActivities(
      [{ id: 's', date: '2026-11-20', startedAt: t, endedAt: t + 3_600_000 }],
      [{ id: 'c', date: '2026-11-21', minutes: 20, type: 'bike' }],
      [{ id: 'y', kind: 'exercise', date: '2026-11-22', start: t + 2 * 86_400_000, end: t + 2 * 86_400_000 + 1_800_000, exerciseType: 83, source: 'health-connect' },
       { id: 'st', kind: 'exercise', date: '2026-11-23', start: t + 3 * 86_400_000, end: t + 3 * 86_400_000 + 1_800_000, exerciseType: 70, source: 'health-connect' }]);
    const m = dayMarks(acts, [{ id: 'f', date: '2026-11-21', name: 'x', grams: 1, kcal: 1, protein: 0, carbs: 0, fat: 0 }]);
    expect(m.get('2026-11-20')).toEqual({ training: true, cardio: false, other: false, food: false });
    expect(m.get('2026-11-21')).toEqual({ training: false, cardio: true, other: false, food: true });
    expect(m.get('2026-11-22')?.other).toBe(true); // yoga is not cardio
    expect(m.get('2026-11-23')?.training).toBe(true); // a watch strength session
  });
  it('lays out a month in six Monday-first weeks', () => {
    const g = monthGrid('2026-11-15');
    expect(g.length).toBe(42);
    expect(g[0]).toBe('2026-10-26'); // the Monday before 1 November
    expect(g).toContain('2026-11-30');
  });
});

describe('shiftMonth', () => {
  it('moves to the first day of the neighbouring month across years', () => {
    expect(shiftMonth('2026-01-31', -1)).toBe('2025-12-01');
    expect(shiftMonth('2026-12-15', 1)).toBe('2027-01-01');
    expect(shiftMonth('2026-03-31', 1)).toBe('2026-04-01');
  });
});
