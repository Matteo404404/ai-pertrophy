import { makeBackup, mergeData, parseBackup } from './backup';
import { emptyData, type AppData } from './types';

/**
 * Sync between the user's own devices through a shared folder (Syncthing). Each device
 * writes only its own file and reads the others, so two devices never write the same
 * file. Records merge by last-writer-wins on updatedAt, tombstones included.
 */
export const FILE_PREFIX = 'ai-pertrophy-device-';

export function deviceFileName(deviceId: string): string {
  return `${FILE_PREFIX}${deviceId}.json`;
}

export function isDeviceFile(name: string): boolean {
  return name.startsWith(FILE_PREFIX) && name.endsWith('.json') && !name.includes('sync-conflict');
}

export function deviceFile(data: AppData, deviceId: string, deviceName: string, now = new Date()) {
  return JSON.stringify({ ...makeBackup(data, now), device: { id: deviceId, name: deviceName } });
}

export interface MergeReport {
  read: { name: string; device?: string; ok: boolean; error?: string }[];
}

/** Merge the other devices' files into one incoming data set. Unreadable files are reported, not fatal. */
export function mergeDeviceFiles(files: { name: string; text: string }[], ownId: string): { incoming: AppData; report: MergeReport } {
  let incoming = emptyData();
  const report: MergeReport = { read: [] };
  for (const f of files) {
    if (!isDeviceFile(f.name) || f.name === deviceFileName(ownId)) continue;
    let json: unknown;
    try { json = JSON.parse(f.text); } catch { report.read.push({ name: f.name, ok: false, error: 'not JSON' }); continue; }
    const r = parseBackup(json);
    if (!r.ok) { report.read.push({ name: f.name, ok: false, error: r.error }); continue; }
    incoming = mergeData(incoming, r.data);
    report.read.push({ name: f.name, device: (json as { device?: { name?: string } }).device?.name, ok: true });
  }
  return { incoming, report };
}

/**
 * Time stamp for a change. Never earlier than the version being replaced plus 1 ms, so
 * an edit made on a device whose clock runs behind still wins over the version it saw.
 */
export function nextStamp(previous: number | undefined, now: number): number {
  return Math.max(now, (previous ?? 0) + 1);
}
