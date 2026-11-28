import { MUSCLE_LABEL, type Muscle } from '../core/types';

type Shape = { m: Muscle; e: [number, number, number, number] } | { m: Muscle; r: [number, number, number, number] };

// Schematic front and back figures, 100 x 200 each. Our own simple shapes, mirrored left and right.
const pair = (m: Muscle, cx: number, cy: number, rx: number, ry: number): Shape[] => [{ m, e: [50 - cx, cy, rx, ry] }, { m, e: [50 + cx, cy, rx, ry] }];
const FRONT: Shape[] = [
  ...pair('front_delts', 18, 40, 7, 6), ...pair('side_delts', 24, 46, 4, 7), ...pair('chest', 9, 50, 9, 7),
  ...pair('biceps', 25, 64, 5, 10), ...pair('forearms', 29, 88, 4, 12), { m: 'abs', r: [42, 60, 16, 32] },
  { m: 'adductors', e: [50, 114, 4, 12] }, ...pair('quads', 9, 124, 7, 20), ...pair('calves', 9, 166, 5, 13),
];
const BACK: Shape[] = [
  { m: 'upper_back', r: [39, 34, 22, 20] }, ...pair('rear_delts', 18, 41, 7, 6), ...pair('lats', 10, 66, 7, 13),
  ...pair('triceps', 25, 64, 5, 10), ...pair('forearms', 29, 88, 4, 12), { m: 'lower_back', r: [44, 78, 12, 16] },
  ...pair('glutes', 7, 104, 8, 8), ...pair('hamstrings', 9, 130, 7, 18), ...pair('calves', 9, 166, 6, 13),
];

function Figure({ shapes, values, max, label }: { shapes: Shape[]; values: Partial<Record<Muscle, number>>; max: number; label: string }) {
  return (
    <svg viewBox="0 0 100 200" className="bodymap-fig" role="img" aria-label={label}>
      <circle cx="50" cy="14" r="9" className="bm-base" />
      <rect x="35" y="26" width="30" height="72" rx="10" className="bm-base" />
      <rect x="37" y="96" width="26" height="92" rx="9" className="bm-base" />
      <rect x="17" y="34" width="10" height="66" rx="5" className="bm-base" />
      <rect x="73" y="34" width="10" height="66" rx="5" className="bm-base" />
      {shapes.map((s, i) => {
        const v = values[s.m] ?? 0;
        const style = { fillOpacity: v > 0 ? 0.2 + 0.8 * Math.min(1, v / max) : 0 };
        const t = <title>{`${MUSCLE_LABEL[s.m]}: ${v} sets`}</title>;
        return 'e' in s
          ? <ellipse key={i} cx={s.e[0]} cy={s.e[1]} rx={s.e[2]} ry={s.e[3]} className="bm-muscle" style={style}>{t}</ellipse>
          : <rect key={i} x={s.r[0]} y={s.r[1]} width={s.r[2]} height={s.r[3]} rx="3" className="bm-muscle" style={style}>{t}</rect>;
      })}
    </svg>
  );
}

/** Front and back body map shaded by weekly sets per muscle (darkest = the most sets, at least 10). */
export function BodyMap({ values }: { values: Partial<Record<Muscle, number>> }) {
  const max = Math.max(10, ...Object.values(values).map((v) => v ?? 0));
  return (
    <div className="bodymap">
      <figure><Figure shapes={FRONT} values={values} max={max} label="Front" /><figcaption className="muted tiny">Front</figcaption></figure>
      <figure><Figure shapes={BACK} values={values} max={max} label="Back" /><figcaption className="muted tiny">Back</figcaption></figure>
    </div>
  );
}
