import { useMemo, useState } from 'react';
import { plateau, PLATEAU, RESPONSE, volumeResponse } from '../core/analysis';
import { MUSCLE_LABEL, MUSCLES, type Muscle } from '../core/types';
import { e1rmSeries } from '../core/metrics';
import { today, addDays } from '../core/dates';
import { compare, EXPERIMENT_MIN, OUTCOMES, outcomeValues } from '../core/experiment';
import { PAIRS_MIN, recoveryPairs } from '../core/pairs';
import { deleteExperiment, exerciseMap, saveExperiment, sessionMap, uid, useData } from '../store';
import { fmt1, fmtDate, useNav } from './kit';

const STATUS: Record<string, string> = { rising: 'Rising', falling: 'Falling', flat: 'Flat', unclear: 'Unclear' };

export function Insights() {
  return (
    <>
      <p className="muted small">These describe your own data. They show patterns, not causes, and stay empty until there is enough data.</p>
      <Plateaus />
      <VolumeResponseCard />
      <Experiments />
      <RecoveryPairs />
    </>
  );
}

function Plateaus() {
  const data = useData();
  const nav = useNav();
  const rows = useMemo(() => {
    const sessions = sessionMap(data);
    const exercises = exerciseMap(data);
    const by = new Map<string, typeof data.sets>();
    for (const s of data.sets) if (s.done) by.set(s.exerciseId, [...(by.get(s.exerciseId) ?? []), s]);
    return [...by].map(([id, sets]) => ({ id, ex: exercises.get(id), t: plateau(e1rmSeries(sets, sessions)) }))
      .filter((r) => r.t.status !== 'not_enough')
      .sort((a, b) => (b.t.status === 'not_enough' ? '' : b.t.to).localeCompare(a.t.status === 'not_enough' ? '' : a.t.to));
  }, [data]);
  return (
    <section className="card">
      <h2>Progress per exercise</h2>
      <p className="muted tiny">Slope of the best estimated 1RM over the last {PLATEAU.window} sessions, with a 95% interval. Flat means the
        interval includes zero over all {PLATEAU.window} sessions. Needs {PLATEAU.minSessions} sessions over at least 3 weeks.</p>
      {rows.length === 0 ? <p className="muted small">No exercise has enough sessions yet.</p> : (
        <ul className="list">
          {rows.slice(0, 30).map(({ id, ex, t }) => t.status !== 'not_enough' && (
            <li key={id}>
              <button className="row" onClick={() => nav.push({ kind: 'exercise', id })}>
                <span className="row-main"><span>{ex?.name ?? 'Unknown exercise'}</span>
                  <span className="muted tiny">{t.n} sessions, {fmtDate(t.from, { day: 'numeric', month: 'short' })} to {fmtDate(t.to, { day: 'numeric', month: 'short' })}:
                    {' '}{fmt1(t.perWeek)} kg/week (95% interval {fmt1(t.low)} to {fmt1(t.high)})</span></span>
                <span className={`tag tag-${t.status}`}>{STATUS[t.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function VolumeResponseCard() {
  const data = useData();
  const [muscle, setMuscle] = useState<Muscle>('chest');
  const r = useMemo(() => volumeResponse(data.sets, sessionMap(data), exerciseMap(data), muscle), [data, muscle]);
  return (
    <section className="card">
      <h2>Weekly sets and what followed</h2>
      <label className="field compact"><span>Muscle</span>
        <select value={muscle} onChange={(e) => setMuscle(e.target.value as Muscle)}>{MUSCLES.map((m) => <option key={m} value={m}>{MUSCLE_LABEL[m]}</option>)}</select></label>
      {!r.ok ? <p className="muted small">{r.lifts.length ? `${r.weeks} of ${RESPONSE.minWeeks} weeks needed so far.` : 'No lift with this muscle as primary has e1RM data yet.'}</p> : (
        <ul className="list">
          {r.bins.map((b, i) => (
            <li key={i} className="row"><span className="row-main"><span>{fmt1(b.minSets)}{b.maxSets !== b.minSets ? `–${fmt1(b.maxSets)}` : ''} sets a week</span>
              <span className="muted tiny">{b.weeks} weeks</span></span>
              <span className="num-inline">{b.meanChange >= 0 ? '+' : ''}{fmt1(b.meanChange)}%</span></li>
          ))}
        </ul>
      )}
      <p className="muted tiny">Hard sets per week for this muscle, next to the mean change in weekly best e1RM of its main lifts{r.lifts.length ? ` (${r.lifts.join(', ')})` : ''}
        {' '}from that week to the next. {r.ok ? `Based on ${r.weeks} weeks.` : ''} A description of your history, not a cause: sleep, food and other
        training changed too. Needs {RESPONSE.minWeeks} weeks with a lift trained in two weeks in a row.</p>
    </section>
  );
}

function Experiments() {
  const data = useData();
  const exercises = exerciseMap(data);
  const trained = [...new Set(data.sets.filter((s) => s.done).map((s) => s.exerciseId))].map((id) => exercises.get(id)).filter(Boolean)
    .sort((a, b) => a!.name.localeCompare(b!.name));
  const options: [string, string, string][] = [...OUTCOMES, ...trained.map((e) => [`e1rm:${e!.id}`, `e1RM: ${e!.name}`, 'kg'] as [string, string, string])];
  const [name, setName] = useState('');
  const [start, setStart] = useState(addDays(today(), -13));
  const [end, setEnd] = useState(today());
  const [outcome, setOutcome] = useState('sleep');
  return (
    <section className="card stack">
      <h2>Self-experiments</h2>
      <p className="muted tiny">Name a change and its dates; the app compares one outcome with the same number of days just before.
        Mean difference with a 95% interval and the number of values. Needs {EXPERIMENT_MIN} values in each period. A before and after
        comparison, not a controlled trial.</p>
      <ul className="list">
        {[...data.experiments].sort((a, b) => b.start.localeCompare(a.start)).map((x) => {
          const c = compare(outcomeValues(x.outcome, data), x.start, x.end);
          const o = options.find((op) => op[0] === x.outcome);
          return (
            <li key={x.id} className="stack exp">
              <div className="section-head tight"><strong>{x.name}</strong>
                <button className="link danger" onClick={() => confirm('Delete this experiment?') && deleteExperiment(x.id)}>Delete</button></div>
              <span className="muted tiny">{o?.[1] ?? x.outcome}, {fmtDate(x.start, { day: 'numeric', month: 'short' })} to {fmtDate(x.end, { day: 'numeric', month: 'short' })}</span>
              {c.ok ? <span className="small">Before {fmt1(c.before)}, during {fmt1(c.during)} {o?.[2]}: difference {c.diff >= 0 ? '+' : ''}{fmt1(c.diff)}
                {' '}(95% interval {fmt1(c.low)} to {fmt1(c.high)}; {c.nBefore} values before, {c.nDuring} during)</span>
                : <span className="muted small">Not enough values yet: {c.nBefore} before, {c.nDuring} during.</span>}
            </li>
          );
        })}
      </ul>
      <label className="field compact"><span>Change</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="In bed by 23:00" /></label>
      <div className="template-fields two">
        <label className="field compact"><span>Start</span><input type="date" value={start} onChange={(e) => setStart(e.target.value || start)} /></label>
        <label className="field compact"><span>End</span><input type="date" value={end} onChange={(e) => setEnd(e.target.value || end)} /></label>
      </div>
      <label className="field compact"><span>Outcome</span>
        <select value={outcome} onChange={(e) => setOutcome(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <button className="btn" disabled={!name.trim() || end < start} onClick={() => { saveExperiment({ id: uid(), name: name.trim(), start, end, outcome }); setName(''); }}>Add experiment</button>
    </section>
  );
}

function RecoveryPairs() {
  const data = useData();
  const exercises = exerciseMap(data);
  const counts = new Map<string, number>();
  for (const s of data.sets) if (s.done) counts.set(s.exerciseId, (counts.get(s.exerciseId) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([id]) => id);
  const [id, setId] = useState(top[0] ?? '');
  const r = useMemo(() => (id ? recoveryPairs(data, id) : null), [data, id]);
  if (!top.length) return null;
  const v = (n: number | null, d = 1) => (n == null ? '–' : n.toFixed(d));
  return (
    <section className="card stack">
      <h2>Recovery next to performance</h2>
      <label className="field compact"><span>Exercise</span>
        <select value={id} onChange={(e) => setId(e.target.value)}>{top.map((x) => <option key={x} value={x}>{exercises.get(x)?.name ?? x}</option>)}</select></label>
      {!r?.ok ? <p className="muted small">{r?.withData ?? 0} of {PAIRS_MIN} sessions with sleep, resting heart rate or HRV data so far.</p> : (
        <div className="pairs">
          <div className="pairs-row muted tiny"><span>Date</span><span>e1RM</span><span>Sleep h</span><span>RHR</span><span>HRV</span></div>
          {r.rows.slice(0, 20).map((row) => (
            <div key={row.date} className="pairs-row small"><span>{fmtDate(row.date, { day: 'numeric', month: 'short' })}</span>
              <span className="num-inline">{fmt1(row.e1rm)}</span><span>{v(row.sleepH)}</span><span>{v(row.restingHr, 0)}</span><span>{v(row.hrv, 0)}</span></div>
          ))}
        </div>
      )}
      <p className="muted tiny">Each session's best e1RM next to the sleep of the night before and that morning's resting heart rate and HRV.
        Side by side only: no correlation is computed and none should be read as a cause.</p>
    </section>
  );
}
