import { addDays } from './dates';
import type { HealthRecord } from './types';
import type { Night } from '../health/core';

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export interface SleepStats {
  last: Night | null;
  /** mean hours asleep over the last 7 and 30 nights up to the last night; null under 3 and 7 nights */
  avg7: number | null;
  avg30: number | null;
  best: Night | null;
  worst: Night | null;
  /** mean efficiency (percent) over the nights in 30 days that have one; null when none do */
  efficiency: { pct: number; nights: number } | null;
  /** mean share of the night per stage over nights with stages, in percent of time in bed */
  stages: { deep: number; rem: number; light: number; awake: number; nights: number } | null;
}

/** Sleep figures for the 30 nights up to the latest one. Nights are listed newest first. */
export function sleepStats(nights: Night[]): SleepStats {
  const last = nights[0] ?? null;
  if (!last) return { last, avg7: null, avg30: null, best: null, worst: null, efficiency: null, stages: null };
  const within = (days: number) => nights.filter((n) => n.date > addDays(last.date, -days));
  const hours = (list: Night[]) => list.map((n) => n.asleepMs / 3_600_000);
  const n7 = within(7), n30 = within(30);
  const eff = n30.filter((n) => n.efficiency != null).map((n) => n.efficiency!);
  const staged = n30.filter((n) => n.hasStages && n.inBedMs > 0);
  const share = (k: keyof Night['stages']) => mean(staged.map((n) => (100 * n.stages[k]) / n.inBedMs))!;
  const byAsleep = [...n30].sort((a, b) => a.asleepMs - b.asleepMs);
  return {
    last, avg7: n7.length >= 3 ? mean(hours(n7)) : null, avg30: n30.length >= 7 ? mean(hours(n30)) : null,
    best: n30.length >= 2 ? byAsleep.at(-1)! : null, worst: n30.length >= 2 ? byAsleep[0] : null,
    efficiency: eff.length ? { pct: mean(eff)!, nights: eff.length } : null,
    stages: staged.length ? { deep: share('deep'), rem: share('rem'), light: share('light'), awake: share('awake'), nights: staged.length } : null,
  };
}

export interface SleepMonth { month: string; nights: number; avgHours: number }

/** Mean hours asleep per calendar month, newest first. */
export function sleepByMonth(nights: Night[]): SleepMonth[] {
  const by = new Map<string, number[]>();
  for (const n of nights) by.set(n.date.slice(0, 7), [...(by.get(n.date.slice(0, 7)) ?? []), n.asleepMs / 3_600_000]);
  return [...by].map(([month, h]) => ({ month, nights: h.length, avgHours: mean(h)! })).sort((a, b) => b.month.localeCompare(a.month));
}

export interface ManualSleep {
  /** the day woken up, YYYY-MM-DD */
  date: string;
  bed: string; // HH:MM, the evening or night before
  wake: string; // HH:MM
  asleepMin?: number | null;
  quality?: number | null;
  efficiency?: number | null;
}

const clock = (hhmm: string): [number, number] | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? [Number(m[1]), Number(m[2])] : null;
};

/** A sleep record from times typed in; bed time is the day before the wake day when it is later than the wake time. Null for bad input. */
export function manualSleepRecord(m: ManualSleep, id: string): HealthRecord | null {
  const bed = clock(m.bed), wake = clock(m.wake);
  if (!bed || !wake || !/^\d{4}-\d{2}-\d{2}$/.test(m.date)) return null;
  const [y, mo, d] = m.date.split('-').map(Number);
  const end = new Date(y, mo - 1, d, wake[0], wake[1]).getTime();
  let start = new Date(y, mo - 1, d, bed[0], bed[1]).getTime();
  if (start >= end) start = new Date(y, mo - 1, d - 1, bed[0], bed[1]).getTime();
  const inBedMin = Math.round((end - start) / 60000);
  const asleepMin = m.asleepMin != null && m.asleepMin > 0 ? Math.min(m.asleepMin, inBedMin) : inBedMin;
  const rec: HealthRecord = { id, kind: 'sleep', date: m.date, start, end, asleepMin, source: 'manual', origin: null };
  if (m.quality != null && m.quality >= 1 && m.quality <= 5) rec.quality = Math.round(m.quality);
  if (m.efficiency != null && m.efficiency > 0 && m.efficiency <= 100) rec.efficiency = m.efficiency;
  return rec;
}
