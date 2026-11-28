import { useMemo, useState } from 'react';
import { addDays, today, weekStart } from '../core/dates';
import { activePhase } from '../core/phase';
import { density, muscleBalance, muscleTarget, periodChanges, periodStart, recordTimeline, REP_BANDS, RIR_BANDS, weekStreak, weeklyStats, type WeekStats } from '../core/training';
import { MUSCLE_LABEL, MUSCLES, type Muscle } from '../core/types';
import { exerciseMap, sessionMap, useData } from '../store';
import { CalendarHeat, TimeChart } from './charts';
import { RecordTimeline } from './Records';
import { Empty, fmt1, fmtDate, fmtKg, Segmented, useNav } from './kit';

const DAY = 86_400_000;
export const toX = (d: string) => Math.round(Date.parse(d + 'T00:00:00Z') / DAY);
export const xLabel = (x: number) => fmtDate(new Date(x * DAY).toISOString().slice(0, 10), { day: 'numeric', month: 'short' });
type Period = '4w' | 'phase' | '3m' | 'year';

/** Progress, Training: volume, frequency, intensity, density, the period summary and week and month reviews. */
export function TrainingAnalytics() {
  const data = useData();
  const nav = useNav();
  const t = today();
  const phase = activePhase(data.phases, t);
  const [period, setPeriod] = useState<Period>('4w');
  const [metric, setMetric] = useState<'hardSets' | 'tonnage' | 'reps'>('hardSets');
  const [muscle, setMuscle] = useState<Muscle | ''>('');
  const from = period === 'phase' && phase ? phase.start : periodStart(period === 'phase' ? '4w' : period, t);
  const sessions = useMemo(() => sessionMap(data), [data]);
  const exercises = useMemo(() => exerciseMap(data), [data]);
  const weeks = useMemo(() => weeklyStats(data.sets, sessions, exercises, from, t), [data.sets, sessions, exercises, from, t]);
  const changes = useMemo(() => periodChanges(data.sets, sessions, from, t), [data.sets, sessions, from, t]);
  const target = muscleTarget(phase);
  const balance = muscleBalance(weeks, target);
  const finished = data.sessions.filter((s) => s.endedAt != null && !s.deleted);
  const weekTarget = phase?.goals.sessionsPerWeek ?? data.settings.sessionsPerWeek ?? null;
  const streak = weekTarget ? weekStreak(finished.map((s) => s.date), weekTarget, t) : null;
  if (!finished.length) return <Empty title="No training yet">Log a workout and the analysis starts here.</Empty>;
  const val = (w: WeekStats) => (muscle ? (metric === 'hardSets' ? w.muscleSets[muscle] ?? 0 : 0) : w[metric]);
  const counted = (key: 'rir' | 'repRange') => weeks.reduce((acc, w) => { for (const [k, v] of Object.entries(w[key])) acc[k] = (acc[k] ?? 0) + v; return acc; }, {} as Record<string, number>);
  const rir = counted('rir'), reps = counted('repRange');
  const totalRir = Object.values(rir).reduce((a, b) => a + b, 0), totalReps = Object.values(reps).reduce((a, b) => a + b, 0);
  const inPeriod = finished.filter((s) => s.date >= from).sort((a, b) => a.startedAt - b.startedAt);
  const dens = inPeriod.map((s) => ({ s, d: density(s, data.sets) })).filter((x) => x.d.minutesPerSet != null);
  const perDay = new Map<string, number>();
  for (const st of data.sets) { const d = sessions.get(st.sessionId)?.date; if (st.done && d) perDay.set(d, (perDay.get(d) ?? 0) + 1); }
  const verdicts = { progressed: changes.filter((c) => c.verdict === 'progressed'), stalled: changes.filter((c) => c.verdict === 'stalled'), regressed: changes.filter((c) => c.verdict === 'regressed') };
  return (
    <div className="stack">
      <Segmented label="Period" value={period} onChange={setPeriod} options={[['4w', '4 weeks'], ['phase', phase ? 'Phase' : 'Phase (none)'], ['3m', '3 months'], ['year', 'Year']]} />
      <Reviews />
      <section className="card stack">
        <h2>Summary since {fmtDate(from, { day: 'numeric', month: 'short' })}</h2>
        <div className="stat-grid three">
          <div><span className="num-inline good">{verdicts.progressed.length}</span><span className="tiny muted">progressed</span></div>
          <div><span className="num-inline">{verdicts.stalled.length}</span><span className="tiny muted">stalled</span></div>
          <div><span className="num-inline over-text">{verdicts.regressed.length}</span><span className="tiny muted">regressed</span></div>
        </div>
        <details><summary className="small">Exercises</summary>
          <ul className="list">{changes.map((c) => (
            <li key={c.exerciseId}><button className="row tight-row" onClick={() => nav.push({ kind: 'exercise', id: c.exerciseId })}>
              <span className="row-main small">{exercises.get(c.exerciseId)?.name ?? 'Exercise'}<span className="muted tiny"> · {c.sessions} sessions</span></span>
              <span className={c.verdict === 'regressed' ? 'small over-text' : 'small'}>{c.changePct >= 0 ? '+' : '−'}{fmt1(Math.abs(c.changePct))}%</span>
              <span className="muted tiny">{fmtKg(c.first)} → {fmtKg(c.last)}</span></button></li>))}</ul>
        </details>
        <p className="muted tiny">Best e1RM (Epley on reps + RIR) of the first and the last session in the period; within ±1% is stalled. Exercises with fewer than 2 sessions in the period are left out.</p>
        {balance.length > 0 && <>
          <h2 className="month">Muscles against {target[0]}-{target[1]} sets a week</h2>
          <ul className="list">{balance.map((b) => (
            <li key={b.muscle}><button className="row tight-row" onClick={() => nav.push({ kind: 'muscle', id: b.muscle })}>
              <span className="row-main small">{MUSCLE_LABEL[b.muscle]}</span><span className="num-inline small">{fmt1(b.perWeek)}</span>
              <span className={b.status === 'in' ? 'chipstat chip-good' : 'chipstat chip-neutral'}>{b.status === 'in' ? 'in range' : b.status}</span></button></li>))}</ul>
          <p className="muted tiny">Mean weekly hard sets (primary 1, secondary 0.5). The band is the common practice range for the phase type ({phase ? phase.type : 'no phase: hypertrophy'}), not a personal target.</p>
        </>}
      </section>
      <section className="card stack">
        <h2>Volume</h2>
        <Segmented label="Measure" value={metric} onChange={setMetric} options={[['hardSets', 'Hard sets'], ['tonnage', 'Tonnage'], ['reps', 'Reps']]} />
        {metric === 'hardSets' && <label className="field compact"><span>Muscle</span>
          <select value={muscle} onChange={(e) => setMuscle(e.target.value as Muscle | '')}><option value="">All muscles</option>{MUSCLES.map((m) => <option key={m} value={m}>{MUSCLE_LABEL[m]}</option>)}</select></label>}
        <TimeChart label="Weekly volume" series={[{ kind: 'bar', points: weeks.map((w) => ({ x: toX(w.week), y: val(w) })), label: metric === 'tonnage' ? 'kg' : metric === 'reps' ? 'reps' : 'sets' }]}
          refs={muscle && metric === 'hardSets' ? [{ y: target[0], label: `${target[0]}` }, { y: target[1], label: `${target[1]}` }] : []}
          xLabel={xLabel} yZero barWidth={5} minSpan={28} yFmt={(y) => (metric === 'tonnage' ? `${Math.round(y / 100) / 10}t` : String(Math.round(y)))} />
        <p className="muted tiny">Hard sets are done sets at 4 RIR or closer (or without RIR). Tonnage is load × reps, bodyweight included for bodyweight exercises.</p>
      </section>
      <section className="card stack">
        <h2>Frequency</h2>
        <TimeChart label="Sessions per week" series={[{ kind: 'bar', points: weeks.map((w) => ({ x: toX(w.week), y: w.sessions })), label: 'sessions' }]}
          refs={weekTarget ? [{ y: weekTarget, label: `target ${weekTarget}` }] : []} xLabel={xLabel} yZero minSpan={28} yFmt={(y) => String(Math.round(y))} />
        {streak ? <p className="small">Streak: {streak.current} week{streak.current === 1 ? '' : 's'} in a row with {weekTarget}+ sessions (best {streak.best}). The current week counts once it reaches the target.</p>
          : <p className="muted tiny">Set sessions per week in a phase to see streaks.</p>}
        <h2 className="month">Days per week each muscle is trained</h2>
        <ul className="list">{MUSCLES.map((m) => ({ m, v: weeks.reduce((a, w) => a + (w.muscleDays[m] ?? 0), 0) / Math.max(1, weeks.length) })).filter((x) => x.v > 0)
          .sort((a, b) => b.v - a.v).map(({ m, v }) => <li key={m} className="row tight-row"><span className="row-main small">{MUSCLE_LABEL[m]}</span><span className="num-inline small">{fmt1(v)}</span></li>)}</ul>
        <CalendarHeat counts={perDay} end={t} weeks={26} />
      </section>
      <section className="card stack">
        <h2>Intensity</h2>
        <Dist title="Sets by reps in reserve" bands={RIR_BANDS.map((b) => b[0])} counts={rir} total={totalRir} note={weeks.reduce((a, w) => a + w.rirUnknown, 0)} />
        <TimeChart label="Share of sets at 0-2 RIR" series={[{ kind: 'line', points: weeks.filter((w) => w.rir['0'] + w.rir['1-2'] + w.rir['3-4'] + w.rir['5+'] > 0)
          .map((w) => ({ x: toX(w.week), y: (100 * (w.rir['0'] + w.rir['1-2'])) / (w.rir['0'] + w.rir['1-2'] + w.rir['3-4'] + w.rir['5+']) })), label: '%' }]}
          xLabel={xLabel} minSpan={28} yFmt={(y) => `${Math.round(y)}%`} height={150} />
        <Dist title="Sets by rep range" bands={REP_BANDS.map((b) => b[0])} counts={reps} total={totalReps} />
        <p className="muted tiny">Sets without RIR are left out of the RIR bands. The line shows, per week, the share of sets with RIR logged that were 0-2 from failure.</p>
      </section>
      <section className="card stack">
        <h2>Density</h2>
        {dens.length >= 2 ? <>
          <TimeChart label="Minutes per set" series={[{ kind: 'line', points: dens.map(({ s, d }) => ({ x: toX(s.date), y: d.minutesPerSet! })), label: 'min/set' },
            { kind: 'dots', tone: 'cool', points: dens.filter((x) => x.d.medianRestSec != null).map(({ s, d }) => ({ x: toX(s.date), y: d.medianRestSec! / 60 })), label: 'median rest min' }]}
            xLabel={xLabel} minSpan={14} yFmt={(y) => fmt1(y)} height={160} />
          <p className="muted tiny">Line: session minutes divided by done sets. Dots: median gap between checked sets, pauses over 15 minutes left out.</p>
        </> : <p className="muted small">Density needs two sessions with a start and end time in the period.</p>}
      </section>
      <section className="card stack">
        <h2>Records timeline</h2>
        <RecordTimeline since={from} limit={30} />
      </section>
    </div>
  );
}

function Dist({ title, bands, counts, total, note }: { title: string; bands: string[]; counts: Record<string, number>; total: number; note?: number }) {
  return (
    <div className="stack">
      <span className="small">{title}</span>
      {total === 0 ? <p className="muted tiny">No sets.</p> : bands.map((b) => (
        <div key={b} className="dist-row"><span className="small">{b}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${(100 * (counts[b] ?? 0)) / total}%` }} /></span>
          <span className="small num-inline">{Math.round((100 * (counts[b] ?? 0)) / total)}%</span></div>
      ))}
      {note ? <span className="muted tiny">{note} sets without RIR not counted.</span> : null}
    </div>
  );
}

/** This week against last week, this month against last month. */
function Reviews() {
  const data = useData();
  const t = today();
  const sessions = useMemo(() => sessionMap(data), [data]);
  const exercises = useMemo(() => exerciseMap(data), [data]);
  const events = useMemo(() => recordTimeline(data.sets, sessions), [data.sets, sessions]);
  const card = (title: string, a: [string, string], b: [string, string]) => {
    const sum = (r: [string, string]) => {
      const w = weeklyStats(data.sets, sessions, exercises, r[0], r[1]);
      return { sessions: w.reduce((x, y) => x + y.sessions, 0), sets: w.reduce((x, y) => x + y.hardSets, 0), tonnage: w.reduce((x, y) => x + y.tonnage, 0), records: events.filter((e) => e.date >= r[0] && e.date <= r[1]).length };
    };
    const now = sum(a), before = sum(b);
    const d = (x: number, y: number) => (y ? ` (${x >= y ? '+' : '−'}${Math.abs(Math.round(x - y)).toLocaleString()})` : '');
    return (
      <section className="card">
        <h2>{title}</h2>
        <div className="stat-grid">
          <div><span className="num-inline">{now.sessions}{d(now.sessions, before.sessions)}</span><span className="tiny muted">sessions</span></div>
          <div><span className="num-inline">{now.sets}{d(now.sets, before.sets)}</span><span className="tiny muted">hard sets</span></div>
          <div><span className="num-inline">{Math.round(now.tonnage).toLocaleString()} kg</span><span className="tiny muted">tonnage{d(now.tonnage, before.tonnage)}</span></div>
          <div><span className="num-inline">{now.records}</span><span className="tiny muted">records beaten</span></div>
        </div>
      </section>
    );
  };
  const mon = weekStart(t), m1 = t.slice(0, 8) + '01';
  const pm = new Date(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 2, 1);
  const pm1 = `${pm.getFullYear()}-${String(pm.getMonth() + 1).padStart(2, '0')}-01`;
  return (
    <>
      {card('This week', [mon, t], [addDays(mon, -7), addDays(mon, -1)])}
      {card(fmtDate(t, { month: 'long' }), [m1, t], [pm1, addDays(m1, -1)])}
      <p className="muted tiny">In brackets: change against last week and last month (whole periods, so early in a week or month the numbers are lower).</p>
    </>
  );
}
