import { describe, expect, it } from 'vitest';
import { credit, exerciseShare, meanOver, muscleWeeks, weeksBetween } from './muscles';
import { mainLifts, responseSpread, volumeResponse } from './analysis';
import type { Exercise, Session, SetEntry } from './types';

const ex = (id: string, primary: Exercise['primary'], secondary: Exercise['secondary'] = []): Exercise => ({ id, name: id, primary, secondary });
const EX = new Map([ex('bench', ['chest'], ['triceps', 'front_delts']), ex('fly', ['chest']), ex('pushdown', ['triceps']), ex('row', ['upper_back', 'lats'], ['biceps'])].map((e) => [e.id, e]));
let n = 0;
const sess = (date: string): Session => ({ id: 's' + date, date, startedAt: 0 });
const set = (date: string, exerciseId: string, extra: Partial<SetEntry> = {}): SetEntry =>
  ({ id: 'x' + n++, sessionId: 's' + date, exerciseId, order: n, weight: 50, reps: 8, rir: 2, done: true, ...extra });

describe('credit', () => {
  it('gives 1 to primary and 0.5 to secondary muscles, primary winning', () => {
    expect(credit(ex('a', ['chest'], ['chest', 'triceps']))).toEqual({ chest: 1, triceps: 0.5 });
  });
});

describe('weeksBetween', () => {
  it('lists Mondays inclusive', () => {
    expect(weeksBetween('2026-11-04', '2026-11-18')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
  });
});

describe('muscleWeeks', () => {
  const dates = ['2026-11-02', '2026-11-04', '2026-11-18'];
  const S = new Map(dates.map((d) => [sessS(d).id, sessS(d)]));
  function sessS(d: string) { return sess(d); }
  const sets = [
    set('2026-11-02', 'bench'), set('2026-11-02', 'bench'), set('2026-11-02', 'pushdown', { rir: 6 }),
    set('2026-11-04', 'bench'), set('2026-11-04', 'fly', { done: false }),
    set('2026-11-18', 'row'),
  ];
  const rows = muscleWeeks(sets, S, EX, '2026-11-22');
  it('counts weekly hard sets with the 1 / 0.5 rule and includes empty weeks', () => {
    expect(rows.map((r) => r.week)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    expect(rows[0].sets).toEqual({ chest: 3, triceps: 1.5, front_delts: 1.5 });
    expect(rows[1].sets).toEqual({});
    expect(rows[2].sets).toEqual({ upper_back: 1, lats: 1, biceps: 0.5 });
    expect(rows[0].sessions).toBe(2);
  });
  it('counts a day for a muscle only with at least one full set credited', () => {
    // 2 Nov: triceps 1.0 from two secondary bench sets; 4 Nov: triceps 0.5 only
    expect(rows[0].days).toEqual({ chest: 2, triceps: 1, front_delts: 1 });
    expect(rows[2].days.biceps).toBeUndefined();
  });
  it('averages over weeks with empty weeks as zero', () => {
    expect(meanOver(rows, 'sets').chest).toBeCloseTo(1);
  });
  it('stops at the until date', () => {
    expect(muscleWeeks(sets, S, EX, '2026-11-08')).toHaveLength(1);
  });
});

describe('exerciseShare', () => {
  it('splits a muscle\'s sets by exercise', () => {
    const S = new Map([['s2026-11-02', sess('2026-11-02')]]);
    const sets = [set('2026-11-02', 'bench'), set('2026-11-02', 'pushdown'), set('2026-11-02', 'pushdown'), set('2026-11-02', 'pushdown')];
    const r = exerciseShare(sets, S, EX, 'triceps', '2026-11-01', '2026-11-30');
    expect(r.map((x) => [x.exerciseId, x.sets])).toEqual([['pushdown', 3], ['bench', 0.5]]);
    expect(r[0].share).toBeCloseTo(3 / 3.5);
    expect(exerciseShare(sets, S, EX, 'triceps', '2026-12-01', '2026-12-31')).toEqual([]);
  });
});

describe('mainLifts and responseSpread', () => {
  it('picks the primary lifts with the most weeks and reports the high minus low third', () => {
    const S = new Map<string, Session>();
    const sets: SetEntry[] = [];
    for (let w = 0; w < 14; w++) {
      const d = new Date(Date.UTC(2026, 0, 5 + w * 7)).toISOString().slice(0, 10);
      S.set('s' + d, sess(d));
      const k = w % 3 === 0 ? 1 : w % 3 === 1 ? 2 : 3;
      for (let i = 0; i < k; i++) sets.push(set(d, 'bench', { weight: 60 + w }));
      if (w < 3) sets.push(set(d, 'fly'));
    }
    expect(mainLifts(sets, S, EX, 'chest')).toEqual(['bench', 'fly']);
    const r = volumeResponse(sets, S, EX, 'chest');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.pairs).toHaveLength(13);
      expect(r.pairs[0].week < r.pairs[1].week).toBe(true);
      expect(responseSpread(r)).toBeCloseTo(r.bins[2].meanChange - r.bins[0].meanChange);
    }
    expect(responseSpread({ ok: false, weeks: 3, lifts: [] })).toBeNull();
  });
});
