import { describe, expect, it } from 'vitest';
import { mergeActivities, fmtPace, paceSecPerKm, speedKmh, typeOfHc } from './cardio';
import { cardioSessions, maxHrFor, timeInZones, trendPer30, typeRecords, typeSeries, weeklyMinutes, weeklyPairs, weeklyZones, zoneOf } from './cardiostats';
import type { CardioEntry, HealthRecord } from './types';

const M = 60_000, t0 = new Date('2026-11-20T10:00:00').getTime();
const hc = (id: string, start: number, min: number, exerciseType: number, detail?: HealthRecord['detail']): HealthRecord =>
  ({ id, kind: 'exercise', date: '2026-11-20', start, end: start + min * M, exerciseType, source: 'health-connect', origin: 'com.fitbit.FitbitMobile', detail });

describe('cardio helpers', () => {
  it('computes pace and speed and formats a pace', () => {
    expect(paceSecPerKm(10, 50)).toBe(300);
    expect(speedKmh(10, 50)).toBe(12);
    expect(paceSecPerKm(null, 50)).toBeNull();
    expect(fmtPace(329.6)).toBe('5:30');
    expect(fmtPace(359.8)).toBe('6:00');
  });
  it('maps Health Connect types to cardio types', () => {
    expect(typeOfHc(56)).toBe('run');
    expect(typeOfHc(8)).toBe('bike');
    expect(typeOfHc(37)).toBe('walk');
    expect(typeOfHc(16)).toBeNull();
    expect(typeOfHc(0)).toBeNull();
  });
});

describe('cardio sessions', () => {
  it('counts a merged session once, with the device values filled in', () => {
    const c: CardioEntry = { id: 'c', date: '2026-11-20', start: t0, minutes: 30, type: 'run' };
    const w = hc('w', t0, 30, 56, { distanceM: 5000, hr: [[t0, 140], [t0 + M, 150]] });
    const list = cardioSessions(mergeActivities([], [c], [w, hc('other', t0 + 5 * M, 10, 70)]));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ type: 'run', distanceKm: 5, paceSecPerKm: 360, avgHr: 145, maxHr: 150 });
  });
  it('lists a stand-alone cardio session and not a strength one', () => {
    const list = cardioSessions(mergeActivities([], [], [hc('w', t0, 40, 16), hc('s', t0 + 3600_000, 40, 70)]));
    expect(list.map((s) => [s.id, s.type, s.minutes])).toEqual([['w', 'other', 40]]);
  });
});

describe('weekly minutes and zones', () => {
  const mk = (date: string, type: 'run' | 'bike', minutes: number, extra = {}) => ({ id: date + type, date, type, label: type, minutes, distanceKm: null, speedKmh: null, paceSecPerKm: null,
    avgWatts: null, maxWatts: null, avgHr: null, maxHr: null, hr: null, end: null, ...extra });
  it('sums minutes per week and type, with empty weeks', () => {
    const w = weeklyMinutes([mk('2026-11-17', 'run', 30), mk('2026-11-19', 'bike', 20), mk('2026-11-30', 'run', 10)], '2026-11-16', '2026-12-01');
    expect(w.map((x) => [x.week, x.total, x.byType])).toEqual([['2026-11-16', 50, { run: 30, bike: 20 }], ['2026-11-23', 0, {}], ['2026-11-30', 10, { run: 10 }]]);
  });
  it('takes the maximum heart rate from the setting, else Tanaka, else none', () => {
    expect(maxHrFor({ maxHr: 190 })).toEqual({ bpm: 190, estimated: false });
    expect(maxHrFor({ profile: { sex: 'male', age: 30, heightCm: 180, activity: 1.5, goal: 'maintain' } })).toEqual({ bpm: 187, estimated: true });
    expect(maxHrFor({})).toBeNull();
  });
  it('puts heart rates in zones', () => {
    expect([90, 100, 119, 120, 140, 160, 175, 200].map((b) => zoneOf(b, 200))).toEqual([0, 1, 1, 2, 3, 4, 4, 5]);
  });
  it('adds up time in zones, capping gaps', () => {
    const hr: [number, number][] = [[0, 100], [60_000, 150], [120_000, 150], [1_000_000, 190]]; // the last gap is a dropout
    expect(timeInZones(hr, 200)).toEqual([0, 60, 0, 180, 0, 60]);
    expect(timeInZones([[0, 150]], 200, 30_000)).toEqual([0, 0, 0, 30, 0, 0]);
  });
  it('counts sessions without heart rate apart', () => {
    const hr: [number, number][] = [[t0, 150], [t0 + M, 150], [t0 + 2 * M, 150]];
    const r = weeklyZones([mk('2026-11-20', 'run', 30, { hr, end: t0 + 3 * M }), mk('2026-11-21', 'run', 30)], 200, '2026-11-16', '2026-11-22');
    expect(r.withHr).toBe(1);
    expect(r.without).toBe(1);
    expect(r.weeks[0].seconds[3]).toBe(180);
  });
});

describe('trends and records', () => {
  const mk = (date: string, min: number, km: number | null, watts: number | null = null) => ({ id: date, date, type: 'run' as const, label: 'run', minutes: min, distanceKm: km, speedKmh: speedKmh(km, min),
    paceSecPerKm: paceSecPerKm(km, min), avgWatts: watts, maxWatts: null, avgHr: null, maxHr: null, hr: null, end: null });
  it('builds series with minimum duration and distance', () => {
    const s = [mk('2026-11-01', 30, 5), mk('2026-11-02', 4, 1), mk('2026-11-03', 30, 0.2), mk('2026-11-04', 30, null, 150)];
    expect(typeSeries(s, 'run', 'pace').map((p) => p.date)).toEqual(['2026-11-01']);
    expect(typeSeries(s, 'run', 'watts').map((p) => p.value)).toEqual([150]);
  });
  it('gives a trend only with 5 points over 14 days', () => {
    const pts = [0, 7, 14, 21, 28].map((d, i) => ({ date: '2026-11-' + String(1 + d).padStart(2, '0'), value: 360 - i * 5 + (i % 2) }));
    expect(trendPer30(pts)!.slope).toBeCloseTo(-21.4, 0);
    expect(trendPer30(pts.slice(0, 4))).toBeNull();
    expect(trendPer30([0, 1, 2, 3, 4].map((d) => ({ date: '2026-11-0' + (1 + d), value: 300 + d })))).toBeNull();
  });
  it('finds records per type', () => {
    const bike = typeRecords([{ ...mk('2026-11-01', 30, 5), type: 'bike' as const }])[0];
    expect(bike.bestPace).toBeNull(); // pace is for running and walking only
    const r = typeRecords([mk('2026-11-01', 30, 5, 140), mk('2026-11-08', 60, 9, 150), mk('2026-11-09', 5, 1.5)])[0];
    expect(r).toMatchObject({ type: 'run', sessions: 3, longestKm: { value: 9, date: '2026-11-08' }, longestMin: { value: 60 }, bestWatts: { value: 150 } });
    expect(r.bestPace).toEqual({ value: 360, date: '2026-11-01' }); // 5 minutes is too short for a pace record
  });
  it('pairs weekly minutes with resting heart rate and HRV means', () => {
    const w = [{ week: '2026-11-16', total: 60, byType: {} }, { week: '2026-11-23', total: 0, byType: {} }];
    const p = weeklyPairs(w, new Map([['2026-11-17', 50], ['2026-11-19', 54]]), new Map([['2026-11-24', 60]]));
    expect(p).toEqual([{ week: '2026-11-16', minutes: 60, rhr: 52, hrv: null }, { week: '2026-11-23', minutes: 0, rhr: null, hrv: 60 }]);
  });
});
