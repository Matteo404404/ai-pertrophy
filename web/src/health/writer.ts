import { exerciseMap, getData } from '../store';
import { getMeta, setMeta } from '../db';
import type { HealthConnectPlugin } from './bridge';
import { afterWrite, outRecords, planWrite, WRITE_KINDS, writePermission, type Written, type WriteKind } from './write';

const META = 'hcWritten';
const BATCH = 100;
let running: Promise<unknown> | null = null;

/** Kinds to write: permission granted and not switched off in Settings. */
export function enabledKinds(granted: string[], switches?: Partial<Record<string, boolean>> | null): Set<WriteKind> {
  return new Set(WRITE_KINDS.map((k) => k.kind).filter((k) => granted.includes(writePermission(k)) && switches?.[k] !== false));
}

/**
 * Write what changed since the last pass and delete what was deleted here. Runs one
 * pass at a time; what was written is remembered on this device only. Logs counts, never values.
 */
export function writeHealth(plugin: HealthConnectPlugin, granted: string[]): Promise<{ written: number; removed: number; failed: number }> {
  const run = async () => {
    const data = getData();
    const kinds = enabledKinds(granted, data.settings.healthWrite);
    if (!kinds.size) return { written: 0, removed: 0, failed: 0 };
    const lib = exerciseMap(data);
    const written = (await getMeta<Written>(META)) ?? {};
    const { upsert, remove } = planWrite(outRecords(data, kinds, (id) => ({ name: lib.get(id)?.name ?? '', pattern: lib.get(id)?.pattern })), written, kinds);
    let state = written, failed = 0;
    for (let i = 0; i < upsert.length; i += BATCH) {
      const batch = upsert.slice(i, i + BATCH);
      const res = await plugin.write({ records: batch });
      const ok = new Set(res.ok);
      failed += res.failed.length;
      state = afterWrite(state, batch.filter((r) => ok.has(r.clientId)), []);
      await setMeta(META, state);
    }
    const byKind = new Map<WriteKind, string[]>();
    for (const r of remove) byKind.set(r.kind, [...(byKind.get(r.kind) ?? []), r.id]);
    for (const [kind, ids] of byKind) {
      await plugin.remove({ kind, clientIds: ids });
      state = afterWrite(state, [], ids);
      await setMeta(META, state);
    }
    console.info(`health write: ${upsert.length - failed} written, ${remove.length} removed, ${failed} refused`);
    return { written: upsert.length - failed, removed: remove.length, failed };
  };
  const p = (running ?? Promise.resolve()).catch(() => {}).then(run);
  running = p;
  return p;
}
