import { describe, expect, it } from 'vitest';
import { manualSleepRecord, sleepByMonth, sleepStats } from './sleep';
import { sleepByNight } from '../health/core';
import type { HealthRecord } from './types';

const H = 3_600_000;
const night = (date: string, hours: number, extra: Partial<HealthRecord> = {}): HealthRecord => {
  const end = new Date(date + 'T07:00:00').getTime();
  return { id: 'n' + date, kind: 'sleep', date, start: end - hours * H, end, source: 'health-connect', origin: 'a', ...extra };
};
const days = (n: number, hours: (i: number) => number = () => 7) => Array.from({ length: n }, (_, i) => night(new Date(Date.UTC(2026, 10, 28 - i)).toISOString().slice(0, 10), hours(i)));

describe('sleep stats', () => {
  it('averages 7 and 30 nights only with enough nights, and finds best and worst', () => {
    const s = sleepStats(sleepByNight(days(40, (i) => (i === 3 ? 5 : i === 9 ? 9 : 7))));
    expect(s.last!.date).toBe('2026-11-28');
    expect(s.avg7).toBeCloseTo((6 * 7 + 5) / 7, 5);
    expect(s.avg30).toBeCloseTo((28 * 7 + 5 + 9) / 30, 5);
    expect(s.best!.date).toBe('2026-11-19');
    expect(s.worst!.date).toBe('2026-11-25');
    const few = sleepStats(sleepByNight(days(2)));
    expect(few).toMatchObject({ avg7: null, avg30: null, efficiency: null, stages: null });
    expect(sleepStats([]).last).toBeNull();
  });
  it('uses efficiency only where a source gives it, and stage shares over staged nights', () => {
    const list = [night('2026-11-28', 8, { efficiency: 90, stageMin: { deep: 60, rem: 120, light: 240, awake: 60 } }), night('2026-11-27', 8, { efficiency: 80 }), night('2026-11-26', 8)];
    const s = sleepStats(sleepByNight(list));
    expect(s.efficiency).toEqual({ pct: 85, nights: 2 });
    expect(s.stages!.nights).toBe(1);
    expect(s.stages!.deep).toBeCloseTo(100 * 60 / (8 * 60), 5);
  });
  it('averages per month', () => {
    const m = sleepByMonth(sleepByNight([night('2026-10-30', 6), night('2026-11-02', 8), night('2026-11-03', 7)]));
    expect(m.map((x) => [x.month, x.nights, x.avgHours])).toEqual([['2026-11', 2, 7.5], ['2026-10', 1, 6]]);
  });
});

describe('manual sleep', () => {
  it('puts a late bed time on the day before and caps the time asleep', () => {
    const r = manualSleepRecord({ date: '2026-11-28', bed: '23:30', wake: '07:00', asleepMin: 500, quality: 4, efficiency: 92 }, 'id')!;
    expect((r.end! - r.start!) / 60000).toBe(450);
    expect(r.asleepMin).toBe(450);
    expect(r).toMatchObject({ source: 'manual', quality: 4, efficiency: 92, date: '2026-11-28' });
    expect(manualSleepRecord({ date: '2026-11-28', bed: '00:30', wake: '07:00' }, 'id')!.asleepMin).toBe(390);
  });
  it('rejects bad times and drops out-of-range scores', () => {
    expect(manualSleepRecord({ date: '2026-11-28', bed: '25:00', wake: '07:00' }, 'id')).toBeNull();
    expect(manualSleepRecord({ date: 'x', bed: '23:00', wake: '07:00' }, 'id')).toBeNull();
    const r = manualSleepRecord({ date: '2026-11-28', bed: '23:00', wake: '07:00', quality: 9, efficiency: 140 }, 'id')!;
    expect(r.quality).toBeUndefined();
    expect(r.efficiency).toBeUndefined();
  });
});
