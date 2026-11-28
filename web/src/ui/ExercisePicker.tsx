import { useMemo, useState } from 'react';
import { today } from '../core/dates';
import { limitsFor } from '../core/limits';
import { MUSCLE_LABEL, MUSCLES, type Exercise, type Muscle } from '../core/types';
import { exerciseMap, saveExercise, uid, useData } from '../store';
import { Icon } from './kit';

export function MuscleChips({ value, onChange, label }: { value: Muscle[]; onChange: (m: Muscle[]) => void; label: string }) {
  return (
    <div className="chips wrap" role="group" aria-label={label}>
      {MUSCLES.map((m) => (
        <button key={m} type="button" className={value.includes(m) ? 'chip on' : 'chip'} aria-pressed={value.includes(m)}
          onClick={() => onChange(value.includes(m) ? value.filter((x) => x !== m) : [...value, m])}>
          {MUSCLE_LABEL[m]}
        </button>
      ))}
    </div>
  );
}

export function ExerciseForm({ initial, onSaved }: { initial: Partial<Exercise>; onSaved: (e: Exercise) => void }) {
  const [name, setName] = useState(initial.name ?? '');
  const [primary, setPrimary] = useState<Muscle[]>(initial.primary ?? []);
  const [secondary, setSecondary] = useState<Muscle[]>(initial.secondary ?? []);
  const [bodyweight, setBodyweight] = useState(!!initial.bodyweight);
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      if (!name.trim()) return;
      const ex: Exercise = { ...initial, id: initial.id ?? uid(), name: name.trim(), primary, secondary: secondary.filter((m) => !primary.includes(m)), bodyweight };
      saveExercise(ex);
      onSaved(ex);
    }}>
      <label className="field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      <div className="field"><span>Primary muscles (1 set each)</span><MuscleChips value={primary} onChange={setPrimary} label="Primary muscles" /></div>
      <div className="field"><span>Secondary muscles (half a set each)</span><MuscleChips value={secondary} onChange={setSecondary} label="Secondary muscles" /></div>
      <label className="perm">
        <input type="checkbox" checked={bodyweight} onChange={(e) => setBodyweight(e.target.checked)} />
        <span><span>Bodyweight exercise</span><span className="muted tiny">The load you log includes your bodyweight (pull-ups, dips, push-ups).</span></span>
      </label>
      <button className="btn primary" type="submit">Save exercise</button>
    </form>
  );
}

export function ExercisePicker({ onPick }: { onPick: (e: Exercise) => void }) {
  const data = useData();
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState<Muscle | null>(null);
  const [creating, setCreating] = useState(false);
  const list = useMemo(() => {
    const used = new Map<string, number>();
    for (const s of data.sets) used.set(s.exerciseId, (used.get(s.exerciseId) ?? 0) + 1);
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return [...exerciseMap(data).values()]
      .filter((e) => words.every((w) => e.name.toLowerCase().includes(w)))
      .filter((e) => !muscle || e.primary.includes(muscle) || e.secondary.includes(muscle))
      .sort((a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  }, [data, q, muscle]);
  if (creating) return <ExerciseForm initial={{ name: q }} onSaved={onPick} />;
  return (
    <div className="stack">
      <label className="search">
        <Icon name="search" size={18} />
        <input autoFocus placeholder="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search exercises" />
      </label>
      <div className="chips scroll" role="group" aria-label="Filter by muscle">
        {MUSCLES.map((m) => (
          <button key={m} className={muscle === m ? 'chip on' : 'chip'} aria-pressed={muscle === m} onClick={() => setMuscle(muscle === m ? null : m)}>
            {MUSCLE_LABEL[m]}
          </button>
        ))}
      </div>
      <ul className="list">
        {list.slice(0, 80).map((e) => (
          <li key={e.id}>
            <button className="row" onClick={() => onPick(e)}>
              <span className="row-main">
                <span>{e.name}</span>
                <span className="muted small">{e.primary.map((m) => MUSCLE_LABEL[m]).join(', ') || 'No muscles set'}</span>
                {limitsFor(e, data.limitations, today()).length > 0 && <span className="warn tiny">Limited</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button className="btn" onClick={() => setCreating(true)}>
        <Icon name="plus" size={18} /> New exercise{q && ` “${q}”`}
      </button>
    </div>
  );
}
