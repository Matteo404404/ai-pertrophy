import { useState } from 'react';
import { EQUIPMENT, type Gym } from '../core/types';
import { deleteGym, saveGym, saveSettings, uid, useData } from '../store';
import { Empty, Icon, Page, Sheet } from './kit';

/** Gyms: a name and the equipment kinds there. The current gym is recorded on new workouts and filters the exercise picker. */
export function GymsPage() {
  const data = useData();
  const [editing, setEditing] = useState<Gym | null>(null);
  return (
    <Page title="Gyms" back action={<button className="btn small" onClick={() => setEditing({ id: uid(), name: '', equipment: [] })}>Add gym</button>}>
      {data.gyms.length === 0 && <Empty title="No gyms yet">Add the places you train and the equipment each has. The picker can then show only what you can do there.</Empty>}
      <ul className="list">
        {data.gyms.map((g) => (
          <li key={g.id} className="row">
            <button className="row-main" onClick={() => setEditing(g)}>
              <span>{g.name}{data.settings.gymId === g.id && <span className="tag">Current</span>}</span>
              <span className="muted small">{g.equipment.length ? g.equipment.join(', ') : 'No equipment set'}</span>
            </button>
            <button className="btn small" aria-pressed={data.settings.gymId === g.id} onClick={() => saveSettings({ gymId: data.settings.gymId === g.id ? null : g.id })}>
              {data.settings.gymId === g.id ? 'Not current' : 'Use now'}</button>
          </li>
        ))}
      </ul>
      <p className="muted tiny">New workouts record the current gym; change it on a workout afterwards if needed. Past workouts keep the gym they were logged at.</p>
      <Sheet open={editing != null} onClose={() => setEditing(null)} title={data.gyms.some((g) => g.id === editing?.id) ? 'Edit gym' : 'New gym'}>
        {editing && <GymForm initial={editing} onDone={() => setEditing(null)} />}
      </Sheet>
    </Page>
  );
}

function GymForm({ initial, onDone }: { initial: Gym; onDone: () => void }) {
  const data = useData();
  const [g, setG] = useState(initial);
  const exists = data.gyms.some((x) => x.id === g.id);
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); if (g.name.trim()) { saveGym({ ...g, name: g.name.trim() }); onDone(); } }}>
      <label className="field compact"><span>Name</span><input value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} placeholder="City gym" autoComplete="off" /></label>
      <div className="field"><span>Equipment</span>
        <div className="chips wrap" role="group" aria-label="Equipment">
          {EQUIPMENT.map((x) => (
            <button key={x} type="button" className={g.equipment.includes(x) ? 'chip on' : 'chip'} aria-pressed={g.equipment.includes(x)}
              onClick={() => setG({ ...g, equipment: g.equipment.includes(x) ? g.equipment.filter((y) => y !== x) : [...g.equipment, x] })}>{x}</button>
          ))}
        </div>
      </div>
      <p className="muted tiny">Bodyweight exercises and exercises without set equipment always show.</p>
      <button className="btn primary" disabled={!g.name.trim()}>Save gym</button>
      {exists && <button type="button" className="link danger" onClick={() => { if (confirm(`Delete ${g.name}?`)) { deleteGym(g.id); onDone(); } }}><Icon name="trash" size={16} /> Delete gym</button>}
    </form>
  );
}
