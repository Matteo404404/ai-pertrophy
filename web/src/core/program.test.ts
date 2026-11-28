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
    expect(programSummary(p, sessions, '2026-11-10')).toEqual({ done: 1, missed: 3, today: 0, upcoming: 5, total: 9 });
  });
  it('halves sets and adds 2 RIR in a deload', () => {
    expect(deloadItem({ sets: 3, rir: 1 })).toEqual({ sets: 2, rir: 3 });
    expect(deloadItem({ sets: 1, rir: null })).toEqual({ sets: 1, rir: 4 });
  });
});
