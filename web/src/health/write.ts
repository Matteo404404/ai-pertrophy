import { CARDIO_TYPES, isCardioType, OWN_PACKAGE } from '../core/cardio';
import type { AppData, CardioEntry, FoodEntry, SetEntry, Session } from '../core/types';
import type { NutrientKey } from '../food/core';

/** What the app can write to Health Connect, each with its own switch and permission. */
export const WRITE_KINDS = [
  { kind: 'exercise', label: 'Workouts and cardio', why: 'Each workout and cardio session as an exercise session, so other apps see your training.' },
  { kind: 'distance', label: 'Cardio distance', why: 'The distance of logged cardio, inside its session.' },
  { kind: 'speed', label: 'Cardio speed', why: 'The speed you set on a treadmill, inside its session.' },
  { kind: 'power', label: 'Cardio power', why: 'Average power of a bike or rower session.' },
  { kind: 'nutrition', label: 'Food', why: 'Each food entry with its meal and nutrients.' },
  { kind: 'hydration', label: 'Water', why: 'Each glass or bottle of water.' },
  { kind: 'weight', label: 'Weight', why: 'Weigh-ins you log here (not imported ones).' },
  { kind: 'bodyFat', label: 'Body fat', why: 'Body-fat measurements you log here.' },
] as const;
export type WriteKind = (typeof WRITE_KINDS)[number]['kind'];
export const writePermission = (k: WriteKind) => `write:${k}`;

/**
 * A record for the native side. clientId is the app's stable id and version its
 * updatedAt, written as Health Connect's clientRecordId and clientRecordVersion, so
 * writing again replaces the record instead of adding a second one.
 */
export interface OutRecord {
  kind: WriteKind;
  clientId: string;
  version: number;
  start: number;
  end: number;
  [k: string]: unknown;
}

const MIN = 60_000;
const noon = (date: string) => new Date(date + 'T12:00:00').getTime();
const MEAL_HOUR: Record<string, number> = { breakfast: 8, lunch: 13, dinner: 19, snack: 16 };
/** NutritionRecord.MEAL_TYPE_*: breakfast 1, lunch 2, dinner 3, snack 4, unknown 0. */
export const mealType = (meal?: string | null) => ({ breakfast: 1, lunch: 2, dinner: 3, snack: 4 } as Record<string, number>)[meal ?? ''] ?? 0;

/** App nutrient keys to NutritionRecord fields, with the unit sent (g, mg or µg as stored). */
export const NUTRITION_FIELDS: Partial<Record<NutrientKey, string>> = {
  kcal: 'energyKcal', protein: 'protein', carbs: 'totalCarbohydrate', fat: 'totalFat', fibre: 'dietaryFiber', sugars: 'sugar',
  satFat: 'saturatedFat', sodium: 'sodium', potassium: 'potassium', calcium: 'calcium', iron: 'iron', magnesium: 'magnesium',
  zinc: 'zinc', vitC: 'vitaminC', vitD: 'vitaminD', b12: 'vitaminB12', folate: 'folate', vitA: 'vitaminA', vitE: 'vitaminE',
  vitK: 'vitaminK', thiamin: 'thiamin', riboflavin: 'riboflavin', b6: 'vitaminB6', niacin: 'niacin', phosphorus: 'phosphorus',
  selenium: 'selenium', iodine: 'iodine', copper: 'copper',
};

/**
 * ExerciseSegment.EXERCISE_SEGMENT_TYPE_* for an exercise, from its movement pattern
 * and name; 0 (unknown) when none fits. The native side drops segments Health Connect
 * rejects for a strength session.
 */
export function segmentType(name: string, pattern?: string | null): number {
  const n = name.toLowerCase();
  const rules: [RegExp | string, number][] = [
    [/bench|chest press/, 5], [/squat/, 51], [/deadlift|rdl|romanian/, 11], [/leg press/, 34], [/leg curl|hamstring curl/, 32],
    [/leg extension/, 33], [/pulldown|pull-down/, 31], [/pull-up|chin-up|pull up/, 42], [/lateral raise/, 30], [/front raise/, 23],
    [/hip thrust/, 25], [/lunge|split squat/, 36], [/plank/, 41], [/curl/, 1], [/pushdown|extension|skull|kickback/, 12],
    [/shoulder press|overhead press|military/, 48], [/row/, 17], [/crunch/, 10], [/back extension/, 2],
  ];
  for (const [re, t] of rules) if (typeof re === 'string' ? n.includes(re) : re.test(n)) return t;
  const byPattern: Record<string, number> = { vertical_pull: 31, horizontal_pull: 17, vertical_push: 48, horizontal_push: 5, squat: 51, hinge: 11, knee_flexion: 32, knee_extension: 33, elbow_flexion: 1, elbow_extension: 12, shoulder_abduction: 30, lunge: 36, hip_extension: 25 };
  return byPattern[pattern ?? ''] ?? 0;
}

/** Segments per exercise in a workout: from a minute before its first set to its last set, never overlapping. */
export function workoutSegments(s: Session, sets: SetEntry[], name: (id: string) => { name: string; pattern?: string | null }): { start: number; end: number; type: number; reps: number }[] {
  const done = sets.filter((x) => x.sessionId === s.id && x.done && x.at != null).sort((a, b) => a.order - b.order);
  const by = new Map<string, SetEntry[]>();
  for (const x of done) by.set(x.exerciseId, [...(by.get(x.exerciseId) ?? []), x]);
  const out: { start: number; end: number; type: number; reps: number }[] = [];
  let last = s.startedAt;
  for (const [id, xs] of by) {
    const ats = xs.map((x) => x.at!);
    const start = Math.max(last, Math.min(...ats) - MIN, s.startedAt);
    const end = Math.min(Math.max(...ats), s.endedAt ?? Infinity);
    if (end <= start) continue;
    const ex = name(id);
    out.push({ start, end, type: segmentType(ex.name, ex.pattern), reps: xs.reduce((a, x) => a + x.reps, 0) });
    last = end;
  }
  return out;
}

function cardioRecords(c: CardioEntry, kinds: Set<WriteKind>): OutRecord[] {
  const start = c.start ?? noon(c.date);
  const end = start + Math.max(1, c.minutes) * MIN;
  const v = c.updatedAt ?? 0;
  const out: OutRecord[] = [];
  const type = isCardioType(c.type) ? CARDIO_TYPES[c.type].hc : 0;
  if (kinds.has('exercise')) out.push({ kind: 'exercise', clientId: c.id, version: v, start, end, exerciseType: type, title: c.name || (isCardioType(c.type) ? CARDIO_TYPES[c.type].label : c.type), notes: c.note ?? null });
  if (kinds.has('distance') && c.distanceKm) out.push({ kind: 'distance', clientId: c.id + ':distance', version: v, start, end, meters: c.distanceKm * 1000 });
  const speed = c.fields?.speedKmh;
  if (kinds.has('speed') && speed) out.push({ kind: 'speed', clientId: c.id + ':speed', version: v, start, end, metersPerSecond: speed / 3.6 });
  const watts = c.fields?.avgWatts;
  if (kinds.has('power') && watts) out.push({ kind: 'power', clientId: c.id + ':power', version: v, start, end, watts });
  return out;
}

function nutritionRecord(e: FoodEntry): OutRecord | null {
  // Supplements carry values only when typed in; one with no energy is not food data.
  if (e.kind === 'supplement' && !e.kcal) return null;
  const start = e.at ?? new Date(e.date + 'T' + String(MEAL_HOUR[e.meal ?? ''] ?? 12).padStart(2, '0') + ':00:00').getTime();
  const r: OutRecord = { kind: 'nutrition', clientId: e.id, version: e.updatedAt ?? 0, start, end: start + MIN, name: e.name, mealType: mealType(e.meal) };
  const values: Partial<Record<NutrientKey, number | null | undefined>> = { kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat, fibre: e.fibre, ...e.nutrients };
  for (const [k, field] of Object.entries(NUTRITION_FIELDS)) {
    const val = values[k as NutrientKey];
    if (val != null && Number.isFinite(val) && val >= 0) r[field] = val;
  }
  return r;
}

/**
 * Every live record the app would write for the enabled kinds. Records imported from
 * Tracked (ids starting with trk-) are left out: Tracked is their source and may have
 * written them to Health Connect itself.
 */
export function outRecords(data: AppData, kinds: Set<WriteKind>, lib: (id: string) => { name: string; pattern?: string | null }): OutRecord[] {
  return allOut(data, kinds, lib).filter((r) => !r.clientId.startsWith('trk-'));
}

function allOut(data: AppData, kinds: Set<WriteKind>, lib: (id: string) => { name: string; pattern?: string | null }): OutRecord[] {
  const out: OutRecord[] = [];
  if (kinds.has('exercise')) {
    for (const s of data.sessions) {
      if (s.deleted || s.endedAt == null) continue;
      out.push({ kind: 'exercise', clientId: s.id, version: s.updatedAt ?? 0, start: s.startedAt, end: Math.max(s.endedAt, s.startedAt + MIN), exerciseType: 70,
        title: s.name || 'Workout', notes: s.notes ?? null, segments: workoutSegments(s, data.sets.filter((x) => !x.deleted), lib) });
    }
  }
  for (const c of data.cardio) if (!c.deleted) out.push(...cardioRecords(c, kinds));
  if (kinds.has('nutrition')) for (const e of data.food) { const r = !e.deleted && nutritionRecord(e); if (r) out.push(r); }
  if (kinds.has('hydration')) for (const w of data.water) if (!w.deleted) { const t = w.at ?? noon(w.date); out.push({ kind: 'hydration', clientId: w.id, version: w.updatedAt ?? 0, start: t, end: t + MIN, ml: w.ml }); }
  if (kinds.has('weight')) for (const w of data.weighins) if (!w.deleted && (w.source ?? 'manual') === 'manual') { const t = noon(w.date) - 4 * 3_600_000; out.push({ kind: 'weight', clientId: w.id, version: w.updatedAt ?? 0, start: t, end: t, kg: w.kg }); }
  if (kinds.has('bodyFat')) for (const m of data.measurements) if (!m.deleted && m.site === 'body_fat') { const t = noon(m.date); out.push({ kind: 'bodyFat', clientId: m.id, version: m.updatedAt ?? 0, start: t, end: t, percent: m.value }); }
  return out;
}

/** What was last written, per clientId: the kind and the version. Kept on the device only. */
export type Written = Record<string, { kind: WriteKind; version: number }>;

/**
 * The work for one pass: records that are new or changed since they were written, and
 * written records whose app record is gone (deleted, or no longer produced, such as a
 * distance removed from a cardio entry). Turning a kind off stops writing it but deletes nothing.
 */
export function planWrite(records: OutRecord[], written: Written, kinds: Set<WriteKind>) {
  const live = new Map(records.map((r) => [r.clientId, r]));
  const upsert = records.filter((r) => written[r.clientId]?.version !== r.version);
  const remove = Object.entries(written).filter(([id, w]) => kinds.has(w.kind) && !live.has(id)).map(([id, w]) => ({ id, kind: w.kind }));
  return { upsert, remove };
}

/** The written state after a pass, given which writes and deletes succeeded. */
export function afterWrite(written: Written, ok: OutRecord[], removed: string[]): Written {
  const next = { ...written };
  for (const r of ok) next[r.clientId] = { kind: r.kind, version: r.version };
  for (const id of removed) delete next[id];
  return next;
}

/** True for a raw record the app wrote itself; read-back skips these so nothing returns as a duplicate. */
export const isOwn = (origin?: string | null) => origin === OWN_PACKAGE;
