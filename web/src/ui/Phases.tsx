import { useState } from 'react';
import { addDays, today } from '../core/dates';
import { activePhase, phaseWeek } from '../core/phase';
import { PHASE_TYPES, type Phase } from '../core/types';
import { deletePhase, savePhase, uid, useData } from '../store';
import { Empty, fmtDate, Page, Sheet } from './kit';

export const PHASE_LABEL: Record<Phase['type'], string> = { hypertrophy: 'Hypertrophy', strength: 'Strength', cut: 'Cut', bulk: 'Bulk', maintain: 'Maintain' };

export function phaseTitle(p: Phase, date = today()) {
  const { week, weeks } = phaseWeek(p, date);
  return `${p.name || PHASE_LABEL[p.type]}, week ${Math.min(week, weeks)} of ${weeks}`;
}

const GOALS: [keyof Phase['goals'], string][] = [
  ['sessionsPerWeek', 'Sessions per week'], ['stepsPerDay', 'Steps per day'], ['cardioMinPerWeek', 'Cardio minutes per week'],
  ['proteinPerDay', 'Protein per day (g)'], ['weightRatePerWeek', 'Bodyweight change per week (kg, e.g. -0.3)'],
];

export function PhasesPage() {
  const data = useData();
  const [editing, setEditing] = useState<Phase | null>(null);
  const active = activePhase(data.phases, today());
  const list = [...data.phases].sort((a, b) => b.start.localeCompare(a.start));
  return (
    <Page title="Phases and goals" back action={<button className="btn small" onClick={() => setEditing({
      id: uid(), type: 'hypertrophy', start: today(), end: addDays(today(), 7 * 8 - 1), goals: {} })}>New</button>}>
      <p className="muted small">A phase has dates, a type and weekly goals. The one covering today drives the Home goals and the food targets
        (cut 15% below expenditure, bulk 10% above).</p>
      {list.length === 0 && <Empty title="No phases yet" />}
      <ul className="list">
        {list.map((p) => (
          <li key={p.id}>
            <button className="row" onClick={() => setEditing(p)}>
              <span className="row-main"><span>{p.name || PHASE_LABEL[p.type]}{p === active ? ' · now' : ''}</span>
                <span className="muted small">{fmtDate(p.start)} to {fmtDate(p.end)}{p === active ? ` · ${phaseTitle(p)}` : ''}</span></span>
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title="Phase">
        {editing && <PhaseForm initial={editing} onDone={() => setEditing(null)} />}
      </Sheet>
    </Page>
  );
}

function PhaseForm({ initial, onDone }: { initial: Phase; onDone: () => void }) {
  const [p, setP] = useState(initial);
  const exists = useData().phases.some((x) => x.id === p.id);
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); if (p.end >= p.start) { savePhase(p); onDone(); } }}>
      <div className="chips wrap">{PHASE_TYPES.map((t) => <button key={t} type="button" className={p.type === t ? 'chip on' : 'chip'} onClick={() => setP({ ...p, type: t })}>{PHASE_LABEL[t]}</button>)}</div>
      <label className="field compact"><span>Name (optional)</span><input value={p.name ?? ''} onChange={(e) => setP({ ...p, name: e.target.value || null })} /></label>
      <div className="template-fields two">
        <label className="field compact"><span>Start</span><input type="date" value={p.start} onChange={(e) => setP({ ...p, start: e.target.value || p.start })} /></label>
        <label className="field compact"><span>End</span><input type="date" value={p.end} onChange={(e) => setP({ ...p, end: e.target.value || p.end })} /></label>
      </div>
      {GOALS.map(([k, label]) => (
        <label key={k} className="field compact"><span>{label}</span>
          <input inputMode="decimal" value={p.goals[k] ?? ''} onChange={(e) => {
            const v = e.target.value.replace(',', '.');
            setP({ ...p, goals: { ...p.goals, [k]: v === '' || v === '-' ? null : Number(v) } });
          }} /></label>
      ))}
      <button className="btn primary" disabled={p.end < p.start}>Save</button>
      {exists && <button type="button" className="link danger" onClick={() => { if (confirm('Delete this phase?')) { deletePhase(p.id); onDone(); } }}>Delete phase</button>}
    </form>
  );
}
