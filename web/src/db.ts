import { DEFAULT_SETTINGS, LIST_KEYS, type AppData, type ListKey, type Settings } from './core/types';

// One IndexedDB database; every list in AppData is an object store keyed by id.
const NAME = 'ai-pertrophy';
export const STORES = LIST_KEYS;
export type StoreName = ListKey;
// Raised with every store added (version 3 had 8 stores), so the upgrade creates the new ones.
// The media store (photos and videos) is not a synced list: it adds 1, and a further 1 upgrades
// any database that reached the intermediate version without it.
const VERSION = STORES.length - 3;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      if (!db.objectStoreNames.contains('media')) db.createObjectStore('media', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function all<T>(store: IDBObjectStore): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

export async function loadAll(): Promise<AppData> {
  const db = await open();
  const tx = db.transaction([...STORES, 'meta'], 'readonly');
  const lists = await Promise.all(STORES.map((s) => all(tx.objectStore(s))));
  const settings = await new Promise<Settings | undefined>((resolve, reject) => {
    const req = tx.objectStore('meta').get('settings');
    req.onsuccess = () => resolve(req.result as Settings | undefined);
    req.onerror = () => reject(req.error);
  });
  const data = Object.fromEntries(STORES.map((s, i) => [s, lists[i]])) as unknown as AppData;
  data.settings = { ...DEFAULT_SETTINGS, ...settings };
  return data;
}

export interface Change {
  put?: Partial<Record<StoreName, { id: string }[]>>;
  settings?: Settings;
}

/** Write records across stores in one transaction. Deletes are soft: the record is put with deleted: true. */
export async function commit(change: Change): Promise<void> {
  const db = await open();
  const tx = db.transaction([...STORES, 'meta'], 'readwrite');
  for (const [s, rows] of Object.entries(change.put ?? {})) for (const r of rows!) tx.objectStore(s).put(r);
  if (change.settings) tx.objectStore('meta').put(change.settings, 'settings');
  await done(tx);
}

/** Ask the browser not to evict our data under storage pressure. */
export function persist(): void {
  navigator.storage?.persist?.().catch(() => {});
}

/** Device-local values (device id, sync folder, last sync); never synced or exported. */
export async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction('meta', 'readonly').objectStore('meta').get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  const db = await open();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put(value, key);
  await done(tx);
}

/** Photos and videos: device-local, outside the synced lists and every backup. */
export async function allMedia<T>(): Promise<T[]> {
  const db = await open();
  return all<T>(db.transaction('media', 'readonly').objectStore('media'));
}

export async function putMedia(rec: { id: string }): Promise<void> {
  const db = await open();
  const tx = db.transaction('media', 'readwrite');
  tx.objectStore('media').put(rec);
  await done(tx);
}
