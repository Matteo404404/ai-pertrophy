import { describe, expect, it } from 'vitest';
import { cycleInfo } from './cycle';

describe('cycle', () => {
  it('counts the cycle day and averages only with two or more cycles', () => {
    expect(cycleInfo([], '2026-11-28')).toBeNull();
    const one = cycleInfo([{ id: 'a', date: '2026-11-20' }], '2026-11-28')!;
    expect(one).toMatchObject({ day: 9, average: null, lengths: [] });
    const three = cycleInfo([{ id: 'a', date: '2026-09-25' }, { id: 'b', date: '2026-10-23' }, { id: 'c', date: '2026-11-20' },
      { id: 'd', date: '2026-12-15' }, { id: 'e', date: '2026-10-23' }], '2026-11-28')!; // future and duplicate ignored
    expect(three).toMatchObject({ day: 9, lengths: [28, 28], average: 28, averageOf: 2 });
  });
});
