import { describe, expect, it } from 'vitest';
import { siteKey, siteLabel, siteSummaries } from './measurements';
import type { Measurement } from './types';

const m = (id: string, date: string, site: string, value: number, unit = 'cm', updatedAt = 0): Measurement => ({ id, date, site, value, unit, updatedAt });

describe('measurements', () => {
  it('folds names and labels sites', () => {
    expect(siteKey(' Upper Arm ')).toBe('upper_arm');
    expect(siteKey('arms')).toBe('upper_arm');
    expect(siteLabel('upper_arm')).toBe('Arms');
    expect(siteLabel('left_calf')).toBe('Left calf');
  });
  it('summarises circumferences with changes, converting inches and leaving body fat out', () => {
    const s = siteSummaries([
      m('a', '2026-08-01', 'waist', 82), m('b', '2026-10-01', 'waist', 81), m('c', '2026-11-01', 'waist', 80.5), m('d', '2026-11-28', 'waist', 80),
      m('e', '2026-11-28', 'body_fat', 15, '%'), m('f', '2026-11-27', 'Chest', 40, 'in'), m('g', '2026-11-28', 'trk_fat_site', 14, '%'),
    ]);
    expect(s.map((x) => x.site)).toEqual(['waist', 'chest']);
    const w = s[0];
    expect(w.latest).toEqual({ date: '2026-11-28', cm: 80 });
    expect(w.previous).toEqual({ date: '2026-11-01', change: -0.5 });
    expect(w.change30).toBe(-1); // against 2026-10-01
    expect(w.change90).toBe(-2);
    expect(s[1].latest.cm).toBeCloseTo(101.6, 5);
    expect(s[1]).toMatchObject({ previous: null, change30: null, readings: 1 });
  });
  it('keeps the later written reading when a day has two', () => {
    const s = siteSummaries([m('a', '2026-11-28', 'neck', 38, 'cm', 1), m('b', '2026-11-28', 'neck', 37.5, 'cm', 2)]);
    expect(s[0].latest.cm).toBe(37.5);
    expect(s[0].readings).toBe(1);
  });
});
