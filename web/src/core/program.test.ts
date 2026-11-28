import { describe, expect, it } from 'vitest';
import { deloadItem, planStatus, plannedOn, programSummary } from './program';
import type { Program, Session } from './types';

const p: Program = { id: 'p', name: 'PPL', start: '2026-11-02', weeks: 3, deloadWeek: 3,
  days: [{ dow: 0, templateId: 'push' }, { dow: 2, templateId: 'pull' }, { dow: 4, templateId: 'legs' }] };
const s = (date: string, templateId: string, ended = true): Session => ({ id: date + templateId, date, startedAt: 0, endedAt: ended ? 1 : null, templateId });

describe('programs', () => {
  it('plans by weekday within the program weeks', () => {
    expect(plannedOn(p, '2026-11-02')).toEqual({ date: '2026-11-02', templateId: 'push', week: 1, deload: false });
    expect(plannedOn(p, '2026-11-03')).toBeNull(); // rest day
    expect(plannedOn(p, '2026-11-20')).toMatchObject({ templateId: 'legs', week: 3, deload: true });
    expect(plannedOn(p, '2026-11-23')).toBeNull(); // after the last week
    expect(plannedOn(p, '2026-11-01')).toBeNull(); // before the start
  });
  it('counts a missed day as missed, never as done', () => {
    const sessions = [s('2026-11-02', 'push'), s('2026-11-04', 'legs'), s('2026-11-06', 'legs', false)];
    expect(planStatus(plannedOn(p, '2026-11-02')!, sessions, '2026-11-10')).toBe('done');
    expect(planStatus(plannedOn(p, '2026-11-04')!, sessions, '2026-11-10')).toBe('missed'); // wrong template
    expect(planStatus(plannedOn(p, '2026-11-06')!, sessions, '2026-11-10')).toBe('missed'); // not finished
    expect(planStatus(plannedOn(p, '2026-11-11')!, sessions, '2026-11-11')).toBe('today');
    expect(programSummary(p, sessions, '2026-11-10')).toEqual({ done: 1, missed: 3, today: 0, upcoming: 5, skipped: 0, total: 9 });
  });
  it('halves sets and adds 2 RIR in a deload', () => {
    expect(deloadItem({ sets: 3, rir: 1 })).toEqual({ sets: 2, rir: 3 });
    expect(deloadItem({ sets: 1, rir: null })).toEqual({ sets: 1, rir: 4 });
  });
});

import { duplicateProgram, moveSession, plannedDays, weeklyAdherence } from './program';
import { rampRir, ruleSuggestion } from './progression';

describe('program moves, adherence and rules', () => {
  const p = { id: 'p', name: 'Block', start: '2026-11-02', weeks: 3, deloadWeek: 3, days: [{ dow: 0, templateId: 'A' }, { dow: 3, templateId: 'B' }] };
  it('moves and skips planned sessions, and moving back clears the move', () => {
    const moved = moveSession(p, '2026-11-02', '2026-11-03');
    expect(plannedDays(moved)[0]).toMatchObject({ date: '2026-11-03', from: '2026-11-02', week: 1 });
    expect(plannedDays(moveSession(moved, '2026-11-03', '2026-11-02'))[0]).toMatchObject({ date: '2026-11-02' });
    expect(moveSession(moved, '2026-11-03', '2026-11-02').moves).toEqual([]);
    expect(plannedDays(moveSession(p, '2026-11-05', null))[1].skipped).toBe(true);
  });
  it('counts weekly adherence without counting a missed day as done', () => {
    const skipped = moveSession(p, '2026-11-05', null);
    const done = [{ id: 's', date: '2026-11-02', startedAt: 1, endedAt: 2, templateId: 'A' }, { id: 'o', date: '2026-11-09', startedAt: 1, endedAt: null, templateId: 'A' }];
    const w = weeklyAdherence(skipped, done, '2026-11-13');
    expect(w[0]).toMatchObject({ planned: 1, done: 1, missed: 0, skipped: 1 });
    expect(w[1]).toMatchObject({ planned: 2, done: 0, missed: 2 }); // an unfinished session is not done
  });
  it('duplicates to next Monday, inactive', () => {
    expect(duplicateProgram({ ...p, active: true }, 'q', '2026-11-12')).toMatchObject({ id: 'q', name: 'Block (copy)', start: '2026-11-16', active: false });
  });
  it('ramps RIR across the weeks before the deload', () => {
    expect([1, 2, 3, 4, 5].map((week) => rampRir(3, 0, { week, weeks: 5, deloadWeek: 5 }))).toEqual([3, 2, 1, 0, 0]);
    expect(rampRir(2, 2, { week: 1, weeks: 1 })).toBe(2);
  });
  it('suggests by the rule of the week', () => {
    const last = [1, 2].map((i) => ({ id: String(i), sessionId: 's', exerciseId: 'x', order: i, weight: 100, reps: 8, rir: 2, done: true }));
    expect(ruleSuggestion({ kind: 'load', step: 2.5 }, last, [6, 10], 2, 2.5)).toMatchObject({ weight: 102.5, reps: 8 });
    expect(ruleSuggestion({ kind: 'rir', from: 3, to: 1 }, last, [6, 10], 2, 2.5, { week: 3, weeks: 4, deloadWeek: 4 })).toMatchObject({ rir: 1, weight: 100, reps: 9 });
    expect(ruleSuggestion(null, last, [6, 8], 2, 2.5)).toMatchObject({ weight: 102.5, reps: 6 });
    expect(ruleSuggestion({ kind: 'double', low: 8, high: 12 }, last, [6, 8], 2, 2.5)).toMatchObject({ weight: 100, reps: 9 });
    expect(ruleSuggestion(null, last, [6, 10], 2, 2.5, { week: 4, weeks: 4, deloadWeek: 4 })).toMatchObject({ weight: 100, reps: 6, rir: 4 });
  });
});
