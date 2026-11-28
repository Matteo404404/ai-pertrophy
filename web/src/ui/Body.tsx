import { useState } from 'react';
import { addDays, daysBetween, today } from '../core/dates';
import { bodyweightTrend, weeklyRate } from '../core/metrics';
import { mergeWeighins } from '../health/core';
import { cycleInfo } from '../core/cycle';
import { addCycleStart, addWeighIn, deleteCycleStart, deleteWeighIn, useData } from '../store';
import { Empty, fmtDate, fmtKg, Icon, LineChart, Num, Page, Segmented, useNav } from './kit';

export function BodyTab() {
  const data = useData();
  const nav = useNav();
  const [kg, setKg] = useState('');
  const [range, setRange] = useState<'90' | '365' | 'all'>('90');
  // Logged, imported and Health Connect weigh-ins, with duplicates of one reading removed.
  const weighins = mergeWeighins(data.weighins);
  const points = bodyweightTrend(weighins);
  const last = points[points.length - 1];
  const rate = weeklyRate(points);
  const from = range === 'all' ? '0000-01-01' : addDays(today(), -Number(range));
  const shown = points.filter((p) => p.date >= from);
  const origin = shown[0]?.date ?? today();
  const value = Number(kg.replace(',', '.'));
  const valid = value > 20 && value < 400;
  return (
    <Page title="Body">
      <section className="card hero">
        <span className="muted small">Trend weight</span>
        {last ? <Num value={fmtKg(last.trend)} unit="kg" /> : <Num value="–" />}
        <span className="muted">
          {rate == null ? 'A rate appears after a week of weigh-ins.' : `${rate >= 0.005 ? '+' : rate <= -0.005 ? '−' : ''}${Math.abs(rate).toFixed(2)} kg per week over the last 14 days`}
        </span>
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (valid) { addWeighIn(value); setKg(''); } }}>
          <input className="num-input big" inputMode="decimal" placeholder={last ? fmtKg(last.kg) : '75.0'} value={kg}
            onChange={(e) => setKg(e.target.value)} aria-label="Today's weight in kg" />
          <button className="btn primary" disabled={!valid}>Log today</button>
        </form>
      </section>
      {points.length > 0 && (
        <section className="card">
          <Segmented label="Chart range" value={range} onChange={setRange} options={[['90', '90 days'], ['365', '1 year'], ['all', 'All']]} />
          <LineChart
            line={shown.map((p) => ({ x: daysBetween(origin, p.date), y: p.trend }))}
            dots={shown.map((p) => ({ x: daysBetween(origin, p.date), y: p.kg }))}
            xLabel={(x) => fmtDate(addDays(origin, x), { day: 'numeric', month: 'short' })} />
          <p className="muted tiny">Dots are weigh-ins. The line is an exponentially smoothed average (10% per day), which
            filters out day-to-day water and food swings.</p>
        </section>
      )}
      <button className="row nav-row" onClick={() => nav.push({ kind: 'weight' })}>
        <span className="row-main"><span>Bodyweight insights</span><span className="muted small">Rate, consistency, swings, body fat</span></span>
        <Icon name="chevron" size={18} />
      </button>
      <button className="row nav-row" onClick={() => nav.push({ kind: 'measurements' })}>
        <span className="row-main"><span>Measurements and photos</span><span className="muted small">Waist, chest, arms, thighs; progress photos on this device</span></span>
        <Icon name="chevron" size={18} />
      </button>
      <button className="row nav-row" onClick={() => nav.push({ kind: 'gyms' })}>
        <span className="row-main"><span>Gyms</span><span className="muted small">{data.gyms.length ? `${data.gyms.length} saved, ${data.gyms.find((g) => g.id === data.settings.gymId)?.name ?? 'none current'}` : 'Where you train and its equipment'}</span></span>
        <Icon name="chevron" size={18} />
      </button>
      {data.settings.cycleEnabled && <Cycle />}
      {points.length === 0 && <Empty title="No weigh-ins yet">Weigh in on most mornings, same conditions, for a clean trend.</Empty>}
      <ul className="list">
        {[...weighins].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30).map((w) => (
          <li key={w.id} className="row">
            <span className="row-main">
              <span className="muted small">{fmtDate(w.date)}</span>
              <span className="muted tiny">{w.source === 'health-connect' ? 'Health Connect' : w.source === 'tracked' ? 'Imported from Tracked' : 'Logged here'}</span>
            </span>
            <span className="num-inline">{fmtKg(w.kg)} kg</span>
            <button className="icon-btn" aria-label={`Delete weigh-in of ${w.date}`} onClick={() => confirm('Delete this weigh-in?') && deleteWeighIn(w.id)}>
              <Icon name="trash" size={18} />
            </button>
          </li>
        ))}
      </ul>
    </Page>
  );
}

function Cycle() {
  const data = useData();
  const info = cycleInfo(data.cycle, today());
  const recent = [...data.cycle].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  return (
    <section className="card">
      <h2>Cycle</h2>
      {info ? <>
        <Num value={`Day ${info.day}`} size="md" />
        <p className="muted small">{info.average != null ? `Average cycle ${Math.round(info.average)} days over your last ${info.averageOf}.` : 'An average appears after two complete cycles.'}</p>
      </> : <p className="muted small">Log the first day of your period.</p>}
      <button className="btn small" onClick={() => addCycleStart(today())}>Period started today</button>
      <ul className="list">{recent.map((c) => (
        <li key={c.id} className="row"><span className="row-main"><span className="muted small">{fmtDate(c.date)}</span></span>
          <button className="icon-btn" aria-label={`Delete ${c.date}`} onClick={() => confirm('Delete this entry?') && deleteCycleStart(c.id)}><Icon name="trash" size={18} /></button></li>))}</ul>
      <p className="muted tiny">Stays on this device. Turn it off in Settings.</p>
    </section>
  );
}
