import { describe, expect, it } from 'vitest';
import trackedFixture from './__fixtures__/tracked-import.json';
import { makeBackup, mergeData, parseBackup } from './backup';
import { DEFAULT_SETTINGS, type AppData } from './types';

const empty = (): AppData => ({
  exercises: [], sessions: [], sets: [], templates: [], weighins: [], food: [], settings: DEFAULT_SETTINGS,
});

const sample = (): AppData => ({
  ...empty(),
  sessions: [{ id: 's1', date: '2026-11-20', startedAt: 1, endedAt: 2, name: 'Upper' }],
  sets: [{ id: 'x1', sessionId: 's1', exerciseId: 'leg-press', order: 0, weight: 100, reps: 10, rir: 2, done: true }],
  weighins: [{ id: 'w1', date: '2026-11-20', kg: 75.2 }],
});

describe('backup', () => {
  it('round-trips through JSON', () => {
    const text = JSON.stringify(makeBackup(sample()));
    const parsed = parseBackup(JSON.parse(text));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.sets).toEqual(sample().sets);
      expect(parsed.counts.sessions).toBe(1);
    }
  });
  it('rejects foreign or broken files', () => {
    expect(parseBackup({ hello: 1 }).ok).toBe(false);
    const b = makeBackup(sample()) as unknown as { data: { sets: unknown[] } };
    b.data.sets.push({ id: 'bad', sessionId: 's1', exerciseId: 'e', order: 0, weight: -5, reps: 3, rir: null, done: true });
    const r = parseBackup(b);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('sets');
    expect(parseBackup({ ...makeBackup(sample()), version: 99 }).ok).toBe(false);
  });
  it('merges by id without duplicating', () => {
    const a = sample();
    const b = sample();
    b.weighins = [{ id: 'w1', date: '2026-11-20', kg: 75.0 }, { id: 'w2', date: '2026-11-21', kg: 74.9 }];
    const m = mergeData(a, b);
    expect(m.weighins.map((w) => w.kg)).toEqual([75.0, 74.9]);
    expect(m.sets).toHaveLength(1);
  });
  it('accepts the output of the Tracked importer', () => {
    const r = parseBackup(trackedFixture);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.sessions.length).toBeGreaterThan(0);
      expect(r.data.sets.every((s) => r.data.sessions.some((x) => x.id === s.sessionId))).toBe(true);
    }
  });
});
