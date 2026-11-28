import { useMemo, useState } from 'react';
import { isVideoUrl } from '../core/backup';
import { today } from '../core/dates';
import { filterCount, filterExercises, NO_FILTER, similarNames, usage, type LibraryFilter } from '../core/library';
import { limitsFor } from '../core/limits';
import { EQUIPMENT, MUSCLE_LABEL, MUSCLES, PATTERNS, POSITIONS, PROFILES, type Exercise, type Muscle, type Pattern } from '../core/types';
import { exerciseMap, saveExercise, sessionMap, uid, useData } from '../store';
import { BodyView } from './BodyMap';
import { Icon, Segmented , leaveGuard, useLeaveGuard } from './kit';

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

const optNum = (s: string) => (s.trim() === '' ? null : Number.isFinite(Number(s.replace(',', '.'))) ? Number(s.replace(',', '.')) : null);

export function ExerciseForm({ initial, onSaved }: { initial: Partial<Exercise>; onSaved: (e: Exercise) => void }) {
  const data = useData();
  const [f, setF] = useState({
    name: initial.name ?? '', primary: initial.primary ?? [], secondary: initial.secondary ?? [], equipment: initial.equipment ?? '',
    pattern: initial.pattern ?? '', position: initial.position ?? '', profile: initial.profile ?? '',
    unilateral: !!initial.unilateral, alternating: !!initial.alternating, bodyweight: !!initial.bodyweight, hold: !!initial.hold,
    reps: initial.defaults?.reps ?? '', rir: initial.defaults?.rir?.toString() ?? '', rest: initial.defaults?.restSec?.toString() ?? '',
    cues: initial.cues ?? '', videos: [...(initial.videos ?? []), '', '', ''].slice(0, 3),
  });
  const [tapAs, setTapAs] = useState<'primary' | 'secondary'>('primary');
  const [start] = useState(() => JSON.stringify(f));
  useLeaveGuard(JSON.stringify(f) !== start);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const similar = useMemo(() => (initial.id ? [] : similarNames([...exerciseMap(data).values()], f.name)), [data, f.name, initial.id]);
  const badVideo = f.videos.some((v) => v.trim() && !isVideoUrl(v.trim()));
  const shade: Partial<Record<Muscle, number>> = {};
  for (const m of f.secondary) shade[m] = 0.5;
  for (const m of f.primary) shade[m] = 1;
  const tap = (m: Muscle | null) => {
    if (!m) return;
    const own = tapAs === 'primary' ? f.primary : f.secondary;
    const next = own.includes(m) ? own.filter((x) => x !== m) : [...own, m];
    setF((x) => tapAs === 'primary'
      ? { ...x, primary: next, secondary: x.secondary.filter((y) => y !== m) }
      : { ...x, secondary: next, primary: x.primary.filter((y) => y !== m) });
  };
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      if (!f.name.trim() || badVideo) return;
      const ex: Exercise = {
        ...initial, id: initial.id ?? uid(), name: f.name.trim(), primary: f.primary, secondary: f.secondary.filter((m) => !f.primary.includes(m)),
        custom: initial.custom ?? !initial.id, equipment: f.equipment || null, pattern: (f.pattern || null) as Pattern | null,
        position: (f.position || null) as Exercise['position'], profile: (f.profile || null) as Exercise['profile'],
        unilateral: f.unilateral, alternating: f.alternating, bodyweight: f.bodyweight, hold: f.hold,
        defaults: { reps: f.reps.trim() || null, rir: optNum(f.rir), restSec: optNum(f.rest) },
        cues: f.cues.trim() || null, videos: f.videos.map((v) => v.trim()).filter(Boolean),
      };
      leaveGuard.current = null;
      saveExercise(ex);
      onSaved(ex);
    }}>
      <label className="field">
        <span>Name</span>
        <input value={f.name} onChange={(e) => set('name', e.target.value)} required autoComplete="off" />
      </label>
      {similar.length > 0 && (
        <div className="similar">
          <span className="muted tiny">Already in the library:</span>
          <div className="chips wrap">{similar.map((s) => <button key={s.id} type="button" className="chip" onClick={() => onSaved(s)}>{s.name}</button>)}</div>
        </div>
      )}
      <div className="field">
        <span>Muscles: tap the body</span>
        <Segmented label="Tap marks" value={tapAs} onChange={setTapAs} options={[['primary', 'Primary (1 set)'], ['secondary', 'Secondary (0.5)']]} />
        <BodyView shade={shade} onSelect={tap} height={360} />
        <span className="muted tiny">Or pick from the lists.</span>
      </div>
      <div className="field"><span>Primary muscles</span><MuscleChips value={f.primary} onChange={(v) => setF((x) => ({ ...x, primary: v, secondary: x.secondary.filter((m) => !v.includes(m)) }))} label="Primary muscles" /></div>
      <div className="field"><span>Secondary muscles</span><MuscleChips value={f.secondary} onChange={(v) => setF((x) => ({ ...x, secondary: v, primary: x.primary.filter((m) => !v.includes(m)) }))} label="Secondary muscles" /></div>
      <div className="template-fields two">
        <label className="field compact"><span>Equipment</span>
          <select value={f.equipment} onChange={(e) => set('equipment', e.target.value)}><option value="">Not set</option>{EQUIPMENT.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="field compact"><span>Movement</span>
          <select value={f.pattern} onChange={(e) => set('pattern', e.target.value)}><option value="">Not set</option>{Object.entries(PATTERNS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field compact"><span>Trained at</span>
          <select value={f.position} onChange={(e) => set('position', e.target.value)}><option value="">Not set</option>{Object.entries(POSITIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field compact"><span>Hardest at</span>
          <select value={f.profile} onChange={(e) => set('profile', e.target.value)}><option value="">Not set</option>{Object.entries(PROFILES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </div>
      <p className="muted tiny">Trained at: the range of muscle length the primary muscle works in. Hardest at: where in the movement the resistance peaks.</p>
      <label className="perm"><input type="checkbox" checked={f.unilateral} onChange={(e) => set('unilateral', e.target.checked)} />
        <span><span>One side at a time</span><span className="muted tiny">Unilateral, such as a single-arm row.</span></span></label>
      <label className="perm"><input type="checkbox" checked={f.alternating} onChange={(e) => set('alternating', e.target.checked)} />
        <span><span>Alternating</span><span className="muted tiny">Switching sides each rep.</span></span></label>
      <label className="perm"><input type="checkbox" checked={f.bodyweight} onChange={(e) => set('bodyweight', e.target.checked)} />
        <span><span>Bodyweight exercise</span><span className="muted tiny">The load you log includes your bodyweight (pull-ups, dips, push-ups).</span></span></label>
      <label className="perm"><input type="checkbox" checked={f.hold} onChange={(e) => set('hold', e.target.checked)} />
        <span><span>Hold, timed in seconds</span><span className="muted tiny">An isometric exercise such as a plank: sets record seconds held instead of reps.</span></span></label>
      <div className="template-fields three">
        <label className="field compact"><span>Reps</span><input value={f.reps} onChange={(e) => set('reps', e.target.value)} placeholder="8-12" /></label>
        <label className="field compact"><span>RIR</span><input inputMode="numeric" value={f.rir} onChange={(e) => set('rir', e.target.value)} placeholder="2" /></label>
        <label className="field compact"><span>Rest, s</span><input inputMode="numeric" value={f.rest} onChange={(e) => set('rest', e.target.value)} placeholder="120" /></label>
      </div>
      <p className="muted tiny">Defaults when you add this exercise to a template.</p>
      <label className="field"><span>Cues</span><textarea rows={3} value={f.cues} onChange={(e) => set('cues', e.target.value)} placeholder="Short technique notes" /></label>
      <div className="field"><span>Technique videos (links)</span>
        {f.videos.map((v, i) => <input key={i} type="url" value={v} placeholder="https://" onChange={(e) => set('videos', f.videos.map((x, j) => (j === i ? e.target.value : x)))} />)}
        {badVideo && <span className="warn tiny">Links must start with https:// or http://.</span>}
      </div>
      <button className="btn primary" type="submit" disabled={!f.name.trim() || badVideo}>Save exercise</button>
    </form>
  );
}

export function ExercisePicker({ onPick }: { onPick: (e: Exercise) => void }) {
  const data = useData();
  const [f, setF] = useState<LibraryFilter>(NO_FILTER);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const all = useMemo(() => [...exerciseMap(data).values()], [data]);
  const use = useMemo(() => usage(data.sets, sessionMap(data)), [data]);
  const list = useMemo(() => filterExercises(all, f, use, today()), [all, f, use]);
  const equipment = useMemo(() => [...new Set(all.map((e) => e.equipment).filter((x): x is string => !!x))].sort(), [all]);
  const patterns = useMemo(() => (Object.keys(PATTERNS) as Pattern[]).filter((p) => all.some((e) => e.pattern === p)), [all]);
  const myGym = data.gyms.find((g) => g.id === data.settings.gymId) ?? null;
  const n = filterCount(f);
  const toggle = (k: 'recent' | 'favourite' | 'mine') => setF({ ...f, [k]: !f[k] });
  const shade: Partial<Record<Muscle, number>> = Object.fromEntries(f.muscles.map((m) => [m, 1]));
  if (creating) return <ExerciseForm initial={{ name: f.q }} onSaved={onPick} />;
  return (
    <div className="stack">
      <label className="search">
        <Icon name="search" size={18} />
        <input autoFocus placeholder="Search exercises" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} aria-label="Search exercises" />
      </label>
      <div className="chips scroll" role="group" aria-label="Quick filters">
        <button type="button" className={open || n ? 'chip on' : 'chip'} aria-expanded={open} onClick={() => setOpen(!open)}>Filters{n ? ` · ${n}` : ''}</button>
        <button type="button" className={f.recent ? 'chip on' : 'chip'} aria-pressed={f.recent} onClick={() => toggle('recent')}>Recent</button>
        <button type="button" className={f.favourite ? 'chip on' : 'chip'} aria-pressed={f.favourite} onClick={() => toggle('favourite')}>Favourites</button>
        <button type="button" className={f.mine ? 'chip on' : 'chip'} aria-pressed={f.mine} onClick={() => toggle('mine')}>Mine</button>
        {myGym && <button type="button" className={f.gym ? 'chip on' : 'chip'} aria-pressed={!!f.gym} onClick={() => setF({ ...f, gym: f.gym ? null : myGym })}>At {myGym.name}</button>}
        {f.muscles.map((m) => <button key={m} type="button" className="chip on" onClick={() => setF({ ...f, muscles: f.muscles.filter((x) => x !== m) })}>{MUSCLE_LABEL[m]} ×</button>)}
      </div>
      {open && (
        <div className="filter-panel stack">
          <span className="small">Muscle: tap the body</span>
          <BodyView shade={shade} height={320} onSelect={(m) => m && setF({ ...f, muscles: f.muscles.includes(m) ? f.muscles.filter((x) => x !== m) : [...f.muscles, m] })} />
          <MuscleChips value={f.muscles} onChange={(v) => setF({ ...f, muscles: v })} label="Muscles" />
          <span className="small">Equipment</span>
          <div className="chips wrap">{equipment.map((x) => <button key={x} type="button" className={f.equipment === x ? 'chip on' : 'chip'} aria-pressed={f.equipment === x} onClick={() => setF({ ...f, equipment: f.equipment === x ? null : x })}>{x}</button>)}</div>
          <span className="small">Movement</span>
          <div className="chips wrap">{patterns.map((p) => <button key={p} type="button" className={f.pattern === p ? 'chip on' : 'chip'} aria-pressed={f.pattern === p} onClick={() => setF({ ...f, pattern: f.pattern === p ? null : p })}>{PATTERNS[p]}</button>)}</div>
          <div className="button-row">
            <button type="button" className="btn ghost" onClick={() => setF({ ...NO_FILTER, q: f.q })}>Clear filters</button>
            <button type="button" className="btn" onClick={() => setOpen(false)}>Show {list.length}</button>
          </div>
        </div>
      )}
      <p className="muted tiny" aria-live="polite">{list.length} {list.length === 1 ? 'exercise' : 'exercises'}{f.recent ? ', used in the last 30 days' : ''}</p>
      <ul className="list">
        {list.slice(0, 80).map((e) => (
          <li key={e.id} className="pick-row">
            <button className="row" onClick={() => onPick(e)}>
              <span className="row-main">
                <span>{e.name}{e.custom && <span className="tag">Custom</span>}</span>
                <span className="muted small">{[e.primary.map((m) => MUSCLE_LABEL[m]).join(', ') || 'No muscles set', e.equipment].filter(Boolean).join(' · ')}</span>
                {limitsFor(e, data.limitations, today()).length > 0 && <span className="warn tiny">Limited</span>}
              </span>
            </button>
            <button type="button" className={e.favourite ? 'icon-btn fav on' : 'icon-btn fav'} aria-pressed={!!e.favourite} aria-label={`Favourite ${e.name}`}
              onClick={() => saveExercise({ ...e, favourite: !e.favourite })}><Icon name="star" size={20} /></button>
          </li>
        ))}
      </ul>
      <button className="btn" onClick={() => setCreating(true)}>
        <Icon name="plus" size={18} /> New exercise{f.q && ` “${f.q}”`}
      </button>
    </div>
  );
}
