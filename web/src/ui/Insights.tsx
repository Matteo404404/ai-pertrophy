import { useMemo } from 'react';
import { plateau, PLATEAU } from '../core/analysis';
import { e1rmSeries } from '../core/metrics';
import { exerciseMap, sessionMap, useData } from '../store';
import { fmt1, fmtDate, useNav } from './kit';

const STATUS: Record<string, string> = { rising: 'Rising', falling: 'Falling', flat: 'Flat', unclear: 'Unclear' };

export function Insights() {
  return (
    <>
      <p className="muted small">These describe your own data. They show patterns, not causes, and stay empty until there is enough data.</p>
      <Plateaus />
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
