import { useMemo, useState } from 'react';
import { e1rm } from '../core/metrics';
import type { Exercise } from '../core/types';
import { exerciseMap, sessionMap, useData } from '../store';
import { ExercisePicker } from './ExercisePicker';
import { Insights } from './Insights';
import { CardioAnalytics } from './CardioAnalytics';
import { TrainingAnalytics } from './TrainingAnalytics';
import { RecordTimeline } from './Records';
import { MuscleAnalytics } from './Muscles';
import { Empty, fmtDate, fmtKg, Icon, Page, Segmented, useNav } from './kit';

export function ProgressTab() {
  const [view, setView] = useState<'training' | 'cardio' | 'records' | 'muscles' | 'insights'>('training');
  return (
    <Page title="Progress">
      <Segmented label="Progress view" value={view} onChange={setView} options={[['training', 'Training'], ['cardio', 'Cardio'], ['records', 'Records'], ['muscles', 'Muscles'], ['insights', 'Insights']]} />
      {view === 'training' ? <TrainingAnalytics /> : view === 'cardio' ? <CardioAnalytics /> : view === 'records' ? <Records /> : view === 'muscles' ? <MuscleAnalytics /> : <Insights />}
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
      <details className="card"><summary>Records timeline</summary><RecordTimeline limit={60} /></details>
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

export function LibraryPage() {
  const nav = useNav();
  return (
    <Page title="Exercises" back>
      <ExercisePicker onPick={(e: Exercise) => nav.push({ kind: 'exercise', id: e.id })} />
    </Page>
  );
}
