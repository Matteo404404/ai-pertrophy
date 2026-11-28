import { useEffect, useMemo, useState } from 'react';
import { mainLifts, RESPONSE, responseSpread, volumeResponse } from '../core/analysis';
import { addDays, daysBetween, today, weekStart } from '../core/dates';
import { e1rmSeries } from '../core/metrics';
import { exerciseShare, meanOver, muscleWeeks } from '../core/muscles';
import { MUSCLE_LABEL, MUSCLES, type Muscle } from '../core/types';
import { exerciseMap, sessionMap, useData } from '../store';
import { BodyView, shadeOf } from './BodyMap';
import { TimeChart } from './charts';
import { Empty, fmt1, fmtDate, fmtKg, Icon, Page, Segmented, useNav } from './kit';

type Measure = 'sets' | 'days' | 'response';
const BACK: Muscle[] = ['lats', 'upper_back', 'rear_delts', 'triceps', 'hamstrings', 'glutes', 'calves', 'lower_back'];
const n1 = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
const signed = (v: number) => `${v >= 0 ? '+' : ''}${fmt1(v)}`;
const shortDate = (d: string) => fmtDate(d, { day: 'numeric', month: 'short' });

function useMuscleData() {
  const data = useData();
  return useMemo(() => {
    const sessions = sessionMap(data), exercises = exerciseMap(data);
    return { sessions, exercises, rows: muscleWeeks(data.sets, sessions, exercises, today()) };
  }, [data]);
}

/** Progress, Muscles: the body shaded by one measure for a chosen week, with the numbers. */
export function MuscleAnalytics() {
  const data = useData();
  const nav = useNav();
  const { sessions, exercises, rows } = useMuscleData();
  const [measure, setMeasure] = useState<Measure>('sets');
  const [idx, setIdx] = useState(rows.length - 1);
  const [playing, setPlaying] = useState(false);
  const [sel, setSel] = useState<Muscle | null>(null);
  const i = Math.max(0, Math.min(rows.length - 1, idx));
  useEffect(() => { setIdx(rows.length - 1); }, [rows.length]);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setIdx((k) => { if (k >= rows.length - 1) { setPlaying(false); return k; } return k + 1; }), 650);
    return () => clearInterval(t);
  }, [playing, rows.length]);
  const spreads = useMemo(() => {
    if (measure !== 'response') return null;
    const out: Partial<Record<Muscle, number>> = {};
    for (const m of MUSCLES) { const v = responseSpread(volumeResponse(data.sets, sessions, exercises, m)); if (v != null) out[m] = v; }
    return out;
  }, [measure, data.sets, sessions, exercises]);
  if (!rows.length) return <Empty title="No training yet">Log a workout and the muscles you trained light up here.</Empty>;
  const row = rows[i];
  const values: Partial<Record<Muscle, number>> = measure === 'response' ? spreads ?? {} : row[measure];
  const max = measure === 'sets' ? Math.max(10, ...MUSCLES.map((m) => values[m] ?? 0)) : measure === 'days' ? 3 : Math.max(1, ...MUSCLES.map((m) => Math.abs(values[m] ?? 0)));
  const unit = (v: number) => (measure === 'sets' ? `${n1(v)} sets` : measure === 'days' ? `${v} ${v === 1 ? 'day' : 'days'}` : `${signed(v)} pp`);
  const listed = MUSCLES.filter((m) => measure !== 'response' || values[m] != null);
  const missing = MUSCLES.filter((m) => measure === 'response' && values[m] == null);
  return (
    <>
      <Segmented label="Measure" value={measure} onChange={(v) => { setMeasure(v); setPlaying(false); }}
        options={[['sets', 'Weekly sets'], ['days', 'Days a week'], ['response', 'Response']]} />
      {measure !== 'response' && (
        <div className="week-scrub">
          <button className="icon-btn" aria-label={playing ? 'Pause' : 'Play the weeks'} onClick={() => { if (!playing && i >= rows.length - 1) setIdx(0); setPlaying(!playing); }}>
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <input type="range" min={0} max={rows.length - 1} value={i} aria-label="Week" aria-valuetext={`Week of ${shortDate(row.week)}`}
            onChange={(e) => { setPlaying(false); setIdx(Number(e.target.value)); }} />
          <span className="small week-scrub-label">{i === rows.length - 1 ? 'This week' : `Week of ${shortDate(row.week)}`}</span>
        </div>
      )}
      <BodyView shade={shadeOf(values, max)} selected={sel} onSelect={setSel} height={440}
        scale={measure === 'response' ? { low: `-${fmt1(max)} pp`, high: `+${fmt1(max)} pp`, diverging: true } : { low: '0', high: measure === 'sets' ? `${n1(max)} sets` : '3+ days' }}
        label={sel ? `${MUSCLE_LABEL[sel]} · ${values[sel] != null ? unit(values[sel]!) : measure === 'response' ? 'not enough weeks' : unit(0)}` : undefined} />
      {sel && (
        <button className="btn" onClick={() => nav.push({ kind: 'muscle', id: sel })}>Open {MUSCLE_LABEL[sel]}<Icon name="chevron" size={18} /></button>
      )}
      <section className="card">
        <ul className="bars">
          {listed.map((m) => {
            const v = values[m] ?? 0;
            return (
              <li key={m}>
                <button className="bar-row bar-button" onClick={() => nav.push({ kind: 'muscle', id: m })}>
                  <span className="bar-label">{MUSCLE_LABEL[m]}</span>
                  <span className="bar-track">
                    <span className={v < 0 ? 'bar-fill cool' : 'bar-fill'} style={{ width: `${(Math.abs(v) / max) * 100}%` }} />
                    {measure === 'sets' && <span className="bar-ref" style={{ left: `${(10 / max) * 100}%` }} aria-hidden="true" />}
                  </span>
                  <span className="num-inline bar-value">{measure === 'response' ? signed(v) : n1(v)}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {missing.length > 0 && <p className="muted tiny">Not enough weeks yet: {missing.map((m) => MUSCLE_LABEL[m]).join(', ')}.</p>}
      </section>
      <p className="muted tiny">
        {measure === 'sets' && <>Hard sets (4 RIR or closer) per muscle in the week: 1 for a primary muscle, 0.5 for a secondary one. The line marks
          10 sets: in a meta-analysis, 10 or more weekly sets per muscle went with larger gains than fewer (Schoenfeld et al. 2017), with
          smaller returns per extra set at higher volumes (Pelland et al. 2024). Context, not a target.</>}
        {measure === 'days' && <>Days in the week on which a muscle got at least one full hard set (one set as a primary muscle or two as a
          secondary one). Full colour at 3 days.</>}
        {measure === 'response' && <>For each muscle: the mean change in weekly best e1RM of its main lifts in the week after its highest-volume
          weeks, minus the same after its lowest-volume weeks (thirds of its weeks, in percentage points). Needs {RESPONSE.minWeeks} weeks with a
          main lift trained two weeks in a row. A description of your history, not a cause.</>}
      </p>
    </>
  );
}

/** One muscle: weekly sets and frequency over time, the exercises behind them, main-lift records and the volume response. */
export function MusclePage({ id }: { id: Muscle }) {
  const data = useData();
  const nav = useNav();
  const { sessions, exercises, rows } = useMuscleData();
  const label = MUSCLE_LABEL[id];
  const last8 = rows.slice(-8);
  const origin = rows[0]?.week ?? today();
  const x = (w: string) => daysBetween(origin, w) + 3;
  const xLabel = (v: number) => fmtDate(addDays(origin, Math.round(v)), { day: 'numeric', month: 'short', year: '2-digit' });
  const from12 = addDays(weekStart(today()), -7 * 11);
  const shares = useMemo(() => exerciseShare(data.sets, sessions, exercises, id, from12, today()), [data.sets, sessions, exercises, id, from12]);
  const lifts = useMemo(() => mainLifts(data.sets, sessions, exercises, id), [data.sets, sessions, exercises, id]);
  const resp = useMemo(() => volumeResponse(data.sets, sessions, exercises, id), [data.sets, sessions, exercises, id]);
  const thisWeek = rows[rows.length - 1]?.sets[id] ?? 0;
  return (
    <Page title={label} back>
      <BodyView shade={{ [id]: 1 }} selected={id} height={300} view={BACK.includes(id) ? 'back' : 'front'} />
      {!rows.length ? <Empty title="No training yet" /> : (
        <>
          <div className="stat-row three">
            <div><span className="num-inline big">{n1(thisWeek)}</span><span className="muted tiny">sets this week</span></div>
            <div><span className="num-inline big">{fmt1(meanOver(last8, 'sets')[id] ?? 0)}</span><span className="muted tiny">sets a week, last {last8.length} weeks</span></div>
            <div><span className="num-inline big">{fmt1(meanOver(last8, 'days')[id] ?? 0)}</span><span className="muted tiny">days a week, last {last8.length} weeks</span></div>
          </div>
          <section className="card">
            <h2>Weekly hard sets</h2>
            <TimeChart label={`Weekly hard sets for ${label}`} series={[{ kind: 'bar', points: rows.map((r) => ({ x: x(r.week), y: r.sets[id] ?? 0 })) }]}
              refs={[{ y: 10, label: '10 sets' }]} yZero barWidth={7} minSpan={56} xLabel={xLabel} yFmt={n1} />
            <p className="muted tiny">1 per hard set as a primary muscle, 0.5 as a secondary one, per calendar week. Weeks without training show as zero.</p>
          </section>
          <section className="card">
            <h2>Frequency</h2>
            <TimeChart label={`Days per week for ${label}`} series={[{ kind: 'bar', tone: 'cool', points: rows.map((r) => ({ x: x(r.week), y: r.days[id] ?? 0 })) }]}
              yZero barWidth={7} minSpan={56} xLabel={xLabel} yFmt={(v) => String(Math.round(v))} />
            <p className="muted tiny">Days a week with at least one full hard set for this muscle.</p>
          </section>
          <section className="card">
            <h2>Exercises</h2>
            {shares.length === 0 ? <p className="muted small">No hard sets for this muscle in the last 12 weeks.</p> : (
              <ul className="list">
                {shares.map((s) => (
                  <li key={s.exerciseId}>
                    <button className="row share-row" onClick={() => nav.push({ kind: 'exercise', id: s.exerciseId })}>
                      <span className="row-main"><span>{exercises.get(s.exerciseId)?.name ?? 'Unknown exercise'}</span>
                        <span className="bar-track"><span className="bar-fill" style={{ width: `${s.share * 100}%` }} /></span></span>
                      <span className="row-value"><span className="num-inline">{Math.round(s.share * 100)}%</span><span className="muted tiny"> {n1(s.sets)} sets</span></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="muted tiny">Share of this muscle's hard sets in the last 12 weeks, from {shortDate(from12)}.</p>
          </section>
          <section className="card">
            <h2>Main lifts</h2>
            {lifts.length === 0 ? <p className="muted small">No lift with {label.toLowerCase()} as primary muscle has an e1RM yet.</p> : (
              <ul className="list">
                {lifts.map((lid) => {
                  const ex = exercises.get(lid);
                  const series = e1rmSeries(data.sets.filter((s) => s.exerciseId === lid && s.done), sessions);
                  const best = series.reduce((b, p) => (p.value > b.value ? p : b), series[0]);
                  return (
                    <li key={lid}>
                      <button className="row" onClick={() => nav.push({ kind: 'exercise', id: lid })}>
                        <span className="row-main"><span>{ex?.name ?? lid}</span><span className="muted tiny">Best e1RM on {best ? shortDate(best.date) : '–'}{ex?.bodyweight ? ', bodyweight included' : ''}</span></span>
                        <span className="row-value"><span className="num-inline">{best ? fmtKg(best.value) : '–'}</span><span className="muted tiny"> kg</span></span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="muted tiny">The two exercises with this muscle as primary that have e1RM data in the most weeks.</p>
          </section>
          <section className="card">
            <h2>Weekly sets and what followed</h2>
            {!resp.ok ? <p className="muted small">{resp.lifts.length ? `${resp.weeks} of ${RESPONSE.minWeeks} weeks needed so far.` : 'No main lift with e1RM data yet.'}</p> : (
              <>
                <ul className="list">
                  {resp.bins.map((b, k) => (
                    <li key={k} className="row"><span className="row-main"><span>{n1(b.minSets)}{b.maxSets !== b.minSets ? `–${n1(b.maxSets)}` : ''} sets a week</span>
                      <span className="muted tiny">{b.weeks} weeks</span></span><span className="num-inline">{signed(b.meanChange)}%</span></li>
                  ))}
                </ul>
                <details className="weeks-behind">
                  <summary className="small">The {resp.pairs.length} weeks behind it</summary>
                  <div className="pairs">
                    <div className="pairs-row three muted tiny"><span>Week of</span><span>Sets</span><span>Next week e1RM</span></div>
                    {[...resp.pairs].reverse().map((p) => (
                      <div key={p.week} className="pairs-row three small"><span>{shortDate(p.week)}</span><span className="num-inline">{n1(p.sets)}</span><span className="num-inline">{signed(p.change)}%</span></div>
                    ))}
                  </div>
                </details>
              </>
            )}
            <p className="muted tiny">Weeks grouped into thirds by hard sets, next to the mean change in weekly best e1RM of the main lifts
              {resp.lifts.length ? ` (${resp.lifts.join(', ')})` : ''} from that week to the next. A description of your history, not a cause:
              sleep, food and other training changed too. Needs {RESPONSE.minWeeks} weeks.</p>
          </section>
        </>
      )}
    </Page>
  );
}
