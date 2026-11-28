import { useMemo, useState } from 'react';
import { CARDIO_TYPES, fmtPace, PACE_TYPES } from '../core/cardio';
import {
  cardioSessions, maxHrFor, timeInZones, trendPer30, typeRecords, typeSeries, weeklyCardioGoal, weeklyMinutes, weeklyPairs, weeklyZones, type TypePoint,
} from '../core/cardiostats';
import { addDays, today, weekStart } from '../core/dates';
import { mergeActivities } from '../core/cardio';
import { activePhase } from '../core/phase';
import { daily } from '../health/core';
import { useData } from '../store';
import { TimeChart } from './charts';
import { Empty, fmt1, fmtDate, Segmented } from './kit';
import { toX, xLabel } from './TrainingAnalytics';

type Range = '8' | '26' | '52';
const typeName = (t: string) => (t === 'other' ? 'Other' : CARDIO_TYPES[t as keyof typeof CARDIO_TYPES]?.label ?? t);
const minOf = (sec: number) => Math.round(sec / 60);

/** Progress, Cardio: weekly minutes by type and zone, pace and power trends, records, the weekly goal, and cardio beside resting heart rate and HRV. */
export function CardioAnalytics() {
  const data = useData();
  const t = today();
  const [range, setRange] = useState<Range>('26');
  const [filter, setFilter] = useState('');
  const [trendType, setTrendType] = useState('');
  const phase = activePhase(data.phases, t);
  const acts = useMemo(() => mergeActivities(data.sessions, data.cardio, data.health, data.settings.healthSources?.exercise), [data.sessions, data.cardio, data.health, data.settings.healthSources]);
  const all = useMemo(() => cardioSessions(acts), [acts]);
  const from = addDays(weekStart(t), -7 * (Number(range) - 1));
  const sessions = all.filter((s) => s.date >= from && s.date <= t);
  const weeks = useMemo(() => weeklyMinutes(sessions, from, t), [sessions, from, t]);
  const maxHr = maxHrFor(data.settings);
  const zones = useMemo(() => (maxHr ? weeklyZones(sessions, maxHr.bpm, from, t) : null), [sessions, maxHr?.bpm, from, t]);
  const rhr = useMemo(() => daily(data.health, 'restingHr', data.settings.healthSources?.restingHr), [data.health, data.settings.healthSources]);
  const hrv = useMemo(() => daily(data.health, 'hrv'), [data.health]);
  const pairs = useMemo(() => weeklyPairs(weeks, rhr, hrv), [weeks, rhr, hrv]);
  const types = [...new Set(all.map((s) => s.type))];
  const goal = weeklyCardioGoal(phase);
  const thisWeek = weeks.at(-1)?.total ?? 0;
  const met = goal ? weeks.slice(0, -1).filter((w) => w.total >= goal).length : 0;
  if (!all.length) return <Empty title="No cardio yet">Log cardio in History, or let Health Connect bring sessions in.</Empty>;
  const typeTotals = types.map((ty) => ({ ty, min: sessions.filter((s) => s.type === ty).reduce((a, s) => a + s.minutes, 0), n: sessions.filter((s) => s.type === ty).length })).filter((x) => x.n).sort((a, b) => b.min - a.min);
  const total = typeTotals.reduce((a, x) => a + x.min, 0);
  const shown = filter ? weeks.map((w) => ({ x: toX(w.week), y: w.byType[filter] ?? 0 })) : weeks.map((w) => ({ x: toX(w.week), y: w.total }));
  const tt = trendType || (types.find((x) => PACE_TYPES.includes(x)) ?? types[0]);
  const pace = PACE_TYPES.includes(tt);
  const speedOrPace: TypePoint[] = typeSeries(all, tt, pace ? 'pace' : 'speed');
  const watts: TypePoint[] = typeSeries(all, tt, 'watts');
  const records = typeRecords(all);
  const withHr = sessions.filter((s) => s.hr && s.hr.length > 1).slice(-8).reverse();
  const zoneTotals = zones ? [1, 2, 3, 4, 5].map((z) => zones.weeks.reduce((a, w) => a + w.seconds[z], 0)) : [];
  const zoneSum = zoneTotals.reduce((a, b) => a + b, 0);
  const pts = (p: TypePoint[]) => p.map((x) => ({ x: toX(x.date), y: x.value }));
  const trendText = (p: TypePoint[], unit: string, f: (v: number) => string) => {
    const tr = trendPer30(p);
    return tr ? `Change per 30 days: ${tr.slope >= 0 ? '+' : '−'}${f(Math.abs(tr.slope))} ${unit} (95% interval ${tr.low >= 0 ? '+' : '−'}${f(Math.abs(tr.low))} to ${tr.high >= 0 ? '+' : '−'}${f(Math.abs(tr.high))}).`
      : `A trend needs 5 sessions over at least 14 days; there are ${p.length}.`;
  };
  return (
    <div className="stack">
      <Segmented label="Period" value={range} onChange={setRange} options={[['8', '8 weeks'], ['26', '6 months'], ['52', 'Year']]} />
      <section className="card stack">
        <h2>Weekly minutes</h2>
        <div className="stat-grid three">
          <div><span className="num-inline">{thisWeek}</span><span className="tiny muted">min this week</span></div>
          <div><span className="num-inline">{goal ?? '–'}</span><span className="tiny muted">{goal ? 'goal from the phase' : 'no goal set'}</span></div>
          <div><span className="num-inline">{goal ? `${met} of ${Math.max(0, weeks.length - 1)}` : fmt1(weeks.reduce((a, w) => a + w.total, 0) / Math.max(1, weeks.length))}</span><span className="tiny muted">{goal ? 'earlier weeks met' : 'mean min a week'}</span></div>
        </div>
        <label className="field compact"><span>Type</span>
          <select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">All types</option>{types.map((x) => <option key={x} value={x}>{typeName(x)}</option>)}</select></label>
        <TimeChart label="Weekly cardio minutes" series={[{ kind: 'bar', points: shown, label: 'min' }]} refs={goal && !filter ? [{ y: goal, label: `goal ${goal}` }] : []}
          xLabel={xLabel} yZero minSpan={28} yFmt={(y) => String(Math.round(y))} />
        <h2 className="month">Minutes by type</h2>
        {typeTotals.map((x) => (
          <div key={x.ty} className="dist-row"><span className="small">{typeName(x.ty)}</span>
            <span className="bar-track"><span className="bar-fill" style={{ width: `${(100 * x.min) / Math.max(1, total)}%` }} /></span>
            <span className="small num-inline">{x.min}</span></div>
        ))}
        <p className="muted tiny">Each session counts once: logged cardio with its Health Connect copy merged in, plus Health Connect cardio not logged here. Strength, yoga and stretching never count. The goal is the active phase's cardio minutes per week.</p>
      </section>
      <section className="card stack">
        <h2>Heart-rate zones</h2>
        {!maxHr ? <p className="muted small">Zones need a maximum heart rate: set it in Settings, or add your age to the profile for an estimate.</p> : <>
          <p className="muted tiny">{maxHr.estimated ? `Maximum heart rate ${maxHr.bpm} bpm is an estimate (208 − 0.7 × age); set your own in Settings.` : `Maximum heart rate ${maxHr.bpm} bpm, from Settings.`} Zone 1 starts at 50%, zone 5 at 90%.</p>
          {zoneSum === 0 ? <p className="muted small">No session in this period has heart-rate samples from Health Connect.</p> : <>
            {zoneTotals.map((s, i) => (
              <div key={i} className="dist-row"><span className="small">Zone {i + 1}</span>
                <span className="bar-track"><span className="bar-fill" style={{ width: `${(100 * s) / zoneSum}%` }} /></span>
                <span className="small num-inline">{minOf(s)} min</span></div>
            ))}
            <TimeChart label="Weekly minutes in zones" series={[
              { kind: 'line', points: zones!.weeks.map((w) => ({ x: toX(w.week), y: minOf(w.seconds[1] + w.seconds[2]) })), label: 'zones 1-2' },
              { kind: 'line', tone: 'cool', points: zones!.weeks.map((w) => ({ x: toX(w.week), y: minOf(w.seconds[3] + w.seconds[4] + w.seconds[5]) })), label: 'zones 3-5' }]}
              xLabel={xLabel} yZero minSpan={28} yFmt={(y) => String(Math.round(y))} height={160} />
            <p className="muted tiny">Line: zones 1-2 (easy); blue: zones 3-5. {zones!.withHr} sessions with heart-rate samples counted, {zones!.without} without not counted. Each sample lasts until the next, at most 2 minutes.</p>
            <h2 className="month">Per session</h2>
            <ul className="list">{withHr.map((s) => { const z = timeInZones(s.hr!, maxHr.bpm, s.end); const sum = z.reduce((a, b) => a + b, 0) || 1;
              return <li key={s.id} className="stack tight-row"><div className="section-head tight"><span className="small">{typeName(s.type)}, {fmtDate(s.date, { day: 'numeric', month: 'short' })}</span><span className="muted tiny">{z.slice(1).map(minOf).join(' / ')} min in zones 1-5</span></div>
                <span className="zone-bar" role="img" aria-label={`Minutes in zones 1 to 5: ${z.slice(1).map(minOf).join(', ')}`}>{z.slice(1).map((v, i) => <span key={i} className={`z${i + 1}`} style={{ width: `${(100 * v) / sum}%` }} />)}</span></li>; })}</ul>
          </>}
        </>}
      </section>
      <section className="card stack">
        <h2>Trends by type</h2>
        <label className="field compact"><span>Type</span>
          <select value={tt} onChange={(e) => setTrendType(e.target.value)}>{types.map((x) => <option key={x} value={x}>{typeName(x)}</option>)}</select></label>
        <h2 className="month">{pace ? 'Pace (min per km, lower is faster)' : 'Speed (km/h)'}</h2>
        {speedOrPace.length >= 2 ? <TimeChart label={pace ? 'Pace' : 'Speed'} series={[{ kind: 'line', points: pts(speedOrPace), label: pace ? 'min/km' : 'km/h' }, { kind: 'dots', points: pts(speedOrPace) }]}
          xLabel={xLabel} minSpan={14} yFmt={pace ? fmtPace : fmt1} height={160} /> : <p className="muted small">Needs 2 sessions of at least 5 minutes and 0.5 km with distance.</p>}
        {speedOrPace.length >= 2 && <p className="muted tiny">{trendText(speedOrPace, pace ? 's per km' : 'km/h', (v) => (pace ? String(Math.round(v)) : fmt1(v)))}</p>}
        {(tt === 'bike' || tt === 'rower' || watts.length >= 2) && <>
          <h2 className="month">Average power (W)</h2>
          {watts.length >= 2 ? <><TimeChart label="Average power" series={[{ kind: 'line', points: pts(watts), label: 'W' }, { kind: 'dots', points: pts(watts) }]} xLabel={xLabel} minSpan={14} yFmt={(y) => String(Math.round(y))} height={160} />
            <p className="muted tiny">{trendText(watts, 'W', (v) => String(Math.round(v)))}</p></> : <p className="muted small">Needs 2 sessions with average power.</p>}
        </>}
      </section>
      <section className="card stack">
        <h2>Records</h2>
        <ul className="list">{records.map((r) => (
          <li key={r.type} className="stack tight-row"><span className="small">{typeName(r.type)} <span className="muted tiny">· {r.sessions} sessions</span></span>
            <span className="muted tiny">{[
              r.longestKm && `longest ${fmt1(r.longestKm.value)} km (${fmtDate(r.longestKm.date, { day: 'numeric', month: 'short', year: '2-digit' })})`,
              r.longestMin && `longest ${Math.round(r.longestMin.value)} min`,
              r.bestPace && `best pace ${fmtPace(r.bestPace.value)}/km (${fmtDate(r.bestPace.date, { day: 'numeric', month: 'short', year: '2-digit' })})`,
              r.bestWatts && `best average power ${Math.round(r.bestWatts.value)} W`].filter(Boolean).join(' · ')}</span></li>))}</ul>
        <p className="muted tiny">Over all time. Pace needs 1 km and 10 minutes, power needs 5 minutes.</p>
      </section>
      <section className="card stack">
        <h2>Cardio, resting heart rate and HRV</h2>
        {pairs.filter((p) => p.rhr != null || p.hrv != null).length < 4 ? <p className="muted small">Needs 4 weeks with resting heart rate or HRV (Health Connect) in the period.</p> : <>
          <TimeChart label="Cardio minutes" series={[{ kind: 'bar', points: pairs.map((p) => ({ x: toX(p.week), y: p.minutes })), label: 'min' }]} xLabel={xLabel} yZero minSpan={28} yFmt={(y) => String(Math.round(y))} height={110} />
          <TimeChart label="Resting heart rate" series={[{ kind: 'line', tone: 'cool', points: pairs.filter((p) => p.rhr != null).map((p) => ({ x: toX(p.week), y: p.rhr! })), label: 'bpm' }]} xLabel={xLabel} minSpan={28} yFmt={fmt1} height={110} />
          <TimeChart label="HRV" series={[{ kind: 'line', tone: 'muted', points: pairs.filter((p) => p.hrv != null).map((p) => ({ x: toX(p.week), y: p.hrv! })), label: 'ms' }]} xLabel={xLabel} minSpan={28} yFmt={(y) => String(Math.round(y))} height={110} />
          <p className="muted tiny">Weekly cardio minutes, the mean resting heart rate (bpm) and the mean HRV (RMSSD, ms) of the days with data, side by side. They are shown as separate series: no score, and no claim that one explains the other.</p>
        </>}
      </section>
    </div>
  );
}
