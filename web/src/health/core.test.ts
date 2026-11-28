import { describe, expect, it } from 'vitest';
import type { HealthRecord, WeighIn } from '../core/types';
import { band, baseline, daily, dailyWithSource, dedupSleep, mapRecords, mergeWeighins, oneSourcePerDay, originsOf, recentMean, sleepByNight, summarizeSleep } from './core';

const H = 3_600_000;
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const t = (iso: string) => Date.parse(iso);

describe('mapping Health Connect records', () => {
  it('maps sleep to the wake-up day and keeps stages', () => {
    const { health } = mapRecords('sleep', [{
      id: 'a', start: t('2026-11-27T23:00:00Z'), end: t('2026-11-28T07:00:00Z'), origin: 'com.fitbit.FitbitMobile',
      title: null, stages: [{ start: t('2026-11-27T23:00:00Z'), end: t('2026-11-28T01:00:00Z'), stage: 5 }],
    }], utcDay);
    expect(health[0]).toMatchObject({ id: 'hc-a', kind: 'sleep', date: '2026-11-28', origin: 'com.fitbit.FitbitMobile' });
    expect(health[0].stages).toHaveLength(1);
  });
  it('maps values and daily aggregates with stable ids', () => {
    const rhr = mapRecords('restingHeartRate', [{ id: 'r', start: t('2026-11-28T06:00:00Z'), end: 0, bpm: 52 }], utcDay).health[0];
    expect(rhr).toMatchObject({ id: 'hc-r', kind: 'restingHr', value: 52 });
    const hrv = mapRecords('hrv', [{ id: 'v', start: t('2026-11-28T06:00:00Z'), rmssdMs: 48.5 }], utcDay).health[0];
    expect(hrv).toMatchObject({ kind: 'hrv', value: 48.5 });
    const steps = mapRecords('steps', [{ date: '2026-11-28', steps: 9120, origins: ['com.fitbit.FitbitMobile', 'android'] }]).health[0];
    expect(steps).toMatchObject({ id: 'hc-steps-2026-11-28', value: 9120, origin: 'com.fitbit.FitbitMobile, android' });
    const empty = mapRecords('activeCalories', [{ date: '2026-11-28', kcal: null }]).health;
    expect(empty).toHaveLength(0); // no data is not zero
  });
  it('maps weight to weigh-ins with source and origin', () => {
    const { weighins } = mapRecords('weight', [{ id: 'w', start: t('2026-11-28T07:00:00Z'), kg: 75.237, origin: 'com.tracked.mobile' }], utcDay);
    expect(weighins[0]).toEqual({ id: 'hc-w', date: '2026-11-28', kg: 75.24, source: 'health-connect', origin: 'com.tracked.mobile' });
  });
});

describe('sleep', () => {
  const s = (id: string, start: number, end: number, staged = false): HealthRecord => ({
    id, kind: 'sleep', date: '2026-11-28', start, end, source: 'health-connect',
    stages: staged ? [{ start, end: start + H, stage: 5 }, { start: start + H, end, stage: 4 }] : [],
  });
  it('keeps one session per night, preferring stage data then length', () => {
    const night = t('2026-11-27T23:00:00Z');
    const kept = dedupSleep([
      s('phone', night - H, night + 8 * H), // longer, no stages
      s('watch', night, night + 7 * H, true),
      s('nap', night + 14 * H, night + 15 * H),
    ]);
    expect(kept.map((r) => r.id)).toEqual(['watch', 'nap']);
  });
  it('sums asleep time from stages, else uses the session length', () => {
    const night = t('2026-11-27T23:00:00Z');
    const r = s('w', night, night + 7 * H, true);
    r.stages!.push({ start: night + 7 * H, end: night + 7.5 * H, stage: 1 });
    const sum = summarizeSleep(r);
    expect(sum.asleepMs).toBe(7 * H);
    expect(sum.stages).toMatchObject({ deep: H, light: 6 * H, awake: 0.5 * H });
    expect(summarizeSleep(s('x', night, night + 6 * H)).asleepMs).toBe(6 * H);
  });
});

describe('baselines', () => {
  const series = new Map<string, number>();
  for (let i = 1; i <= 28; i++) series.set(`2026-11-${String(i).padStart(2, '0')}`, i % 2 ? 50 : 60);
  it('uses the previous days only and needs enough data', () => {
    const b = baseline(series, '2026-11-29')!;
    expect(b.n).toBe(28);
    expect(b.mean).toBeCloseTo(55, 6);
    expect(band(b)[0]).toBeCloseTo(55 - b.sd, 6);
    expect(baseline(series, '2026-11-05')).toBeNull(); // only 4 earlier days
  });
  it('can work on the log scale for RMSSD', () => {
    const b = baseline(series, '2026-11-29', { log: true })!;
    expect(b.mean).toBeCloseTo(Math.sqrt(50 * 60), 6); // geometric mean
    const [lo, hi] = band(b, true);
    expect(lo * hi).toBeCloseTo(b.mean ** 2, 6);
  });
  it('reduces several readings per day to their median', () => {
    const recs: HealthRecord[] = [48, 52, 70].map((v, i) => ({ id: String(i), kind: 'restingHr', date: '2026-11-28', value: v, source: 'health-connect' }));
    expect(daily(recs, 'restingHr').get('2026-11-28')).toBe(52);
    expect(recentMean(new Map([['2026-11-27', 50], ['2026-11-28', 52]]), '2026-11-28')).toBeNull();
  });
});

describe('weigh-in merge', () => {
  const w = (id: string, date: string, kg: number, source?: WeighIn['source']): WeighIn => ({ id, date, kg, source });
  it('drops the Health Connect copy of a weigh-in already logged or imported', () => {
    const merged = mergeWeighins([
      w('hc1', '2026-11-28', 75.25, 'health-connect'),
      w('m1', '2026-11-28', 75.2),
      w('t1', '2026-11-27', 75.6, 'tracked'),
      w('hc2', '2026-11-27', 75.6, 'health-connect'),
      w('hc3', '2026-11-26', 75.9, 'health-connect'),
      w('m2', '2026-11-26', 76.4), // a different reading on the same day stays
    ]);
    expect(merged.map((x) => x.id)).toEqual(['m2', 'hc3', 't1', 'm1']);
  });
});

describe('one source per day', () => {
  const r = (id: string, date: string, value: number, origin: string): HealthRecord => ({ id, kind: 'restingHr', date, value, origin, source: 'health-connect' });
  const recs = [
    r('1', '2026-11-26', 56, 'com.fitbit.FitbitMobile'), r('2', '2026-11-27', 57, 'com.fitbit.FitbitMobile'),
    r('3', '2026-11-27', 81, 'com.google.android.apps.fitness'), r('4', '2026-11-28', 80, 'com.google.android.apps.fitness'),
    r('5', '2026-11-25', 55, 'com.fitbit.FitbitMobile'),
  ];
  it('never mixes sources on a day: the source with most days wins, else the only one there', () => {
    expect(originsOf(recs, 'restingHr')[0]).toEqual(['com.fitbit.FitbitMobile', 3]);
    const d = dailyWithSource(recs, 'restingHr');
    expect(d.get('2026-11-27')).toEqual({ value: 57, origin: 'com.fitbit.FitbitMobile' }); // not the median of 57 and 81
    expect(d.get('2026-11-28')).toEqual({ value: 80, origin: 'com.google.android.apps.fitness' });
  });
  it('uses the source the user prefers when it has data that day', () => {
    expect(daily(recs, 'restingHr', 'com.google.android.apps.fitness').get('2026-11-27')).toBe(81);
  });
  it('prefers the chosen source for overlapping sleep', () => {
    const t = Date.parse('2026-11-27T23:00:00Z');
    const a: HealthRecord = { id: 'fit', kind: 'sleep', date: '2026-11-28', start: t, end: t + 8 * H, origin: 'com.google.android.apps.fitness', source: 'health-connect', stages: [] };
    const b: HealthRecord = { id: 'fb', kind: 'sleep', date: '2026-11-28', start: t, end: t + 7 * H, origin: 'com.fitbit.FitbitMobile', source: 'health-connect',
      stages: [{ start: t, end: t + 7 * H, stage: 4 }] };
    expect(dedupSleep([a, b]).map((x) => x.id)).toEqual(['fb']); // stages beat length
    expect(dedupSleep([a, b], 'com.google.android.apps.fitness').map((x) => x.id)).toEqual(['fit']);
  });
});

describe('exercise sessions and nights', () => {
  const ex = (id: string, date: string, origin: string): HealthRecord => ({ id, kind: 'exercise', date, start: 0, end: 1, origin, source: 'health-connect' });
  it('keeps one source per day for exercise sessions', () => {
    const recs = [ex('a', '2026-11-28', 'fitbit'), ex('b', '2026-11-28', 'gfit'), ex('c', '2026-11-28', 'gfit'), ex('d', '2026-11-27', 'fitbit'), ex('e', '2026-11-26', 'gfit')];
    expect(oneSourcePerDay(recs, 'exercise').map((r) => r.id)).toEqual(['a', 'd', 'e']); // fitbit has most days; 26th only gfit
    expect(oneSourcePerDay(recs, 'exercise', 'gfit').map((r) => r.id)).toEqual(['b', 'c', 'd', 'e']); // the 27th has only fitbit
  });
  it('groups sleep sessions into one row per night with the parts counted', () => {
    const t = Date.parse('2026-11-26T23:00:00Z');
    const s = (id: string, start: number, hours: number): HealthRecord => ({ id, kind: 'sleep', date: '2026-11-27', start, end: start + hours * H, source: 'health-connect', origin: 'fitbit', stages: [] });
    const nights = sleepByNight([s('a', t, 1.9), s('b', t + 3 * H, 4.5)]);
    expect(nights).toHaveLength(1);
    expect(nights[0]).toMatchObject({ date: '2026-11-27', parts: 2, asleepMs: 6.4 * H });
  });
});

describe('sleep logged as minutes', () => {
  it('uses asleep and stage minutes when there is no timeline', () => {
    const r: HealthRecord = { id: 't', kind: 'sleep', date: '2026-01-05', start: 0, end: 465 * 60000, source: 'tracked', asleepMin: 420,
      stageMin: { deep: 80, rem: 95, light: 230, awake: 45 } };
    const s = summarizeSleep(r);
    expect(s.asleepMs).toBe(420 * 60000);
    expect(s.inBedMs).toBe(465 * 60000);
    expect(s.stages.deep).toBe(80 * 60000);
    expect(sleepByNight([r])[0].hasStages).toBe(true);
  });
});
