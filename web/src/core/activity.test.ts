import { describe, expect, it } from 'vitest';
import { mergeActivities } from './activity';
import type { CardioEntry, HealthRecord, Session } from './types';

const H = 3_600_000;
const t0 = Date.parse('2026-11-20T17:00:00Z');
const workout: Session = { id: 'w', date: '2026-11-20', startedAt: t0, endedAt: t0 + H };
const watch = (id: string, start: number, mins: number, date = '2026-11-20'): HealthRecord =>
  ({ id, kind: 'exercise', date, start, end: start + mins * 60_000, source: 'health-connect' });
const run: CardioEntry = { id: 'c', date: '2026-11-21', minutes: 30, type: 'Running' };

describe('activity merge', () => {
  it('hides watch sessions that are the same training as a logged one', () => {
    const items = mergeActivities([workout], [run], [
      watch('same-workout', t0 + 5 * 60_000, 50),
      watch('same-run', Date.parse('2026-11-21T07:00:00Z'), 32, '2026-11-21'),
      watch('walk', t0 + 3 * H, 40),
      watch('half-overlap', t0 + 40 * 60_000, 60), // 20 of 60 min overlap: a separate session
    ]);
    expect(items.map((i) => (i.kind === 'watch' ? i.record.id : i.kind))).toEqual(['cardio', 'walk', 'half-overlap', 'session']);
  });
  it('matches cardio with a start time within 30 minutes', () => {
    const c: CardioEntry = { ...run, date: '2026-11-20', start: t0 + 2 * H, minutes: 20 };
    expect(mergeActivities([], [c], [watch('x', t0 + 2 * H + 10 * 60_000, 60)]).map((i) => i.kind)).toEqual(['cardio']);
    expect(mergeActivities([], [c], [watch('y', t0 + 3 * H, 20)]).map((i) => i.kind)).toEqual(['watch', 'cardio']);
  });
});
