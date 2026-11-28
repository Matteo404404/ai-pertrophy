/**
 * Progress photos and set videos. They live in their own store on this device and are
 * in no backup or device file. Only with settings.mediaSync on are they copied to the
 * sync folder, one file per item, and read back from the other devices.
 */
export const POSES = [['front', 'Front'], ['side', 'Side'], ['back', 'Back']] as const;
export type Pose = (typeof POSES)[number][0];

export interface MediaMeta {
  id: string;
  kind: 'photo' | 'video';
  /** photos: the day, and the pose */
  date: string;
  pose?: Pose | null;
  /** videos: the set they belong to */
  setId?: string | null;
  type: string; // MIME type
  size: number;
  updatedAt: number;
  deleted?: boolean;
}

export type MediaFile = MediaMeta & { blob: Blob };

export const MEDIA_PREFIX = 'ai-pertrophy-media-';
export const mediaFileName = (id: string) => `${MEDIA_PREFIX}${id}.json`;
/** A deletion is a small file of its own, so other devices see it from the file names alone. */
export const mediaDeletedName = (id: string) => `${MEDIA_PREFIX}${id}.deleted`;
export const isMediaName = (name: string) => name.startsWith(MEDIA_PREFIX) && /\.(json|deleted)$/.test(name) && !name.includes('sync-conflict');
const idOf = (name: string) => name.slice(MEDIA_PREFIX.length).replace(/\.(json|deleted)$/, '');

/** A sync file: the metadata and the bytes as base64. */
export function mediaToText(meta: MediaMeta, base64: string): string {
  return JSON.stringify({ format: 'ai-pertrophy-media', version: 1, ...meta, data: base64 });
}

export function parseMediaText(text: string): { meta: MediaMeta; base64: string } | null {
  let j: Record<string, unknown>;
  try { j = JSON.parse(text); } catch { return null; }
  if (!j || j.format !== 'ai-pertrophy-media' || typeof j.id !== 'string' || !/^[\w-]{1,64}$/.test(j.id)) return null;
  if ((j.kind !== 'photo' && j.kind !== 'video') || typeof j.date !== 'string' || typeof j.type !== 'string' || typeof j.updatedAt !== 'number' || typeof j.data !== 'string') return null;
  const pose = POSES.some(([k]) => k === j.pose) ? (j.pose as Pose) : null;
  return {
    meta: { id: j.id, kind: j.kind, date: j.date, pose, setId: typeof j.setId === 'string' ? j.setId : null, type: j.type, size: typeof j.size === 'number' ? j.size : 0, updatedAt: j.updatedAt },
    base64: j.data,
  };
}

/**
 * What to do with the sync folder, from the file names alone. read: items that are in
 * the folder and not here (and not deleted there). remove: items here that the folder
 * marks as deleted. write: live items here that the folder lacks. tombstone: items
 * deleted here that the folder does not mark yet.
 */
export function mediaPlan(local: MediaMeta[], names: string[]): { read: string[]; remove: string[]; write: MediaMeta[]; tombstone: string[] } {
  const files = new Set(names.filter(isMediaName).filter((n) => n.endsWith('.json')).map(idOf));
  const gone = new Set(names.filter(isMediaName).filter((n) => n.endsWith('.deleted')).map(idOf));
  const here = new Map(local.map((m) => [m.id, m]));
  return {
    read: [...files].filter((id) => !here.has(id) && !gone.has(id)).map(mediaFileName),
    remove: local.filter((m) => !m.deleted && gone.has(m.id)).map((m) => m.id),
    write: local.filter((m) => !m.deleted && !files.has(m.id) && !gone.has(m.id)),
    tombstone: local.filter((m) => m.deleted && !gone.has(m.id)).map((m) => m.id),
  };
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
