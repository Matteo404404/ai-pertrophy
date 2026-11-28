import { useMemo, useState } from 'react';
import { addDays, daysBetween, today, weekStart } from '../core/dates';
import { e1rm, e1rmSeries, MAX_E1RM_REPS, repRecords, weeklySets } from '../core/metrics';
import { MUSCLE_LABEL, MUSCLES, type Exercise } from '../core/types';
import { exerciseMap, sessionMap, useData } from '../store';
import { ExerciseForm, ExercisePicker } from './ExercisePicker';
import { Insights } from './Insights';
import { Empty, fmtDate, fmtKg, Icon, LineChart, Num, Page, Segmented, Sheet, useNav } from './kit';

export function ProgressTab() {
  const [view, setView] = useState<'records' | 'volume' | 'insights'>('records');
  return (
    <Page title="Progress">
      <Segmented label="Progress view" value={view} onChange={setView} options={[['records', 'Records'], ['volume', 'Volume'], ['insights', 'Insights']]} />
      {view === 'records' ? <Records /> : view === 'volume' ? <Volume /> : <Insights />}
    </Page>
  );
}

function Records() {
  const data = useData();
  const nav = useNav();
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const sessions = sessionMap(data);
    const exercises = exerciseMap(data);
    const by = new Map<string, { best: number; last: string }>();
    for (const s of data.sets) {
      if (!s.done) continue;
      const date = sessions.get(s.sessionId)?.date ?? '';
      const cur = by.get(s.exerciseId) ?? { best: 0, last: '' };
      cur.best = Math.max(cur.best, e1rm(s.weight, s.reps, s.rir) ?? 0);
      if (date > cur.last) cur.last = date;
      by.set(s.exerciseId, cur);
    }
    return [...by].map(([id, v]) => ({ ex: exercises.get(id), id, ...v }))
      .filter((r) => (r.ex?.name ?? '').toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => b.last.localeCompare(a.last));
  }, [data, q]);
  if (!data.sets.some((s) => s.done)) return <Empty title="No records yet">Log a workout and your best sets appear here.</Empty>;
  return (
    <>
      <label className="search">
        <Icon name="search" size={18} />
        <input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search exercises" />
      </label>
      <ul className="list">
        {rows.slice(0, 100).map((r) => (
          <li key={r.id}>
            <button className="row" onClick={() => nav.push({ kind: 'exercise', id: r.id })}>
              <span className="row-main">
                <span>{r.ex?.name ?? 'Unknown exercise'}</span>
                <span className="muted small">Last trained {fmtDate(r.last)}</span>
              </span>
              {r.best > 0 && <span className="row-value"><span className="num-inline">{fmtKg(r.best)}</span><span className="muted tiny"> {r.ex?.bodyweight ? 'e1RM incl. body' : 'e1RM'}</span></span>}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

export function ExerciseDetail({ id }: { id: string }) {
  const data = useData();
  const nav = useNav();
  const [editing, setEditing] = useState(false);
  const ex = exerciseMap(data).get(id);
  const sessions = sessionMap(data);
  const sets = data.sets.filter((s) => s.exerciseId === id && s.done);
  const series = e1rmSeries(sets, sessions);
  const recs = repRecords(sets, sessions, MAX_E1RM_REPS);
  const best = series.reduce((m, p) => Math.max(m, p.value), 0);
  const recent = [...new Set(sets.map((s) => s.sessionId))]
    .map((sid) => sessions.get(sid)!).filter(Boolean)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const origin = series[0]?.date ?? today();
  return (
    <Page title={ex?.name ?? 'Exercise'} back action={<button className="link" onClick={() => setEditing(true)}>Edit</button>}>
      <p className="muted small">
        {ex?.primary.length ? ex.primary.map((m) => MUSCLE_LABEL[m]).join(', ') : 'No muscles set'}
        {ex?.secondary.length ? ` · also ${ex.secondary.map((m) => MUSCLE_LABEL[m]).join(', ')}` : ''}
      </p>
      {sets.length === 0 ? <Empty title="Not trained yet" /> : (
        <>
          <section className="card">
            <span className="muted small">{ex?.bodyweight ? 'Best estimated 1RM, bodyweight included' : 'Best estimated 1RM'}</span>
            {best > 0 ? <Num value={fmtKg(best)} unit="kg" /> : <p className="muted">Needs a set of {MAX_E1RM_REPS} reps to failure or fewer.</p>}
            <LineChart line={series.map((p) => ({ x: daysBetween(origin, p.date), y: p.value }))}
              xLabel={(x) => fmtDate(addDays(origin, x), { month: 'short', year: '2-digit' })} />
            <p className="muted tiny">Best set per day, Epley formula on reps plus RIR. An estimate, not a tested max.
              {ex?.bodyweight ? ' The load is bodyweight plus added weight, as logged, so it also moves with your bodyweight.' : ''}</p>
          </section>
          {recs.length > 0 && (
            <section className="card">
              <h2>Rep records</h2>
              <p className="muted tiny">Heaviest weight lifted for at least this many reps.</p>
              <div className="rep-grid">
                {recs.map((r) => (
                  <div key={r.reps} className="rep-cell">
                    <span className="muted tiny">{r.reps} {r.reps === 1 ? 'rep' : 'reps'}</span>
                    <span className="num-inline">{fmtKg(r.weight)}</span>
                    <span className="muted tiny">{fmtDate(r.date, { day: 'numeric', month: 'short', year: '2-digit' })}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
          <section className="card">
            <h2>Recent sessions</h2>
            <ul className="list">
              {recent.map((s) => (
                <li key={s.id}>
                  <button className="row" onClick={() => nav.push({ kind: 'session', id: s.id })}>
                    <span className="row-main">
                      <span className="muted small">{fmtDate(s.date)}</span>
                      <span>{sets.filter((x) => x.sessionId === s.id).sort((a, b) => a.order - b.order).map((x) => `${fmtKg(x.weight)}×${x.reps}`).join('  ')}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      <Sheet open={editing} onClose={() => setEditing(false)} title="Edit exercise">
        <ExerciseForm initial={ex ?? { id, primary: [], secondary: [] }} onSaved={() => setEditing(false)} />
      </Sheet>
    </Page>
  );
}

export function LibraryPage() {
  const nav = useNav();
  return (
    <Page title="Exercises" back>
      <ExercisePicker onPick={(e: Exercise) => nav.push({ kind: 'exercise', id: e.id })} />
    </Page>
  );
}

function Volume() {
  const data = useData();
  const [week, setWeek] = useState(weekStart(today()));
  const counts = useMemo(() => weeklySets(data.sets, sessionMap(data), exerciseMap(data), week), [data, week]);
  const max = Math.max(12, ...Object.values(counts).map((v) => v ?? 0));
  const isThisWeek = week === weekStart(today());
  return (
    <>
      <div className="week-nav">
        <button className="icon-btn" aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))}><Icon name="back" /></button>
        <span>{isThisWeek ? 'This week' : `Week of ${fmtDate(week, { day: 'numeric', month: 'short', year: 'numeric' })}`}</span>
        <button className="icon-btn flip" aria-label="Next week" disabled={isThisWeek} onClick={() => setWeek(addDays(week, 7))}><Icon name="back" /></button>
      </div>
      <ul className="bars">
        {MUSCLES.map((m) => {
          const v = counts[m] ?? 0;
          return (
            <li key={m} className="bar-row">
              <span className="bar-label">{MUSCLE_LABEL[m]}</span>
              <span className="bar-track">
                <span className="bar-fill" style={{ width: `${(v / max) * 100}%` }} />
                <span className="bar-ref" style={{ left: `${(10 / max) * 100}%` }} aria-hidden="true" />
              </span>
              <span className="num-inline bar-value">{Number.isInteger(v) ? v : v.toFixed(1)}</span>
            </li>
          );
        })}
      </ul>
      <p className="muted tiny">
        Hard sets (4 RIR or closer) per muscle: 1 for a primary muscle, 0.5 for a secondary one.
        The line marks 10 sets: in a meta-analysis, 10 or more weekly sets per muscle went with larger
        gains than fewer (Schoenfeld et al. 2017), with smaller returns per extra set at higher volumes
        (Pelland et al. 2024). Context, not a target.
      </p>
    </>
  );
}
