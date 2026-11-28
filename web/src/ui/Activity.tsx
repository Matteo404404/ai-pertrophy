import { useState } from 'react';
import { cardioLabel, CATEGORY_LABEL, fieldsOf, fmtPace, hcLabel, isCardioType, paceSecPerKm, ROUND_VALUES, type Activity } from '../core/cardio';
import { roundMean } from '../core/rounds';
import type { HealthRecord } from '../core/types';
import { originLabel } from '../health/core';
import { deleteCardio, saveCardio, useData } from '../store';
import { CardioForm } from './Cardio';
import { TimeChart } from './charts';
import { fmt1, fmtDate, fmtDuration, fmtKg, Icon, plural, Sheet, useNav } from './kit';

export const timeOfDay = (ms?: number | null) => (ms ? new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '');

/** What Health Connect holds for a session, as short phrases; missing values are left out. */
export function detailParts(r: HealthRecord): string[] {
  const d = r.detail;
  if (!d) return [];
  const p: string[] = [];
  if (d.distanceM) p.push(`${fmt1(d.distanceM / 1000)} km`);
  if (d.avgSpeed) p.push(`${fmt1(d.avgSpeed * 3.6)} km/h`);
  if (d.avgWatts) p.push(`${Math.round(d.avgWatts)} W`);
  if (d.avgCadence) p.push(`${Math.round(d.avgCadence)} rpm`);
  if (d.steps) p.push(`${d.steps.toLocaleString()} steps`);
  if (d.elevationM) p.push(`${Math.round(d.elevationM)} m up`);
  if (d.hr?.length) p.push(`avg HR ${Math.round(d.hr.reduce((a, x) => a + x[1], 0) / d.hr.length)}`);
  if (d.kcal) p.push(`${Math.round(d.kcal)} kcal (device estimate)`);
  return p;
}

/** One row of training: a logged workout, logged cardio (with what the device added) or a Health Connect session on its own. */
export function ActivityRow({ act, sets, exercises, showDate = true }: { act: Activity; sets?: number; exercises?: number; showDate?: boolean }) {
  const nav = useNav();
  const [open, setOpen] = useState(false);
  const date = showDate ? fmtDate(act.date) + ' · ' : '';
  if (act.kind === 'session') {
    const s = act.session;
    const w = act.watch[0];
    return (
      <button className="row" onClick={() => nav.push({ kind: 'session', id: s.id })}>
        <span className="row-main">
          <span>{s.name || 'Workout'}</span>
          <span className="muted small">{date}{timeOfDay(s.startedAt)}{exercises != null ? ` · ${plural(exercises, 'exercise')}` : ''}{sets != null ? ` · ${plural(sets, 'set')}` : ''}
            {s.endedAt && s.endedAt - s.startedAt > 60_000 ? ` · ${fmtDuration(s.endedAt - s.startedAt)}` : ''}</span>
          {w && <span className="muted tiny">Also recorded by {originLabel(w.origin)} as {hcLabel(w).toLowerCase()}{detailParts(w).length ? `: ${detailParts(w).join(', ')}` : ''}</span>}
        </span>
        <Icon name="chevron" size={18} />
      </button>
    );
  }
  if (act.kind === 'cardio') {
    const c = act.cardio;
    const w = act.watch[0];
    return (
      <>
        <button className="row" onClick={() => setOpen(true)}>
          <span className="row-main"><span>{cardioLabel(c)}</span>
            <span className="muted small">{date}{c.start ? timeOfDay(c.start) + ' · ' : ''}{fmt1(c.minutes)} min{c.distanceKm ? ` · ${fmtKg(c.distanceKm)} km` : ''} · logged here{w ? ` and by ${originLabel(w.origin)}` : ''}</span></span>
          <Icon name="chevron" size={18} />
        </button>
        <Sheet open={open} onClose={() => setOpen(false)} title={cardioLabel(c)}><CardioSessionView act={act} onDone={() => setOpen(false)} /></Sheet>
      </>
    );
  }
  const r = act.record;
  const label = act.category === 'cardio' ? hcLabel(r) : `${hcLabel(r)}, ${CATEGORY_LABEL[act.category]}`;
  return (
    <>
      <button className="row" onClick={() => setOpen(true)}>
        <span className="row-main"><span>{label}</span>
          <span className="muted small">{date}{timeOfDay(r.start)} · {fmtDuration((r.end ?? 0) - (r.start ?? 0))} · {originLabel(r.origin)}{act.category === 'strength' ? ', not logged here' : ''}</span>
          {detailParts(r).length > 0 && <span className="muted tiny">{detailParts(r).join(' · ')}</span>}
        </span>
        <Icon name="chevron" size={18} />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={label}><WatchView act={act} /></Sheet>
    </>
  );
}

function HrChart({ hr }: { hr: [number, number][] }) {
  if (hr.length < 2) return null;
  const t0 = hr[0][0];
  return <TimeChart label="Heart rate" series={[{ kind: 'line', points: hr.map(([t, b]) => ({ x: (t - t0) / 60_000, y: b })), label: 'bpm' }]}
    xLabel={(x) => `${Math.round(x)} min`} yFmt={(y) => String(Math.round(y))} minSpan={5} height={150} />;
}

function WatchView({ act }: { act: Extract<Activity, { kind: 'watch' }> }) {
  const r = act.record;
  return (
    <div className="stack">
      <p className="small">{fmtDate(r.date, { weekday: 'long', day: 'numeric', month: 'long' })}, {timeOfDay(r.start)} to {timeOfDay(r.end)} · {fmtDuration((r.end ?? 0) - (r.start ?? 0))}</p>
      <p className="muted small">From {originLabel(r.origin)} through Health Connect.{r.title ? ` Title: ${r.title}.` : ''}</p>
      {act.category === 'cardio' ? <p className="muted tiny">Counted in cardio minutes.</p>
        : <p className="muted tiny">A {CATEGORY_LABEL[act.category]}: not counted as cardio{act.category === 'strength' ? ' and not in training volume, since no sets were logged' : ''}.</p>}
      {detailParts(r).length > 0 ? <ul className="list">{detailParts(r).map((p) => <li key={p} className="row"><span className="row-main">{p}</span></li>)}</ul>
        : <p className="muted tiny">Health Connect has no distance, power, heart rate or calories for this session.</p>}
      {r.detail?.hr && <HrChart hr={r.detail.hr} />}
      {act.copies.length > 0 && <p className="muted tiny">Also recorded by {act.copies.map((c) => originLabel(c.origin)).join(', ')}; counted once.</p>}
    </div>
  );
}

/** A logged cardio session with the device values merged in, each with its source; a wrong merge can be undone. */
function CardioSessionView({ act, onDone }: { act: Extract<Activity, { kind: 'cardio' }>; onDone: () => void }) {
  const c = act.cardio;
  const [editing, setEditing] = useState(false);
  const defs = isCardioType(c.type) ? fieldsOf(c.type) : [];
  const fieldText = (k: string, v: number) => { const f = defs.find((d) => d.key === k); return f?.options ? f.options[v - 1] ?? String(v) : `${fmt1(v)}${f?.unit ? ' ' + f.unit : ''}`; };
  const pace = paceSecPerKm(c.distanceKm, c.minutes);
  if (editing) return <CardioForm initial={c} onDone={() => { setEditing(false); onDone(); }} />;
  const w = act.watch[0];
  const fields = Object.entries(c.fields ?? {});
  const avgHr = c.avgHr ?? (w?.detail?.hr?.length ? Math.round(w.detail.hr.reduce((a, x) => a + x[1], 0) / w.detail.hr.length) : null);
  const kcal = c.kcal ?? w?.detail?.kcal ?? null;
  const src = (logged: unknown) => (logged != null ? 'logged' : w ? originLabel(w.origin) : '');
  useData();
  return (
    <div className="stack">
      <p className="small">{fmtDate(c.date, { weekday: 'long', day: 'numeric', month: 'long' })}{c.start ? `, ${timeOfDay(c.start)}` : ''} · {fmt1(c.minutes)} min</p>
      <ul className="list">
        {c.distanceKm != null || w?.detail?.distanceM ? <li className="row"><span className="row-main">Distance</span><span className="num-inline">{fmt1(c.distanceKm ?? w!.detail!.distanceM! / 1000)} km</span><span className="muted tiny">{src(c.distanceKm)}</span></li> : null}
        {avgHr != null && <li className="row"><span className="row-main">Average heart rate</span><span className="num-inline">{avgHr}</span><span className="muted tiny">{src(c.avgHr)}</span></li>}
        {c.maxHr != null && <li className="row"><span className="row-main">Max heart rate</span><span className="num-inline">{c.maxHr}</span><span className="muted tiny">logged</span></li>}
        {kcal != null && <li className="row"><span className="row-main">Calories, device estimate</span><span className="num-inline">{Math.round(kcal)}</span><span className="muted tiny">{src(c.kcal)}</span></li>}
        {c.rpe != null && <li className="row"><span className="row-main">Perceived effort</span><span className="num-inline">{c.rpe}/10</span><span className="muted tiny">logged</span></li>}
        {pace != null && <li className="row"><span className="row-main">Average pace</span><span className="num-inline">{fmtPace(pace)} /km</span><span className="muted tiny">from distance and time</span></li>}
        {fields.map(([k, v]) => <li key={k} className="row"><span className="row-main">{k.startsWith('c:') ? k.slice(2) : defs.find((d) => d.key === k)?.label ?? k}</span><span className="num-inline">{fieldText(k, v)}</span><span className="muted tiny">logged</span></li>)}
      </ul>
      {c.rounds?.length ? <div className="stack"><p className="small">{plural(c.rounds.length, 'round')}: {c.rounds.map((r) => `${r.workSec}s${r.restSec ? '/' + r.restSec + 's' : ''}`).join(', ')}</p>
        {ROUND_VALUES.map(([k, u]) => c.rounds!.some((r) => r.values?.[k] != null) && <p key={k} className="muted small">{k === 'watts' ? 'Power' : k === 'speedKmh' ? 'Speed' : k === 'level' ? 'Level' : 'Distance'} per round: {c.rounds!.map((r) => r.values?.[k] ?? '–').join(', ')} {u === 'level' ? '' : u} (mean {fmt1(roundMean(c.rounds!, k)!)})</p>)}</div> : null}
      {w?.detail?.hr && <HrChart hr={w.detail.hr} />}
      {c.note && <p className="small">{c.note}</p>}
      <div className="button-row">
        <button className="btn small" onClick={() => setEditing(true)}>Edit</button>
        {w && <button className="btn small" onClick={() => { saveCardio({ ...c, hcId: null, unlinked: [...(c.unlinked ?? []), ...act.watch.map((x) => x.id)] }); onDone(); }}>Not the same session</button>}
        <button className="btn small danger" onClick={() => { if (confirm('Delete this cardio entry?')) { deleteCardio(c.id); onDone(); } }}>Delete</button>
      </div>
    </div>
  );
}
