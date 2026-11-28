import { useMemo, useState } from 'react';
import { calorieChip, cardOrder, CARDS, goalChip, lastTraining, macroChip, weightChip, type CardId, type Chip } from '../core/dashboard';
import { addDays, today, weekStart } from '../core/dates';
import { bodyweightTrend, weeklyRate } from '../core/metrics';
import { activePhase, weeklyGoals } from '../core/phase';
import { adaptiveExpenditure, dayTotals, estimatedExpenditure } from '../food/core';
import { targetsFor } from '../food/targets';
import { daily, mergeWeighins, sleepByNight } from '../health/core';
import { saveSettings, scheduleTemplate, useData } from '../store';
import { fmt1, fmtDate, fmtDuration, Icon, Num, Page, plural, useNav } from './kit';
import { phaseTitle } from './Phases';
import { Calendar } from './Calendar';
import { RecordTimeline } from './Records';
import { cardioMinutesBetween, mergeActivities } from '../core/cardio';
import { dayMeals, mealEntries } from '../food/meals';

const LABEL: Record<CardId, string> = {
  training: 'Training', records: 'New records', food: 'Food today', calories: 'Calories', macros: 'Macros', weight: 'Bodyweight', steps: 'Steps', cardio: 'Cardio', goals: 'Goals', sleep: 'Sleep',
};

function ChipView({ chip }: { chip: Chip | null }) {
  return chip ? <span className={`chipstat chip-${chip.tone}`}>{chip.text}</span> : null;
}

function Card({ title, chip, children, onOpen }: { title: string; chip?: Chip | null; children: React.ReactNode; onOpen?: () => void }) {
  return (
    <section className="card dash-card" onClick={onOpen} role={onOpen ? 'button' : undefined}>
      <div className="section-head tight"><h2>{title}</h2><ChipView chip={chip ?? null} /></div>
      {children}
    </section>
  );
}

export function HomeTab() {
  const data = useData();
  const nav = useNav();
  const [editing, setEditing] = useState(false);
  const t = today();
  const phase = activePhase(data.phases, t);
  const weighins = useMemo(() => mergeWeighins(data.weighins), [data.weighins]);
  const trend = useMemo(() => bodyweightTrend(weighins), [weighins]);
  const rate = weeklyRate(trend);
  const kg = trend.at(-1)?.trend ?? null;
  const steps = useMemo(() => daily(data.health, 'steps'), [data.health]);
  const nights = useMemo(() => sleepByNight(data.health, data.settings.healthSources?.sleep), [data.health, data.settings.healthSources]);
  const totals = dayTotals(data.food.filter((f) => f.date === t));
  const adaptive = useMemo(() => adaptiveExpenditure(data.food, weighins, t), [data.food, weighins, t]);
  const profile = data.settings.profile;
  const expenditure = adaptive.ok ? adaptive.tdee : profile && kg ? estimatedExpenditure(profile, kg) : null;
  const goal = profile && kg && expenditure ? targetsFor(expenditure, profile, kg, phase, data.settings.fatShare ?? 0.25) : null;
  const training = lastTraining(data.sessions, data.sets);
  const mon = weekStart(t);
  const acts = useMemo(() => mergeActivities(data.sessions, data.cardio, data.health, data.settings.healthSources?.exercise), [data.sessions, data.cardio, data.health, data.settings.healthSources]);
  // Each session once: logged cardio, plus Health Connect cardio not merged into it; strength and yoga never count.
  const cardioMin = cardioMinutesBetween(acts, mon, addDays(mon, 6));
  const todayFood = data.food.filter((f) => f.date === t);
  const goals = phase ? weeklyGoals(phase, data, t, rate, steps) : [];
  const order = cardOrder(data.settings.dashboard);

  const cards: Record<CardId, React.ReactNode> = {
    training: training ? (
      <Card title={training.session.date === t ? "Today's training" : 'Last training'} onOpen={() => nav.push({ kind: 'session', id: training.session.id })}
        chip={training.changePct == null ? null : { text: `${training.changePct >= 0 ? '+' : ''}${fmt1(training.changePct)}% volume`, tone: training.changePct >= 0 ? 'good' : 'neutral' }}>
        <p className="small"><strong>{training.session.name || 'Workout'}</strong> · {fmtDate(training.session.date)}</p>
        <p className="muted small">{plural(training.sets, 'set')} · {plural(training.exercises, 'exercise')} · {fmtDuration(training.minutes * 60000)}
          {training.previous ? ` · vs ${fmtDate(training.previous.date, { day: 'numeric', month: 'short' })}` : ''}</p>
        {training.session.templateId && <button className="btn ghost small" onClick={(e) => {
          e.stopPropagation();
          const d = prompt('Schedule again on (YYYY-MM-DD)', addDays(t, 7));
          if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) scheduleTemplate(training.session.templateId!, d);
        }}>Schedule again</button>}
      </Card>
    ) : <Card title="Training"><p className="muted small">No finished workout yet.</p></Card>,
    calories: (
      <Card title="Calories" chip={goal ? calorieChip(totals.values.kcal, goal.kcal, true) : null}>
        <Num value={Math.round(totals.values.kcal).toLocaleString()} unit={goal ? `of ${goal.kcal.toLocaleString()} kcal` : 'kcal'} size="md" />
        {!goal && <p className="muted tiny">Set your profile in Food for a target.</p>}
      </Card>
    ),
    macros: (
      <Card title="Macros">
        {(['protein', 'carbs', 'fat'] as const).map((k) => {
          const target = goal?.[k];
          const v = totals.values[k];
          return (
            <div key={k} className="macro-bar">
              <span className="small">{k === 'carbs' ? 'Carbohydrate' : k[0].toUpperCase() + k.slice(1)}</span>
              <span className="bar-track"><span className="bar-fill" style={{ width: `${target ? Math.min(100, (v / target) * 100) : 0}%` }} /></span>
              <span className="small num-inline">{Math.round(v)}{target ? ` / ${target}` : ''} g</span>
              {target ? <ChipView chip={macroChip(v, target)} /> : <span />}
            </div>
          );
        })}
      </Card>
    ),
    weight: (
      <Card title="Bodyweight" chip={weightChip(rate, phase?.goals.weightRatePerWeek)}>
        {kg ? <><Num value={fmt1(kg)} unit="kg trend" size="md" />
          <p className="muted small">{rate == null ? 'A weekly rate needs a week of weigh-ins.' : `${rate >= 0 ? '+' : '−'}${Math.abs(rate).toFixed(2)} kg per week`}
            {phase?.goals.weightRatePerWeek != null ? ` · goal ${phase.goals.weightRatePerWeek} kg per week` : ''}</p></>
          : <p className="muted small">No weigh-ins yet.</p>}
      </Card>
    ),
    steps: (
      <Card title="Steps" chip={phase?.goals.stepsPerDay && steps.has(t) ? goalChip(steps.get(t)!, phase.goals.stepsPerDay) : null}>
        <Num value={steps.has(t) ? Math.round(steps.get(t)!).toLocaleString() : '–'} unit={phase?.goals.stepsPerDay ? `of ${phase.goals.stepsPerDay.toLocaleString()}` : 'today'} size="md" />
      </Card>
    ),
    cardio: (
      <Card title="Cardio this week" chip={phase?.goals.cardioMinPerWeek ? goalChip(cardioMin, phase.goals.cardioMinPerWeek, ' min') : null}>
        <Num value={String(cardioMin)} unit={phase?.goals.cardioMinPerWeek ? `of ${phase.goals.cardioMinPerWeek} min` : 'min'} size="md" />
      </Card>
    ),
    goals: (
      <Card title="Goals this week" chip={goals.length ? { text: `${goals.filter((g) => g.met).length} of ${goals.length} met`, tone: goals.every((g) => g.met) ? 'good' : 'neutral' } : null}
        onOpen={() => nav.push({ kind: 'phases' })}>
        {goals.length ? <ul className="list">{goals.map((g) => (
          <li key={g.key} className="row tight-row"><span className="row-main small">{g.label}</span>
            <span className="small num-inline">{g.actual == null ? '–' : fmt1(g.actual)} / {g.target}{g.unit ? ` ${g.unit}` : ''}</span>
            <span className={g.met ? 'chipstat chip-good' : 'chipstat chip-neutral'}>{g.met == null ? 'No data' : g.met ? 'Met' : 'Not yet'}</span></li>))}</ul>
          : <p className="muted small">Set goals in a phase.</p>}
      </Card>
    ),
    records: (
      <Card title="New records" onOpen={() => nav.tab('progress')}>
        <RecordTimeline since={addDays(t, -14)} limit={4} />
      </Card>
    ),
    food: (
      <Card title="Food today" onOpen={() => nav.push({ kind: 'food', date: t })}>
        {todayFood.length ? <ul className="list">{dayMeals(data.meals, t, todayFood).map((m) => {
          const list = mealEntries(todayFood, m.key);
          return list.length ? <li key={m.key} className="row tight-row"><span className="row-main small">{m.name}</span><span className="small num-inline">{Math.round(dayTotals(list).values.kcal)} kcal</span></li> : null;
        })}</ul> : <p className="muted small">Nothing logged yet today. Tap to log food.</p>}
      </Card>
    ),
    sleep: (
      <Card title="Sleep">
        {nights.length ? <>
          <Num value={`${Math.floor(nights[0].asleepMs / 3_600_000)} h ${String(Math.round((nights[0].asleepMs % 3_600_000) / 60000)).padStart(2, '0')}`} size="md" />
          <div className="mini-bars" aria-label="Sleep, last 7 nights">
            {Array.from({ length: 7 }, (_, i) => addDays(t, i - 6)).map((d) => {
              const n = nights.find((x) => x.date === d);
              return <span key={d} title={d} style={{ height: `${n ? Math.min(100, (n.asleepMs / 3_600_000 / 10) * 100) : 0}%` }} />;
            })}
          </div>
        </> : <p className="muted small">No sleep data. It comes from Health Connect on the phone.</p>}
      </Card>
    ),
  };

  return (
    <Page title="Home" action={<button className="link" onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit'}</button>}>
      <Calendar />
      {phase && <button className="phase-banner" onClick={() => nav.push({ kind: 'phases' })}>{phaseTitle(phase)}</button>}
      {editing ? <CardEditor /> : order.map((c) => <div key={c}>{cards[c]}</div>)}
    </Page>
  );
}


function CardEditor() {
  const data = useData();
  const saved = data.settings.dashboard ?? { order: [...CARDS], hidden: [] };
  const order = [...cardOrder({ order: saved.order, hidden: [] })];
  const save = (o: string[], h: string[]) => saveSettings({ dashboard: { order: o, hidden: h } });
  return (
    <ul className="list">
      {order.map((c, i) => (
        <li key={c} className="row">
          <label className="perm row-main"><input type="checkbox" checked={!saved.hidden.includes(c)}
            onChange={(e) => save(order, e.target.checked ? saved.hidden.filter((x) => x !== c) : [...saved.hidden, c])} /><span>{LABEL[c]}</span></label>
          <button className="icon-btn" aria-label={`Move ${LABEL[c]} up`} disabled={i === 0}
            onClick={() => { const o = [...order]; [o[i - 1], o[i]] = [o[i], o[i - 1]]; save(o, saved.hidden); }}><Icon name="back" size={18} /></button>
          <button className="icon-btn flip" aria-label={`Move ${LABEL[c]} down`} disabled={i === order.length - 1}
            onClick={() => { const o = [...order]; [o[i + 1], o[i]] = [o[i], o[i + 1]]; save(o, saved.hidden); }}><Icon name="back" size={18} /></button>
        </li>
      ))}
    </ul>
  );
}
