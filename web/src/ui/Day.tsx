import { mergeActivities } from '../core/cardio';
import { addDays, today } from '../core/dates';
import { dayTotals } from '../food/core';
import { dayMeals, mealEntries, remaining } from '../food/meals';
import { targetsOn } from '../food/targets';
import { DEFAULT_CONTAINERS, waterOn } from '../food/water';
import { daily, mergeWeighins, sleepByNight } from '../health/core';
import { addWater, startSession, useData } from '../store';
import { ActivityRow } from './Activity';
import { setCounts } from './History';
import { Empty, fmt1, fmtDate, fmtDuration, Icon, Page, useNav } from './kit';

/** Everything for one day, with shortcuts to log food, water or a session on it. */
export function DayPage({ date }: { date: string }) {
  const data = useData();
  const nav = useNav();
  const acts = mergeActivities(data.sessions, data.cardio, data.health, data.settings.healthSources?.exercise).filter((a) => a.date === date);
  const { setsBy, exBy } = setCounts(data.sets);
  const entries = data.food.filter((e) => e.date === date);
  const totals = dayTotals(entries);
  const goal = targetsOn(data, date);
  const water = waterOn(data.water, date);
  const weigh = mergeWeighins(data.weighins).filter((w) => w.date === date);
  const steps = daily(data.health, 'steps').get(date);
  const night = sleepByNight(data.health, data.settings.healthSources?.sleep).find((n) => n.date === date);
  const notes = [
    ...data.sessions.filter((s) => s.date === date && s.notes).map((s) => `${s.name || 'Workout'}: ${s.notes}`),
    ...data.cardio.filter((c) => c.date === date && c.note).map((c) => `Cardio: ${c.note}`),
  ];
  const future = date > today();
  return (
    <Page title={date === today() ? 'Today' : fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' })} back>
      <div className="week-nav">
        <button className="icon-btn" aria-label="Previous day" onClick={() => { nav.pop(); nav.push({ kind: 'day', date: addDays(date, -1) }); }}><Icon name="back" /></button>
        <span>{fmtDate(date, { year: 'numeric', month: 'short', day: 'numeric' })}</span>
        <button className="icon-btn flip" aria-label="Next day" onClick={() => { nav.pop(); nav.push({ kind: 'day', date: addDays(date, 1) }); }}><Icon name="back" /></button>
      </div>
      <section className="card">
        <div className="section-head tight"><h2>Training</h2></div>
        {acts.length ? <ul className="list">{acts.map((a) => (
          <li key={a.kind + (a.kind === 'session' ? a.session.id : a.kind === 'cardio' ? a.cardio.id : a.record.id)}>
            <ActivityRow act={a} showDate={false} sets={a.kind === 'session' ? setsBy.get(a.session.id) ?? 0 : undefined} exercises={a.kind === 'session' ? exBy.get(a.session.id)?.size ?? 0 : undefined} />
          </li>))}</ul> : <p className="muted small">{future ? 'Nothing planned is logged yet.' : 'No training on this day.'}</p>}
        {!future && <button className="btn ghost" onClick={() => { startSession(undefined, { date }); nav.tab('train'); }}><Icon name="plus" size={18} /> Log a workout for this day</button>}
      </section>
      <section className="card">
        <div className="section-head tight"><h2>Food</h2><span className="num-inline">{Math.round(totals.values.kcal).toLocaleString()}{goal ? ` / ${goal.kcal.toLocaleString()}` : ''} kcal</span></div>
        {goal && (() => { const r = remaining(totals.values.kcal, goal.kcal); return <p className={r.over ? 'small over-text' : 'small muted'}>{r.left.toLocaleString()} kcal {r.over ? 'over' : 'left'} · protein {fmt1(totals.values.protein)} / {goal.protein} g</p>; })()}
        {entries.length === 0 ? <p className="muted small">No food logged.</p> : (
          <ul className="list">
            {dayMeals(data.meals, date, entries).map((m) => {
              const list = mealEntries(entries, m.key);
              if (!list.length) return null;
              const t = dayTotals(list).values;
              return <li key={m.key} className="row"><span className="row-main"><span>{m.name}</span><span className="muted tiny">{list.map((e) => e.name).join(', ')}</span></span><span className="num-inline">{Math.round(t.kcal)}</span></li>;
            })}
            {entries.some((e) => e.kind === 'supplement') && <li className="row"><span className="row-main"><span>Supplements</span><span className="muted tiny">{entries.filter((e) => e.kind === 'supplement').map((e) => e.name).join(', ')}</span></span></li>}
          </ul>
        )}
        <button className="btn ghost" onClick={() => nav.push({ kind: 'food', date })}><Icon name="plus" size={18} /> Log food for this day</button>
      </section>
      <section className="card stack">
        <div className="section-head tight"><h2>Water</h2><span className="num-inline">{fmt1(water / 1000)} L</span></div>
        {!future && <div className="button-row">{(data.settings.waterContainers ?? DEFAULT_CONTAINERS).map((c) => <button key={c.name + c.ml} className="btn small" onClick={() => addWater(c.ml, date, date === today() ? Date.now() : undefined)}>+ {c.ml} ml</button>)}</div>}
      </section>
      <section className="card">
        <h2>Body and recovery</h2>
        <ul className="list">
          <li className="row"><span className="row-main">Weight</span><span className="num-inline">{weigh.length ? weigh.map((w) => `${fmt1(w.kg)} kg`).join(', ') : '–'}</span></li>
          <li className="row"><span className="row-main">Steps</span><span className="num-inline">{steps != null ? Math.round(steps).toLocaleString() : '–'}</span></li>
          <li className="row"><span className="row-main">Sleep the night before</span><span className="num-inline">{night ? fmtDuration(night.asleepMs) : '–'}</span></li>
        </ul>
      </section>
      {notes.length > 0 && <section className="card"><h2>Notes</h2>{notes.map((n, i) => <p key={i} className="small">{n}</p>)}</section>}
      {!acts.length && !entries.length && !weigh.length && steps == null && !night && <Empty title="Nothing logged on this day" />}
    </Page>
  );
}
