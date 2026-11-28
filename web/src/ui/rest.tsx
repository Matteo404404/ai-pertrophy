import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Icon } from './kit';

interface Rest {
  endsAt: number | null;
  start: (sec: number) => void;
  add: (sec: number) => void;
  stop: () => void;
}

const RestContext = createContext<Rest>({ endsAt: null, start: () => {}, add: () => {}, stop: () => {} });
export const useRest = () => useContext(RestContext);
const KEY = 'rest-ends-at';

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.15, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.4);
  } catch {
    /* audio unavailable */
  }
}

export function RestProvider({ children }: { children: ReactNode }) {
  // Kept in localStorage so a reload or a backgrounded tab keeps the countdown.
  const [endsAt, setEndsAt] = useState<number | null>(() => Number(localStorage.getItem(KEY)) || null);
  const set = useCallback((v: number | null) => {
    setEndsAt(v);
    if (v) localStorage.setItem(KEY, String(v));
    else localStorage.removeItem(KEY);
  }, []);
  const value: Rest = {
    endsAt,
    start: (sec) => set(Date.now() + sec * 1000),
    add: (sec) => endsAt && set(Math.max(Date.now() + 1000, endsAt + sec * 1000)),
    stop: () => set(null),
  };
  return <RestContext.Provider value={value}>{children}</RestContext.Provider>;
}

export function RestBar() {
  const { endsAt, add, stop } = useRest();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [endsAt]);
  const left = endsAt ? Math.ceil((endsAt - now) / 1000) : 0;
  useEffect(() => {
    if (endsAt && left <= 0) {
      navigator.vibrate?.([200, 100, 200]);
      beep();
      stop();
    }
  }, [endsAt, left, stop]);
  if (!endsAt || left <= 0) return null;
  const m = Math.floor(left / 60), s = String(left % 60).padStart(2, '0');
  return (
    <div className="restbar" role="timer" aria-live="off" aria-label="Rest timer">
      <span className="muted small">Rest</span>
      <span className="num num-md">{m}:{s}</span>
      <div className="restbar-actions">
        <button className="chip" onClick={() => add(-15)}>−15 s</button>
        <button className="chip" onClick={() => add(15)}>+15 s</button>
        <button className="icon-btn" onClick={stop} aria-label="Skip rest">
          <Icon name="close" size={20} />
        </button>
      </div>
    </div>
  );
}
