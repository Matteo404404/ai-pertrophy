import { useState } from 'react';
import { today } from '../core/dates';
import { activeOn, limitsFor } from '../core/limits';
import { MUSCLE_LABEL, MUSCLES, type Exercise, type Limitation, type Muscle } from '../core/types';
import { deleteLimitation, exerciseMap, saveLimitation, uid, useData } from '../store';
import { ExercisePicker } from './ExercisePicker';
import { Empty, fmtDate, Page, Segmented, Sheet } from './kit';

export function limitLabel(l: Limitation, exercises: Map<string, Exercise>) {
  const what = l.kind === 'muscle' ? MUSCLE_LABEL[l.muscle as Muscle] : exercises.get(l.exerciseId ?? '')?.name ?? 'exercise';
  return `${what}${l.note ? `: ${l.note}` : ''}`;
}

/** Warning line for an exercise that is limited today. */
export function LimitWarning({ ex }: { ex?: Exercise }) {
  const data = useData();
  const hit = limitsFor(ex, data.limitations, today());
  if (!hit.length) return null;
  const exs = exerciseMap(data);
  return <p className="warn small" role="note">Limited: {hit.map((l) => limitLabel(l, exs)).join('; ')}</p>;
}

export function LimitsPage() {
  const data = useData();
  const exs = exerciseMap(data);
  const [kind, setKind] = useState<'muscle' | 'exercise'>('muscle');
  const [muscle, setMuscle] = useState<Muscle>('front_delts');
  const [ex, setEx] = useState<Exercise | null>(null);
  const [from, setFrom] = useState(today());
  const [note, setNote] = useState('');
  const [picking, setPicking] = useState(false);
  const active = activeOn(data.limitations, today());
  const past = data.limitations.filter((l) => !active.includes(l));
  return (
    <Page title="Injuries and limits" back>
      <p className="muted small">Mark a muscle or an exercise to be careful with. It is flagged when you plan or pick it.</p>
      {active.length === 0 && <Empty title="Nothing limited" />}
      <ul className="list">
        {active.map((l) => (
          <li key={l.id} className="row">
            <span className="row-main"><span>{limitLabel(l, exs)}</span><span className="muted small">since {fmtDate(l.from)}</span></span>
            <button className="btn small" onClick={() => saveLimitation({ ...l, to: today() })}>Ended</button>
          </li>
        ))}
      </ul>
      <section className="card stack">
        <h2>Add</h2>
        <Segmented label="Limit a" value={kind} onChange={setKind} options={[['muscle', 'Muscle'], ['exercise', 'Exercise']]} />
        {kind === 'muscle'
          ? <label className="field"><span>Muscle</span><select value={muscle} onChange={(e) => setMuscle(e.target.value as Muscle)}>
              {MUSCLES.map((m) => <option key={m} value={m}>{MUSCLE_LABEL[m]}</option>)}</select></label>
          : <button className="btn" onClick={() => setPicking(true)}>{ex ? ex.name : 'Pick exercise'}</button>}
        <div className="template-fields two">
          <label className="field compact"><span>From</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value || today())} /></label>
          <label className="field compact"><span>Note</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="left shoulder" /></label>
        </div>
        <button className="btn primary" disabled={kind === 'exercise' && !ex} onClick={() => {
          saveLimitation({ id: uid(), kind, muscle: kind === 'muscle' ? muscle : null, exerciseId: kind === 'exercise' ? ex!.id : null, from, to: null, note: note.trim() || null });
          setNote(''); setEx(null);
        }}>Add limitation</button>
      </section>
      {past.length > 0 && (
        <details className="card"><summary>Past and future ({past.length})</summary>
          <ul className="list">{past.map((l) => (
            <li key={l.id} className="row"><span className="row-main"><span>{limitLabel(l, exs)}</span>
              <span className="muted small">{fmtDate(l.from)}{l.to ? ` to ${fmtDate(l.to)}` : ''}</span></span>
              <button className="link danger" onClick={() => deleteLimitation(l.id)}>Delete</button></li>))}</ul>
        </details>
      )}
      <Sheet open={picking} onClose={() => setPicking(false)} title="Pick exercise">
        <ExercisePicker onPick={(e) => { setEx(e); setPicking(false); }} />
      </Sheet>
    </Page>
  );
}
