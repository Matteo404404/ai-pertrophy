import { describe, expect, it } from 'vitest';
import { calorieChip, cardOrder, goalChip, lastTraining, macroChip, weightChip } from './dashboard';
import type { Session, SetEntry } from './types';

describe('home cards', () => {
  it('compares the last session with the previous one of the same template', () => {
    const s = (id: string, date: string, templateId: string): Session => ({ id, date, startedAt: 0, endedAt: 3_600_000, templateId });
    const x = (id: string, sessionId: string, weight: number): SetEntry => ({ id, sessionId, exerciseId: 'e', order: 0, weight, reps: 10, rir: 2, done: true });
    const r = lastTraining([s('a', '2026-11-20', 'push'), s('b', '2026-11-24', 'pull'), s('c', '2026-11-27', 'push')],
      [x('1', 'a', 100), x('2', 'c', 110), x('3', 'c', 110), x('4', 'b', 50)])!;
    expect(r.session.id).toBe('c');
    expect([r.sets, r.exercises, r.minutes, r.volume]).toEqual([2, 1, 60, 2200]);
    expect(r.changePct).toBeCloseTo(120, 6); // 2200 vs 1000
    expect(lastTraining([], [])).toBeNull();
  });
  it('rates energy, macros, weight and counts by their stated rules', () => {
    expect(calorieChip(2600, 2300, true).text).toBe('Over');
    expect(calorieChip(2200, 2300, true).text).toBe('On track');
    expect(calorieChip(1000, 2300, true).text).toBe('1300 left');
    expect(calorieChip(1000, 2300, false).text).toBe('Under');
    expect(macroChip(150, 150).text).toBe('Hit');
    expect(macroChip(100, 150).text).toBe('50 g left');
    expect(macroChip(200, 150).text).toBe('Over');
    expect(weightChip(-0.25, -0.3)!.text).toBe('On track');
    expect(weightChip(0.1, -0.3)!.text).toBe('Above goal');
    expect(weightChip(0.05, null)!.text).toBe('Maintaining');
    expect(weightChip(null, -0.3)).toBeNull();
    expect(goalChip(6500, 8000).text).toBe('1,500 to go');
    expect(goalChip(130, 120, ' min').text).toBe('Met');
  });
  it('keeps the saved card order, appends new cards and drops hidden ones', () => {
    expect(cardOrder({ order: ['sleep', 'training', 'gone'], hidden: ['steps'] })).toEqual(['sleep', 'training', 'records', 'food', 'calories', 'macros', 'weight', 'cardio', 'goals']);
    expect(cardOrder(null)[0]).toBe('training');
  });
});
