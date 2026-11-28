import { describe, expect, it } from 'vitest';
import type { HealthConnectPlugin } from './bridge';
import { chunks, readHealth, type ChunkResult } from './sync';

const DAY = 86_400_000;
const NOW = Date.parse('2026-11-28T12:00:00Z');

function fake(responses: Record<string, unknown[] | 'denied' | 'hang'>) {
  const calls: { type: string; startMs: number; endMs: number }[] = [];
  const plugin = {
    read({ type, startMs, endMs }: { type: string; startMs: number; endMs: number }) {
      calls.push({ type, startMs, endMs });
      const r = responses[type];
      if (r === 'hang') return new Promise(() => {});
      if (r === 'denied') return Promise.reject(Object.assign(new Error('no'), { code: 'permission_denied' }));
      return Promise.resolve({ records: (r ?? []).filter((x) => { const s = (x as { start: number }).start; return s >= startMs && s < endMs; }) });
    },
  } as unknown as HealthConnectPlugin;
  return { plugin, calls };
}

describe('chunked Health Connect reads', () => {
  it('splits a range newest first', () => {
    expect(chunks(NOW - 70 * DAY, NOW, 30)).toEqual([[NOW - 30 * DAY, NOW], [NOW - 60 * DAY, NOW - 30 * DAY], [NOW - 70 * DAY, NOW - 60 * DAY]]);
  });
  it('keeps types apart: a hanging type times out alone, the rest is stored as it arrives', async () => {
    const { plugin } = fake({
      restingHeartRate: [{ id: 'r1', start: NOW - DAY, bpm: 51 }, { id: 'r2', start: NOW - 40 * DAY, bpm: 53 }],
      hrv: 'denied',
      heartRate: 'hang',
      steps: [],
    });
    const got: ChunkResult[] = [];
    const status: string[] = [];
    const res = await readHealth(plugin, ['restingHeartRate', 'hrv', 'heartRate', 'steps', 'history'], NOW, {},
      { timeoutMs: 30, onChunk: (c) => got.push(c), onStatus: (t, s) => status.push(`${t}:${s}`) });
    expect(res.errors).toEqual({ hrv: 'permission_denied', heartRate: 'timeout' });
    expect(res.counts).toMatchObject({ restingHeartRate: 2, steps: 0, heartRate: 0 });
    expect(got.filter((c) => c.type === 'restingHeartRate').map((c) => c.health.length)).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(status).toContain('steps:done'); // read after the hanging type
    expect(res.coverage.restingHeartRate).toEqual({ from: NOW - 365 * DAY, to: NOW });
    expect(res.coverage.heartRate).toBeUndefined();
  });
  it('refreshes the newest days, then backfills older history from the coverage', async () => {
    const { plugin, calls } = fake({});
    await readHealth(plugin, ['steps', 'history'], NOW, { steps: { from: NOW - 60 * DAY, to: NOW - 10 * DAY } }, { chunkDays: 30 });
    expect(calls[0]).toMatchObject({ startMs: NOW - 13 * DAY, endMs: NOW });
    expect(calls[1]).toMatchObject({ startMs: NOW - 90 * DAY, endMs: NOW - 60 * DAY });
    expect(calls.at(-1)!.startMs).toBe(NOW - 365 * DAY);
  });
  it('a failed chunk in the middle moves neither mark, and the next read continues from the last good one', async () => {
    let n = 0;
    const plugin = { read: ({ startMs, endMs }: { startMs: number; endMs: number }) => {
      n++;
      return n === 3 ? Promise.reject(Object.assign(new Error('x'), { code: 'error' })) : Promise.resolve({ records: [], startMs, endMs });
    } } as unknown as HealthConnectPlugin;
    const res = await readHealth(plugin, ['weight', 'history'], NOW, {}, { chunkDays: 30 });
    expect(res.errors).toEqual({ weight: 'error' });
    expect(res.coverage.weight).toEqual({ from: NOW - 60 * DAY, to: NOW }); // chunks 1 and 2 only
    const again = fake({});
    await readHealth(again.plugin, ['weight', 'history'], NOW, res.coverage, { chunkDays: 30 });
    expect(again.calls[1]).toMatchObject({ startMs: NOW - 90 * DAY, endMs: NOW - 60 * DAY });
  });
  it('reads 30 days without the history permission', async () => {
    const { plugin, calls } = fake({});
    await readHealth(plugin, ['sleep'], NOW);
    expect(calls).toEqual([{ type: 'sleep', startMs: NOW - 30 * DAY, endMs: NOW }]);
  });
});
