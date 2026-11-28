import { useMemo, useState } from 'react';
import { bodyFatPoints, weightSummary } from '../core/bodyweight';
import { today } from '../core/dates';
import { bodyweightTrend } from '../core/metrics';
import { mergeWeighins } from '../health/core';
import { deleteMeasurement, deleteWeighIn, saveMeasurement, uid, useData } from '../store';
import { TimeChart } from './charts';
import { Empty, fmt1, fmtDate, fmtKg, Icon, Num, Page, Segmented } from './kit';
import { toX, xLabel } from './TrainingAnalytics';

const signed = (v: number, d = 2) => `${v >= 0.005 ? '+' : v <= -0.005 ? '−' : ''}${Math.abs(v).toFixed(d)}`;

/** Bodyweight insights: the smoothed trend and its rate, how steady weigh-ins are, normal swings, a zoomable graph, a table and body-fat checkpoints. */
export function WeightPage() {
  const data = useData();
  const t = today();
  const [range, setRange] = useState<'90' | '365' | 'all'>('90');
  const [shown, setShown] = useState(30);
  const [pct, setPct] = useState('');
  const weighins = useMemo(() => mergeWeighins(data.weighins), [data.weighins]);
  const points = useMemo(() => bodyweightTrend(weighins), [weighins]);
  const s = useMemo(() => weightSummary(points, t), [points, t]);
  const fat = useMemo(() => bodyFatPoints(data.measurements, data.health), [data.measurements, data.health]);
  const from = range === 'all' ? '0000-01-01' : new Date(Date.parse(t + 'T00:00:00Z') - Number(range) * 864e5).toISOString().slice(0, 10);
  const vis = points.filter((p) => p.date >= from);
  const fatN = Number(pct.replace(',', '.'));
  const goal = data.phases.find((p) => p.start <= t && p.end >= t)?.goals.weightRatePerWeek ?? null;
  if (!points.length) return <Page title="Bodyweight" back><Empty title="No weigh-ins yet">Log your weight on the Body tab, on most mornings in the same conditions.</Empty></Page>;
  return (
    <Page title="Bodyweight" back>
      <section className="card hero">
        <span className="muted small">Trend weight</span>
        <Num value={fmtKg(s.trend!)} unit="kg" />
        <span className="muted">{s.rate14 == null ? 'A rate needs a week of weigh-ins.' : `${signed(s.rate14)} kg per week over the last 14 days${s.rate28 != null ? `, ${signed(s.rate28)} over 28` : ''}`}</span>
        {goal != null && s.rate14 != null && <span className="muted small">Phase goal {signed(goal)} kg per week.</span>}
      </section>
      <section className="card stack">
        <div className="stat-grid">
          <div><span className="num-inline">{s.days30} of 30</span><span className="tiny muted">days weighed, last 30</span></div>
          <div><span className="num-inline">{s.perWeek == null ? '–' : fmt1(s.perWeek)}</span><span className="tiny muted">weigh-ins per week, last 28 days</span></div>
          <div><span className="num-inline">{s.swing ? `±${s.swing.sd.toFixed(2)} kg` : '–'}</span><span className="tiny muted">normal day-to-day swing</span></div>
          <div><span className="num-inline">{s.allTime ? `${signed(s.allTime.kg, 1)} kg` : '–'}</span><span className="tiny muted">{s.allTime ? `trend vs first weigh-in, ${fmtDate(s.allTime.since, { day: 'numeric', month: 'short', year: 'numeric' })}` : 'all-time change'}</span></div>
        </div>
        <p className="muted tiny">Trend: exponentially smoothed weight (10% per day, gaps handled). Rate: change of the trend over the window, per week. Swing: one standard deviation of a weigh-in around the trend of the day before, from the last 60 days; shown with 14 or more weigh-ins, so a change smaller than this is likely noise. Weigh-ins per week needs 28 days of history. Logged, imported and Health Connect weigh-ins are merged, one reading once.</p>
      </section>
      <section className="card stack">
        <Segmented label="Graph range" value={range} onChange={setRange} options={[['90', '90 days'], ['365', '1 year'], ['all', 'All']]} />
        <TimeChart label="Bodyweight" series={[{ kind: 'dots', tone: 'muted', points: vis.map((p) => ({ x: toX(p.date), y: p.kg })), label: 'weigh-in' }, { kind: 'line', points: vis.map((p) => ({ x: toX(p.date), y: p.trend })), label: 'trend' }]}
          xLabel={xLabel} minSpan={14} yFmt={(y) => fmtKg(y)} height={220} />
      </section>
      <section className="card stack">
        <h2>Weigh-ins</h2>
        <ul className="list">
          {[...points].reverse().slice(0, shown).map((p, i, arr) => {
            const prev = arr[i + 1];
            return <li key={p.date} className="row tight-row"><span className="row-main small">{fmtDate(p.date, p.date.slice(0, 4) === t.slice(0, 4) ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' })}</span>
              <span className="num-inline small">{fmtKg(p.kg)} kg</span><span className="muted tiny">trend {fmtKg(p.trend)}{prev ? ` (${signed(p.trend - prev.trend)})` : ''}</span>
              {weighins.filter((w) => w.date === p.date && (w.source ?? 'manual') === 'manual').slice(0, 1).map((w) => <button key={w.id} className="icon-btn" aria-label={`Delete weigh-in of ${w.date}`} onClick={() => confirm('Delete this weigh-in?') && deleteWeighIn(w.id)}><Icon name="trash" size={16} /></button>)}</li>;
          })}
        </ul>
        {points.length > shown && <button className="btn" onClick={() => setShown(shown + 60)}>Show older</button>}
      </section>
      <section className="card stack">
        <h2>Body fat checkpoints</h2>
        <p className="muted tiny">Optional. A reading is as accurate as its method (scale, calipers, scan); compare readings from the same method.</p>
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (fatN > 2 && fatN < 70) { saveMeasurement({ id: uid(), date: t, site: 'body_fat', value: fatN, unit: '%' }); setPct(''); } }}>
          <input inputMode="decimal" placeholder="15.0" value={pct} onChange={(e) => setPct(e.target.value)} aria-label="Body fat in percent" />
          <button className="btn primary" disabled={!(fatN > 2 && fatN < 70)}>Log today, %</button>
        </form>
        {fat.length >= 2 && <TimeChart label="Body fat" series={[{ kind: 'line', points: fat.map((p) => ({ x: toX(p.date), y: p.pct })), label: '%' }, { kind: 'dots', points: fat.map((p) => ({ x: toX(p.date), y: p.pct })) }]} xLabel={xLabel} minSpan={30} yFmt={fmt1} height={150} />}
        <ul className="list">{[...fat].reverse().slice(0, 12).map((p) => {
          const m = data.measurements.find((x) => x.site === 'body_fat' && x.date === p.date);
          return <li key={p.date} className="row tight-row"><span className="row-main small">{fmtDate(p.date, { day: 'numeric', month: 'short', year: 'numeric' })}</span><span className="num-inline small">{fmt1(p.pct)} %</span>
            <span className="muted tiny">{p.source === 'logged' ? 'logged' : 'Health Connect'}</span>
            {m && <button className="icon-btn" aria-label={`Delete body fat of ${p.date}`} onClick={() => confirm('Delete this reading?') && deleteMeasurement(m.id)}><Icon name="trash" size={16} /></button>}</li>;
        })}</ul>
        {fat.length === 0 && <p className="muted small">No checkpoints yet.</p>}
      </section>
    </Page>
  );
}
