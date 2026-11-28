import { useState } from 'react';
import { MUSCLE_LABEL, type Muscle, type Session } from '../core/types';
import { deleteSession, exerciseMap, templateFromSession, useData } from '../store';
import { Empty, fmtDate, fmtDuration, fmtKg, Icon, Page, plural, useNav } from './kit';

export function HistoryTab() {
  const data = useData();
  const nav = useNav();
  const [limit, setLimit] = useState(60);
  const finished = data.sessions.filter((s) => s.endedAt != null).sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt);
  const setsBy = new Map<string, number>();
  const exBy = new Map<string, Set<string>>();
  for (const s of data.sets) {
    if (!s.done) continue;
    setsBy.set(s.sessionId, (setsBy.get(s.sessionId) ?? 0) + 1);
    exBy.set(s.sessionId, (exBy.get(s.sessionId) ?? new Set()).add(s.exerciseId));
  }
  let month = '';
  return (
    <Page title="History" back>
      {finished.length === 0 && <Empty title="No workouts yet">Finished workouts show up here.</Empty>}
      <ul className="list">
        {finished.slice(0, limit).map((s) => {
          const m = s.date.slice(0, 7);
          const header = m !== month ? ((month = m), fmtDate(s.date, { month: 'long', year: 'numeric' })) : null;
          return (
            <li key={s.id}>
              {header && <h2 className="month">{header}</h2>}
              <button className="row" onClick={() => nav.push({ kind: 'session', id: s.id })}>
                <span className="row-main">
                  <span>{s.name || 'Workout'}</span>
                  <span className="muted small">
                    {fmtDate(s.date)} · {plural(exBy.get(s.id)?.size ?? 0, 'exercise')} · {plural(setsBy.get(s.id) ?? 0, 'set')}
                    {s.endedAt && s.endedAt - s.startedAt > 60_000 ? ` · ${fmtDuration(s.endedAt - s.startedAt)}` : ''}
                  </span>
                </span>
                <Icon name="chevron" size={18} />
              </button>
            </li>
          );
        })}
      </ul>
      {finished.length > limit && <button className="btn" onClick={() => setLimit(limit + 60)}>Show older</button>}
    </Page>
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
