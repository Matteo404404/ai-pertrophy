import { useMemo, useState } from 'react';
import { plateau, PLATEAU } from '../core/analysis';
import { addDays, daysBetween, today } from '../core/dates';
import { binLabel, distribution, exerciseSessions, plateauFan, relativeSeries, REP_BINS, repsAtLoad, RIR_BINS, sessionDeltas, setsPerDay, weeklyVolume } from '../core/exercise';
import { e1rmSeries, MAX_E1RM_REPS, repRecords } from '../core/metrics';
import { MUSCLE_LABEL, PATTERNS, POSITIONS, PROFILES, type Exercise, type Muscle } from '../core/types';
import { exerciseMap, sessionMap, useData } from '../store';
import { BodyView } from './BodyMap';
import { CalendarHeat, TimeChart } from './charts';
import { ExerciseForm } from './ExercisePicker';
import { RecordsCard } from './Records';
import { Empty, fmt1, fmtDate, fmtKg, Num, Page, Segmented, Sheet, useNav } from './kit';

const BACK: Muscle[] = ['lats', 'upper_back', 'rear_delts', 'triceps', 'hamstrings', 'glutes', 'calves', 'lower_back'];
const STATUS: Record<string, string> = { rising: 'Rising', falling: 'Falling', flat: 'Flat', unclear: 'Unclear' };
const short = (d: string) => fmtDate(d, { day: 'numeric', month: 'short', year: '2-digit' });
const signed = (v: number, unit = '') => `${v > 0 ? '+' : ''}${fmtKg(v)}${unit}`;

export function ExercisePage({ id }: { id: string }) {
  const data = useData();
  const [tab, setTab] = useState<'overview' | 'analytics' | 'history'>('overview');
  const [editing, setEditing] = useState(false);
  const exercises = exerciseMap(data);
  const ex = exercises.get(id);
  const sessions = useMemo(() => sessionMap(data), [data]);
  const sets = useMemo(() => data.sets.filter((s) => s.exerciseId === id && s.done), [data.sets, id]);
  const rows = useMemo(() => exerciseSessions(sets, sessions), [sets, sessions]);
  const series = useMemo(() => e1rmSeries(sets, sessions), [sets, sessions]);
  return (
    <Page title={ex?.name ?? 'Exercise'} back action={<button className="link" onClick={() => setEditing(true)}>Edit</button>}>
      <div className="muscle-line">
        {ex?.primary.map((m) => <span key={m} className="muscle-tag">{MUSCLE_LABEL[m]}</span>)}
        {ex?.secondary.map((m) => <span key={m} className="muscle-tag secondary">{MUSCLE_LABEL[m]}</span>)}
        {!ex?.primary.length && <span className="muted small">No muscles set</span>}
      </div>
      <Segmented label="Exercise view" value={tab} onChange={setTab} options={[['overview', 'Overview'], ['analytics', 'Analytics'], ['history', 'History']]} />
      {tab === 'overview' && <Overview id={id} rows={rows} series={series} />}
      {tab === 'analytics' && (rows.length === 0 ? <Empty title="Not trained yet">Charts appear after the first logged set.</Empty> : <Analytics id={id} rows={rows} series={series} />)}
      {tab === 'history' && <History rows={rows} bodyweight={!!ex?.bodyweight} />}
      <Sheet open={editing} onClose={() => setEditing(false)} title="Edit exercise">
        <ExerciseForm initial={ex ?? { id, primary: [], secondary: [] }} onSaved={() => setEditing(false)} />
      </Sheet>
    </Page>
  );
}

type Rows = ReturnType<typeof exerciseSessions>;
type Series = ReturnType<typeof e1rmSeries>;

function Overview({ id, rows, series }: { id: string; rows: Rows; series: Series }) {
  const data = useData();
  const nav = useNav();
  const exercises = exerciseMap(data);
  const ex = exercises.get(id);
  const shade: Partial<Record<Muscle, number>> = {};
  for (const m of ex?.secondary ?? []) shade[m] = 0.5;
  for (const m of ex?.primary ?? []) shade[m] = 1;
  const best = series.reduce<Series[number] | null>((b, p) => (!b || p.value > b.value ? p : b), null);
  const recs = repRecords(rows.flatMap((r) => r.sets), sessionMap(data), MAX_E1RM_REPS);
  const main = ex?.primary[0];
  const related = main ? [...exercises.values()].filter((e) => e.id !== id && e.primary.includes(main)).slice(0, 6) : [];
  return (
    <>
      <BodyView shade={shade} height={340} view={main && BACK.includes(main) ? 'back' : 'front'} />
      {ex && describe(ex) && <p className="small">{describe(ex)}</p>}
      {!!(ex?.cues || ex?.videos?.length) && (
        <section className="card">
          {ex.cues && <><h2>Cues</h2><p className="small pre">{ex.cues}</p></>}
          {ex.videos?.map((v, i) => <a key={i} className="link" href={v} target="_blank" rel="noopener noreferrer">Technique video{ex.videos!.length > 1 ? ` ${i + 1}` : ''}</a>)}
        </section>
      )}
      <p className="muted tiny">Full colour for primary muscles (1 set each in weekly volume), half for secondary ones (0.5).</p>
      <div className="stat-row three">
        <div><span className="num-inline big">{best ? fmtKg(best.value) : '–'}</span><span className="muted tiny">best e1RM{ex?.bodyweight ? ', body incl.' : ''}</span></div>
        <div><span className="num-inline big">{rows.length}</span><span className="muted tiny">sessions</span></div>
        <div><span className="num-inline big">{rows.length ? fmtDate(rows[rows.length - 1].date, { day: 'numeric', month: 'short' }) : '–'}</span><span className="muted tiny">last trained</span></div>
      </div>
      {rows.length > 0 && <section className="card"><h2>Records</h2><RecordsCard exerciseId={id} /></section>}
      {recs.length > 0 && (
        <section className="card">
          <h2>Rep records</h2>
          <p className="muted tiny">Heaviest weight lifted for at least this many reps{ex?.bodyweight ? ', bodyweight included' : ''}.</p>
          <div className="rep-grid">
            {recs.map((r) => (
              <div key={r.reps} className="rep-cell">
                <span className="muted tiny">{r.reps} {r.reps === 1 ? 'rep' : 'reps'}</span>
                <span className="num-inline">{fmtKg(r.weight)}</span>
                <span className="muted tiny">{short(r.date)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
      {related.length > 0 && (
        <section className="card">
          <h2>Related</h2>
          <ul className="list">
            {related.map((e) => (
              <li key={e.id}><button className="row" onClick={() => nav.push({ kind: 'exercise', id: e.id })}>
                <span className="row-main"><span>{e.name}</span><span className="muted tiny">{[e.equipment, e.primary.map((m) => MUSCLE_LABEL[m]).join(', ')].filter(Boolean).join(' · ')}</span></span>
              </button></li>
            ))}
          </ul>
          <p className="muted tiny">Same main muscle.</p>
        </section>
      )}
    </>
  );
}

function Analytics({ id, rows, series }: { id: string; rows: Rows; series: Series }) {
  const data = useData();
  const exercises = exerciseMap(data);
  const ex = exercises.get(id);
  const sessions = sessionMap(data);
  const [volKey, setVolKey] = useState<'hardSets' | 'tonnage'>('hardSets');
  const origin = rows[0].date;
  const X = (d: string) => daysBetween(origin, d);
  const xDate = (x: number) => short(addDays(origin, Math.round(x)));
  const trend = plateau(series);
  const fan = plateauFan(series);
  const allSets = rows.flatMap((r) => r.sets);
  const reps = distribution(allSets, 'reps'), rir = distribution(allSets, 'rir');
  const best = series.reduce((m, p) => Math.max(m, p.value), 0);
  const recs = repRecords(allSets, sessions, 30);
  const curve = best > 0 ? Array.from({ length: 41 }, (_, i) => best * (0.55 + (0.45 * i) / 40)).map((w) => ({ x: w, y: repsAtLoad(best, w) })).filter((p): p is { x: number; y: number } => p.y != null) : [];
  const weeks = weeklyVolume(rows);
  const trained = useMemo(() => {
    const c = new Map<string, number>();
    for (const s of data.sets) if (s.done && s.exerciseId !== id) c.set(s.exerciseId, (c.get(s.exerciseId) ?? 0) + 1);
    return [...c].sort((a, b) => b[1] - a[1]).map(([x]) => x).filter((x) => exercises.has(x));
  }, [data.sets, id, exercises]);
  const [other, setOther] = useState<string>('');
  const otherSeries = useMemo(() => (other ? e1rmSeries(data.sets.filter((s) => s.exerciseId === other && s.done), sessions) : []), [other, data.sets, sessions]);
  const start = otherSeries.length && series.length ? (otherSeries[0].date > series[0].date ? otherSeries[0].date : series[0].date) : '';
  const relA = start ? relativeSeries(series, start) : [], relB = start ? relativeSeries(otherSeries, start) : [];
  return (
    <>
      <section className="card">
        <div className="section-head tight"><h2>Estimated 1RM</h2>{trend.status !== 'not_enough' && <span className={`tag tag-${trend.status}`}>{STATUS[trend.status]}</span>}</div>
        {best > 0 && <Num value={fmtKg(best)} unit="kg best" size="lg" />}
        <TimeChart label="Estimated 1RM and heaviest set per session" xLabel={xDate} yFmt={fmtKg}
          series={[
            { kind: 'dots', tone: 'muted', label: 'Top set', points: rows.map((r) => ({ x: X(r.date), y: r.topWeight })) },
            ...(fan ? [{ kind: 'line' as const, tone: 'cool' as const, label: 'Trend', points: [{ x: X(fan.from), y: fan.y0 }, { x: X(fan.to), y: fan.y1 }] }] : []),
            { kind: 'line', label: 'e1RM', points: series.map((p) => ({ x: X(p.date), y: p.value })) },
          ]}
          bands={fan ? [{ x0: X(fan.from), x1: X(fan.to), lo0: fan.lo0, hi0: fan.hi0, lo1: fan.lo1, hi1: fan.hi1 }] : []} />
        <div className="legend-line tiny muted"><span><span className="legend-dot" />e1RM, best set per day</span><span><span className="legend-dot muted" />heaviest load</span>{fan && <span><span className="legend-dot cool" />trend, 95% interval</span>}</div>
        <p className="muted tiny">Epley on reps plus RIR, sets of {MAX_E1RM_REPS} or fewer reps to failure. An estimate, not a tested max.
          {trend.status === 'not_enough'
            ? ` The trend needs ${PLATEAU.minSessions} sessions over at least 3 weeks (${trend.n} so far).`
            : ` Trend: slope of the last ${trend.n} sessions, ${fmt1(trend.perWeek)} kg a week (95% interval ${fmt1(trend.low)} to ${fmt1(trend.high)}); the band is that interval around the fitted line.`}
          {ex?.bodyweight ? ' The load is bodyweight plus added weight, as logged.' : ''}</p>
      </section>
      <section className="card">
        <h2>Volume per week</h2>
        <Segmented label="Volume measure" value={volKey} onChange={setVolKey} options={[['hardSets', 'Hard sets'], ['tonnage', 'Tonnage']]} />
        <TimeChart label="Volume per week" yZero barWidth={7} minSpan={42} xLabel={xDate} yFmt={volKey === 'tonnage' ? (v) => `${Math.round(v / 100) / 10}t` : (v) => String(Math.round(v))}
          series={[{ kind: 'bar', points: weeks.map((w) => ({ x: X(w.week) + 3, y: w[volKey] })) }]} />
        <p className="muted tiny">{volKey === 'hardSets' ? 'Sets at 4 RIR or closer, per calendar week with sessions.' : 'Load times reps over working sets, per calendar week with sessions.'}</p>
      </section>
      <section className="card">
        <h2>Reps and effort</h2>
        <Dist title="Reps per set" labels={REP_BINS.map(binLabel)} d={reps} />
        <Dist title="Reps in reserve" labels={RIR_BINS.map(binLabel)} d={rir} />
        <p className="muted tiny">Share of {reps.total} working sets.{rir.unknown ? ` ${rir.unknown} sets have no RIR.` : ''}</p>
      </section>
      {curve.length > 1 && (
        <section className="card">
          <h2>Reps at each load</h2>
          <TimeChart label="Estimated reps to failure at each load, with rep records" xLabel={(x) => `${fmtKg(x)} kg`} yFmt={(v) => String(Math.round(v))} minSpan={5}
            series={[{ kind: 'line', label: 'Estimated', points: curve }, { kind: 'dots', tone: 'accent', label: 'Record', points: recs.map((r) => ({ x: r.weight, y: r.reps })).filter((p) => p.x >= curve[0].x * 0.9) }]} />
          <p className="muted tiny">The line is the reps to failure your best e1RM ({fmtKg(best)} kg) predicts at each load (Epley reversed, up to {MAX_E1RM_REPS} reps). Dots are
            your rep records: the heaviest load lifted for each rep count. A dot above the line is a set better than the estimate.</p>
        </section>
      )}
      <section className="card">
        <h2>Sessions</h2>
        <CalendarHeat counts={setsPerDay(rows)} end={today()} />
      </section>
      <section className="card stack">
        <h2>Compare</h2>
        <label className="field compact"><span>With</span>
          <select value={other} onChange={(e) => setOther(e.target.value)}>
            <option value="">Choose an exercise</option>
            {trained.map((x) => <option key={x} value={x}>{exercises.get(x)!.name}</option>)}
          </select></label>
        {other && (relA.length < 2 || relB.length < 2 ? <p className="muted small">Both need two e1RM values after {start ? short(start) : 'a shared start'}.</p> : (
          <>
            <TimeChart label="e1RM change of both exercises" xLabel={xDate} yFmt={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}%`} refs={[{ y: 0, label: '' }]}
              series={[{ kind: 'line', label: ex?.name ?? 'This', points: relA.map((p) => ({ x: X(p.date), y: p.value })) },
                { kind: 'line', tone: 'cool', label: exercises.get(other)?.name, points: relB.map((p) => ({ x: X(p.date), y: p.value })) }]} />
            <div className="legend-line tiny muted"><span><span className="legend-dot" />{ex?.name}</span><span><span className="legend-dot cool" />{exercises.get(other)?.name}</span></div>
          </>
        ))}
        <p className="muted tiny">Change in e1RM since {start ? short(start) : 'the later of the two first sessions'}, in percent, so lifts of different size compare.</p>
      </section>
    </>
  );
}

function Dist({ title, labels, d }: { title: string; labels: string[]; d: { counts: number[]; total: number } }) {
  return (
    <div className="stack tight">
      <span className="small">{title}</span>
      {labels.map((l, i) => (
        <div key={l} className="dist-row">
          <span className="muted">{l}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${d.total ? (d.counts[i] / d.total) * 100 : 0}%` }} /></span>
          <span className="num-inline">{d.total ? Math.round((d.counts[i] / d.total) * 100) : 0}%</span>
        </div>
      ))}
    </div>
  );
}

function History({ rows, bodyweight }: { rows: Rows; bodyweight: boolean }) {
  const nav = useNav();
  if (!rows.length) return <Empty title="Not trained yet" />;
  const list = rows.map((r, i) => ({ r, d: sessionDeltas(r, rows[i - 1]) })).reverse();
  return (
    <section className="card">
      {list.slice(0, 60).map(({ r, d }) => (
        <button key={r.sessionId} className="hist-card" onClick={() => nav.push({ kind: 'session', id: r.sessionId })}>
          <div className="section-head tight"><span className="small">{fmtDate(r.date)}</span>{d.progressed && <span className="tag tag-rising">Progressed</span>}</div>
          <div className="set-line">
            {r.sets.map((s, j) => (
              <span key={s.id} className="set-chip">
                <span>{fmtKg(s.weight)} × {s.reps}</span>
                {d.sets[j].weight ? <span className={d.sets[j].weight! > 0 ? 'delta up' : 'delta down'}>{signed(d.sets[j].weight!, ' kg')}</span> : null}
                {d.sets[j].reps ? <span className={d.sets[j].reps! > 0 ? 'delta up' : 'delta down'}>{signed(d.sets[j].reps!)}</span> : null}
                {s.rir != null && <span className="muted tiny">{s.rir} RIR</span>}
              </span>
            ))}
          </div>
          <span className="muted tiny">{r.sets.length} sets · {fmtKg(r.tonnage)} kg volume{bodyweight ? ' (bodyweight included)' : ''}{r.bestE1rm ? ` · e1RM ${fmtKg(r.bestE1rm)}` : ''}</span>
        </button>
      ))}
      <p className="muted tiny">Each set against the same set number in the previous session. Progressed: the best e1RM beat the previous session's.</p>
    </section>
  );
}

/** One sentence from the exercise's details, e.g. "Elbow flexion, trains biceps in the lengthened position; hardest when lengthened." */
function describe(e: Exercise): string {
  const parts: string[] = [];
  const m = e.primary.map((x) => MUSCLE_LABEL[x].toLowerCase()).join(' and ');
  if (e.pattern) parts.push(PATTERNS[e.pattern]);
  if (m) parts.push(`trains ${m}${e.position ? ` in the ${POSITIONS[e.position].toLowerCase()} position` : ''}`);
  let s = parts.join(', ');
  if (e.profile) s += `${s ? '; ' : ''}hardest: ${PROFILES[e.profile].toLowerCase()}`;
  const flags = [e.unilateral && 'one side at a time', e.alternating && 'alternating', e.bodyweight && 'load includes bodyweight'].filter(Boolean);
  if (flags.length) s += `${s ? '. ' : ''}${flags.join(', ')}`;
  return s ? s.charAt(0).toUpperCase() + s.slice(1) + '.' : '';
}
