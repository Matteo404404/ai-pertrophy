import { useState } from 'react';
import { DEFAULT_PLATES, oneRm, platesPerSide, warmups } from '../core/calc';
import { fmtKg, Num, Page } from './kit';

const n = (s: string) => Number(s.replace(',', '.')) || 0;

export function CalculatorsPage() {
  const [w, setW] = useState('100'), [reps, setReps] = useState('5'), [rir, setRir] = useState('0');
  const [target, setTarget] = useState('100'), [bar, setBar] = useState('20');
  const [plates, setPlates] = useState(DEFAULT_PLATES.join(', '));
  const rm = oneRm(n(w), Math.round(n(reps)), Math.round(n(rir)));
  const avail = plates.split(/[ ,;]+/).map(n).filter((x) => x > 0);
  const load = platesPerSide(n(target), n(bar), avail);
  const ramp = warmups(n(target), n(bar), Math.min(...avail.map((p) => p * 2), 2.5));
  return (
    <Page title="Calculators" back>
      <section className="card stack">
        <h2>Estimated 1RM</h2>
        <div className="template-fields three">
          <label className="field compact"><span>kg</span><input inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} /></label>
          <label className="field compact"><span>Reps</span><input inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} /></label>
          <label className="field compact"><span>RIR</span><input inputMode="numeric" value={rir} onChange={(e) => setRir(e.target.value)} /></label>
        </div>
        {rm ? <><Num value={fmtKg(rm.epley)} unit="kg (Epley)" size="lg" /><p className="muted small">Brzycki: {fmtKg(rm.brzycki)} kg. Both on reps plus RIR; an estimate, not a tested max.</p></>
          : <p className="muted small">Only for 1 to 12 reps to failure (reps plus RIR); beyond that the formulas get unreliable.</p>}
      </section>
      <section className="card stack">
        <h2>Plates and warm-up</h2>
        <div className="template-fields two">
          <label className="field compact"><span>Target kg</span><input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
          <label className="field compact"><span>Bar kg</span><input inputMode="decimal" value={bar} onChange={(e) => setBar(e.target.value)} /></label>
        </div>
        <label className="field compact"><span>Plates you have (kg)</span><input value={plates} onChange={(e) => setPlates(e.target.value)} /></label>
        <p className="small">Each side: <strong>{load.perSide.length ? load.perSide.map(fmtKg).join(' + ') : 'nothing'}</strong></p>
        {load.remainder !== 0 && <p className="warn small">{load.remainder > 0 ? `Closest is ${fmtKg(load.loaded)} kg, ${fmtKg(load.remainder)} kg short.` : 'The target is lighter than the bar.'}</p>}
        {ramp.length > 0 && <>
          <p className="small">Warm-up: {ramp.map((s) => `${fmtKg(s.weight)} × ${s.reps}`).join(', ')}</p>
          <p className="muted tiny">A common ramp (bar, then about 40, 60 and 80% for 8, 5 and 3 reps), not a prescription.</p>
        </>}
      </section>
    </Page>
  );
}
