import { describe, expect, it } from 'vitest';
import { emptyData, type AppData } from '../core/types';
import { mapRecords } from './core';
import { afterWrite, mealType, outRecords, planWrite, segmentType, workoutSegments, type WriteKind } from './write';

const all = new Set<WriteKind>(['exercise', 'distance', 'speed', 'power', 'nutrition', 'hydration', 'weight', 'bodyFat']);
const lib = (id: string) => ({ name: id === 'bench' ? 'Flat barbell bench press' : 'Cable lateral raise' });
const t0 = new Date('2026-11-20T17:00:00').getTime();
const data = (): AppData => ({
  ...emptyData(),
  sessions: [{ id: 's1', date: '2026-11-20', startedAt: t0, endedAt: t0 + 3_600_000, name: 'Upper', updatedAt: 5 }, { id: 'open', date: '2026-11-20', startedAt: t0 }],
  sets: [
    { id: 'a', sessionId: 's1', exerciseId: 'bench', order: 0, weight: 80, reps: 8, rir: 2, done: true, at: t0 + 5 * 60_000 },
    { id: 'b', sessionId: 's1', exerciseId: 'bench', order: 1, weight: 80, reps: 7, rir: 1, done: true, at: t0 + 9 * 60_000 },
    { id: 'c', sessionId: 's1', exerciseId: 'raise', order: 2, weight: 8, reps: 15, rir: 1, done: true, at: t0 + 20 * 60_000 },
  ],
  cardio: [{ id: 'c1', date: '2026-11-21', start: t0 + 86_400_000, minutes: 30, type: 'treadmill', distanceKm: 4, fields: { speedKmh: 8, inclinePct: 5 }, updatedAt: 7 }],
  food: [{ id: 'f1', date: '2026-11-20', name: 'Oats', grams: 80, kcal: 300, protein: 10, carbs: 50, fat: 5, fibre: null, meal: 'breakfast', nutrients: { iron: 3, 'x:Other': 1 }, updatedAt: 3 },
    { id: 'sup', date: '2026-11-20', name: 'Creatine', grams: 5, kcal: 0, protein: 0, carbs: 0, fat: 0, kind: 'supplement' }],
  water: [{ id: 'w1', date: '2026-11-20', ml: 250, at: t0, updatedAt: 1 }],
  weighins: [{ id: 'm', date: '2026-11-20', kg: 76, updatedAt: 2 }, { id: 'trk-x', date: '2026-11-19', kg: 75, source: 'tracked' }, { id: 'hc-y', date: '2026-11-18', kg: 75, source: 'health-connect' }],
  measurements: [{ id: 'bf', date: '2026-11-20', site: 'body_fat', value: 15, unit: '%' }, { id: 'waist', date: '2026-11-20', site: 'waist', value: 80, unit: 'cm' }],
});

describe('records written to Health Connect', () => {
  it('writes each finished workout, cardio, food, water, own weigh-ins and body fat once', () => {
    const recs = outRecords(data(), all, lib);
    expect(recs.map((r) => `${r.kind}:${r.clientId}`).sort()).toEqual([
      'bodyFat:bf', 'distance:c1:distance', 'exercise:c1', 'exercise:s1', 'hydration:w1', 'nutrition:f1', 'speed:c1:speed', 'weight:m'].sort());
    const tread = recs.find((r) => r.clientId === 'c1')!;
    expect(tread).toMatchObject({ exerciseType: 57, title: 'Treadmill', end: tread.start + 30 * 60_000, version: 7 });
    expect(recs.find((r) => r.kind === 'speed')!.metersPerSecond).toBeCloseTo(8 / 3.6);
    const oats = recs.find((r) => r.kind === 'nutrition')!;
    expect(oats).toMatchObject({ mealType: 1, energyKcal: 300, protein: 10, iron: 3, name: 'Oats' });
    expect(oats).not.toHaveProperty('dietaryFiber'); // unknown stays unknown
  });
  it('leaves out records imported from Tracked', () => {
    const d = data();
    d.food.push({ ...d.food[0], id: 'trk-fe1' });
    d.sessions.push({ ...d.sessions[0], id: 'trk-s1' });
    expect(outRecords(d, all, lib).some((r) => r.clientId.startsWith('trk-'))).toBe(false);
  });
  it('honours the switches', () => {
    expect(outRecords(data(), new Set(['hydration']), lib).map((r) => r.kind)).toEqual(['hydration']);
  });
  it('makes one segment per exercise, never overlapping', () => {
    const d = data();
    const segs = workoutSegments(d.sessions[0], d.sets, lib);
    expect(segs).toEqual([
      { start: t0 + 4 * 60_000, end: t0 + 9 * 60_000, type: 5, reps: 15 },
      { start: t0 + 19 * 60_000, end: t0 + 20 * 60_000, type: 30, reps: 15 },
    ]);
    expect(segmentType('Barbell back squat')).toBe(51);
    expect(segmentType('Something new', 'vertical_pull')).toBe(31);
    expect(segmentType('Farmer carry')).toBe(0);
    expect(mealType('trk-meal')).toBe(0);
  });
});

describe('write plan', () => {
  it('writes new and changed records, deletes removed ones, keeps the rest', () => {
    const recs = outRecords(data(), all, lib);
    const first = planWrite(recs, {}, all);
    expect(first.upsert.length).toBe(recs.length);
    const written = afterWrite({}, first.upsert, []);
    expect(planWrite(recs, written, all)).toEqual({ upsert: [], remove: [] });
    // an edit bumps updatedAt: rewritten with the same clientId, so Health Connect replaces it
    const edited = data();
    edited.water[0] = { ...edited.water[0], ml: 500, updatedAt: 9 };
    const p2 = planWrite(outRecords(edited, all, lib), written, all);
    expect(p2.upsert.map((r) => r.clientId)).toEqual(['w1']);
    // a deleted food entry and a removed distance are deleted in Health Connect
    const del = data();
    del.food[0] = { ...del.food[0], deleted: true };
    del.cardio[0] = { ...del.cardio[0], distanceKm: null };
    expect(planWrite(outRecords(del, all, lib), written, all).remove.map((r) => r.id).sort()).toEqual(['c1:distance', 'f1']);
    // switched off: nothing written or deleted for that kind
    expect(planWrite([], written, new Set(['hydration'])).remove.map((r) => r.id)).toEqual(['w1']);
    expect(afterWrite(written, [], ['w1'])).not.toHaveProperty('w1');
  });
});

describe('reading back', () => {
  it('skips records the app wrote itself', () => {
    const raw = [
      { id: 'mine', start: t0, end: t0 + 3_600_000, origin: 'io.github.matteo404404.aipertrophy', exerciseType: 70 },
      { id: 'watch', start: t0, end: t0 + 3_600_000, origin: 'com.fitbit.FitbitMobile', exerciseType: 70 },
    ];
    expect(mapRecords('exercise', raw).health.map((r) => r.id)).toEqual(['hc-watch']);
    expect(mapRecords('weight', [{ id: 'w', start: t0, kg: 76, origin: 'io.github.matteo404404.aipertrophy' }]).weighins).toEqual([]);
  });
});
