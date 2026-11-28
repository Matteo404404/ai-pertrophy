import { Capacitor, registerPlugin } from '@capacitor/core';
import { useSyncExternalStore } from 'react';
import { deviceFile, deviceFileName, isDeviceFile, mergeDeviceFiles } from './core/devicesync';
import { getMeta, setMeta } from './db';
import { fromBase64, isMediaName, mediaDeletedName, mediaFileName, mediaPlan, mediaToText, parseMediaText, toBase64, type MediaFile } from './core/media';
import { getData, getFull, importData } from './store';
import { loadMedia, removeMedia, storeMedia } from './media';
import { allMedia } from './db';

/** Native folder access on Android (FolderSyncPlugin.kt): the system folder picker with a persisted permission. */
interface FolderSyncPlugin {
  pick(): Promise<{ uri: string; name: string } | { uri: null }>;
  list(o: { uri: string }): Promise<{ names: string[] }>;
  read(o: { uri: string; name: string }): Promise<{ text: string }>;
  write(o: { uri: string; name: string; text: string }): Promise<void>;
}
const Native = registerPlugin<FolderSyncPlugin>('FolderSync');

type DirHandle = {
  name: string;
  values(): AsyncIterable<{ kind: string; name: string; getFile?: () => Promise<File> }>;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<{ getFile(): Promise<File>; createWritable(): Promise<{ write(t: string): Promise<void>; close(): Promise<void> }> }>;
  queryPermission(o: { mode: string }): Promise<string>;
  requestPermission(o: { mode: string }): Promise<string>;
};

export type Folder = { kind: 'android'; uri: string; name: string } | { kind: 'browser'; handle: DirHandle; name: string };
export interface SyncStatus { at: number; ok: boolean; message: string }
export interface Device { id: string; name: string }

export function folderSupport(): 'android' | 'browser' | null {
  if (Capacitor.getPlatform() === 'android') return 'android';
  return 'showDirectoryPicker' in globalThis ? 'browser' : null;
}

let status: SyncStatus | null = null;
let running = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export const useSyncStatus = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => status);

export async function device(): Promise<Device> {
  let d = await getMeta<Device>('device');
  if (!d) {
    d = { id: crypto.randomUUID().slice(0, 8), name: Capacitor.getPlatform() === 'android' ? 'phone' : 'laptop' };
    await setMeta('device', d);
  }
  return d;
}

export async function renameDevice(name: string) {
  await setMeta('device', { ...(await device()), name: name.trim() || 'device' });
}

export const getFolder = () => getMeta<Folder>('syncFolder');

export async function chooseFolder(): Promise<Folder | null> {
  let f: Folder | null = null;
  if (folderSupport() === 'android') {
    const r = await Native.pick();
    if (r.uri) f = { kind: 'android', uri: r.uri, name: (r as { name: string }).name };
  } else if (folderSupport() === 'browser') {
    const handle = await (globalThis as unknown as { showDirectoryPicker(o: object): Promise<DirHandle> }).showDirectoryPicker({ mode: 'readwrite' });
    f = { kind: 'browser', handle, name: handle.name };
  }
  if (f) await setMeta('syncFolder', f);
  return f;
}

async function listAndRead(f: Folder): Promise<{ name: string; text: string }[]> {
  if (f.kind === 'android') {
    const { names } = await Native.list({ uri: f.uri });
    return Promise.all(names.filter(isDeviceFile).map(async (name) => ({ name, text: (await Native.read({ uri: f.uri, name })).text })));
  }
  const out: { name: string; text: string }[] = [];
  for await (const e of f.handle.values()) if (e.kind === 'file' && isDeviceFile(e.name) && e.getFile) out.push({ name: e.name, text: await (await e.getFile()).text() });
  return out;
}

async function writeOwn(f: Folder, name: string, text: string) {
  if (f.kind === 'android') return Native.write({ uri: f.uri, name, text });
  const fh = await f.handle.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(text);
  await w.close();
}

async function listNames(f: Folder): Promise<string[]> {
  if (f.kind === 'android') return (await Native.list({ uri: f.uri })).names;
  const out: string[] = [];
  for await (const e of f.handle.values()) if (e.kind === 'file') out.push(e.name);
  return out;
}

async function readText(f: Folder, name: string): Promise<string> {
  if (f.kind === 'android') return (await Native.read({ uri: f.uri, name })).text;
  return (await (await f.handle.getFileHandle(name)).getFile()).text();
}

const MAX_SYNC_BYTES = 40_000_000;

/** With settings.mediaSync on: copy photos and videos to the folder and from it, one file per item. */
async function syncMedia(f: Folder) {
  const local = (await allMedia<MediaFile>());
  const plan = mediaPlan(local, (await listNames(f)).filter(isMediaName));
  for (const m of plan.write) {
    if (m.size > MAX_SYNC_BYTES) continue; // the bridge to the phone's folder cannot carry very large files
    const rec = local.find((x) => x.id === m.id)!;
    const { blob: _blob, ...meta } = rec;
    await writeOwn(f, mediaFileName(m.id), mediaToText(meta, toBase64(new Uint8Array(await rec.blob.arrayBuffer()))));
  }
  for (const id of plan.tombstone) await writeOwn(f, mediaDeletedName(id), '{"deleted":true}');
  for (const id of plan.remove) await removeMedia(id);
  for (const name of plan.read) {
    const parsed = parseMediaText(await readText(f, name));
    if (parsed) await storeMedia({ ...parsed.meta, blob: new Blob([fromBase64(parsed.base64)], { type: parsed.meta.type }) });
  }
  if (plan.read.length || plan.remove.length) await loadMedia();
}

/**
 * Read the other devices' files, merge them into this device, then write this
 * device's own file. interactive: may ask the browser for folder permission.
 */
export async function syncNow(interactive = false): Promise<SyncStatus | null> {
  if (running) return status;
  const f = await getFolder();
  if (!f) return null;
  running = true;
  try {
    if (f.kind === 'browser') {
      let p = await f.handle.queryPermission({ mode: 'readwrite' });
      if (p !== 'granted' && interactive) p = await f.handle.requestPermission({ mode: 'readwrite' });
      if (p !== 'granted') throw new Error('Allow access to the sync folder again (Sync now).');
    }
    const me = await device();
    const files = await listAndRead(f);
    const { incoming, report } = mergeDeviceFiles(files, me.id);
    await importData(incoming);
    await writeOwn(f, deviceFileName(me.id), deviceFile(getFull(), me.id, me.name));
    if (getData().settings.mediaSync) await syncMedia(f);
    const others = report.read.filter((r) => r.ok).map((r) => r.device ?? r.name);
    const bad = report.read.filter((r) => !r.ok);
    status = { at: Date.now(), ok: bad.length === 0,
      message: `Merged ${others.length ? others.join(', ') : 'no other devices yet'}${bad.length ? `; could not read ${bad.map((b) => b.name).join(', ')}` : ''}.` };
  } catch (e) {
    status = { at: Date.now(), ok: false, message: (e as Error).message || 'Sync failed.' };
  } finally {
    running = false;
  }
  await setMeta('lastSync', status);
  emit();
  return status;
}

/** Load the last result, sync now, and again whenever the app comes back to the front. */
export async function startAutoSync() {
  status = (await getMeta<SyncStatus>('lastSync')) ?? null;
  emit();
  await syncNow(false);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(false); });
}
