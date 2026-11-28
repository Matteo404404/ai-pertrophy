import { describe, expect, it } from 'vitest';
import { fromBase64, mediaDeletedName, mediaFileName, mediaPlan, mediaToText, parseMediaText, toBase64, type MediaMeta } from './media';

const meta = (id: string, extra: Partial<MediaMeta> = {}): MediaMeta => ({ id, kind: 'photo', date: '2026-11-28', pose: 'front', type: 'image/jpeg', size: 3, updatedAt: 5, ...extra });

describe('media files', () => {
  it('round-trips bytes and metadata through a sync file', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255]);
    const back = parseMediaText(mediaToText(meta('a1'), toBase64(bytes)))!;
    expect(back.meta).toMatchObject({ id: 'a1', kind: 'photo', pose: 'front', date: '2026-11-28', updatedAt: 5 });
    expect([...fromBase64(back.base64)]).toEqual([...bytes]);
    expect(toBase64(new Uint8Array(100_000)).length).toBeGreaterThan(100_000); // large inputs do not overflow the call stack
  });
  it('rejects files that are not media files or carry an unsafe id', () => {
    expect(parseMediaText('nope')).toBeNull();
    expect(parseMediaText(JSON.stringify({ format: 'other' }))).toBeNull();
    expect(parseMediaText(mediaToText(meta('../x'), 'AA=='))).toBeNull();
    expect(parseMediaText(mediaToText({ ...meta('a'), kind: 'audio' as 'photo' }, 'AA=='))).toBeNull();
  });
});

describe('media plan', () => {
  it('reads what is new, writes what the folder lacks, and carries deletions both ways', () => {
    const local = [meta('mine'), meta('both'), meta('del-here', { deleted: true }), meta('del-there'), meta('del-both', { deleted: true })];
    const names = [mediaFileName('both'), mediaFileName('theirs'), mediaFileName('del-there'), mediaDeletedName('del-there'), mediaDeletedName('del-both'), mediaFileName('gone-before'), mediaDeletedName('gone-before'), 'other.json', mediaFileName('x') + '.sync-conflict'];
    const p = mediaPlan(local, names);
    expect(p.read).toEqual([mediaFileName('theirs')]);
    expect(p.write.map((m) => m.id)).toEqual(['mine']);
    expect(p.remove).toEqual(['del-there']);
    expect(p.tombstone).toEqual(['del-here']);
  });
});
