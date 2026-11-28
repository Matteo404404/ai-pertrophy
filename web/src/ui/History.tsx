import { useState } from 'react';
import { MUSCLE_LABEL, READINESS, REFLECTION, type Muscle, type Session } from '../core/types';
import { density, previousOfTemplate, recordTimeline, sessionRecords, sessionTotals } from '../core/training';
import { addDays } from '../core/dates';
import { mergeWeighins, originLabel } from '../health/core';
import { detailParts } from './Activity';
import { recordText } from './Records';
import { mergeActivities, type Activity } from '../core/cardio';
import { ActivityRow } from './Activity';
import { today } from '../core/dates';
import { deleteSession, exerciseMap, saveCardio, sessionMap, templateFromSession, uid, updateSession, useData } from '../store';
import { Empty, fmtDate, fmtDuration, fmtKg, Page, Segmented, Sheet, useNav } from './kit';

type Filter = 'all' | 'strength' | 'cardio' | 'other';
const inFilter = (a: Activity, f: Filter) => f === 'all' || (f === 'strength' ? a.kind === 'session' || (a.kind === 'watch' && a.category === 'strength')
  : f === 'cardio' ? a.kind === 'cardio' || (a.kind === 'watch' && a.category === 'cardio') : a.kind === 'watch' && a.category !== 'cardio' && a.category !== 'strength');

/** Per session: number of done sets and of distinct exercises. */
export function setCounts(sets: { sessionId: string; exerciseId: string; done: boolean }[]) {
  const setsBy = new Map<string, number>();
  const exBy = new Map<string, Set<string>>();
  for (const s of sets) {
    if (!s.done) continue;
    setsBy.set(s.sessionId, (setsBy.get(s.sessionId) ?? 0) + 1);
    exBy.set(s.sessionId, (exBy.get(s.sessionId) ?? new Set()).add(s.exerciseId));
  }
  return { setsBy, exBy };
}

export function HistoryTab() {
  const data = useData();
  const [limit, setLimit] = useState(60);
  const [logging, setLogging] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const all = mergeActivities(data.sessions, data.cardio, data.health, data.settings.healthSources?.exercise);
  const items = all.filter((a) => inFilter(a, filter));
  const { setsBy, exBy } = setCounts(data.sets);
  let month = '';
  return (
    <Page title="History" back action={<button className="btn small" onClick={() => setLogging(true)}>Log cardio</button>}>
      <Segmented label="Show" value={filter} onChange={(f) => { setFilter(f); setLimit(60); }} options={[['all', 'All'], ['strength', 'Strength'], ['cardio', 'Cardio'], ['other', 'Other']]} />
      {items.length === 0 && <Empty title="Nothing here yet">Finished workouts, cardio and Health Connect sessions show up here.</Empty>}
      <ul className="list">
        {items.slice(0, limit).map((it) => {
          const m = it.date.slice(0, 7);
          const header = m !== month ? ((month = m), fmtDate(it.date, { month: 'long', year: 'numeric' })) : null;
          return (
            <li key={it.kind + (it.kind === 'session' ? it.session.id : it.kind === 'cardio' ? it.cardio.id : it.record.id)}>
              {header && <h2 className="month">{header}</h2>}
              <ActivityRow act={it} sets={it.kind === 'session' ? setsBy.get(it.session.id) ?? 0 : undefined} exercises={it.kind === 'session' ? exBy.get(it.session.id)?.size ?? 0 : undefined} />
            </li>
          );
        })}
      </ul>
      {items.length > limit && <button className="btn" onClick={() => setLimit(limit + 60)}>Show older</button>}
      <p className="muted tiny">Each session is listed once. A Health Connect session that overlaps a logged workout by at least half of the shorter one belongs to that workout; one that overlaps logged cardio of the same kind merges with it; copies from several apps count once. Strength, yoga and stretching sessions from a watch are never counted as cardio.</p>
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

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return <span className="muted tiny">fewer than 2 weigh-ins</span>;
  const lo = Math.min(...points), hi = Math.max(...points), W = 120, H = 28;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${((i / (points.length - 1)) * W).toFixed(1)},${(H - 3 - ((p - lo) / Math.max(0.1, hi - lo)) * (H - 6)).toFixed(1)}`).join('');
  return <svg className="spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Bodyweight from ${fmtKg(points[0])} to ${fmtKg(points.at(-1)!)} kg`}><path d={d} /></svg>;
}

const change = (now: number, before?: number) => (before == null || before === 0 ? '' : ` (${now >= before ? '+' : '−'}${fmtKg(Math.abs(now - before))})`);

export function SessionDetail({ id }: { id: string }) {
  const data = useData();
  const nav = useNav();
  const s = data.sessions.find((x) => x.id === id);
  if (!s) return <Page title="Workout" back><Empty title="This workout no longer exists." /></Page>;
  const exercises = exerciseMap(data);
  const sets = data.sets.filter((x) => x.sessionId === id && x.done).sort((a, b) => a.order - b.order);
  const ids = [...new Set(sets.map((x) => x.exerciseId))];
  const withBody = sets.some((x) => exercises.get(x.exerciseId)?.bodyweight);
  const tot = sessionTotals(s, data.sets);
  const prev = previousOfTemplate(s, data.sessions);
  const pt = prev ? sessionTotals(prev, data.sets) : null;
  const dens = density(s, data.sets);
  const body = mergeWeighins(data.weighins).filter((w) => w.date > addDays(s.date, -7) && w.date <= s.date).sort((a, b) => a.date.localeCompare(b.date)).map((w) => w.kg);
  const recs = sessionRecords(recordTimeline(data.sets, sessionMap(data)), id);
  const watch = mergeActivities([s], [], data.health).find((a) => a.kind === 'session');
  const w = watch && watch.kind === 'session' ? watch.watch[0] : null;
  const gym = data.gyms.find((g) => g.id === s.gymId);
  const scores = (list: readonly (readonly [string, string])[], src?: Record<string, unknown> | null) =>
    list.map(([k, l]) => (typeof src?.[k] === 'number' ? `${l} ${src[k]}` : null)).filter(Boolean).join(' · ');
  const ready = scores(READINESS, s.checkIn?.before as Record<string, unknown>);
  const refl = scores(REFLECTION, s.checkIn?.after as Record<string, unknown>);
  return (
    <Page title={s.name || 'Workout'} back>
      <p className="muted">{fmtDate(s.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}{s.endedAt && s.endedAt - s.startedAt > 60_000 ? ` · ${fmtDuration(s.endedAt - s.startedAt)}` : ''}</p>
      <section className="card">
        <div className="stat-grid">
          <div><span className="num-inline">{tot.exercises}</span><span className="tiny muted">exercises</span></div>
          <div><span className="num-inline">{tot.sets}{pt ? change(tot.sets, pt.sets).replace(/\.0/, '') : ''}</span><span className="tiny muted">sets</span></div>
          <div><span className="num-inline">{tot.reps}{pt ? change(tot.reps, pt.reps) : ''}</span><span className="tiny muted">reps</span></div>
          <div><span className="num-inline">{fmtKg(tot.volume)} kg{pt ? change(tot.volume, pt.volume) : ''}</span><span className="tiny muted">volume{withBody ? ', bodyweight included' : ''}</span></div>
          <div><span className="num-inline">{dens.minutesPerSet != null ? fmtKg(dens.minutesPerSet) : '–'} min</span><span className="tiny muted">per set</span></div>
          <div><span className="num-inline">{dens.medianRestSec != null ? `${Math.round(dens.medianRestSec / 6) / 10} min` : '–'}</span><span className="tiny muted">median rest{dens.restSec.length ? ` (${dens.restSec.length} gaps)` : ''}</span></div>
        </div>
        {prev && <p className="muted tiny">Changes in brackets: against {fmtDate(prev.date, { day: 'numeric', month: 'short' })}, the previous session of this template.</p>}
        <div className="row tight-row"><span className="row-main small">Bodyweight, last 7 days</span><Sparkline points={body} /></div>
        <label className="field compact"><span>Gym</span>
          <select value={s.gymId ?? ''} onChange={(e) => updateSession(id, { gymId: e.target.value || null })}>
            <option value="">Not set</option>{data.gyms.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select></label>
        {!gym && !data.gyms.length && <p className="muted tiny">Add gyms on the Body tab to record where you trained.</p>}
      </section>
      {recs.length > 0 && <section className="card"><h2>New records</h2><ul className="list">{recs.map((e) => <li key={e.setId + e.kind} className="row tight-row"><span className="row-main small">{recordText(e, exercises.get(e.exerciseId)?.name ?? 'Exercise')}</span></li>)}</ul></section>}
      {(ready || refl) && <section className="card">{ready && <p className="small">Readiness: {ready}</p>}{refl && <p className="small">Reflection: {refl}</p>}</section>}
      {s.checkIn && <CheckInSummary c={s.checkIn} />}
      {w && <p className="muted small">Also recorded by {originLabel(w.origin)}: {detailParts(w).join(', ') || 'no detail'}.</p>}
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
                <li key={x.id}>{x.holdSec ? <><span className="num-inline">{x.holdSec}</span> s{x.weight ? <> + {fmtKg(x.weight)} kg</> : null}</>
                  : <><span className="num-inline">{fmtKg(x.weight)}</span> kg × <span className="num-inline">{x.reps}</span></>}
                  {x.rir != null && <span className="muted"> · {x.rir} RIR</span>}
                  {x.failure && <span className="muted"> · to failure</span>}
                  {x.method && <span className="muted"> · {x.method.replace(/_/g, ' ')}</span>}
                  {x.side2 && <span className="muted"> · other side {fmtKg(x.side2.weight)} × {x.side2.reps}</span>}
                  {x.note && <span className="muted"> · {x.note}</span>}</li>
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
