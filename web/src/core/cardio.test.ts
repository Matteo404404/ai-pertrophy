import { describe, expect, it } from 'vitest';
import { cardioLabel, cardioMinutesBetween, compatible, mergeActivities, mergedValue, OWN_PACKAGE, sameTime } from './cardio';
import type { CardioEntry, HealthRecord, Session } from './types';

const H = 3_600_000, M = 60_000;
const t0 = Date.parse('2026-11-20T17:00:00Z');
const workout: Session = { id: 'w', date: '2026-11-20', startedAt: t0, endedAt: t0 + H };
const hc = (id: string, start: number, mins: number, type = 56, extra: Partial<HealthRecord> = {}): HealthRecord =>
  ({ id, kind: 'exercise', date: '2026-11-20', start, end: start + mins * M, exerciseType: type, source: 'health-connect', origin: 'com.fitbit.FitbitMobile', ...extra });
const ids = (a: ReturnType<typeof mergeActivities>) => a.map((i) => (i.kind === 'watch' ? `watch:${i.record.id}:${i.category}` : i.kind === 'session' ? `session:${i.watch.map((w) => w.id).join('+')}` : `cardio:${i.cardio.id}:${i.watch.map((w) => w.id).join('+')}`));

describe('overlap rule', () => {
  it('needs half of the shorter interval', () => {
    expect(sameTime(0, 60, 30, 90)).toBe(true); // 30 of 60
    expect(sameTime(0, 60, 31, 91)).toBe(false);
    expect(sameTime(0, 100, 40, 50)).toBe(true); // nested
    expect(sameTime(0, 60, 60, 120)).toBe(false); // adjacent
  });
  it('matches cardio types with Health Connect types', () => {
    expect(compatible('bike', 9)).toBe(true);
    expect(compatible('bike', 56)).toBe(false);
    expect(compatible('custom', 56)).toBe(true);
    expect(compatible('Running', 56)).toBe(true); // an old free-text entry
    expect(compatible('rower', 0)).toBe(true); // "other workout" on the device
  });
});

describe('merging Health Connect sessions', () => {
  it('attaches a watch strength session to the logged workout and never counts it as cardio', () => {
    const acts = mergeActivities([workout], [], [hc('s', t0 + 5 * M, 50, 70)]);
    expect(ids(acts)).toEqual(['session:s']);
    expect(cardioMinutesBetween(acts, '2026-11-20', '2026-11-20')).toBe(0);
  });
  it('shows a strength session without a logged workout as strength, counted in no cardio', () => {
    const acts = mergeActivities([], [], [hc('s', t0, 45, 81)]);
    expect(ids(acts)).toEqual(['watch:s:strength']);
    expect(cardioMinutesBetween(acts, '2026-11-20', '2026-11-20')).toBe(0);
  });
  it('labels yoga and stretching as mobility, not cardio', () => {
    const acts = mergeActivities([], [], [hc('y', t0, 30, 83), hc('st', t0 + 2 * H, 10, 71)]);
    expect(ids(acts)).toEqual(['watch:st:mobility', 'watch:y:mobility']);
    expect(cardioMinutesBetween(acts, '2026-11-20', '2026-11-20')).toBe(0);
  });
  it('a watch walk during the gym session belongs to the workout', () => {
    expect(ids(mergeActivities([workout], [], [hc('walk', t0 + 10 * M, 30, 79)]))).toEqual(['session:walk']);
  });
  it('merges logged cardio with an overlapping session of a compatible type, once', () => {
    const bike: CardioEntry = { id: 'b', date: '2026-11-20', start: t0 + 2 * H, minutes: 30, type: 'bike' };
    const acts = mergeActivities([], [bike], [hc('x', t0 + 2 * H + 2 * M, 30, 9)]);
    expect(ids(acts)).toEqual(['cardio:b:x']);
    expect(cardioMinutesBetween(acts, '2026-11-20', '2026-11-20')).toBe(30);
  });
  it('keeps an incompatible or adjacent session apart', () => {
    const bike: CardioEntry = { id: 'b', date: '2026-11-20', start: t0 + 2 * H, minutes: 30, type: 'bike' };
    expect(ids(mergeActivities([], [bike], [hc('run', t0 + 2 * H, 30, 56)]))).toEqual(['cardio:b:', 'watch:run:cardio']); // same start: logged first
    expect(ids(mergeActivities([], [bike], [hc('next', t0 + 2 * H + 30 * M, 20, 9)]))).toEqual(['watch:next:cardio', 'cardio:b:']);
    const acts = mergeActivities([], [bike], [hc('next', t0 + 2 * H + 30 * M, 20, 9)]);
    expect(cardioMinutesBetween(acts, '2026-11-20', '2026-11-20')).toBe(50);
  });
  it('nests: a short device session inside long logged cardio merges', () => {
    const row: CardioEntry = { id: 'r', date: '2026-11-20', start: t0, minutes: 60, type: 'rower' };
    expect(ids(mergeActivities([], [row], [hc('in', t0 + 20 * M, 10, 54)]))).toEqual(['cardio:r:in']);
  });
  it('matches logged cardio without a start time by day and duration', () => {
    const c: CardioEntry = { id: 'c', date: '2026-11-20', minutes: 31, type: 'run' };
    expect(ids(mergeActivities([], [c], [hc('x', t0, 30, 56)]))).toEqual(['cardio:c:x']);
    expect(ids(mergeActivities([], [c], [hc('x', t0, 45, 56)]))).toEqual(['watch:x:cardio', 'cardio:c:']);
  });
  it('treats two apps recording one session as one, preferring the chosen app', () => {
    const a = hc('fitbit', t0, 40, 56), b = hc('gfit', t0 + M, 40, 56, { origin: 'com.google.android.apps.fitness', detail: { distanceM: 6000 } });
    const acts = mergeActivities([], [], [a, b]);
    expect(ids(acts)).toEqual(['watch:gfit:cardio']); // more detail wins
    expect(acts[0].kind === 'watch' && acts[0].copies.map((r) => r.id)).toEqual(['fitbit']);
    expect(ids(mergeActivities([], [], [a, b], 'com.fitbit.FitbitMobile'))).toEqual(['watch:fitbit:cardio']);
    expect(cardioMinutesBetween(acts, '2026-11-20', '2026-11-20')).toBe(40);
  });
  it('skips what the app wrote itself, honours links and unlinks', () => {
    expect(mergeActivities([], [], [hc('own', t0, 30, 56, { origin: OWN_PACKAGE })])).toEqual([]);
    const c: CardioEntry = { id: 'c', date: '2026-11-20', start: t0, minutes: 30, type: 'run', unlinked: ['x'] };
    expect(ids(mergeActivities([], [c], [hc('x', t0, 30, 56)]))).toEqual(['cardio:c:', 'watch:x:cardio']);
    const far: CardioEntry = { id: 'f', date: '2026-11-20', start: t0 + 5 * H, minutes: 30, type: 'bike', hcId: 'x' };
    expect(ids(mergeActivities([], [far], [hc('x', t0, 30, 56)]))).toEqual(['cardio:f:x']);
  });
});

describe('labels and merged values', () => {
  it('names entries by type, keeps old free names', () => {
    expect(cardioLabel({ type: 'bike' })).toBe('Stationary bike');
    expect(cardioLabel({ type: 'Running' })).toBe('Running');
    expect(cardioLabel({ type: 'custom', name: 'Sled push' })).toBe('Sled push');
  });
  it('prefers what was logged and says where a value came from', () => {
    expect(mergedValue(150, 140)).toEqual({ value: 150, source: 'logged' });
    expect(mergedValue(null, 140)).toEqual({ value: 140, source: 'device' });
    expect(mergedValue(null, null)).toBeNull();
  });
});
