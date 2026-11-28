import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import { plateau, volumeResponse } from './analysis';
import type { Exercise, Session, SetEntry } from './types';
import { linearFit, t975, welch } from './stats';
import { compare } from './experiment';
import { recoveryPairs } from './pairs';
import { emptyData } from './types';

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

describe('volume response', () => {
  const exercises = new Map<string, Exercise>([
    ['press', { id: 'press', name: 'Press', primary: ['chest'], secondary: [] }],
    ['fly', { id: 'fly', name: 'Fly', primary: ['chest'], secondary: [] }],
  ]);
  function history(weeks: number) {
    const sessions = new Map<string, Session>(); const sets: SetEntry[] = [];
    for (let w = 0; w < weeks; w++) {
      const date = addDays('2026-01-05', w * 7); // Mondays
      sessions.set('s' + w, { id: 's' + w, date, startedAt: 0 });
      const n = 4 + (w % 3) * 4; // 4, 8, 12 sets in turn
      for (let i = 0; i < n; i++) sets.push({ id: `${w}-${i}`, sessionId: 's' + w, exerciseId: 'press', order: i, weight: 100 + w, reps: 5, rir: 1, done: true });
    }
    return { sessions, sets };
  }
  it('shows nothing below 12 paired weeks', () => {
    const { sessions, sets } = history(10);
    expect(volumeResponse(sets, sessions, exercises, 'chest')).toMatchObject({ ok: false, weeks: 9, lifts: ['Press'] });
  });
  it('groups weeks by set count with the following week\'s e1RM change', () => {
    const { sessions, sets } = history(16);
    const r = volumeResponse(sets, sessions, exercises, 'chest');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.weeks).toBe(15);
      expect(r.bins.map((b) => [b.minSets, b.maxSets])).toEqual([[4, 4], [8, 8], [12, 12]]);
      expect(r.bins.reduce((a, b) => a + b.weeks, 0)).toBe(15);
      expect(r.bins[0].meanChange).toBeGreaterThan(0.8); // +1 kg on ~110 kg each week
    }
  });
});

describe('self-experiments', () => {
  const vals = [
    ...[7, 6.5, 7.2, 6.8, 7.1, 6.9, 7].map((value, i) => ({ date: addDays('2026-11-01', i), value })), // before
    ...[7.8, 8, 7.6, 8.1, 7.9, 8.2, 7.7].map((value, i) => ({ date: addDays('2026-11-08', i), value })), // during
  ];
  it('compares with the same-length period before', () => {
    const c = compare(vals, '2026-11-08', '2026-11-14');
    expect(c.ok).toBe(true);
    if (c.ok) {
      expect([c.beforeFrom, c.beforeTo, c.nBefore, c.nDuring]).toEqual(['2026-11-01', '2026-11-07', 7, 7]);
      expect(c.diff).toBeCloseTo(0.97, 2);
      expect(c.low).toBeGreaterThan(0);
    }
  });
  it('needs 5 values in each period', () => {
    expect(compare(vals.slice(3), '2026-11-08', '2026-11-14')).toEqual({ ok: false, nBefore: 4, nDuring: 7 });
  });
});

describe('recovery next to performance', () => {
  it('pairs each session with that day\'s recovery values and needs 5 sessions with data', () => {
    const d = emptyData();
    for (let i = 0; i < 6; i++) {
      const date = addDays('2026-11-01', i * 3);
      d.sessions.push({ id: 's' + i, date, startedAt: 0, endedAt: 1 });
      d.sets.push({ id: 'x' + i, sessionId: 's' + i, exerciseId: 'bench', order: 0, weight: 100 + i, reps: 5, rir: 1, done: true });
      if (i > 0) d.health.push({ id: 'r' + i, kind: 'restingHr', date, value: 50 + i, source: 'health-connect', origin: 'fitbit' });
    }
    const r = recoveryPairs(d, 'bench');
    expect(r.withData).toBe(5);
    expect(r.ok).toBe(true);
    expect(r.rows[0]).toMatchObject({ date: '2026-11-16', restingHr: 55, sleepH: null, hrv: null });
    expect(r.rows.at(-1)!.restingHr).toBeNull();
    d.health.pop();
    expect(recoveryPairs(d, 'bench').ok).toBe(false);
  });
});
