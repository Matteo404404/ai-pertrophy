import type { HealthRecord, WeighIn } from '../core/types';
import type { HealthConnectPlugin } from './bridge';
import { mapRecords, type ReadType } from './core';

const DAY = 86_400_000;

/** Each permission, asked for one by one, with the reason shown on screen. */
export const PERMISSIONS: { type: ReadType | 'history' | 'distance' | 'speed' | 'power' | 'elevation'; label: string; why: string }[] = [
  { type: 'sleep', label: 'Sleep', why: 'Sleep sessions and stages, to show how long and how you slept.' },
  { type: 'restingHeartRate', label: 'Resting heart rate', why: 'Daily resting heart rate against your own recent average.' },
  { type: 'hrv', label: 'Heart rate variability', why: 'Daily RMSSD against your own recent average.' },
  { type: 'weight', label: 'Weight', why: 'Merged with the weigh-ins you log here, without counting one twice.' },
  { type: 'bodyFat', label: 'Body fat', why: 'Body-fat readings from a scale, shown on the body view.' },
  { type: 'exercise', label: 'Exercise sessions', why: 'Sessions recorded by your watch with their segments, laps and cadence, listed next to your workouts.' },
  { type: 'distance', label: 'Distance', why: 'Distance inside each exercise session, for pace and records.' },
  { type: 'speed', label: 'Speed', why: 'Speed inside each exercise session, for pace and speed trends.' },
  { type: 'power', label: 'Power', why: 'Watts inside bike and rower sessions, for the power trend.' },
  { type: 'elevation', label: 'Elevation gained', why: 'Climb inside runs, walks and hikes.' },
  { type: 'vo2Max', label: 'VO2 max', why: 'Estimates from your watch, shown next to cardio.' },
  { type: 'steps', label: 'Steps', why: 'Steps per day.' },
  { type: 'heartRate', label: 'Heart rate', why: 'Daily average, lowest and highest heart rate, and the curve inside each exercise session for heart-rate zones.' },
  { type: 'activeCalories', label: 'Active calories', why: 'Daily active energy.' },
  { type: 'totalCalories', label: 'Total calories', why: 'Daily total energy, and the device estimate inside each exercise session.' },
  { type: 'history', label: 'Older history', why: 'Without it Health Connect only shares the last 30 days.' },
];

/**
 * Range of time already read per type, epoch ms: the oldest and newest moments covered
 * by chunks that succeeded. A failed or timed-out chunk moves neither mark.
 */
export type Coverage = Partial<Record<ReadType, { from: number; to: number }>>;

/** Version of the coverage marks; older marks (from builds that could store a wrong one) are dropped. */
// 3: exercise sessions now carry their detail, so the year is read again once.
export const COVERAGE_VERSION = 3;

/** Types read on their own; distance, speed, power and elevation are only read inside exercise sessions. */
const DETAIL_ONLY = new Set(['history', 'distance', 'speed', 'power', 'elevation']);
/** Exercise chunks also read the detail of each session, so they cover fewer days and get more time. */
const CHUNK_DAYS: Partial<Record<ReadType, number>> = { exercise: 3 };
// A week of watch sessions with their detail took over 20 s on a real phone (2026-11-28).
const TIMEOUT_MS: Partial<Record<ReadType, number>> = { exercise: 90_000 };

export interface ChunkResult {
  type: ReadType;
  from: number;
  to: number;
  health: HealthRecord[];
  weighins: WeighIn[];
}

export interface ReadOptions {
  chunkDays?: number;
  timeoutMs?: number;
  /** called with each chunk as soon as it arrives, so it can be stored and shown */
  onChunk?: (c: ChunkResult) => void;
  /** called when a type starts and ends: status is 'reading', 'done', or an error code */
  onStatus?: (type: ReadType, status: string) => void;
}

/** Chunks of at most chunkDays covering [from, to], newest first. */
export function chunks(from: number, to: number, chunkDays: number): [number, number][] {
  const out: [number, number][] = [];
  for (let end = to; end > from; end -= chunkDays * DAY) out.push([Math.max(from, end - chunkDays * DAY), end]);
  return out;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/**
 * Read every granted type in bounded chunks (30 days by default), newest first: first
 * the time since the last read (with 3 days of overlap for late data), then older
 * history back to 30 days, or a year with the history permission. Each type reads on
 * its own with its own timeout; a slow or failing type stops only itself, and what it
 * read so far is kept. A later read continues the backfill from the coverage.
 * Records deleted in Health Connect are not detected yet.
 */
export async function readHealth(plugin: HealthConnectPlugin, granted: string[], now: number, coverage: Coverage = {}, opts: ReadOptions = {}) {
  const chunkDays = opts.chunkDays ?? 30;
  const earliest = now - (granted.includes('history') ? 365 : 30) * DAY;
  const counts: Partial<Record<ReadType, number>> = {};
  const errors: Partial<Record<ReadType, string>> = {};
  const next: Coverage = { ...coverage };
  for (const p of PERMISSIONS) {
    if (DETAIL_ONLY.has(p.type) || !granted.includes(p.type)) continue;
    const type = p.type as ReadType;
    const days = CHUNK_DAYS[type] ?? chunkDays;
    const timeoutMs = opts.timeoutMs ?? TIMEOUT_MS[type] ?? 20_000;
    const cov = coverage[type];
    const ranges: [number, number][] = cov
      ? [...chunks(Math.max(earliest, cov.to - 3 * DAY), now, days), ...chunks(earliest, Math.min(cov.from, now), days)]
      : chunks(earliest, now, days);
    opts.onStatus?.(type, 'reading');
    counts[type] = 0;
    try {
      for (const [from, to] of ranges) {
        const { records } = await withTimeout(plugin.read({ type, startMs: from, endMs: to }), timeoutMs);
        const mapped = mapRecords(type, records ?? []);
        counts[type]! += mapped.health.length + mapped.weighins.length;
        const c = next[type];
        next[type] = { from: Math.min(c?.from ?? from, from), to: Math.max(c?.to ?? to, to) };
        opts.onChunk?.({ type, from, to, ...mapped });
      }
      opts.onStatus?.(type, 'done');
    } catch (e) {
      errors[type] = (e as { code?: string }).code ?? 'error';
      opts.onStatus?.(type, errors[type]!);
    }
  }
  return { counts, errors, coverage: next };
}

export type SyncResult = Awaited<ReturnType<typeof readHealth>>;
