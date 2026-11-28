import { describe, expect, it } from 'vitest';
import { activeOn, limitsFor } from './limits';
import type { Exercise, Limitation } from './types';

const bench: Exercise = { id: 'bench', name: 'Bench', primary: ['chest'], secondary: ['triceps', 'front_delts'] };
const curl: Exercise = { id: 'curl', name: 'Curl', primary: ['biceps'], secondary: [] };
const limits: Limitation[] = [
  { id: 'a', kind: 'muscle', muscle: 'front_delts', from: '2026-11-01', to: null, note: 'shoulder' },
  { id: 'b', kind: 'exercise', exerciseId: 'curl', from: '2026-10-01', to: '2026-10-31' },
  { id: 'c', kind: 'muscle', muscle: 'biceps', from: '2026-11-01', deleted: true },
];

describe('limitations', () => {
  it('applies from the start date, until the end date, and ignores deleted ones', () => {
    expect(activeOn(limits, '2026-10-15').map((l) => l.id)).toEqual(['b']);
    expect(activeOn(limits, '2026-11-28').map((l) => l.id)).toEqual(['a']);
  });
  it('matches an exercise by id or by any of its muscles', () => {
    expect(limitsFor(bench, limits, '2026-11-28').map((l) => l.id)).toEqual(['a']); // front delts are secondary
    expect(limitsFor(curl, limits, '2026-10-15').map((l) => l.id)).toEqual(['b']);
    expect(limitsFor(curl, limits, '2026-11-28')).toEqual([]);
  });
});
