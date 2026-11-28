import { useMemo, useState } from 'react';
import { plateau, PLATEAU, RESPONSE, volumeResponse } from '../core/analysis';
import { MUSCLE_LABEL, MUSCLES, type Muscle } from '../core/types';
import { e1rmSeries } from '../core/metrics';
import { exerciseMap, sessionMap, useData } from '../store';
import { fmt1, fmtDate, useNav } from './kit';

const STATUS: Record<string, string> = { rising: 'Rising', falling: 'Falling', flat: 'Flat', unclear: 'Unclear' };

export function Insights() {
  return (
    <>
      <p className="muted small">These describe your own data. They show patterns, not causes, and stay empty until there is enough data.</p>
      <Plateaus />
      <VolumeResponseCard />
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
