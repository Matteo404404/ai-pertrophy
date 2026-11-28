import { lazy, Suspense, type ReactNode } from 'react';
import { MUSCLE_LABEL, MUSCLES, type Muscle } from '../core/types';

export interface BodyViewProps {
  /** shade per muscle in [-1, 1]: 0 or missing is untrained, 1 the accent, -1 the cool colour */
  shade: Partial<Record<Muscle, number>>;
  selected?: Muscle | null;
  onSelect?: (m: Muscle | null) => void;
  height?: number;
  /** turn the body to face front or back */
  view?: 'front' | 'back';
  label?: ReactNode;
}

// three.js and the model load only when a body is on screen.
const Body3D = lazy(() => import('./Body3D'));

/**
 * The 3D body (Z-Anatomy muscles, see About): drag to turn, pinch to zoom, two fingers
 * to move, double-tap to reset, tap a muscle to select it. The legend under it lists the
 * same numbers and selects too, so nothing depends on the 3D view.
 */
export function BodyView({ legend, scale, ...props }: BodyViewProps & {
  legend?: { m: Muscle; text: string }[];
  scale?: { low: string; high: string; diverging?: boolean };
}) {
  const sel = props.selected;
  return (
    <div className="bodyview">
      <Suspense fallback={<div className="body3d" style={{ height: props.height ?? 420 }}><div className="body3d-wait" aria-hidden="true" /></div>}>
        <Body3D {...props} label={props.label ?? (sel ? `${MUSCLE_LABEL[sel]}${legend?.find((l) => l.m === sel) ? ` · ${legend.find((l) => l.m === sel)!.text}` : ''}` : undefined)} />
      </Suspense>
      {scale && (
        <div className={scale.diverging ? 'body-scale diverging' : 'body-scale'} aria-hidden="true">
          <span className="tiny muted">{scale.low}</span><span className="body-scale-bar" /><span className="tiny muted">{scale.high}</span>
        </div>
      )}
      {legend && (
        <div className="chips wrap body-legend" role="group" aria-label="Muscles">
          {legend.map(({ m, text }) => (
            <button key={m} type="button" className={sel === m ? 'chip on' : 'chip'} aria-pressed={sel === m}
              onClick={() => props.onSelect?.(sel === m ? null : m)}>
              {MUSCLE_LABEL[m]} <span className="num-inline">{text}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Shades from values: each value over max (at least 1), clamped to [-1, 1]. */
export function shadeOf(values: Partial<Record<Muscle, number>>, max: number): Partial<Record<Muscle, number>> {
  const out: Partial<Record<Muscle, number>> = {};
  for (const m of MUSCLES) if (values[m]) out[m] = Math.max(-1, Math.min(1, values[m]! / Math.max(1e-9, max)));
  return out;
}
