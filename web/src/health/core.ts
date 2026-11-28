import { addDays, today } from '../core/dates';
import type { HealthKind, HealthRecord, SleepStage, WeighIn, WeighInSource } from '../core/types';

/** Local calendar day of an epoch-ms instant. */
export function localDay(ms: number): string {
  return today(new Date(ms));
}

// --- Mapping raw bridge payloads (see HealthConnectPlugin.kt) to stored records ---

export interface RawRecord {
  id?: string;
  start?: number;
  end?: number;
  origin?: string;
  date?: string;
  origins?: string[];
  [k: string]: unknown;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Bridge read types and the stored kind each maps to. Weight goes to weigh-ins instead. */
export const READ_TYPES = {
  sleep: 'sleep', restingHeartRate: 'restingHr', hrv: 'hrv', steps: 'steps', heartRate: 'heartRate',
  activeCalories: 'activeKcal', totalCalories: 'totalKcal', exercise: 'exercise', bodyFat: 'bodyFat',
} as const satisfies Record<string, HealthKind>;
export type ReadType = keyof typeof READ_TYPES | 'weight';

export function mapRecords(type: ReadType, raw: RawRecord[], day = localDay): { health: HealthRecord[]; weighins: WeighIn[] } {
  if (type === 'weight') {
    const weighins = raw
      .filter((r) => r.id && num(r.start) != null && (num(r.kg) ?? 0) > 0)
      .map((r): WeighIn => ({
        id: `hc-${r.id}`, date: day(r.start!), kg: Math.round(num(r.kg)! * 100) / 100,
        source: 'health-connect', origin: r.origin ?? null,
      }));
    return { health: [], weighins };
  }
  const kind = READ_TYPES[type];
  const health: HealthRecord[] = [];
  for (const r of raw) {
    if (r.date) {
      // Daily aggregate from Health Connect; one record per kind and day.
      const value = num(r.steps) ?? num(r.kcal) ?? num(r.avg);
      if (value == null) continue;
      health.push({
        id: `hc-${kind}-${r.date}`, kind, date: r.date, value, min: num(r.min), max: num(r.max),
        source: 'health-connect', origin: (r.origins ?? []).join(', ') || null,
      });
      continue;
    }
    if (!r.id || num(r.start) == null) continue;
    const start = num(r.start)!, end = num(r.end) ?? start;
    const rec: HealthRecord = {
      id: `hc-${r.id}`, kind, date: day(kind === 'sleep' ? end : start), start, end,
      source: 'health-connect', origin: r.origin ?? null,
    };
    if (kind === 'sleep') {
      rec.stages = Array.isArray(r.stages)
        ? (r.stages as SleepStage[]).filter((s) => num(s.start) != null && num(s.end) != null && num(s.stage) != null)
        : [];
      rec.title = typeof r.title === 'string' ? r.title : null;
    } else if (kind === 'exercise') {
      rec.exerciseType = num(r.exerciseType);
      rec.title = typeof r.title === 'string' ? r.title : null;
    } else {
      rec.value = num(r.bpm) ?? num(r.rmssdMs) ?? num(r.percent);
      if (rec.value == null) continue;
    }
    health.push(rec);
  }
  return { health, weighins: [] };
}

// --- Sleep ---

const ASLEEP = new Set([2, 4, 5, 6]);

export interface SleepNight {
  record: HealthRecord;
  inBedMs: number;
  asleepMs: number;
  stages: { awake: number; light: number; deep: number; rem: number; unknown: number };
}

/**
 * Several apps can write the same night (a watch and the phone). Overlapping
 * sessions are grouped; the one with stage data wins, then the longest.
 */
export function dedupSleep(records: HealthRecord[]): HealthRecord[] {
  const sorted = records.filter((r) => r.kind === 'sleep' && r.start != null && r.end != null)
    .sort((a, b) => a.start! - b.start!);
  const out: HealthRecord[] = [];
  let group: HealthRecord[] = [];
  let groupEnd = -Infinity;
  const flush = () => {
    if (!group.length) return;
    out.push(group.reduce((best, r) => {
      const score = (x: HealthRecord) => [(x.stages?.length ?? 0) > 0 ? 1 : 0, x.end! - x.start!];
      const [a1, a2] = score(best), [b1, b2] = score(r);
      return b1 > a1 || (b1 === a1 && b2 > a2) ? r : best;
    }));
    group = [];
  };
  for (const r of sorted) {
    if (r.start! >= groupEnd) flush();
    group.push(r);
    groupEnd = group.length === 1 ? r.end! : Math.max(groupEnd, r.end!);
  }
  flush();
  return out;
}

export function summarizeSleep(r: HealthRecord): SleepNight {
  const inBedMs = (r.end ?? 0) - (r.start ?? 0);
  const stages = { awake: 0, light: 0, deep: 0, rem: 0, unknown: 0 };
  for (const s of r.stages ?? []) {
    const d = Math.max(0, s.end - s.start);
    if (s.stage === 4) stages.light += d;
    else if (s.stage === 5) stages.deep += d;
    else if (s.stage === 6) stages.rem += d;
    else if (s.stage === 1 || s.stage === 3 || s.stage === 7) stages.awake += d;
    else stages.unknown += d;
  }
  const staged = (r.stages ?? []).filter((s) => ASLEEP.has(s.stage)).reduce((a, s) => a + Math.max(0, s.end - s.start), 0);
  return { record: r, inBedMs, asleepMs: r.stages?.length ? staged : inBedMs, stages };
}

// --- Daily series and baselines ---

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** One value per day for a kind; several readings on a day are reduced to their median. */
export function daily(records: HealthRecord[], kind: HealthKind): Map<string, number> {
  const by = new Map<string, number[]>();
  for (const r of records) if (r.kind === kind && r.value != null) by.set(r.date, [...(by.get(r.date) ?? []), r.value]);
  return new Map([...by].sort(([a], [b]) => a.localeCompare(b)).map(([d, v]) => [d, median(v)]));
}

export interface Baseline {
  mean: number;
  sd: number;
  n: number;
}

/**
 * Your own baseline for a day: mean and SD of the previous `window` days, the day
 * itself excluded, with at least `min` days of data. With log = true the statistics
 * are computed on ln(value) and returned back-transformed (mean = geometric mean,
 * band = mean·e^±sd), as is usual for RMSSD whose distribution is skewed
 * (Plews et al. 2012).
 */
export function baseline(series: Map<string, number>, date: string, { window = 28, min = 7, log = false } = {}): Baseline | null {
  const from = addDays(date, -window);
  const vals = [...series].filter(([d]) => d >= from && d < date).map(([, v]) => (log ? Math.log(v) : v));
  if (vals.length < min) return null;
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, vals.length - 1));
  return log ? { mean: Math.exp(mean), sd, n: vals.length } : { mean, sd, n: vals.length };
}

/** Band around a baseline: mean ± sd, or for log baselines mean·e^±sd. */
export function band(b: Baseline, log = false): [number, number] {
  return log ? [b.mean * Math.exp(-b.sd), b.mean * Math.exp(b.sd)] : [b.mean - b.sd, b.mean + b.sd];
}

/** Mean of the last `days` days up to and including date; null with fewer than 3 values. */
export function recentMean(series: Map<string, number>, date: string, days = 7): number | null {
  const from = addDays(date, -(days - 1));
  const vals = [...series].filter(([d]) => d >= from && d <= date).map(([, v]) => v);
  return vals.length >= 3 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

// --- Weight: merge manual, imported and Health Connect weigh-ins ---

const PREFERENCE: Record<WeighInSource, number> = { manual: 0, tracked: 1, 'health-connect': 2 };

/**
 * The same weigh-in often arrives twice: logged by hand or imported from Tracked and
 * also synced into Health Connect by the scale or by Tracked. On one day, a reading
 * within `tolerance` kg of a reading already kept is the same measurement and is
 * dropped. Manual beats Tracked beats Health Connect.
 */
export function mergeWeighins(all: WeighIn[], tolerance = 0.1): WeighIn[] {
  const sorted = [...all].sort((a, b) =>
    a.date.localeCompare(b.date) || PREFERENCE[a.source ?? 'manual'] - PREFERENCE[b.source ?? 'manual']);
  const out: WeighIn[] = [];
  for (const w of sorted) {
    const dup = out.some((k) => k.date === w.date && Math.abs(k.kg - w.kg) <= tolerance + 1e-9);
    if (!dup) out.push(w);
  }
  return out;
}

/** Exercise type codes, checked against ExerciseSessionRecord in connect-client 1.1.0. */
export const EXERCISE_TYPES: Record<number, string> = {
  0: 'Workout', 8: 'Cycling', 9: 'Stationary cycling', 13: 'Calisthenics', 25: 'Elliptical', 37: 'Hiking',
  48: 'Pilates', 54: 'Rowing machine', 56: 'Running', 57: 'Treadmill running', 70: 'Strength training',
  71: 'Stretching', 74: 'Pool swimming', 79: 'Walking', 81: 'Weightlifting', 83: 'Yoga',
};
