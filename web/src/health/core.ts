import { addDays, today } from '../core/dates';
import type { ExerciseDetail, HealthKind, HealthRecord, SleepStage, WeighIn, WeighInSource } from '../core/types';
import { OWN_PACKAGE } from '../core/cardio';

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
  activeCalories: 'activeKcal', totalCalories: 'totalKcal', exercise: 'exercise', bodyFat: 'bodyFat', vo2Max: 'vo2max',
} as const satisfies Record<string, HealthKind>;
export type ReadType = keyof typeof READ_TYPES | 'weight';

/** Heart-rate samples averaged per minute, so a long session stays small. */
export function perMinute(samples: [number, number][]): [number, number][] {
  const by = new Map<number, number[]>();
  for (const [t, v] of samples) if (Number.isFinite(t) && Number.isFinite(v)) { const m = Math.floor(t / 60_000) * 60_000; by.set(m, [...(by.get(m) ?? []), v]); }
  return [...by].sort((a, b) => a[0] - b[0]).map(([m, vs]) => [m, Math.round(vs.reduce((a, b) => a + b, 0) / vs.length)]);
}

function exerciseDetail(d: unknown): ExerciseDetail | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  const out: ExerciseDetail = {};
  for (const k of ['distanceM', 'kcal', 'steps', 'elevationM', 'avgSpeed', 'avgWatts', 'maxWatts', 'avgCadence'] as const) { const v = num(o[k]); if (v != null) out[k] = v; }
  if (Array.isArray(o.hr)) { const hr = perMinute(o.hr as [number, number][]); if (hr.length) out.hr = hr; }
  const spans = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]).filter((s) => num(s.start) != null && num(s.end) != null) : []);
  const seg = spans(o.segments).map((s) => ({ start: num(s.start)!, end: num(s.end)!, type: num(s.type) ?? 0, reps: num(s.reps) }));
  const laps = spans(o.laps).map((s) => ({ start: num(s.start)!, end: num(s.end)!, lengthM: num(s.lengthM) }));
  if (seg.length) out.segments = seg;
  if (laps.length) out.laps = laps;
  return Object.keys(out).length ? out : null;
}

export function mapRecords(type: ReadType, rawAll: RawRecord[], day = localDay): { health: HealthRecord[]; weighins: WeighIn[] } {
  // Records the app wrote itself are not read back, so nothing returns as a duplicate.
  const raw = rawAll.filter((r) => r.origin !== OWN_PACKAGE);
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
      const detail = exerciseDetail(r.detail);
      if (detail) rec.detail = detail;
    } else {
      rec.value = num(r.bpm) ?? num(r.rmssdMs) ?? num(r.percent) ?? num(r.vo2);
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
 * sessions are grouped; the preferred source wins, then the one with stage data,
 * then the longest.
 */
export function dedupSleep(records: HealthRecord[], preferred?: string | null): HealthRecord[] {
  const sorted = records.filter((r) => r.kind === 'sleep' && r.start != null && r.end != null)
    .sort((a, b) => a.start! - b.start!);
  const out: HealthRecord[] = [];
  let group: HealthRecord[] = [];
  let groupEnd = -Infinity;
  const flush = () => {
    if (!group.length) return;
    out.push(group.reduce((best, r) => {
      const score = (x: HealthRecord) => [preferred && x.origin === preferred ? 1 : 0, (x.stages?.length ?? 0) > 0 ? 1 : 0, x.end! - x.start!];
      const a = score(best), b = score(r);
      const i = a.findIndex((v, k) => v !== b[k]);
      return i >= 0 && b[i] > a[i] ? r : best;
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
  if (!r.stages?.length && r.stageMin) {
    // Logged as minutes per stage (Tracked, by hand) rather than as a timeline.
    for (const k of ['awake', 'light', 'deep', 'rem'] as const) stages[k] = (r.stageMin[k] ?? 0) * 60000;
  }
  const asleepMs = r.stages?.length ? staged : r.asleepMin != null ? r.asleepMin * 60000 : inBedMs;
  return { record: r, inBedMs, asleepMs, stages };
}

// --- Daily series and baselines ---

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Readable names for apps that write to Health Connect. */
export const ORIGIN_LABEL: Record<string, string> = {
  'com.fitbit.FitbitMobile': 'Fitbit', 'com.google.android.apps.fitness': 'Google Fit', 'com.tracked.mobile': 'Tracked',
  'com.google.android.apps.healthdata': 'Health Connect', 'com.sec.android.app.shealth': 'Samsung Health',
};
export const originLabel = (o?: string | null) => (o ? ORIGIN_LABEL[o] ?? o : 'unknown source');

/** Apps that wrote a kind, with the number of days each has data, most days first. */
export function originsOf(records: HealthRecord[], kind: HealthKind): [string, number][] {
  const days = new Map<string, Set<string>>();
  for (const r of records) if (r.kind === kind) days.set(r.origin ?? '', (days.get(r.origin ?? '') ?? new Set()).add(r.date));
  return [...days].map(([o, d]) => [o, d.size] as [string, number]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/**
 * One value per day from one source. Sources measure differently (a phone app and a
 * watch can disagree by 25 bpm on resting heart rate), so readings are never mixed:
 * each day uses the preferred source when it has data that day, otherwise the source
 * with the most days of data overall. Several readings from that source on a day are
 * reduced to their median.
 */
export function dailyWithSource(records: HealthRecord[], kind: HealthKind, preferred?: string | null): Map<string, { value: number; origin: string }> {
  const rank = new Map(originsOf(records, kind).map(([o], i) => [o, i]));
  if (preferred && rank.has(preferred)) rank.set(preferred, -1);
  const by = new Map<string, Map<string, number[]>>();
  for (const r of records) {
    if (r.kind !== kind || r.value == null) continue;
    const day = by.get(r.date) ?? new Map<string, number[]>();
    day.set(r.origin ?? '', [...(day.get(r.origin ?? '') ?? []), r.value]);
    by.set(r.date, day);
  }
  const out = new Map<string, { value: number; origin: string }>();
  for (const [date, day] of [...by].sort(([a], [b]) => a.localeCompare(b))) {
    const origin = [...day.keys()].sort((a, b) => (rank.get(a) ?? 99) - (rank.get(b) ?? 99))[0];
    out.set(date, { value: median(day.get(origin)!), origin });
  }
  return out;
}

/**
 * The records of one source per day, by the same rule as dailyWithSource: the
 * preferred source when it has records that day, else the source with most days.
 * Used for exercise sessions, which two apps often both record.
 */
export function oneSourcePerDay(records: HealthRecord[], kind: HealthKind, preferred?: string | null): HealthRecord[] {
  const rank = new Map(originsOf(records, kind).map(([o], i) => [o, i]));
  if (preferred && rank.has(preferred)) rank.set(preferred, -1);
  const best = new Map<string, string>();
  for (const r of records) {
    if (r.kind !== kind) continue;
    const cur = best.get(r.date), o = r.origin ?? '';
    if (cur == null || (rank.get(o) ?? 99) < (rank.get(cur) ?? 99)) best.set(r.date, o);
  }
  return records.filter((r) => r.kind === kind && (r.origin ?? '') === best.get(r.date));
}

export interface Night {
  date: string;
  asleepMs: number;
  inBedMs: number;
  parts: number;
  stages: SleepNight['stages'];
  hasStages: boolean;
  origin: string | null;
  /** efficiency (percent) and quality (1-5) where a source gives them, else absent */
  efficiency?: number;
  quality?: number;
  /** ids of the records behind the night, to delete a night logged by hand */
  manualIds?: string[];
}

/**
 * One row per night: sessions (after de-duplication) grouped by the day they end on,
 * asleep time summed. parts > 1 means the night was split or included a nap.
 */
export function sleepByNight(records: HealthRecord[], preferred?: string | null): Night[] {
  const by = new Map<string, Night>();
  for (const s of dedupSleep(records, preferred).map(summarizeSleep)) {
    const n = by.get(s.record.date) ?? { date: s.record.date, asleepMs: 0, inBedMs: 0, parts: 0, hasStages: false, origin: s.record.origin ?? null,
      stages: { awake: 0, light: 0, deep: 0, rem: 0, unknown: 0 } };
    n.asleepMs += s.asleepMs; n.inBedMs += s.inBedMs; n.parts++;
    n.hasStages ||= (s.record.stages?.length ?? 0) > 0 || !!s.record.stageMin;
    if (s.record.efficiency != null) n.efficiency = s.record.efficiency;
    if (s.record.quality != null) n.quality = s.record.quality;
    if (s.record.source === 'manual') n.manualIds = [...(n.manualIds ?? []), s.record.id];
    for (const k of Object.keys(n.stages) as (keyof Night['stages'])[]) n.stages[k] += s.stages[k];
    by.set(n.date, n);
  }
  return [...by.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export function daily(records: HealthRecord[], kind: HealthKind, preferred?: string | null): Map<string, number> {
  return new Map([...dailyWithSource(records, kind, preferred)].map(([d, v]) => [d, v.value]));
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
