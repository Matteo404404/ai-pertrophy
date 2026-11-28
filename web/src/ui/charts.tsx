import { useId, useRef, useState, type PointerEvent as RPointerEvent, type WheelEvent as RWheelEvent } from 'react';
import { addDays, weekStart } from '../core/dates';
import { fmt1, fmtDate } from './kit';

export interface Pt { x: number; y: number }
export interface Series {
  points: Pt[];
  kind: 'line' | 'bar' | 'dots';
  tone?: 'accent' | 'muted' | 'cool';
  label?: string;
}
export interface Band { x0: number; x1: number; lo0: number; hi0: number; lo1: number; hi1: number; label?: string }

/** Round tick values covering lo..hi, about n of them, at 1, 2 or 5 times a power of ten. */
export function niceTicks(lo: number, hi: number, n = 3): number[] {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) ?? 10 * p;
  const out: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) out.push(Math.round(t / step) * step);
  return out;
}

/** Visible x range after a zoom: never wider than the data, never narrower than minSpan. */
export function clampDomain(d0: number, d1: number, full0: number, full1: number, minSpan: number): [number, number] {
  const fullSpan = full1 - full0;
  let span = Math.min(fullSpan, Math.max(minSpan, d1 - d0));
  if (!(span > 0)) return [full0, full1];
  let a = d0 + (d1 - d0 - span) / 2;
  a = Math.max(full0, Math.min(full1 - span, a));
  return [a, a + span];
}

/**
 * Time chart: lines, bars and dots on a shared x axis (days), with optional trend bands
 * and reference lines. Pinch or wheel to zoom, drag to pan, double-tap to reset, tap to
 * read the values at a point. The y axis fits the visible range.
 */
export function TimeChart({ series, bands = [], refs = [], xLabel, yFmt = fmt1, height = 200, yZero = false, barWidth = 5, minSpan = 14, label = 'Chart' }: {
  series: Series[]; bands?: Band[]; refs?: { y: number; label: string }[]; xLabel: (x: number) => string; yFmt?: (y: number) => string;
  height?: number; yZero?: boolean; barWidth?: number; minSpan?: number; label?: string;
}) {
  const clip = useId();
  const svg = useRef<SVGSVGElement>(null);
  const [dom, setDom] = useState<[number, number] | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const gesture = useRef<{ pts: Map<number, number>; start?: { d: [number, number]; dist: number; mid: number; x: number; moved: boolean; t: number } ; lastTap: number }>({ pts: new Map(), lastTap: 0 });
  const all = series.flatMap((s) => s.points);
  if (all.length < 2) return <p className="muted small">Not enough data for a chart yet.</p>;
  const W = 340, H = height, pl = 4, pr = 46, pt = 12, pb = 22;
  const xs = all.map((p) => p.x);
  const half = series.some((s) => s.kind === 'bar') ? barWidth / 2 + 0.5 : 0;
  const full0 = Math.min(...xs) - half, full1 = Math.max(...xs) + half;
  const [x0, x1] = dom ?? [full0, full1];
  const vis = all.filter((p) => p.x >= x0 - half && p.x <= x1 + half);
  const bandYs = bands.flatMap((b) => [b.lo0, b.hi0, b.lo1, b.hi1]);
  const ys = [...(vis.length ? vis : all).map((p) => p.y), ...refs.map((r) => r.y), ...bandYs, ...(yZero ? [0] : [])];
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = Math.max((y1 - y0) * 0.1, 0.5);
  if (!yZero || y0 < 0) y0 -= pad;
  y1 += pad;
  const sx = (x: number) => pl + ((x - x0) / Math.max(1e-9, x1 - x0)) * (W - pl - pr);
  const sy = (y: number) => pt + (1 - (y - y0) / (y1 - y0)) * (H - pt - pb);
  const toX = (clientX: number) => {
    const r = svg.current!.getBoundingClientRect();
    return x0 + (((clientX - r.left) / r.width) * W - pl) / (W - pl - pr) * (x1 - x0);
  };
  const zoom = (factor: number, at: number) => {
    const a = at - (at - x0) * factor, b = at + (x1 - at) * factor;
    const d = clampDomain(a, b, full0, full1, minSpan);
    setDom(d[1] - d[0] >= full1 - full0 - 1e-6 ? null : d);
  };
  const g = gesture.current;
  const onDown = (e: RPointerEvent) => {
    svg.current!.setPointerCapture(e.pointerId);
    g.pts.set(e.pointerId, e.clientX);
    const v = [...g.pts.values()];
    g.start = { d: [x0, x1], dist: v.length > 1 ? Math.abs(v[0] - v[1]) : 0, mid: toX(v.length > 1 ? (v[0] + v[1]) / 2 : v[0]), x: e.clientX, moved: false, t: performance.now() };
  };
  const onMove = (e: RPointerEvent) => {
    if (!g.pts.has(e.pointerId) || !g.start) return;
    g.pts.set(e.pointerId, e.clientX);
    const v = [...g.pts.values()];
    const s = g.start;
    const r = svg.current!.getBoundingClientRect();
    const perPx = (s.d[1] - s.d[0]) / (r.width * (W - pl - pr) / W);
    if (v.length > 1 && s.dist > 0) {
      const f = s.dist / Math.max(10, Math.abs(v[0] - v[1]));
      const a = s.mid - (s.mid - s.d[0]) * f, b = s.mid + (s.d[1] - s.mid) * f;
      const d = clampDomain(a, b, full0, full1, minSpan);
      setDom(d[1] - d[0] >= full1 - full0 - 1e-6 ? null : d);
      s.moved = true;
    } else if (Math.abs(e.clientX - s.x) > 6) {
      s.moved = true;
      if (dom) {
        const dx = (e.clientX - s.x) * perPx;
        setDom(clampDomain(s.d[0] - dx, s.d[1] - dx, full0, full1, minSpan));
      }
    }
  };
  const onUp = (e: RPointerEvent) => {
    const s = g.start;
    g.pts.delete(e.pointerId);
    if (g.pts.size) { const v = [...g.pts.values()]; g.start = { d: [x0, x1], dist: 0, mid: toX(v[0]), x: v[0], moved: true, t: 0 }; return; }
    g.start = undefined;
    if (!s || s.moved || performance.now() - s.t > 400) return;
    const now = performance.now();
    if (now - g.lastTap < 300) { setDom(null); setCursor(null); g.lastTap = 0; return; }
    g.lastTap = now;
    setCursor(toX(e.clientX));
  };
  const onWheel = (e: RWheelEvent) => { if (e.ctrlKey || Math.abs(e.deltaY) > 0) zoom(e.deltaY > 0 ? 1.15 : 0.87, toX(e.clientX)); };

  const ticks = niceTicks(y0, y1, 3);
  const bw = Math.max(2, (barWidth / Math.max(1e-9, x1 - x0)) * (W - pl - pr) * 0.82);
  const near = cursor == null ? null : series.map((s) => s.points.reduce<Pt | null>((b, p) => (!b || Math.abs(p.x - cursor) < Math.abs(b.x - cursor) ? p : b), null));
  const cx = near?.find(Boolean)?.x;
  return (
    <div className="tchart">
      <svg ref={svg} className="chart tchart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel}>
        <defs><clipPath id={clip}><rect x={pl} y={0} width={W - pl - pr} height={H - pb} /></clipPath></defs>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pl} x2={W - pr} y1={sy(t)} y2={sy(t)} className="chart-grid" />
            <text x={W - pr + 6} y={sy(t) + 4} className="chart-label">{yFmt(t)}</text>
          </g>
        ))}
        <g clipPath={`url(#${clip})`}>
          {bands.map((b, i) => (
            <path key={i} className="chart-band" d={`M${sx(b.x0)},${sy(b.hi0)}L${sx(b.x1)},${sy(b.hi1)}L${sx(b.x1)},${sy(b.lo1)}L${sx(b.x0)},${sy(b.lo0)}Z`} />
          ))}
          {refs.map((r, i) => <line key={i} x1={pl} x2={W - pr} y1={sy(r.y)} y2={sy(r.y)} className="chart-ref" />)}
          {series.map((s, i) => {
            const cls = `tone-${s.tone ?? 'accent'}`;
            if (s.kind === 'bar') return <g key={i} className={`chart-bars ${cls}`}>{s.points.map((p, j) => <rect key={j} x={sx(p.x) - bw / 2} width={bw} y={Math.min(sy(p.y), sy(Math.max(0, y0)))} height={Math.abs(sy(Math.max(0, y0)) - sy(p.y))} rx={Math.min(3, bw / 3)} />)}</g>;
            if (s.kind === 'dots') return <g key={i} className={`chart-dots ${cls}`}>{s.points.map((p, j) => <circle key={j} cx={sx(p.x)} cy={sy(p.y)} r={2.8} />)}</g>;
            const d = s.points.map((p, j) => `${j ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
            return <path key={i} d={d} className={`chart-line ${cls}`} />;
          })}
          {cx != null && <line x1={sx(cx)} x2={sx(cx)} y1={pt} y2={H - pb} className="chart-cursor" />}
        </g>
        {refs.map((r, i) => <text key={i} x={pl + 4} y={sy(r.y) - 4} className="chart-label">{r.label}</text>)}
        <text x={pl} y={H - 5} className="chart-label">{xLabel(Math.max(x0, full0 + half))}</text>
        <text x={W - pr} y={H - 5} className="chart-label" textAnchor="end">{xLabel(Math.min(x1, full1 - half))}</text>
      </svg>
      <div className="tchart-foot">
        {near && cx != null ? (
          <span className="small" aria-live="polite">{xLabel(cx)}: {series.map((s, i) => near[i] && Math.abs(near[i]!.x - cx) < 1e-6 ? `${s.label ? s.label + ' ' : ''}${yFmt(near[i]!.y)}` : null).filter(Boolean).join(' · ')}</span>
        ) : <span className="tiny muted">Pinch or scroll to zoom, drag to move, tap for values.</span>}
        {dom && <button type="button" className="link small" onClick={() => { setDom(null); setCursor(null); }}>Show all</button>}
      </div>
    </div>
  );
}

/** Calendar of the last `weeks` weeks, Monday on top, each day shaded by its count. */
export function CalendarHeat({ counts, end, weeks = 26, unit = 'sets' }: { counts: Map<string, number>; end: string; weeks?: number; unit?: string }) {
  const first = addDays(weekStart(end), -7 * (weeks - 1));
  const max = Math.max(1, ...counts.values());
  const cell = 11, gap = 2, top = 14;
  const W = weeks * (cell + gap), H = top + 7 * (cell + gap);
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i));
  const active = days.filter((d) => (counts.get(d) ?? 0) > 0 && d <= end).length;
  return (
    <figure className="calheat">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${active} training days in the last ${weeks} weeks`}>
        {Array.from({ length: weeks }, (_, w) => addDays(first, w * 7)).map((d, w) => (
          d.slice(8) <= '07' ? <text key={d} x={w * (cell + gap)} y={9} className="chart-label">{fmtDate(d, { month: 'short' })}</text> : null
        ))}
        {days.map((d, i) => {
          const v = counts.get(d) ?? 0;
          return (
            <rect key={d} x={Math.floor(i / 7) * (cell + gap)} y={top + (i % 7) * (cell + gap)} width={cell} height={cell} rx={2.5}
              className={d > end ? 'cal-future' : v ? 'cal-on' : 'cal-off'} style={v ? { opacity: 0.35 + 0.65 * (v / max) } : undefined}>
              <title>{`${fmtDate(d)}: ${v} ${unit}`}</title>
            </rect>
          );
        })}
      </svg>
      <figcaption className="muted tiny">{active} days in the last {weeks} weeks. Darker means more {unit}.</figcaption>
    </figure>
  );
}
