import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { today } from '../core/dates';
import { monthGrid, shiftMonth } from '../core/day';
import type { Muscle } from '../core/types';

// --- Formatting ---

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export const fmtKg = (n: number) => (Math.round(n * 10) / 10).toLocaleString(undefined, { maximumFractionDigits: 1 });
export const fmt1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString(undefined, { maximumFractionDigits: 1 });

export function fmtDate(date: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
}

export function fmtDuration(ms: number) {
  const min = Math.max(0, Math.round(ms / 60000));
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}

// --- Navigation: a stack of full-screen pages above the tabs ---

export type Screen =
  | { kind: 'exercise'; id: string }
  | { kind: 'session'; id: string }
  | { kind: 'template'; id?: string }
  | { kind: 'library' }
  | { kind: 'settings' }
  | { kind: 'history' }
  | { kind: 'program'; id?: string }
  | { kind: 'limits' }
  | { kind: 'calculators' }
  | { kind: 'phases' }
  | { kind: 'breakdown'; id: string }
  | { kind: 'muscle'; id: Muscle }
  | { kind: 'day'; date: string }
  | { kind: 'food'; date: string }
  | { kind: 'gyms' }
  | { kind: 'weight' }
  | { kind: 'sleep' }
  | { kind: 'measurements' };

export type TabId = 'home' | 'train' | 'progress' | 'food' | 'recovery' | 'body';
export const NavContext = createContext<{ push: (s: Screen) => void; pop: () => void; tab: (t: TabId) => void }>({ push: () => {}, pop: () => {}, tab: () => {} });
export const useNav = () => useContext(NavContext);

/** Asked before leaving a screen with unsaved changes; null when there is nothing to lose. */
export const leaveGuard: { current: null | (() => boolean) } = { current: null };

/** Ask for confirmation when leaving (back, another tab) while dirty is true. */
export function useLeaveGuard(dirty: boolean) {
  useEffect(() => {
    leaveGuard.current = dirty ? () => confirm('Leave without saving your changes?') : null;
    return () => { leaveGuard.current = null; };
  }, [dirty]);
}

// --- Icons (inline strokes, 24 grid) ---

const PATHS: Record<string, string> = {
  train: 'M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11',
  history: 'M12 7v5l3 2M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4v4h4',
  progress: 'M4 19h16M7 16V11M12 16V6M17 16v-3',
  body: 'M5 19h14l-1.5-9h-11zM9.5 10a2.5 2.5 0 0 1 5 0',
  food: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 21V3c-2 0-3.5 2.5-3.5 6S14 13 16 13',
  recovery: 'M3 12h4l2-5 4 10 2-5h6',
  home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5',
  back: 'M15 5l-7 7 7 7',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  settings: 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM19 12l2-1.2-2-3.5-2.2.7a7 7 0 0 0-1.6-.9L14.7 4.8h-4l-.5 2.3a7 7 0 0 0-1.6.9l-2.2-.7-2 3.5L6.4 12 4.4 13.2l2 3.5 2.2-.7a7 7 0 0 0 1.6.9l.5 2.3h4l.5-2.3a7 7 0 0 0 1.6-.9l2.2.7 2-3.5z',
  chevron: 'M9 5l7 7-7 7',
  trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M8 5.5v13M16 5.5v13',
  star: 'M12 4l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z',
};

export function Icon({ name, size = 22 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

// --- Layout pieces ---

export function Page({ title, back, action, children }: { title: ReactNode; back?: boolean; action?: ReactNode; children: ReactNode }) {
  const nav = useNav();
  return (
    <div className="page">
      <header className="page-head">
        {back && (
          <button className="icon-btn" onClick={nav.pop} aria-label="Back">
            <Icon name="back" />
          </button>
        )}
        <h1>{title}</h1>
        <div className="page-action">{action}</div>
      </header>
      <div className="page-body">{children}</div>
    </div>
  );
}

export function Num({ value, unit, size = 'xl' }: { value: string; unit?: string; size?: 'xl' | 'lg' | 'md' }) {
  return (
    <span className={`num num-${size}`}>
      {value}
      {unit && <span className="num-unit">{unit}</span>}
    </span>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children && <p className="muted">{children}</p>}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: [T, string][]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="sheet" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-label={title}>
      <div className="sheet-inner">
        <header className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        {open && children}
      </div>
    </dialog>
  );
}

/** Pick a day from a month grid (Monday first); children add further actions, such as skipping. */
export function DatePicker({ open, onClose, title, value, onPick, children }: {
  open: boolean; onClose: () => void; title: string; value: string; onPick: (date: string) => void; children?: ReactNode;
}) {
  const [anchor, setAnchor] = useState(value);
  useEffect(() => { if (open) setAnchor(value); }, [open, value]);
  const t = today();
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="cal">
        <div className="cal-head">
          <button className="icon-btn" aria-label="Previous month" onClick={() => setAnchor(shiftMonth(anchor, -1))}><Icon name="back" /></button>
          <span className="cal-title">{fmtDate(anchor, { month: 'long', year: 'numeric' })}</span>
          <button className="icon-btn flip" aria-label="Next month" onClick={() => setAnchor(shiftMonth(anchor, 1))}><Icon name="back" /></button>
        </div>
        <div className="cal-grid month">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="cal-dow tiny muted">{d}</span>)}
          {monthGrid(anchor).map((d) => (
            <button key={d} className={`cal-day${d === t ? ' today' : ''}${d === value ? ' trained' : ''}${d.slice(0, 7) !== anchor.slice(0, 7) ? ' out' : ''}`}
              aria-label={fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} aria-pressed={d === value} onClick={() => onPick(d)}>
              <span className="num-inline">{Number(d.slice(8))}</span>
            </button>
          ))}
        </div>
      </div>
      {children}
    </Sheet>
  );
}

// --- Charts ---

export interface ChartPoint {
  x: number; // day number or timestamp, increasing
  y: number;
}

/** Line with optional raw dots. Axes show only the y range and the first and last x label. */
/** A shaded range, e.g. a personal baseline: lo and hi per x. */
export interface BandPoint {
  x: number;
  lo: number;
  hi: number;
}

export function LineChart({ line, dots = [], band = [], xLabel, yFmt = fmt1, height = 180 }: {
  line: ChartPoint[]; dots?: ChartPoint[]; band?: BandPoint[]; xLabel: (x: number) => string; yFmt?: (y: number) => string; height?: number;
}) {
  const all = [...line, ...dots, ...band.flatMap((b) => [{ x: b.x, y: b.lo }, { x: b.x, y: b.hi }])];
  if (all.length < 2) return <p className="muted small">Not enough data for a chart yet.</p>;
  const W = 340, H = height, pl = 4, pr = 44, pt = 10, pb = 22;
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = Math.max((y1 - y0) * 0.12, 0.5);
  y0 -= pad; y1 += pad;
  const sx = (x: number) => pl + ((x - x0) / Math.max(1, x1 - x0)) * (W - pl - pr);
  const sy = (y: number) => pt + (1 - (y - y0) / (y1 - y0)) * (H - pt - pb);
  const d = line.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
  const ticks = [y1 - pad, (y0 + y1) / 2, y0 + pad];
  const bandPath = band.length > 1
    ? band.map((b, i) => `${i ? 'L' : 'M'}${sx(b.x).toFixed(1)},${sy(b.hi).toFixed(1)}`).join('') +
      [...band].reverse().map((b) => `L${sx(b.x).toFixed(1)},${sy(b.lo).toFixed(1)}`).join('') + 'Z'
    : '';
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Chart">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pl} x2={W - pr} y1={sy(t)} y2={sy(t)} className="chart-grid" />
          <text x={W - pr + 6} y={sy(t) + 4} className="chart-label">{yFmt(t)}</text>
        </g>
      ))}
      {bandPath && <path d={bandPath} className="chart-band" />}
      {dots.map((p, i) => <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={2.6} className="chart-dot" />)}
      {line.length > 1 && <path d={d} className="chart-line" />}
      {line.length > 0 && <circle cx={sx(line[line.length - 1].x)} cy={sy(line[line.length - 1].y)} r={4} className="chart-end" />}
      <text x={pl} y={H - 4} className="chart-label">{xLabel(x0)}</text>
      <text x={W - pr} y={H - 4} className="chart-label" textAnchor="end">{xLabel(x1)}</text>
    </svg>
  );
}
