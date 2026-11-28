import { useState } from 'react';
import { MUSCLE_LABEL, READINESS, REFLECTION, type CheckIn, type Muscle, type Session } from '../core/types';
import { updateSession } from '../store';

function Scale({ label, value, options, onChange }: { label: string; value?: number | null; options: [number, string][]; onChange: (v: number | null) => void }) {
  return (
    <div className="field"><span>{label}</span>
      <div className="chips wrap" role="radiogroup" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'chip on' : 'chip'}
            onClick={() => onChange(value === v ? null : v)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

const LEVELS: [number, string][] = [[0, 'None'], [1, 'Light'], [2, 'Moderate'], [3, 'Strong']];
const FIVE: [number, string][] = [1, 2, 3, 4, 5].map((n) => [n, String(n)]);

/** Optional check-in before training; collapses once skipped or filled. */
export function CheckInBefore({ session, muscles }: { session: Session; muscles: Muscle[] }) {
  const [open, setOpen] = useState(!session.checkIn?.before);
  const before = session.checkIn?.before ?? {};
  const set = (patch: NonNullable<CheckIn['before']>) => updateSession(session.id, { checkIn: { ...session.checkIn, before: { ...before, ...patch } } });
  if (!open) return <button className="link" onClick={() => setOpen(true)}>{session.checkIn?.before ? 'Edit check-in' : 'Check in before training'}</button>;
  return (
    <section className="card stack">
      <div className="section-head tight"><h2>Before you start</h2><button className="link" onClick={() => setOpen(false)}>{session.checkIn?.before ? 'Done' : 'Skip'}</button></div>
      <p className="muted tiny">Readiness, 1 low to 5 high (soreness and stress: 1 none, 5 strong). All optional.</p>
      {READINESS.map(([k, label]) => (
        <Scale key={k} label={k === 'sleep' ? 'Sleep last night' : label} value={before[k]} options={FIVE} onChange={(v) => set({ [k]: v })} />
      ))}
      <Scale label="Joint pain" value={before.jointPain} options={LEVELS} onChange={(jointPain) => set({ jointPain })} />
      {muscles.length > 0 && (
        <div className="field"><span>Soreness (tap to change)</span>
          <div className="chips wrap">
            {muscles.map((m) => {
              const v = before.soreness?.[m] ?? 0;
              return <button key={m} type="button" className={v ? 'chip on' : 'chip'}
                onClick={() => set({ soreness: { ...before.soreness, [m]: (v + 1) % 4 } })}>{MUSCLE_LABEL[m]}: {LEVELS[v][1]}</button>;
            })}
          </div>
        </div>
      )}
    </section>
  );
}

/** Shown when finishing: pump and session effort, both optional. */
export function CheckInAfter({ session, onDone }: { session: Session; onDone: () => void }) {
  const [after, setAfter] = useState(session.checkIn?.after ?? {});
  return (
    <div className="stack">
      <p className="muted tiny">Reflection, 1 low to 5 high. All optional.</p>
      {REFLECTION.map(([k, label]) => <Scale key={k} label={label} value={after[k]} options={FIVE} onChange={(v) => setAfter({ ...after, [k]: v })} />)}
      <Scale label="Pump" value={after.pump} options={LEVELS} onChange={(pump) => setAfter({ ...after, pump })} />
      <Scale label="Session effort (RPE 1-10)" value={after.effort}
        options={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => [n, String(n)] as [number, string])} onChange={(effort) => setAfter({ ...after, effort })} />
      <div className="button-row">
        <button className="btn" onClick={onDone}>Skip</button>
        <button className="btn primary" onClick={() => { updateSession(session.id, { checkIn: { ...session.checkIn, after } }); onDone(); }}>Save and finish</button>
      </div>
    </div>
  );
}
