import { describe, expect, it } from 'vitest';
import type { HealthConnectPlugin } from './bridge';
import { readHealth } from './sync';

const DAY = 86_400_000;
const NOW = Date.parse('2026-11-28T12:00:00Z');

function fake(responses: Record<string, unknown[] | 'denied'>) {
  const calls: { type: string; startMs: number }[] = [];
  const plugin = {
    async read({ type, startMs }: { type: string; startMs: number }) {
      calls.push({ type, startMs });
      const r = responses[type];
      if (r === 'denied') throw Object.assign(new Error('no'), { code: 'permission_denied' });
      return { records: r ?? [] };
    },
  } as unknown as HealthConnectPlugin;
  return { plugin, calls };
}

describe('readHealth', () => {
  it('reads only granted types and keeps errors, empty results and data apart', async () => {
    const { plugin, calls } = fake({
      restingHeartRate: [{ id: 'r1', start: NOW - DAY, bpm: 51 }],
      hrv: 'denied',
      steps: [],
    });
    const res = await readHealth(plugin, ['restingHeartRate', 'hrv', 'steps'], NOW);
    expect(calls.map((c) => c.type)).toEqual(['restingHeartRate', 'hrv', 'steps']);
    expect(res.counts).toEqual({ restingHeartRate: 1, steps: 0 });
    expect(res.errors).toEqual({ hrv: 'permission_denied' });
    expect(res.health).toHaveLength(1);
  });
  it('reads 30 days first, a year with history, and overlaps later reads by 3 days', async () => {
    const a = fake({});
    await readHealth(a.plugin, ['steps'], NOW);
    expect(a.calls[0].startMs).toBe(NOW - 30 * DAY);
    const b = fake({});
    await readHealth(b.plugin, ['steps', 'history'], NOW);
    expect(b.calls[0].startMs).toBe(NOW - 365 * DAY);
    const c = fake({});
    await readHealth(c.plugin, ['steps'], NOW, NOW - DAY);
    expect(c.calls[0].startMs).toBe(NOW - 4 * DAY);
  });
});
