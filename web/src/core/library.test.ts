import { describe, expect, it } from 'vitest';
import { filterCount, filterExercises, NO_FILTER, similarNames, usage } from './library';
import type { Exercise, Session, SetEntry } from './types';

const L: Exercise[] = [
  { id: 'bench', name: 'Flat Barbell Bench Press', equipment: 'Barbell', primary: ['chest'], secondary: ['triceps'], pattern: 'horizontal_push' },
  { id: 'curl', name: 'Incline Dumbbell Curl', equipment: 'Dumbbell', primary: ['biceps'], secondary: [], pattern: 'elbow_flexion', favourite: true },
  { id: 'push', name: 'Cable Pushdown', equipment: 'Cable', primary: ['triceps'], secondary: [], pattern: 'elbow_extension' },
  { id: 'mine', name: 'Caf\u{e9} Press', equipment: 'Machine', primary: ['chest'], secondary: [], custom: true },
];
const S = new Map<string, Session>([['a', { id: 'a', date: '2026-11-20', startedAt: 0 }], ['b', { id: 'b', date: '2026-09-01', startedAt: 0 }]]);
let k = 0;
const set = (sessionId: string, exerciseId: string, done = true): SetEntry => ({ id: 'x' + k++, sessionId, exerciseId, order: 0, weight: 1, reps: 1, rir: 1, done });
const U = usage([set('a', 'push'), set('b', 'bench'), set('b', 'bench'), set('b', 'bench'), set('a', 'curl', false)], S);
const ids = (f: Partial<typeof NO_FILTER>) => filterExercises(L, { ...NO_FILTER, ...f }, U, '2026-11-28').map((e) => e.id);

describe('gym filter', () => {
  const home = { id: 'g', name: 'Home', equipment: ['Dumbbell'] };
  it('keeps exercises whose equipment the gym has, bodyweight ones and listed ones', () => {
    const list = [...L, { id: 'pu', name: 'Push-up', equipment: 'Bodyweight', primary: ['chest' as const], secondary: [] }, { id: 'free', name: 'Unknown kit', primary: [], secondary: [] }];
    expect(filterExercises(list, { ...NO_FILTER, gym: home }, new Map(), '2026-11-28').map((e) => e.id).sort()).toEqual(['curl', 'free', 'pu']);
    expect(filterExercises(list, { ...NO_FILTER, gym: { ...home, exerciseIds: ['bench'] } }, new Map(), '2026-11-28').map((e) => e.id)).toContain('bench');
    expect(filterCount({ ...NO_FILTER, gym: home })).toBe(1);
  });
});

describe('usage', () => {
  it('counts finished sets and the last date', () => {
    expect(U.get('bench')).toEqual({ count: 3, last: '2026-09-01' });
    expect(U.has('curl')).toBe(false);
  });
});

describe('filterExercises', () => {
  it('sorts by use, then name', () => {
    expect(ids({})).toEqual(['bench', 'push', 'mine', 'curl']);
  });
  it('searches name, equipment and muscles, ignoring accents and case', () => {
    expect(ids({ q: 'cafe' })).toEqual(['mine']);
    expect(ids({ q: 'dumbbell biceps' })).toEqual(['curl']);
  });
  it('filters by muscle (primary or secondary), equipment, pattern, favourite, mine and recent', () => {
    expect(ids({ muscles: ['triceps'] })).toEqual(['bench', 'push']);
    expect(ids({ equipment: 'Cable' })).toEqual(['push']);
    expect(ids({ pattern: 'elbow_flexion' })).toEqual(['curl']);
    expect(ids({ favourite: true })).toEqual(['curl']);
    expect(ids({ mine: true })).toEqual(['mine']);
    expect(ids({ recent: true })).toEqual(['push']);
    expect(filterCount({ ...NO_FILTER, muscles: ['chest', 'abs'], recent: true })).toBe(3);
  });
});

describe('similarNames', () => {
  it('finds library names that start with each typed word', () => {
    expect(similarNames(L, 'incl curl').map((e) => e.id)).toEqual(['curl']);
    expect(similarNames(L, 'press').map((e) => e.id)).toEqual(['bench', 'mine']);
    expect(similarNames(L, 'x')).toEqual([]);
  });
});
