import type { HealthRecord, WeighIn } from '../core/types';
import type { HealthConnectPlugin } from './bridge';
import { mapRecords, type ReadType } from './core';

const DAY = 86_400_000;

/** Each permission, asked for one by one, with the reason shown on screen. */
export const PERMISSIONS: { type: ReadType | 'history'; label: string; why: string }[] = [
  { type: 'sleep', label: 'Sleep', why: 'Sleep sessions and stages, to show how long and how you slept.' },
  { type: 'restingHeartRate', label: 'Resting heart rate', why: 'Daily resting heart rate against your own recent average.' },
  { type: 'hrv', label: 'Heart rate variability', why: 'Daily RMSSD against your own recent average.' },
  { type: 'heartRate', label: 'Heart rate', why: 'Daily average, lowest and highest heart rate.' },
  { type: 'steps', label: 'Steps', why: 'Steps per day.' },
  { type: 'activeCalories', label: 'Active calories', why: 'Daily active energy, for the food view later.' },
  { type: 'totalCalories', label: 'Total calories', why: 'Daily total energy, for the food view later.' },
  { type: 'exercise', label: 'Exercise sessions', why: 'Sessions recorded by your watch, listed next to your workouts.' },
  { type: 'weight', label: 'Weight', why: 'Merged with the weigh-ins you log here, without counting one twice.' },
  { type: 'bodyFat', label: 'Body fat', why: 'Body-fat readings from a scale, shown on the body view.' },
  { type: 'history', label: 'Older history', why: 'Without it Health Connect only shares the last 30 days.' },
];

export interface SyncResult {
  health: HealthRecord[];
  weighins: WeighIn[];
  /** records read per type; 0 means Health Connect answered with no data */
  counts: Partial<Record<ReadType, number>>;
  /** error code per type: permission_denied, not_installed or error */
  errors: Partial<Record<ReadType, string>>;
}

/**
 * Read every granted type. The first read covers 30 days, or a year with the history
 * permission; later reads go back 3 days before the last one to pick up data that
 * arrived late. Ids are stable, so overlapping reads replace instead of duplicating.
 * Records deleted in Health Connect are not detected yet.
 */
export async function readHealth(plugin: HealthConnectPlugin, granted: string[], now: number, lastSync?: number | null): Promise<SyncResult> {
  const maxDays = granted.includes('history') ? 365 : 30;
  const earliest = now - maxDays * DAY;
  const startMs = lastSync ? Math.max(earliest, lastSync - 3 * DAY) : earliest;
  const out: SyncResult = { health: [], weighins: [], counts: {}, errors: {} };
  for (const p of PERMISSIONS) {
    if (p.type === 'history' || !granted.includes(p.type)) continue;
    const type = p.type;
    try {
      const { records } = await plugin.read({ type, startMs, endMs: now });
      const mapped = mapRecords(type, records ?? []);
      out.health.push(...mapped.health);
      out.weighins.push(...mapped.weighins);
      out.counts[type] = mapped.health.length + mapped.weighins.length;
    } catch (e) {
      out.errors[type] = (e as { code?: string }).code ?? 'error';
    }
  }
  return out;
}
