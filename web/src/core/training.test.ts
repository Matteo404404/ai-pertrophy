import { describe, expect, it } from 'vitest';
import { density, exerciseRecords, muscleBalance, muscleTarget, periodChanges, previousOfTemplate, recordTimeline, sessionRecords, sessionTotals, suggestHold, weekStreak, weeklyStats } from './training';
import type { Exercise, Session, SetEntry } from './types';

const ex = new Map<string, Exercise>([
  ['bench', { id: 'bench', name: 'Bench', primary: ['chest'], secondary: ['triceps'] }],
  ['plank', { id: 'plank', name: 'Plank', primary: ['abs'], secondary: [], hold: true }],
]);
const t = (d: string, h = 17) => new Date(d + 'T' + h + ':00:00').getTime();
const ses = (id: string, date: string, tpl = 'up'): Session => ({ id, date, startedAt: t(date), endedAt: t(date) + 3_600_000, templateId: tpl });
const set = (id: string, sessionId: string, w: number, reps: number, rir: number | null, extra: Partial<SetEntry> = {}): SetEntry =>
  ({ id, sessionId, exerciseId: 'bench', order: Number(id.replace(/\D/g, '')) || 0, weight: w, reps, rir, done: true, ...extra });
const sessions = [ses('a', '2026-11-02'), ses('b', '2026-11-05'), ses('c', '2026-11-12')];
const smap = new Map(sessions.map((s) => [s.id, s]));
const sets = [
  set('1', 'a', 80, 8, 2, { at: t('2026-11-02') + 600_000 }), set('2', 'a', 80, 8, 0, { at: t('2026-11-02') + 780_000 }), set('3', 'a', 60, 15, 5, { at: t('2026-11-02') + 1_900_000 }),
  set('4', 'b', 82.5, 8, 1), set('5', 'c', 85, 6, 3),
  set('6', 'c', 0, 0, null, { exerciseId: 'plank', holdSec: 60 }), set('7', 'c', 0, 3, null, { done: false }),
];

describe('weekly stats', () => {
  it('counts hard sets, tonnage, reps, RIR and rep bands per week, empty weeks included', () => {
    const w = weeklyStats(sets, smap, ex, '2026-11-02', '2026-11-22');
    expect(w.map((x) => x.week)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    expect(w[0]).toMatchObject({ sessions: 2, hardSets: 3, tonnage: 80 * 8 * 2 + 900 + 82.5 * 8, reps: 39 });
    expect(w[0].rir).toEqual({ '0': 1, '1-2': 2, '3-4': 0, '5+': 1 });
    expect(w[0].repRange).toEqual({ '1-5': 0, '6-10': 3, '11-15': 1, '16+': 0 });
    expect(w[0].muscleSets).toEqual({ chest: 3, triceps: 1.5 });
    expect(w[0].muscleDays).toEqual({ chest: 2 });
    expect(w[1]).toMatchObject({ hardSets: 2, muscleSets: { chest: 1, triceps: 0.5, abs: 1 } }); // the hold counts as a set
    expect(w[2].sessions).toBe(0);
  });
  it('counts week streaks against a weekly target, keeping the current week open', () => {
    const dates = ['2026-10-26', '2026-10-28', '2026-11-02', '2026-11-04', '2026-11-09'];
    expect(weekStreak(dates, 2, '2026-11-11')).toEqual({ current: 2, best: 2 }); // this week has 1 of 2 so far
    expect(weekStreak([...dates, '2026-11-11'], 2, '2026-11-11')).toEqual({ current: 3, best: 3 });
    expect(weekStreak([], 3, '2026-11-11')).toEqual({ current: 0, best: 0 });
  });
});

describe('session summary', () => {
  it('gives density from check times, leaving out long pauses', () => {
    const d = density(sessions[0], sets);
    expect(d).toMatchObject({ sets: 3, minutes: 60, minutesPerSet: 20, restSec: [180], medianRestSec: 180 }); // 1120 s is a pause
  });
  it('totals a session and finds the previous one of the template', () => {
    expect(sessionTotals(sessions[2], sets)).toEqual({ sets: 2, reps: 6, volume: 510, exercises: 2, minutes: 60 });
    expect(previousOfTemplate(sessions[2], sessions)?.id).toBe('b');
    expect(previousOfTemplate(sessions[0], sessions)).toBeNull();
    expect(previousOfTemplate({ ...sessions[0], templateId: null }, sessions)).toBeNull();
  });
});

describe('records', () => {
  it('keeps each record with its date and session', () => {
    const r = exerciseRecords(sets.filter((s) => s.exerciseId === 'bench'), smap);
    expect(r.heaviest).toMatchObject({ value: 85, sessionId: 'c' });
    expect(r.e1rm).toMatchObject({ sessionId: 'c', value: 85 * 1.3 }); // 85 x (6+3) beats 82.5 x (8+1) and 80 x (8+2)
    expect(r.setVolume).toMatchObject({ value: 900, sessionId: 'a' });
    expect(r.sessionVolume).toMatchObject({ value: 2180, sessionId: 'a' });
    expect(r.repsAtLoad.map((x) => [x.weight, x.reps])).toEqual([[85, 6], [82.5, 8], [80, 8], [60, 15]]);
    expect(exerciseRecords(sets.filter((s) => s.exerciseId === 'plank'), smap).longestHold).toMatchObject({ value: 60, sessionId: 'c' });
  });
  it('lists beaten records over time, the first session being a baseline', () => {
    const ev = recordTimeline(sets, smap);
    expect(ev.map((e) => `${e.sessionId}:${e.kind}`)).toEqual(['b:e1rm', 'b:heaviest', 'c:e1rm', 'c:heaviest']);
    expect(ev[1]).toMatchObject({ value: 82.5, previous: 80 });
    expect(sessionRecords(ev, 'c').map((e) => e.kind)).toEqual(['e1rm', 'heaviest']);
  });
});

describe('period summary', () => {
  it('judges exercises with two or more sessions by e1RM change', () => {
    const ch = periodChanges(sets, smap, '2026-11-01', '2026-11-30');
    expect(ch.length).toBe(1); // the plank has no e1RM
    expect(ch[0]).toMatchObject({ exerciseId: 'bench', sessions: 3 });
    expect(ch[0].first).toBeCloseTo(80 * (1 + 10 / 30));
    expect(ch[0].changePct).toBeCloseTo(((85 * 1.3) / (80 * (1 + 10 / 30)) - 1) * 100);
    expect(ch[0].verdict).toBe('progressed');
  });
  it('compares muscles with the phase band', () => {
    const w = weeklyStats(sets, smap, ex, '2026-11-02', '2026-11-15');
    expect(muscleTarget({ id: 'p', type: 'strength', start: '', end: '', goals: {} })).toEqual([6, 12]);
    expect(muscleBalance(w, [2, 3])).toEqual([
      { muscle: 'chest', perWeek: 2, status: 'in' }, { muscle: 'triceps', perWeek: 1, status: 'under' }, { muscle: 'abs', perWeek: 0.5, status: 'under' }]);
  });
});

describe('holds', () => {
  it('adds 5 seconds once every hold reaches the target', () => {
    const h = (sec: number): SetEntry => set('h' + sec, 'c', 0, 0, null, { exerciseId: 'plank', holdSec: sec });
    expect(suggestHold([h(45), h(46)], 45)?.sec).toBe(50);
    expect(suggestHold([h(45), h(40)], 45)?.sec).toBe(45);
    expect(suggestHold([h(30)], null)?.sec).toBe(35);
    expect(suggestHold([], 45)).toBeNull();
  });
});
