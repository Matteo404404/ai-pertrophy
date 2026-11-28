import { useEffect, useState } from 'react';
import { useMedia } from '../media';

/** An object URL for a stored photo or video, released when the view goes away. */
export function useMediaUrl(id: string | null | undefined): string | null {
  const media = useMedia();
  const rec = id ? media.find((m) => m.id === id && !m.deleted) : undefined;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!rec) { setUrl(null); return; }
    const u = URL.createObjectURL(rec.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [rec?.id, rec?.blob]);
  return url;
}

export function VideoPlayer({ id }: { id: string }) {
  const url = useMediaUrl(id);
  return url ? <video className="photo-full" src={url} controls playsInline preload="metadata" /> : <p className="muted small">This video is not on this device. It is on the device that recorded it; turn on Share photos and videos in Settings on both to copy it.</p>;
}
