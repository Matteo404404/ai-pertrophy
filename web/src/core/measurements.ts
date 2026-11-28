import { addDays } from './dates';
import type { Measurement } from './types';

/** Sites the form offers; any other site (imported, or typed as a custom one) is kept and shown with its own name. */
export const SITES = [['waist', 'Waist'], ['chest', 'Chest'], ['upper_arm', 'Arms'], ['thigh', 'Thighs'], ['hips', 'Hips'], ['neck', 'Neck']] as const;

const ALIAS: Record<string, string> = { arm: 'upper_arm', arms: 'upper_arm', biceps: 'upper_arm', thighs: 'thigh' };

/** A site name as stored: lower case with underscores, aliases folded onto the standard sites. */
export function siteKey(name: string): string {
  const k = name.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return ALIAS[k] ?? k;
}

export function siteLabel(site: string): string {
  const known = SITES.find(([k]) => k === site);
  if (known) return known[1];
  const s = site.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Circumference sites only: body fat (percent) is its own series. */
export const isCircumference = (m: Pick<Measurement, 'site' | 'unit'>) => m.site !== 'body_fat' && m.unit !== '%' && !m.site.includes('fat');

/** Value in cm; an import in inches is converted. */
export const toCm = (m: Pick<Measurement, 'value' | 'unit'>) => (/^in/i.test(m.unit) ? m.value * 2.54 : m.value);

export interface SiteSummary {
  site: string;
  latest: { date: string; cm: number };
  /** change from the reading before, with its date */
  previous: { date: string; change: number } | null;
  /** change against the nearest reading 30 and 90 days earlier or more (null with none that old) */
  change30: number | null;
  change90: number | null;
  readings: number;
  series: { date: string; cm: number }[];
}

/** One summary per circumference site, sites with the most readings first. Two readings on a day: the later written wins. */
export function siteSummaries(list: Measurement[]): SiteSummary[] {
  const by = new Map<string, Map<string, number>>();
  for (const m of [...list].sort((a, b) => (a.updatedAt ?? 0) - (b.updatedAt ?? 0))) {
    if (!isCircumference(m) || !(m.value > 0)) continue;
    const site = siteKey(m.site);
    by.set(site, (by.get(site) ?? new Map()).set(m.date, toCm(m)));
  }
  return [...by].map(([site, days]) => {
    const series = [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, cm]) => ({ date, cm }));
    const latest = series.at(-1)!;
    const before = series.at(-2);
    const ago = (n: number) => [...series].reverse().find((p) => p.date <= addDays(latest.date, -n));
    const diff = (n: number) => { const p = ago(n); return p ? latest.cm - p.cm : null; };
    return { site, latest, previous: before ? { date: before.date, change: latest.cm - before.cm } : null, change30: diff(30), change90: diff(90), readings: series.length, series };
  }).sort((a, b) => b.readings - a.readings || a.site.localeCompare(b.site));
}
