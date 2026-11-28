import { describe, expect, it } from 'vitest';
import trackedFixture from './__fixtures__/tracked-import.json';
import { makeBackup, mergeData, parseBackup } from './backup';
import { emptyData, type AppData } from './types';

const empty = (): AppData => emptyData();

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
  it('keeps exercise details and rejects bad ones', () => {
    const ex = { id: 'e1', name: 'Curl', primary: ['biceps'], secondary: [], pattern: 'elbow_flexion', position: 'lengthened', profile: 'lengthened',
      cues: 'Elbows back', videos: ['https://example.org/v'], defaults: { reps: '8-12', rir: 2, restSec: 90 } };
    expect(parseBackup(makeBackup({ ...sample(), exercises: [ex as never] })).ok).toBe(true);
    for (const bad of [{ videos: ['javascript:alert(1)'] }, { pattern: 'dance' }, { videos: ['https://a', 'https://b', 'https://c', 'https://d'] }, { defaults: { rir: 'two' } }]) {
      expect(parseBackup(makeBackup({ ...sample(), exercises: [{ ...ex, ...bad } as never] })).ok).toBe(false);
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
  it('keeps the later copy and applies tombstones', () => {
    const a = sample();
    a.weighins = [{ id: 'w1', date: '2026-11-20', kg: 75.5, updatedAt: 200 }];
    const older = { ...sample(), weighins: [{ id: 'w1', date: '2026-11-20', kg: 70, updatedAt: 100 }] };
    expect(mergeData(a, older).weighins[0].kg).toBe(75.5);
    const gone = { ...sample(), weighins: [{ id: 'w1', date: '2026-11-20', kg: 75.5, updatedAt: 300, deleted: true }] };
    expect(mergeData(a, gone).weighins[0].deleted).toBe(true);
    expect(parseBackup(makeBackup(gone)).ok).toBe(true);
    const bad = makeBackup(sample()) as unknown as { data: { weighins: unknown[] } };
    bad.data.weighins = [{ id: 'w9', date: '2026-11-20', kg: 70, deleted: 'yes' }];
    expect(parseBackup(bad).ok).toBe(false);
  });
  it('validates check-ins and notes on sessions', () => {
    const ok = sample();
    ok.sessions[0] = { ...ok.sessions[0], notes: 'felt strong', exerciseNotes: { 'leg-press': 'seat 5' },
      checkIn: { before: { sleep: 4, soreness: { quads: 2 }, jointPain: 0 }, after: { pump: 3, effort: 8 } } };
    expect(parseBackup(makeBackup(ok)).ok).toBe(true);
    const bad = sample();
    bad.sessions[0] = { ...bad.sessions[0], checkIn: { after: { effort: 11 } } };
    expect(parseBackup(makeBackup(bad)).ok).toBe(false);
    const bad2 = sample();
    bad2.sessions[0] = { ...bad2.sessions[0], checkIn: { before: { soreness: { tail: 1 } as never } } };
    expect(parseBackup(makeBackup(bad2)).ok).toBe(false);
  });
  it('accepts a NEVO import file with foods only', () => {
    const r = parseBackup({
      format: 'ai-pertrophy-backup', version: 1, exportedAt: '2026-11-28T00:00:00.000Z',
      data: { foods: [{ id: 'nevo-1', kind: 'nevo', name: 'Cheese Gouda 48+', alt: ['Kaas Goudse 48+'], per100: { kcal: 356, fibre: null },
        portions: [], sourceId: '1', licence: 'NEVO online version 2025/9.0, RIVM, Bilthoven' }] },
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.foods[0].kind).toBe('nevo');
  });
  it('accepts the output of the Tracked importer', () => {
    const r = parseBackup(trackedFixture);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.sessions.length).toBeGreaterThan(0);
      expect(r.data.sets.every((s) => r.data.sessions.some((x) => x.id === s.sessionId))).toBe(true);
      // every section the importer writes is accepted
      for (const k of ['food', 'foods', 'meals', 'water', 'health', 'cardio', 'gyms', 'measurements'] as const) expect(r.counts[k], k).toBeGreaterThan(0);
      expect(r.data.sets.some((s) => s.holdSec)).toBe(true);
      expect(r.patch).toEqual({ restSec: 150, waterGoalMl: 2500 });
      expect(r.data.sets.find((s) => s.id === 'trk-a2')?.side2?.reps).toBe(7);
    }
  });
});

describe('new record checks', () => {
  it('rejects out-of-range check-in scores and bad rules', () => {
    const bad = (data: Partial<AppData>) => parseBackup(makeBackup({ ...empty(), ...data })).ok;
    expect(bad({ sessions: [{ id: 's', date: '2026-01-01', startedAt: 1, checkIn: { after: { satisfaction: 6 } } }] })).toBe(false);
    expect(bad({ sessions: [{ id: 's', date: '2026-01-01', startedAt: 1, checkIn: { after: { satisfaction: 5 } } }] })).toBe(true);
    expect(bad({ programs: [{ id: 'p', name: 'P', start: '2026-01-05', weeks: 4, days: [], rules: { x: { kind: 'load', step: -1 } } }] })).toBe(false);
    expect(bad({ cardio: [{ id: 'c', date: '2026-01-01', minutes: 20, type: 'bike', rpe: 11 }] })).toBe(false);
    expect(bad({ cardio: [{ id: 'c', date: '2026-01-01', minutes: 20, type: 'bike', rpe: 7, fields: { avgWatts: 180 }, rounds: [{ workSec: 30, restSec: 30 }] }] })).toBe(true);
  });
});
