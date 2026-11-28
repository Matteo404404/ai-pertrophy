import type { CardioEntry, HealthRecord, Session } from './types';

// --- Cardio types and their own fields ---

export interface FieldDef { key: string; label: string; unit?: string; step?: number; options?: string[] }

const F = {
  speedKmh: { key: 'speedKmh', label: 'Speed', unit: 'km/h', step: 0.1 },
  inclinePct: { key: 'inclinePct', label: 'Incline', unit: '%', step: 0.5 },
  elevationM: { key: 'elevationM', label: 'Elevation gain', unit: 'm' },
  steps: { key: 'steps', label: 'Steps' },
  avgWatts: { key: 'avgWatts', label: 'Average power', unit: 'W' },
  maxWatts: { key: 'maxWatts', label: 'Max power', unit: 'W' },
  level: { key: 'level', label: 'Resistance level' },
  cadence: { key: 'cadence', label: 'Cadence', unit: 'rpm' },
  rampLevel: { key: 'rampLevel', label: 'Incline or ramp level' },
  spm: { key: 'spm', label: 'Strides per minute' },
  split500: { key: 'split500', label: 'Split per 500 m', unit: 's' },
  strokeRate: { key: 'strokeRate', label: 'Stroke rate', unit: '/min' },
  damper: { key: 'damper', label: 'Damper' },
  floors: { key: 'floors', label: 'Floors' },
  lengths: { key: 'lengths', label: 'Lengths' },
  poolM: { key: 'poolM', label: 'Pool length', unit: 'm' },
  stroke: { key: 'stroke', label: 'Stroke', options: ['Freestyle', 'Backstroke', 'Breaststroke', 'Butterfly', 'Mixed'] },
  roundCount: { key: 'roundCount', label: 'Rounds' },
  workSec: { key: 'workSec', label: 'Work per round', unit: 's' },
  restSec: { key: 'restSec', label: 'Rest per round', unit: 's' },
  exercisesPerRound: { key: 'exercisesPerRound', label: 'Exercises per round' },
  jumps: { key: 'jumps', label: 'Jumps' },
} satisfies Record<string, FieldDef>;

/**
 * Cardio types: label, the Health Connect exercise type written for it, the Health
 * Connect types counted as the same activity when merging, and the type's own fields.
 * Every type also has time, distance, heart rate, the device's calorie estimate,
 * perceived effort (RPE 1-10) and notes.
 */
export const CARDIO_TYPES = {
  treadmill: { label: 'Treadmill', hc: 57, same: [57, 56, 79], fields: [F.speedKmh, F.inclinePct] },
  run: { label: 'Outdoor run', hc: 56, same: [56, 57], fields: [F.elevationM] },
  walk: { label: 'Walk', hc: 79, same: [79, 37, 57], fields: [F.elevationM, F.steps] },
  bike: { label: 'Stationary bike', hc: 9, same: [9, 8], fields: [F.avgWatts, F.maxWatts, F.level, F.cadence] },
  elliptical: { label: 'Elliptical', hc: 25, same: [25], fields: [F.level, F.rampLevel, F.spm] },
  rower: { label: 'Rower', hc: 54, same: [54, 53], fields: [F.split500, F.avgWatts, F.strokeRate, F.damper] },
  stairs: { label: 'Stair climber', hc: 69, same: [69, 68], fields: [F.floors, F.steps, F.level] },
  swim: { label: 'Swimming', hc: 74, same: [74, 73], fields: [F.lengths, F.poolM, F.stroke] },
  boxing: { label: 'Boxing', hc: 11, same: [11, 44], fields: [F.roundCount, F.workSec, F.restSec] },
  hiit: { label: 'HIIT', hc: 36, same: [36, 10, 26], fields: [F.roundCount, F.workSec, F.restSec, F.exercisesPerRound] },
  circuit: { label: 'Circuit', hc: 36, same: [36, 10, 26, 13], fields: [F.roundCount, F.workSec, F.restSec, F.exercisesPerRound] },
  rope: { label: 'Jump rope', hc: 0, same: [0, 36], fields: [F.roundCount, F.jumps] },
  custom: { label: 'Other', hc: 0, same: [] as number[], fields: [] as FieldDef[] },
} as const;
export type CardioType = keyof typeof CARDIO_TYPES;

/** The type's own fields. */
export const fieldsOf = (t: CardioType): readonly FieldDef[] => CARDIO_TYPES[t].fields;

export const isCardioType = (t: string): t is CardioType => Object.hasOwn(CARDIO_TYPES, t);
/** Types where pace (min per km) is the natural measure; the others use speed. */
export const PACE_TYPES: readonly string[] = ['treadmill', 'run', 'walk'];

/** Types whose distance is entered in metres (stored in km like the rest). */
export const distanceUnit = (type: string): 'km' | 'm' => (type === 'swim' || type === 'rower' ? 'm' : 'km');

/** Values a round can carry, with the unit shown next to them. */
export const ROUND_VALUES = [['watts', 'W'], ['speedKmh', 'km/h'], ['level', 'level'], ['distanceM', 'm']] as const;

/** Speed in km/h from distance and time; null without both. */
export const speedKmh = (km?: number | null, minutes?: number | null) => (km && minutes ? km / (minutes / 60) : null);
/** Pace in seconds per km from distance and time; null without both. */
export const paceSecPerKm = (km?: number | null, minutes?: number | null) => (km && minutes ? (minutes * 60) / km : null);
export const fmtPace = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`.replace(/^(\d+):60$/, (_, m) => `${Number(m) + 1}:00`);

/** The cardio type a Health Connect exercise type stands for: an exact match first, then the types it is counted with. */
export function typeOfHc(hcType: number | null | undefined): Exclude<CardioType, 'custom'> | null {
  const t = hcType ?? 0;
  if (!t) return null;
  const keys = (Object.keys(CARDIO_TYPES) as CardioType[]).filter((k): k is Exclude<CardioType, 'custom'> => k !== 'custom');
  return keys.find((k) => CARDIO_TYPES[k].hc === t) ?? keys.find((k) => (CARDIO_TYPES[k].same as readonly number[]).includes(t)) ?? null;
}

/** Older entries hold a free name as type; they are shown by that name and treated as "other". */
export const cardioLabel = (c: Pick<CardioEntry, 'type' | 'name'>) => c.name || (isCardioType(c.type) ? CARDIO_TYPES[c.type].label : c.type);

// --- Health Connect exercise types ---

export type ExerciseCategory = 'cardio' | 'strength' | 'mobility' | 'sport' | 'other';

/** ExerciseSessionRecord.EXERCISE_TYPE_* values (connect-client 1.1.0) with a label and how the app counts them. */
export const HC_EXERCISE: Record<number, [string, ExerciseCategory]> = {
  0: ['Workout', 'other'], 2: ['Badminton', 'sport'], 4: ['Baseball', 'sport'], 5: ['Basketball', 'sport'],
  8: ['Cycling', 'cardio'], 9: ['Stationary bike', 'cardio'], 10: ['Boot camp', 'cardio'], 11: ['Boxing', 'cardio'],
  13: ['Calisthenics', 'strength'], 14: ['Cricket', 'sport'], 16: ['Dancing', 'cardio'], 25: ['Elliptical', 'cardio'],
  26: ['Exercise class', 'other'], 27: ['Fencing', 'sport'], 28: ['American football', 'sport'], 29: ['Australian football', 'sport'],
  31: ['Frisbee', 'sport'], 32: ['Golf', 'sport'], 33: ['Guided breathing', 'mobility'], 34: ['Gymnastics', 'sport'],
  35: ['Handball', 'sport'], 36: ['HIIT', 'cardio'], 37: ['Hiking', 'cardio'], 38: ['Ice hockey', 'sport'],
  39: ['Ice skating', 'cardio'], 44: ['Martial arts', 'sport'], 46: ['Paddling', 'cardio'], 47: ['Paragliding', 'sport'],
  48: ['Pilates', 'mobility'], 50: ['Racquetball', 'sport'], 51: ['Rock climbing', 'sport'], 52: ['Roller hockey', 'sport'],
  53: ['Rowing', 'cardio'], 54: ['Rowing machine', 'cardio'], 55: ['Rugby', 'sport'], 56: ['Running', 'cardio'],
  57: ['Treadmill', 'cardio'], 58: ['Sailing', 'sport'], 59: ['Scuba diving', 'sport'], 60: ['Skating', 'cardio'],
  61: ['Skiing', 'cardio'], 62: ['Snowboarding', 'sport'], 63: ['Snowshoeing', 'cardio'], 64: ['Football', 'sport'],
  65: ['Softball', 'sport'], 66: ['Squash', 'sport'], 68: ['Stair climbing', 'cardio'], 69: ['Stair climber', 'cardio'],
  70: ['Strength training', 'strength'], 71: ['Stretching', 'mobility'], 72: ['Surfing', 'sport'], 73: ['Open-water swim', 'cardio'],
  74: ['Pool swim', 'cardio'], 75: ['Table tennis', 'sport'], 76: ['Tennis', 'sport'], 78: ['Volleyball', 'sport'],
  79: ['Walking', 'cardio'], 80: ['Water polo', 'sport'], 81: ['Weightlifting', 'strength'], 82: ['Wheelchair', 'cardio'], 83: ['Yoga', 'mobility'],
};

export const hcLabel = (r: Pick<HealthRecord, 'exerciseType' | 'title'>) => HC_EXERCISE[r.exerciseType ?? 0]?.[0] ?? r.title ?? 'Workout';
export const hcCategory = (r: Pick<HealthRecord, 'exerciseType'>): ExerciseCategory => HC_EXERCISE[r.exerciseType ?? 0]?.[1] ?? 'other';
export const CATEGORY_LABEL: Record<ExerciseCategory, string> = {
  cardio: 'cardio', strength: 'strength session', mobility: 'mobility session', sport: 'sport', other: 'workout',
};

/** The app's own package: records it wrote to Health Connect are skipped when reading back. */
export const OWN_PACKAGE = 'io.github.matteo404404.aipertrophy';

// --- Merging logged training with Health Connect sessions ---

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
/** Overlap of at least half of the shorter of two intervals. */
export function sameTime(a0: number, a1: number, b0: number, b1: number): boolean {
  const shorter = Math.max(1, Math.min(a1 - a0, b1 - b0));
  return overlap(a0, a1, b0, b1) >= shorter / 2;
}

/** A logged cardio type and a Health Connect type describe the same activity ("other" on either side matches any cardio). */
export function compatible(type: string, hcType: number | null | undefined): boolean {
  const t = hcType ?? 0;
  if (!isCardioType(type) || type === 'custom' || t === 0) return true;
  return (CARDIO_TYPES[type].same as readonly number[]).includes(t);
}

const cardioSpan = (c: CardioEntry): [number, number] | null => (c.start != null ? [c.start, c.start + c.minutes * 60_000] : null);

export type Activity =
  | { kind: 'session'; date: string; at: number; session: Session; watch: HealthRecord[] }
  | { kind: 'cardio'; date: string; at: number; cardio: CardioEntry; watch: HealthRecord[] }
  | { kind: 'watch'; date: string; at: number; record: HealthRecord; category: ExerciseCategory; copies: HealthRecord[] };

/**
 * One list of training, each session once. Rules, in order:
 * 1. Records the app wrote itself are skipped.
 * 2. Health Connect sessions from several apps for the same time (overlap of half
 *    the shorter one, same category) are one session: the preferred app's copy is kept,
 *    else the one with more detail, else the longest; the others are listed as copies.
 * 3. A Health Connect session that overlaps a logged workout for half of the shorter
 *    one attaches to that workout (its heart rate and calories are shown there), whatever
 *    its type, so a watch's strength or walking record of a gym session is never cardio.
 * 4. A cardio session attaches to logged cardio of a compatible type that overlaps it
 *    the same way, or, for logged cardio without a start time, on the same day within
 *    15% of its duration. An explicit link (hcId) always wins; an unlinked pair never merges.
 * 5. What is left stands alone, labelled by its type and category.
 */
export function mergeActivities(sessions: Session[], cardio: CardioEntry[], health: HealthRecord[], preferred?: string | null): Activity[] {
  const logged = sessions.filter((s) => s.endedAt != null);
  const out: Activity[] = [
    ...logged.map((s) => ({ kind: 'session' as const, date: s.date, at: s.startedAt, session: s, watch: [] as HealthRecord[] })),
    ...cardio.map((c) => ({ kind: 'cardio' as const, date: c.date, at: c.start ?? 0, cardio: c, watch: [] as HealthRecord[] })),
  ];
  const bySession = new Map(out.filter((a) => a.kind === 'session').map((a) => [(a as { session: Session }).session.id, a as Extract<Activity, { kind: 'session' }>]));
  const byCardio = new Map(out.filter((a) => a.kind === 'cardio').map((a) => [(a as { cardio: CardioEntry }).cardio.id, a as Extract<Activity, { kind: 'cardio' }>]));
  const records = health.filter((r) => r.kind === 'exercise' && r.start != null && r.end != null && r.origin !== OWN_PACKAGE)
    .sort((a, b) => a.start! - b.start!);
  // Rule 2: group copies of one session written by several apps.
  const groups: HealthRecord[][] = [];
  for (const r of records) {
    const g = groups.find((x) => hcCategory(x[0]) === hcCategory(r) && x.some((y) => sameTime(y.start!, y.end!, r.start!, r.end!)));
    if (g) g.push(r); else groups.push([r]);
  }
  const detail = (r: HealthRecord) => (r.detail ? Object.values(r.detail).filter((v) => v != null && (!Array.isArray(v) || v.length)).length : 0);
  const score = (r: HealthRecord) => [preferred && r.origin === preferred ? 1 : 0, detail(r), r.end! - r.start!];
  for (const g of groups) {
    const best = g.reduce((a, b) => { const sa = score(a), sb = score(b); const i = sa.findIndex((v, k) => v !== sb[k]); return i >= 0 && sb[i] > sa[i] ? b : a; });
    const copies = g.filter((r) => r !== best);
    const ids = new Set(g.map((r) => r.id));
    // Explicit links first.
    const linked = cardio.find((c) => c.hcId && ids.has(c.hcId));
    if (linked) { byCardio.get(linked.id)!.watch.push(best, ...copies); continue; }
    const s = logged.find((x) => sameTime(best.start!, best.end!, x.startedAt, x.endedAt!));
    if (s) { bySession.get(s.id)!.watch.push(best, ...copies); continue; }
    const cat = hcCategory(best);
    if (cat === 'cardio' || cat === 'other') {
      const dur = best.end! - best.start!;
      const c = cardio.find((x) => !x.hcId && !(x.unlinked ?? []).some((id) => ids.has(id)) && compatible(x.type, best.exerciseType) && byCardio.get(x.id)!.watch.length === 0 && (() => {
        const span = cardioSpan(x);
        return span ? sameTime(span[0], span[1], best.start!, best.end!) : x.date === best.date && Math.abs(x.minutes * 60_000 - dur) <= 0.15 * dur;
      })());
      if (c) { byCardio.get(c.id)!.watch.push(best, ...copies); continue; }
    }
    out.push({ kind: 'watch', date: best.date, at: best.start!, record: best, category: cat, copies });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
}

/** Minutes of an activity counted as cardio: logged cardio by its own time, a stand-alone Health Connect cardio session by its duration, nothing else. */
export function cardioMinutes(a: Activity): number {
  if (a.kind === 'cardio') return a.cardio.minutes;
  if (a.kind === 'watch' && a.category === 'cardio') return Math.round((a.record.end! - a.record.start!) / 60_000);
  return 0;
}

/** Cardio minutes between two dates (inclusive), each session counted once. */
export function cardioMinutesBetween(acts: Activity[], from: string, to: string): number {
  return acts.filter((a) => a.date >= from && a.date <= to).reduce((s, a) => s + cardioMinutes(a), 0);
}

/**
 * The value of a merged session field with where it came from: what was typed in the
 * app wins for fields a person sets (type, level, incline, rounds); for measured
 * fields (heart rate, calories, distance) the device's value is used when the app has none.
 */
export function mergedValue<T>(logged: T | null | undefined, device: T | null | undefined): { value: T; source: 'logged' | 'device' } | null {
  if (logged != null) return { value: logged, source: 'logged' };
  if (device != null) return { value: device, source: 'device' };
  return null;
}
