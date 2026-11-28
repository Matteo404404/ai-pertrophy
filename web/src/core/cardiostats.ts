import { addDays, daysBetween, weekStart } from './dates';
import { CARDIO_TYPES, cardioLabel, cardioMinutes, hcLabel, mergedValue, PACE_TYPES, paceSecPerKm, speedKmh, typeOfHc, type Activity, type CardioType } from './cardio';
import { linearFit } from './stats';
import type { Phase, Settings } from './types';

/** One cardio session counted once: logged cardio with the device's values merged in, or a Health Connect session on its own. */
export interface CardioSession {
  id: string;
  date: string;
  type: CardioType | 'other';
  label: string;
  minutes: number;
  distanceKm: number | null;
  speedKmh: number | null;
  paceSecPerKm: number | null;
  avgWatts: number | null;
  maxWatts: number | null;
  avgHr: number | null;
  maxHr: number | null;
  /** heart-rate samples [epoch ms, bpm] from Health Connect */
  hr: [number, number][] | null;
  end: number | null;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Cardio sessions out of the merged activity list: the merge rules decide what is one session. */
export function cardioSessions(acts: Activity[]): CardioSession[] {
  const out: CardioSession[] = [];
  for (const a of acts) {
    if (cardioMinutes(a) <= 0) continue;
    if (a.kind === 'cardio') {
      const c = a.cardio, d = a.watch[0]?.detail ?? null;
      const km = mergedValue(c.distanceKm, d?.distanceM != null ? d.distanceM / 1000 : null)?.value ?? null;
      const hr = d?.hr?.length ? d.hr : null;
      const fieldSpeed = c.fields?.speedKmh ?? null;
      out.push({
        id: c.id, date: c.date, type: (CARDIO_TYPES as Record<string, unknown>)[c.type] ? (c.type as CardioType) : 'other', label: cardioLabel(c), minutes: c.minutes,
        distanceKm: km, speedKmh: speedKmh(km, c.minutes) ?? fieldSpeed ?? (d?.avgSpeed != null ? d.avgSpeed * 3.6 : null),
        paceSecPerKm: paceSecPerKm(km, c.minutes) ?? (fieldSpeed ? 3600 / fieldSpeed : null),
        avgWatts: c.fields?.avgWatts ?? d?.avgWatts ?? null, maxWatts: c.fields?.maxWatts ?? d?.maxWatts ?? null,
        avgHr: c.avgHr ?? (hr ? avg(hr.map((x) => x[1])) : null), maxHr: c.maxHr ?? (hr ? Math.max(...hr.map((x) => x[1])) : null),
        hr, end: c.start != null ? c.start + c.minutes * 60_000 : null,
      });
    } else if (a.kind === 'watch') {
      const r = a.record, d = r.detail ?? null, minutes = Math.round((r.end! - r.start!) / 60_000);
      const km = d?.distanceM != null ? d.distanceM / 1000 : null;
      const hr = d?.hr?.length ? d.hr : null;
      out.push({
        id: r.id, date: r.date, type: typeOfHc(r.exerciseType) ?? 'other', label: hcLabel(r), minutes, distanceKm: km,
        speedKmh: speedKmh(km, minutes) ?? (d?.avgSpeed != null ? d.avgSpeed * 3.6 : null), paceSecPerKm: paceSecPerKm(km, minutes),
        avgWatts: d?.avgWatts ?? null, maxWatts: d?.maxWatts ?? null,
        avgHr: hr ? avg(hr.map((x) => x[1])) : null, maxHr: hr ? Math.max(...hr.map((x) => x[1])) : null, hr, end: r.end ?? null,
      });
    }
  }
  return out.sort((x, y) => x.date.localeCompare(y.date));
}

// --- Weekly minutes ---

export interface WeekMinutes { week: string; total: number; byType: Record<string, number> }

/** Minutes per week (Monday) and type for every week from the week of "from" to the week of "to", empty weeks included. */
export function weeklyMinutes(sessions: CardioSession[], from: string, to: string): WeekMinutes[] {
  const weeks: WeekMinutes[] = [];
  for (let w = weekStart(from); w <= weekStart(to); w = addDays(w, 7)) weeks.push({ week: w, total: 0, byType: {} });
  const by = new Map(weeks.map((w) => [w.week, w]));
  for (const s of sessions) {
    const w = by.get(weekStart(s.date));
    if (!w) continue;
    w.total += s.minutes;
    w.byType[s.type] = (w.byType[s.type] ?? 0) + s.minutes;
  }
  return weeks;
}

// --- Heart-rate zones ---

/** Zones as shares of maximum heart rate: zone 1 from 50%, zone 5 from 90%. Below 50% is not in a zone. */
export const ZONES = [[0.5, 0.6], [0.6, 0.7], [0.7, 0.8], [0.8, 0.9], [0.9, 10]] as const;

/** The maximum heart rate for zones: the setting, else 208 - 0.7 x age (Tanaka) as an estimate, else none. */
export function maxHrFor(s: Pick<Settings, 'maxHr' | 'profile'>): { bpm: number; estimated: boolean } | null {
  if (s.maxHr) return { bpm: s.maxHr, estimated: false };
  if (s.profile?.age) return { bpm: Math.round(208 - 0.7 * s.profile.age), estimated: true };
  return null;
}

/** Zone 1-5 of a heart rate, 0 below zone 1. */
export function zoneOf(bpm: number, maxHr: number): number {
  const r = bpm / maxHr;
  return r < 0.5 ? 0 : ZONES.findIndex(([, hi]) => r < hi) + 1;
}

const MAX_GAP = 120_000;

/** Seconds in zones 0 (below) to 5. Each sample lasts until the next one, at most 2 minutes, the last one 1 minute (or to the end). */
export function timeInZones(hr: [number, number][], maxHr: number, endMs?: number | null): number[] {
  const out = [0, 0, 0, 0, 0, 0];
  const s = [...hr].sort((a, b) => a[0] - b[0]);
  s.forEach(([t, bpm], i) => {
    const next = i + 1 < s.length ? s[i + 1][0] : Math.min(t + 60_000, endMs ?? Infinity);
    out[zoneOf(bpm, maxHr)] += Math.max(0, Math.min(next - t, MAX_GAP)) / 1000;
  });
  return out;
}

export interface WeekZones { week: string; seconds: number[]; sessions: number }

/** Time in zones per week, from sessions with heart-rate samples; sessions without are not counted and their number is returned. */
export function weeklyZones(sessions: CardioSession[], maxHr: number, from: string, to: string): { weeks: WeekZones[]; withHr: number; without: number } {
  const weeks: WeekZones[] = [];
  for (let w = weekStart(from); w <= weekStart(to); w = addDays(w, 7)) weeks.push({ week: w, seconds: [0, 0, 0, 0, 0, 0], sessions: 0 });
  const by = new Map(weeks.map((w) => [w.week, w]));
  let withHr = 0, without = 0;
  for (const s of sessions) {
    const w = by.get(weekStart(s.date));
    if (!w) continue;
    if (!s.hr || s.hr.length < 2) { without++; continue; }
    withHr++;
    w.sessions++;
    timeInZones(s.hr, maxHr, s.end).forEach((v, i) => { w.seconds[i] += v; });
  }
  return { weeks, withHr, without };
}

// --- Trends and records ---

export interface TypePoint { date: string; value: number }

/** A series per type: pace (s per km), speed (km/h) or watts. A session needs 5 minutes, and a pace or speed also 0.5 km. */
export function typeSeries(sessions: CardioSession[], type: string, metric: 'pace' | 'speed' | 'watts'): TypePoint[] {
  const out: TypePoint[] = [];
  for (const s of sessions) {
    if (s.type !== type || s.minutes < 5) continue;
    const v = metric === 'watts' ? s.avgWatts : (s.distanceKm ?? 0) >= 0.5 ? (metric === 'pace' ? s.paceSecPerKm : s.speedKmh) : null;
    if (v != null && Number.isFinite(v) && v > 0) out.push({ date: s.date, value: v });
  }
  return out;
}

/** Change per 30 days with its 95% interval; needs 5 points over at least 14 days, else null. */
export function trendPer30(points: TypePoint[]): { slope: number; low: number; high: number } | null {
  if (points.length < 5) return null;
  const x0 = points[0].date;
  const xs = points.map((p) => daysBetween(x0, p.date));
  if (Math.max(...xs) < 14) return null;
  const f = linearFit(xs, points.map((p) => p.value));
  return Number.isFinite(f.se) ? { slope: f.slope * 30, low: f.low * 30, high: f.high * 30 } : null;
}

export interface TypeRecords {
  type: string;
  sessions: number;
  longestKm: { value: number; date: string } | null;
  longestMin: { value: number; date: string } | null;
  /** best average pace (s per km) over a session of at least 1 km and 10 minutes */
  bestPace: { value: number; date: string } | null;
  /** best average power over a session of at least 5 minutes */
  bestWatts: { value: number; date: string } | null;
}

export function typeRecords(sessions: CardioSession[]): TypeRecords[] {
  const by = new Map<string, CardioSession[]>();
  for (const s of sessions) by.set(s.type, [...(by.get(s.type) ?? []), s]);
  const best = (list: CardioSession[], f: (s: CardioSession) => number | null, lowest = false) => {
    let out: { value: number; date: string } | null = null;
    for (const s of list) {
      const v = f(s);
      if (v == null || !(v > 0)) continue;
      if (!out || (lowest ? v < out.value : v > out.value)) out = { value: v, date: s.date };
    }
    return out;
  };
  return [...by].map(([type, list]) => ({
    type, sessions: list.length,
    longestKm: best(list, (s) => s.distanceKm), longestMin: best(list, (s) => s.minutes),
    bestPace: best(list, (s) => (PACE_TYPES.includes(s.type) && s.minutes >= 10 && (s.distanceKm ?? 0) >= 1 ? s.paceSecPerKm : null), true),
    bestWatts: best(list, (s) => (s.minutes >= 5 ? s.avgWatts : null)),
  })).sort((a, b) => b.sessions - a.sessions);
}

// --- Cardio next to resting heart rate and HRV ---

export interface PairWeek { week: string; minutes: number; rhr: number | null; hrv: number | null }

/** Per week: cardio minutes beside the mean resting heart rate and HRV (RMSSD) of days with data. Only shown side by side. */
export function weeklyPairs(weeks: WeekMinutes[], rhr: Map<string, number>, hrv: Map<string, number>): PairWeek[] {
  const mean = (m: Map<string, number>, w: string) => avg([...m].filter(([d]) => d >= w && d <= addDays(w, 6)).map(([, v]) => v));
  return weeks.map((w) => ({ week: w.week, minutes: w.total, rhr: mean(rhr, w.week), hrv: mean(hrv, w.week) }));
}

/** The week's cardio goal from a phase, if it has one. */
export const weeklyCardioGoal = (p: Phase | null) => p?.goals.cardioMinPerWeek ?? null;
