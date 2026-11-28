import { useMemo, useState } from 'react';
import { today } from '../core/dates';
import { manualSleepRecord, sleepByMonth, sleepStats } from '../core/sleep';
import { originLabel, sleepByNight } from '../health/core';
import { deleteHealthRecords, saveHealthChunk, uid, useData } from '../store';
import { TimeChart } from './charts';
import { Empty, fmt1, fmtDate, Icon, Num, Page, Segmented, Sheet } from './kit';
import { toX, xLabel } from './TrainingAnalytics';

const hm = (ms: number) => { const m = Math.round(ms / 60000); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const hmH = (h: number) => hm(h * 3_600_000);

/** Sleep: last night, 7 and 30 night averages, best and worst, efficiency where a source gives it, stages, history by month, and nights logged by hand. */
export function SleepPage() {
  const data = useData();
  const [logging, setLogging] = useState(false);
  const [range, setRange] = useState<'30' | '90' | 'all'>('30');
  const [shown, setShown] = useState(14);
  const nights = useMemo(() => sleepByNight(data.health, data.settings.healthSources?.sleep), [data.health, data.settings.healthSources]);
  const s = useMemo(() => sleepStats(nights), [nights]);
  const months = useMemo(() => sleepByMonth(nights), [nights]);
  const t = today();
  const from = range === 'all' ? '0000-01-01' : new Date(Date.parse(t + 'T00:00:00Z') - Number(range) * 864e5).toISOString().slice(0, 10);
  const chart = nights.filter((n) => n.date >= from).reverse();
  const last = s.last;
  return (
    <Page title="Sleep" back action={<button className="btn small" onClick={() => setLogging(true)}>Log a night</button>}>
      {!last ? <Empty title="No sleep yet">Sleep comes from Health Connect on the phone, or log a night by hand.</Empty> : <>
        <section className="card hero">
          <span className="muted small">Night to {fmtDate(last.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <Num value={hm(last.asleepMs)} />
          <span className="muted small">asleep, in bed {hm(last.inBedMs)}, {last.manualIds ? 'logged here' : originLabel(last.origin)}{last.parts > 1 ? `, ${last.parts} parts (split night or nap)` : ''}{last.efficiency != null ? `, efficiency ${Math.round(last.efficiency)}%` : ''}{last.quality != null ? `, quality ${last.quality}/5` : ''}</span>
          {last.hasStages ? <>
            <div className="stage-bar" aria-hidden="true">{(['deep', 'rem', 'light', 'awake'] as const).map((k) => <span key={k} className={`stage-${k}`} style={{ width: `${(last.stages[k] / (last.inBedMs || 1)) * 100}%` }} />)}</div>
            <p className="muted tiny">Deep {hm(last.stages.deep)} · REM {hm(last.stages.rem)} · Light {hm(last.stages.light)} · Awake {hm(last.stages.awake)}. Stages are the device's estimate.</p>
          </> : <p className="muted tiny">No stage data for this night.</p>}
        </section>
        <section className="card stack">
          <div className="stat-grid">
            <div><span className="num-inline">{s.avg7 != null ? hmH(s.avg7) : '–'}</span><span className="tiny muted">7-night average{s.avg7 == null ? ' (needs 3 nights)' : ''}</span></div>
            <div><span className="num-inline">{s.avg30 != null ? hmH(s.avg30) : '–'}</span><span className="tiny muted">30-night average{s.avg30 == null ? ' (needs 7 nights)' : ''}</span></div>
            <div><span className="num-inline">{s.best ? hm(s.best.asleepMs) : '–'}</span><span className="tiny muted">{s.best ? `best, ${fmtDate(s.best.date, { day: 'numeric', month: 'short' })}` : 'best night'}</span></div>
            <div><span className="num-inline">{s.worst ? hm(s.worst.asleepMs) : '–'}</span><span className="tiny muted">{s.worst ? `worst, ${fmtDate(s.worst.date, { day: 'numeric', month: 'short' })}` : 'worst night'}</span></div>
            <div><span className="num-inline">{s.efficiency ? `${Math.round(s.efficiency.pct)}%` : '–'}</span><span className="tiny muted">{s.efficiency ? `efficiency, ${s.efficiency.nights} nights` : 'efficiency: no source gives it'}</span></div>
          </div>
          {s.stages && <p className="small">Average night, last 30: deep {Math.round(s.stages.deep)}%, REM {Math.round(s.stages.rem)}%, light {Math.round(s.stages.light)}%, awake {Math.round(s.stages.awake)}% of time in bed ({s.stages.nights} nights with stages).</p>}
          <p className="muted tiny">Averages, best and worst cover the 30 nights up to the latest one. Time asleep is the sum of sleep stages, or the minutes a source reports. Efficiency is shown only where a source gives it. Two apps recording one night count once.</p>
        </section>
        <section className="card stack">
          <Segmented label="Sleep range" value={range} onChange={setRange} options={[['30', '30 nights'], ['90', '90 nights'], ['all', 'All']]} />
          <TimeChart label="Hours asleep" series={[{ kind: 'bar', points: chart.map((n) => ({ x: toX(n.date), y: n.asleepMs / 3_600_000 })), label: 'h' }]} xLabel={xLabel} yZero barWidth={0.8} minSpan={14} yFmt={fmt1} height={170} />
        </section>
        <section className="card stack">
          <h2>By month</h2>
          <ul className="list">{months.map((m) => <li key={m.month} className="row tight-row"><span className="row-main small">{fmtDate(m.month + '-01', { month: 'long', year: 'numeric' })}</span><span className="num-inline small">{hmH(m.avgHours)}</span><span className="muted tiny">{m.nights} nights</span></li>)}</ul>
        </section>
        <section className="card stack">
          <h2>Nights</h2>
          <ul className="list">{nights.slice(0, shown).map((n) => (
            <li key={n.date} className="row tight-row"><span className="row-main small">{fmtDate(n.date, { weekday: 'short', day: 'numeric', month: 'short' })}{n.parts > 1 && <span className="muted tiny">{n.parts} parts</span>}</span>
              <span className="num-inline small">{hm(n.asleepMs)}</span><span className="muted tiny">{n.manualIds ? 'by hand' : originLabel(n.origin)}</span>
              {n.manualIds && <button className="icon-btn" aria-label={`Delete night of ${n.date}`} onClick={() => confirm('Delete this night?') && deleteHealthRecords(n.manualIds!)}><Icon name="trash" size={16} /></button>}</li>))}</ul>
          {nights.length > shown && <button className="btn" onClick={() => setShown(shown + 30)}>Show older</button>}
        </section>
      </>}
      <Sheet open={logging} onClose={() => setLogging(false)} title="Log a night"><LogNight onDone={() => setLogging(false)} /></Sheet>
    </Page>
  );
}

function LogNight({ onDone }: { onDone: () => void }) {
  const [date, setDate] = useState(today());
  const [bed, setBed] = useState('23:00');
  const [wake, setWake] = useState('07:00');
  const [asleep, setAsleep] = useState('');
  const [quality, setQuality] = useState<number | null>(null);
  const rec = manualSleepRecord({ date, bed, wake, asleepMin: asleep.trim() ? Number(asleep.replace(',', '.')) * 60 : null, quality }, uid());
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); if (rec) { saveHealthChunk([rec], []); onDone(); } }}>
      <label className="field compact"><span>Woke up on</span><input type="date" value={date} onChange={(e) => setDate(e.target.value || today())} /></label>
      <div className="template-fields three">
        <label className="field compact"><span>Bed time</span><input type="time" value={bed} onChange={(e) => setBed(e.target.value)} /></label>
        <label className="field compact"><span>Wake time</span><input type="time" value={wake} onChange={(e) => setWake(e.target.value)} /></label>
        <label className="field compact"><span>Asleep (h)</span><input inputMode="decimal" value={asleep} placeholder={rec ? String(Math.round(((rec.end! - rec.start!) / 3_600_000) * 10) / 10) : ''} onChange={(e) => setAsleep(e.target.value)} /></label>
      </div>
      <div className="stack"><span className="small">Quality (optional)</span>
        <div className="chips">{[1, 2, 3, 4, 5].map((q) => <button key={q} type="button" aria-pressed={quality === q} className={quality === q ? 'chip on' : 'chip'} onClick={() => setQuality(quality === q ? null : q)}>{q}</button>)}</div></div>
      <p className="muted tiny">Time asleep defaults to the time in bed. A night logged by hand is used like any other; if a watch also recorded it, the preferred source in Recovery wins.</p>
      <button className="btn primary" disabled={!rec}>Save night</button>
    </form>
  );
}
