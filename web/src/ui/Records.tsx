import { useMemo } from 'react';
import { exerciseRecords, RECORD_LABEL, recordTimeline, type RecordEvent, type RecordRef } from '../core/training';
import { exerciseMap, sessionMap, useData } from '../store';
import { Empty, fmtDate, fmtKg, useNav } from './kit';

/** Every record of one exercise, each with its date and a link to the session. */
export function RecordsCard({ exerciseId }: { exerciseId: string }) {
  const data = useData();
  const nav = useNav();
  const r = useMemo(() => exerciseRecords(data.sets.filter((s) => s.exerciseId === exerciseId), sessionMap(data)), [data, exerciseId]);
  const ex = exerciseMap(data).get(exerciseId);
  const row = (label: string, ref: RecordRef | null, fmt: (v: number) => string) => ref && (
    <li key={label}><button className="row" onClick={() => nav.push({ kind: 'session', id: ref.sessionId })}>
      <span className="row-main"><span>{label}</span><span className="muted tiny">{fmtDate(ref.date, { day: 'numeric', month: 'short', year: 'numeric' })}</span></span>
      <span className="num-inline">{fmt(ref.value)}</span></button></li>
  );
  if (!r.e1rm && !r.heaviest && !r.longestHold) return <Empty title="No records yet">Finish a set of this exercise first.</Empty>;
  return (
    <div className="stack">
      <ul className="list">
        {row('Best e1RM (Epley, reps + RIR)', r.e1rm, (v) => `${fmtKg(v)} kg`)}
        {row('Heaviest load', r.heaviest, (v) => `${fmtKg(v)} kg`)}
        {row('Best set volume', r.setVolume, (v) => `${fmtKg(v)} kg`)}
        {row('Best session volume', r.sessionVolume, (v) => `${fmtKg(v)} kg`)}
        {row('Longest hold', r.longestHold, (v) => `${Math.round(v)} s`)}
      </ul>
      {r.repsAtLoad.length > 0 && <>
        <h2 className="month">Best reps at each load</h2>
        <ul className="list">{r.repsAtLoad.slice(0, 12).map((x) => (
          <li key={x.weight}><button className="row tight-row" onClick={() => nav.push({ kind: 'session', id: x.sessionId })}>
            <span className="row-main small">{fmtKg(x.weight)} kg</span><span className="num-inline small">{x.reps} reps</span>
            <span className="muted tiny">{fmtDate(x.date, { day: 'numeric', month: 'short' })}</span></button></li>))}</ul>
      </>}
      {ex?.bodyweight && <p className="muted tiny">Loads include bodyweight.</p>}
    </div>
  );
}

export function recordText(e: RecordEvent, name: string) {
  const unit = e.kind === 'longestHold' ? ' s' : ' kg';
  return `${name}: ${RECORD_LABEL[e.kind].toLowerCase()} ${fmtKg(e.value)}${unit}${e.previous != null ? ` (was ${fmtKg(e.previous)}${unit})` : ''}`;
}

/** Records beaten over time, newest first. */
export function RecordTimeline({ limit = 40, since }: { limit?: number; since?: string }) {
  const data = useData();
  const nav = useNav();
  const events = useMemo(() => recordTimeline(data.sets, sessionMap(data)).filter((e) => !since || e.date >= since).reverse(), [data, since]);
  const ex = exerciseMap(data);
  if (!events.length) return <p className="muted small">No records beaten yet. The first session of an exercise sets its baseline.</p>;
  let month = '';
  return (
    <ul className="list">
      {events.slice(0, limit).map((e) => {
        const m = e.date.slice(0, 7);
        const head = m !== month ? ((month = m), fmtDate(e.date, { month: 'long', year: 'numeric' })) : null;
        return (
          <li key={e.setId + e.kind}>
            {head && <h2 className="month">{head}</h2>}
            <button className="row tight-row" onClick={() => nav.push({ kind: 'session', id: e.sessionId })}>
              <span className="row-main small">{recordText(e, ex.get(e.exerciseId)?.name ?? 'Exercise')}</span>
              <span className="muted tiny">{fmtDate(e.date, { day: 'numeric', month: 'short' })}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
