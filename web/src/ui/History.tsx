import { useState } from 'react';
import { MUSCLE_LABEL, type Muscle, type Session } from '../core/types';
import { mergeActivities } from '../core/activity';
import { today } from '../core/dates';
import { EXERCISE_TYPES, oneSourcePerDay, originLabel } from '../health/core';
import { timeOf } from './Recovery';
import { deleteCardio, deleteSession, exerciseMap, saveCardio, templateFromSession, uid, useData } from '../store';
import { Empty, fmtDate, fmtDuration, fmtKg, Icon, Page, plural, Sheet, useNav } from './kit';

export function HistoryTab() {
  const data = useData();
  const nav = useNav();
  const [limit, setLimit] = useState(60);
  const [logging, setLogging] = useState(false);
  // Watch sessions from one app per day, as on the Recovery screen.
  const items = mergeActivities(data.sessions, data.cardio, oneSourcePerDay(data.health, 'exercise', data.settings.healthSources?.exercise));
  const setsBy = new Map<string, number>();
  const exBy = new Map<string, Set<string>>();
  for (const s of data.sets) {
    if (!s.done) continue;
    setsBy.set(s.sessionId, (setsBy.get(s.sessionId) ?? 0) + 1);
    exBy.set(s.sessionId, (exBy.get(s.sessionId) ?? new Set()).add(s.exerciseId));
  }
  let month = '';
  return (
    <Page title="History" back action={<button className="btn small" onClick={() => setLogging(true)}>Log cardio</button>}>
      {items.length === 0 && <Empty title="No workouts yet">Finished workouts, cardio and watch sessions show up here.</Empty>}
      <ul className="list">
        {items.slice(0, limit).map((it) => {
          const m = it.date.slice(0, 7);
          const header = m !== month ? ((month = m), fmtDate(it.date, { month: 'long', year: 'numeric' })) : null;
          return (
            <li key={it.kind + (it.kind === 'session' ? it.session.id : it.kind === 'cardio' ? it.cardio.id : it.record.id)}>
              {header && <h2 className="month">{header}</h2>}
              {it.kind === 'session' ? (
                <button className="row" onClick={() => nav.push({ kind: 'session', id: it.session.id })}>
                  <span className="row-main">
                    <span>{it.session.name || 'Workout'}</span>
                    <span className="muted small">
                      {fmtDate(it.date)} · {plural(exBy.get(it.session.id)?.size ?? 0, 'exercise')} · {plural(setsBy.get(it.session.id) ?? 0, 'set')}
                      {it.session.endedAt && it.session.endedAt - it.session.startedAt > 60_000 ? ` · ${fmtDuration(it.session.endedAt - it.session.startedAt)}` : ''}
                    </span>
                  </span>
                  <Icon name="chevron" size={18} />
                </button>
              ) : it.kind === 'cardio' ? (
                <div className="row">
                  <span className="row-main"><span>{it.cardio.type}</span>
                    <span className="muted small">{fmtDate(it.date)} · {it.cardio.minutes} min{it.cardio.distanceKm ? ` · ${fmtKg(it.cardio.distanceKm)} km` : ''} · logged here</span></span>
                  <button className="icon-btn" aria-label="Delete cardio" onClick={() => confirm('Delete this cardio entry?') && deleteCardio(it.cardio.id)}><Icon name="trash" size={18} /></button>
                </div>
              ) : (
                <div className="row">
                  <span className="row-main"><span>{it.record.title || EXERCISE_TYPES[it.record.exerciseType ?? -1] || 'Exercise'}</span>
                    <span className="muted small">{fmtDate(it.date)} {timeOf(it.record.start)} · {fmtDuration((it.record.end ?? 0) - (it.record.start ?? 0))} · {originLabel(it.record.origin)}</span></span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {items.length > limit && <button className="btn" onClick={() => setLimit(limit + 60)}>Show older</button>}
      <p className="muted tiny">Health Connect sessions that overlap a logged workout or match logged cardio are not listed twice.</p>
      <Sheet open={logging} onClose={() => setLogging(false)} title="Log cardio"><CardioForm onDone={() => setLogging(false)} /></Sheet>
    </Page>
  );
}

const CARDIO_TYPES = ['Walking', 'Running', 'Cycling', 'Rowing', 'Swimming', 'Elliptical', 'Stairs', 'Other'];

function CardioForm({ onDone }: { onDone: () => void }) {
  const [type, setType] = useState('Walking');
  const [date, setDate] = useState(today());
  const [minutes, setMinutes] = useState('30');
  const [km, setKm] = useState('');
  const mins = Number(minutes) || 0;
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      if (mins <= 0) return;
      saveCardio({ id: uid(), date, type, minutes: mins, distanceKm: km ? Number(km.replace(',', '.')) || null : null, start: null });
      onDone();
    }}>
      <div className="chips wrap">{CARDIO_TYPES.map((t) => <button key={t} type="button" className={t === type ? 'chip on' : 'chip'} onClick={() => setType(t)}>{t}</button>)}</div>
      <div className="template-fields three">
        <label className="field compact"><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value || today())} /></label>
        <label className="field compact"><span>Minutes</span><input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} /></label>
        <label className="field compact"><span>km (optional)</span><input inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} /></label>
      </div>
      <button className="btn primary" disabled={mins <= 0}>Save</button>
    </form>
  );
}

export function SessionDetail({ id }: { id: string }) {
  const data = useData();
  const nav = useNav();
  const s = data.sessions.find((x) => x.id === id);
  if (!s) return <Page title="Workout" back><Empty title="This workout no longer exists." /></Page>;
  const exercises = exerciseMap(data);
  const sets = data.sets.filter((x) => x.sessionId === id && x.done).sort((a, b) => a.order - b.order);
  const ids = [...new Set(sets.map((x) => x.exerciseId))];
  const volume = sets.reduce((a, x) => a + x.weight * x.reps, 0);
  const withBody = sets.some((x) => exercises.get(x.exerciseId)?.bodyweight);
  return (
    <Page title={s.name || 'Workout'} back>
      <p className="muted">{fmtDate(s.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        {s.endedAt && s.endedAt - s.startedAt > 60_000 ? ` · ${fmtDuration(s.endedAt - s.startedAt)}` : ''} · {fmtKg(volume)} kg lifted{withBody ? ', bodyweight included for bodyweight exercises' : ''}</p>
      {s.checkIn && <CheckInSummary c={s.checkIn} />}
      {s.notes && <p className="small">{s.notes}</p>}
      {ids.map((eid) => {
        const ex = exercises.get(eid);
        return (
          <section key={eid} className="card">
            <button className="exercise-name" onClick={() => nav.push({ kind: 'exercise', id: eid })}>{ex?.name ?? 'Unknown exercise'}</button>
            {ex && ex.primary.length > 0 && <p className="muted tiny">{ex.primary.map((m) => MUSCLE_LABEL[m]).join(', ')}{ex.bodyweight ? ' · load includes bodyweight' : ''}</p>}
            {s.exerciseNotes?.[eid] && <p className="muted small">Note: {s.exerciseNotes[eid]}</p>}
            <ol className="set-list">
              {sets.filter((x) => x.exerciseId === eid).map((x) => (
                <li key={x.id}><span className="num-inline">{fmtKg(x.weight)}</span> kg × <span className="num-inline">{x.reps}</span>
                  {x.rir != null && <span className="muted"> · {x.rir} RIR</span>}</li>
              ))}
            </ol>
          </section>
        );
      })}
      <div className="button-row">
        <button className="btn" onClick={() => {
          const name = prompt('Template name', s.name ?? 'Workout');
          if (name) { templateFromSession(id, name); alert('Template saved.'); }
        }}>Save as template</button>
        <button className="btn danger" onClick={() => { if (confirm('Delete this workout?')) { deleteSession(id); nav.pop(); } }}>Delete</button>
      </div>
    </Page>
  );
}

const LV = ['none', 'light', 'moderate', 'strong'];
function CheckInSummary({ c }: { c: NonNullable<Session['checkIn']> }) {
  const parts: string[] = [];
  if (c.before?.sleep != null) parts.push(`sleep ${c.before.sleep}/5`);
  if (c.before?.jointPain) parts.push(`joint pain ${LV[c.before.jointPain]}`);
  const sore = Object.entries(c.before?.soreness ?? {}).filter(([, v]) => v).map(([m, v]) => `${MUSCLE_LABEL[m as Muscle]} ${LV[v!]}`);
  if (sore.length) parts.push(`sore: ${sore.join(', ')}`);
  if (c.after?.pump != null) parts.push(`pump ${LV[c.after.pump]}`);
  if (c.after?.effort != null) parts.push(`effort ${c.after.effort}/10`);
  return parts.length ? <p className="muted small">Check-in: {parts.join(' · ')}</p> : null;
}
