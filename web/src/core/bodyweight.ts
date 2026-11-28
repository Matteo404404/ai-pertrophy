import { addDays, daysBetween } from './dates';
import { weeklyRate, type TrendPoint } from './metrics';
import type { HealthRecord, Measurement } from './types';

export interface WeightSummary {
  trend: number | null;
  /** change of the smoothed trend per week over the last 14 and 28 days (null under a week of span) */
  rate14: number | null;
  rate28: number | null;
  /** days with a weigh-in in the 30 days up to today */
  days30: number;
  /** trend now minus the first weigh-in, with the days between; null under 7 days */
  allTime: { kg: number; days: number; since: string } | null;
  /** standard deviation of a weigh-in around the trend of the day before, last 60 days; null under 14 weigh-ins */
  swing: { sd: number; n: number } | null;
  /** weigh-in days per week over the last 28 days; null with under 28 days of history */
  perWeek: number | null;
}

export function weightSummary(points: TrendPoint[], today: string): WeightSummary {
  const last = points.at(-1) ?? null;
  const from30 = addDays(today, -29);
  const days30 = points.filter((p) => p.date >= from30 && p.date <= today).length;
  const first = points[0];
  const span = first && last ? daysBetween(first.date, last.date) : 0;
  const dev: number[] = [];
  const from60 = addDays(today, -59);
  points.forEach((p, i) => { if (i > 0 && p.date >= from60 && p.date <= today) dev.push(p.kg - points[i - 1].trend); });
  const sd = dev.length >= 14 ? Math.sqrt(dev.reduce((a, d) => a + d * d, 0) / dev.length) : null; // around zero: the trend is the expected value
  const from28 = addDays(today, -27);
  return {
    trend: last?.trend ?? null,
    rate14: weeklyRate(points, 14), rate28: weeklyRate(points, 28), days30,
    allTime: first && last && span >= 7 ? { kg: last.trend - first.kg, days: span, since: first.date } : null,
    swing: sd != null ? { sd, n: dev.length } : null,
    perWeek: first && first.date <= from28 ? points.filter((p) => p.date >= from28 && p.date <= today).length / 4 : null,
  };
}

export interface BodyFatPoint { date: string; pct: number; source: 'logged' | 'health-connect' }

/** Body-fat checkpoints: logged measurements (site body_fat) and Health Connect readings, one per day, a logged value winning. */
export function bodyFatPoints(measurements: Measurement[], health: HealthRecord[]): BodyFatPoint[] {
  const by = new Map<string, BodyFatPoint>();
  for (const h of health) if (h.kind === 'bodyFat' && h.value != null && h.value > 0) by.set(h.date, { date: h.date, pct: h.value, source: 'health-connect' });
  for (const m of measurements) if (m.site === 'body_fat' && m.value > 0) by.set(m.date, { date: m.date, pct: m.value, source: 'logged' });
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
}
