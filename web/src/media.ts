import { useSyncExternalStore } from 'react';
import { allMedia, putMedia } from './db';
import type { MediaFile, Pose } from './core/media';
import { today } from './core/dates';

// Photos and videos kept on this device. They are not part of AppData, so no backup or device file holds them.
let items: MediaFile[] = [];
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => { items = [...items]; listeners.forEach((l) => l()); };

export async function loadMedia() {
  items = await allMedia<MediaFile>();
  loaded = true;
  emit();
}

export function useMedia(): MediaFile[] {
  if (!loaded) { loaded = true; loadMedia().catch(console.error); }
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => items);
}

export const liveMedia = () => items.filter((m) => !m.deleted);
export const getMediaFile = (id: string) => items.find((m) => m.id === id && !m.deleted);

/** Keep a photo or video; a photo is scaled down to at most 1600 px a side first. */
export async function addMedia(o: { kind: 'photo' | 'video'; blob: Blob; date?: string; pose?: Pose | null; setId?: string | null }): Promise<MediaFile> {
  const blob = o.kind === 'photo' ? await scaleDown(o.blob) : o.blob;
  const rec: MediaFile = { id: crypto.randomUUID(), kind: o.kind, date: o.date ?? today(), pose: o.pose ?? null, setId: o.setId ?? null, type: blob.type || o.blob.type, size: blob.size, updatedAt: Date.now(), blob };
  await putMedia(rec);
  items = [...items, rec];
  emit();
  return rec;
}

/** Store an item read from the sync folder as it is. */
export async function storeMedia(rec: MediaFile): Promise<void> {
  await putMedia(rec);
  items = [...items.filter((m) => m.id !== rec.id), rec];
  emit();
}

/** Delete: the bytes go, a small record stays so a synced folder can carry the deletion. */
export async function removeMedia(id: string): Promise<void> {
  const cur = items.find((m) => m.id === id);
  if (!cur) return;
  const rec: MediaFile = { ...cur, blob: new Blob([]), size: 0, deleted: true, updatedAt: Date.now() };
  await putMedia(rec);
  items = items.map((m) => (m.id === id ? rec : m));
  emit();
}

async function scaleDown(blob: Blob, max = 1600): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (k === 1 && blob.type === 'image/jpeg') return blob;
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? blob), 'image/jpeg', 0.85));
  } catch {
    return blob; // not decodable here: keep the original
  }
}
