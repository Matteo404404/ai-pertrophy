import { describe, expect, it } from 'vitest';
import { activePhase, phaseWeek, weeklyGoals } from './phase';
import { breakdown, itemLabels } from './template';
import { emptyData, type Exercise, type Phase } from './types';
import { targetsFor } from '../food/targets';

const ph = (id: string, start: string, end: string, goals: Phase['goals'] = {}): Phase => ({ id, type: 'hypertrophy', start, end, goals });

describe('phases', () => {
  it('finds the active phase and its week', () => {
    const list = [ph('a', '2026-01-05', '2026-12-31'), ph('b', '2026-11-02', '2026-12-13')];
    expect(activePhase(list, '2026-11-28')!.id).toBe('b');
    expect(activePhase(list, '2026-10-01')!.id).toBe('a');
    expect(activePhase(list, '2027-01-02')).toBeNull();
    expect(phaseWeek(list[1], '2026-11-28')).toEqual({ week: 4, weeks: 6 });
  });
  it('evaluates weekly goals and leaves goals without data undecided', () => {
    const d = emptyData();
    d.cardio.push({ id: 'c', date: '2026-11-24', minutes: 90, type: 'Walking' });
    d.food.push({ id: 'f', date: '2026-11-25', name: 'x', grams: 1, kcal: 1, protein: 150, carbs: 0, fat: 0 });
    const p = ph('p', '2026-11-02', '2026-12-13', { stepsPerDay: 8000, cardioMinPerWeek: 120, proteinPerDay: 140, sessionsPerWeek: 3, weightRatePerWeek: -0.3 });
    const steps = new Map([['2026-11-23', 9000], ['2026-11-24', 8000], ['2026-11-16', 100]]);
    const r = Object.fromEntries(weeklyGoals(p, d, '2026-11-28', -0.25, steps).map((g) => [g.key, [g.actual, g.met]]));
    expect(r).toEqual({ steps: [8500, true], cardio: [90, false], protein: [150, true], sessions: [0, false], weight: [-0.25, true] });
    expect(weeklyGoals(p, d, '2026-11-28', null, new Map()).find((g) => g.key === 'steps')!.met).toBeNull();
  });
});

describe('targets from the phase', () => {
  it('uses the phase type for energy and its protein goal, and splits the rest', () => {
    const prof = { sex: 'male' as const, age: 25, heightCm: 180, activity: 1.55, goal: 'maintain' as const };
    expect(targetsFor(2800, prof, 75, { ...ph('c', '2026-11-01', '2026-12-31'), type: 'cut', goals: { proteinPerDay: 160 } }))
      .toEqual({ kcal: 2380, protein: 160, fat: 66, carbs: 287 });
    expect(targetsFor(2800, prof, 75, null).protein).toBe(120);
  });
});

describe('templates', () => {
  it('labels supersets 1A/1B', () => {
    expect(itemLabels([{ exerciseId: 'a', sets: 3 }, { exerciseId: 'b', sets: 3, superset: 's' }, { exerciseId: 'c', sets: 3, superset: 's' }, { exerciseId: 'd', sets: 2, superset: 'x' }]))
      .toEqual(['1', '2A', '2B', '3']);
  });
  it('summarises sets, reps, RIR and muscles', () => {
    const ex = new Map<string, Exercise>([['bench', { id: 'bench', name: 'Bench', primary: ['chest'], secondary: ['triceps'] }]]);
    const b = breakdown({ id: 't', name: 'T', items: [{ exerciseId: 'bench', sets: 3, reps: '6-10', rir: 2 }, { exerciseId: 'bench', sets: 1, reps: '8', rir: null }] }, ex);
    expect(b).toEqual({ exercises: 2, sets: 4, repsLo: 26, repsHi: 38, avgRir: 2, muscles: { chest: 4, triceps: 2 } });
  });
});
