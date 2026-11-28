import { useState } from 'react';
import { CARDIO_TYPES, distanceUnit, fieldsOf, fmtPace, paceSecPerKm, speedKmh, type CardioType } from '../core/cardio';
import { today } from '../core/dates';
import type { CardioEntry, CardioRound } from '../core/types';
import { saveCardio, uid } from '../store';
import { fmt1 } from './kit';
import { Rounds } from './Rounds';

export const num = (s: string): number | null => {
  const n = Number(s.replace(',', '.'));
  return s.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null;
};
export const str = (n: number | null | undefined) => (n == null ? '' : String(n));
const TYPE_KEYS = Object.keys(CARDIO_TYPES) as CardioType[];
const hhmm = (ms?: number | null) => (ms ? new Date(ms).toTimeString().slice(0, 5) : '');

export function Field({ label, unit, value, onChange, hint }: { label: string; unit?: string; value: string; onChange: (v: string) => void; hint?: string }) {
  return <label className="field compact"><span>{label}{unit ? ` (${unit})` : ''}</span><input inputMode="decimal" value={value} placeholder={hint} onChange={(e) => onChange(e.target.value)} /></label>;
}

/**
 * Cardio entry for one type: time and distance, the type's own fields (CARDIO_TYPES),
 * heart rate, the device's calorie estimate, perceived effort (RPE, not RIR), rounds and notes.
 * Distance is typed in metres for swimming and rowing and stored in km.
 */
export function CardioForm({ initial, onDone }: { initial?: CardioEntry; onDone: () => void }) {
  const [type, setType] = useState<CardioType>(initial && initial.type in CARDIO_TYPES ? (initial.type as CardioType) : initial ? 'custom' : 'treadmill');
  const [name, setName] = useState(initial?.name ?? (initial && !(initial.type in CARDIO_TYPES) ? initial.type : ''));
  const [date, setDate] = useState(initial?.date ?? today());
  const [time, setTime] = useState(hhmm(initial?.start));
  const [minutes, setMinutes] = useState(str(initial?.minutes ?? 30));
  const unit = distanceUnit(type);
  const [dist, setDist] = useState(initial?.distanceKm != null ? str(Math.round(initial.distanceKm * (unit === 'm' ? 1000 : 1) * 100) / 100) : '');
  const [vals, setVals] = useState<Record<string, string>>(Object.fromEntries(Object.entries(initial?.fields ?? {}).map(([k, v]) => [k, String(v)])));
  const [avgHr, setAvgHr] = useState(str(initial?.avgHr));
  const [maxHr, setMaxHr] = useState(str(initial?.maxHr));
  const [kcal, setKcal] = useState(str(initial?.kcal));
  const [rpe, setRpe] = useState(str(initial?.rpe));
  const [note, setNote] = useState(initial?.note ?? '');
  const [rounds, setRounds] = useState<CardioRound[]>(initial?.rounds ?? []);
  const fields = fieldsOf(type).filter((f) => !['roundCount', 'workSec', 'restSec'].includes(f.key));
  const min = num(minutes) ?? 0;
  const km = num(dist) != null ? num(dist)! / (unit === 'm' ? 1000 : 1) : null;
  const pace = paceSecPerKm(km, min), speed = speedKmh(km, min);
  const swimKm = type === 'swim' && num(vals.lengths ?? '') && num(vals.poolM ?? '') ? (num(vals.lengths!)! * num(vals.poolM!)!) : null;
  const valid = min > 0 && (type !== 'custom' || name.trim() !== '');
  const rpeN = num(rpe);

  function save() {
    if (!valid) return;
    const fieldValues: Record<string, number> = {};
    for (const f of fieldsOf(type)) { const n = num(vals[f.key] ?? ''); if (n != null) fieldValues[f.key] = n; }
    const start = time ? new Date(`${date}T${time}:00`).getTime() : null;
    saveCardio({
      ...initial, id: initial?.id ?? uid(), date, start, minutes: min, type, name: type === 'custom' ? name.trim() : null,
      distanceKm: km, kcal: num(kcal), note: note.trim() || null, avgHr: num(avgHr), maxHr: num(maxHr),
      rpe: rpeN != null && rpeN >= 1 && rpeN <= 10 ? rpeN : null, fields: Object.keys(fieldValues).length ? fieldValues : null, rounds: rounds.length ? rounds : null,
    });
    onDone();
  }

  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="chips wrap" role="radiogroup" aria-label="Cardio type">
        {TYPE_KEYS.map((k) => <button key={k} type="button" role="radio" aria-checked={k === type} className={k === type ? 'chip on' : 'chip'} onClick={() => setType(k)}>{CARDIO_TYPES[k].label}</button>)}
      </div>
      {type === 'custom' && <label className="field compact"><span>Name</span><input value={name} placeholder="Sled push" onChange={(e) => setName(e.target.value)} /></label>}
      <div className="template-fields three">
        <label className="field compact"><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value || today())} /></label>
        <label className="field compact"><span>Start (optional)</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        <Field label="Time" unit="min" value={minutes} onChange={setMinutes} />
      </div>
      <div className="template-fields three">
        <Field label="Distance" unit={unit} value={dist} onChange={setDist} hint={swimKm ? String(swimKm) : undefined} />
        {fields.map((f) => f.options
          ? <label key={f.key} className="field compact"><span>{f.label}</span>
            <select value={vals[f.key] ?? ''} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })}>
              <option value="">–</option>{f.options.map((o, i) => <option key={o} value={i + 1}>{o}</option>)}</select></label>
          : <Field key={f.key} label={f.label} unit={f.unit} value={vals[f.key] ?? ''} onChange={(v) => setVals({ ...vals, [f.key]: v })} />)}
      </div>
      {(pace || speed) && <p className="muted tiny">From distance and time: {fmtPace(pace!)} min/km, {fmt1(speed!)} km/h.</p>}
      <div className="template-fields three">
        <Field label="Average heart rate" unit="bpm" value={avgHr} onChange={setAvgHr} />
        <Field label="Max heart rate" unit="bpm" value={maxHr} onChange={setMaxHr} />
        <Field label="Calories (device estimate)" unit="kcal" value={kcal} onChange={setKcal} />
      </div>
      <div className="stack">
        <span className="small">Perceived effort (RPE, 1 easy to 10 maximal; not reps in reserve)</span>
        <div className="chips wrap">{Array.from({ length: 10 }, (_, i) => <button key={i} type="button" aria-pressed={rpeN === i + 1} className={rpeN === i + 1 ? 'chip on' : 'chip'} onClick={() => setRpe(rpeN === i + 1 ? '' : String(i + 1))}>{i + 1}</button>)}</div>
      </div>
      <Rounds type={type} rounds={rounds} setRounds={setRounds} vals={vals} onMinutes={(m) => { if (!min) setMinutes(String(m)); }} />
      <label className="field"><span>Notes</span><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <button className="btn primary" disabled={!valid}>Save</button>
    </form>
  );
}
