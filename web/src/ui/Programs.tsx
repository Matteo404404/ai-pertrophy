import { useState } from 'react';
import { addDays, today, weekStart } from '../core/dates';
import { duplicateProgram, moveSession, planStatus, plannedDays, plannedOn, programEnd, programSummary, weeklyAdherence } from '../core/program';
import { periodChanges } from '../core/training';
import type { Program, ProgressionRule } from '../core/types';
import { limitsFor } from '../core/limits';
import { deleteProgram, exerciseMap, saveProgram, sessionMap, startSession, uid, useData } from '../store';
import { DatePicker, fmt1, fmtDate, Icon, leaveGuard, Page, useLeaveGuard, useNav } from './kit';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Today's planned session from the active program, shown on the Train tab. */
export function TodayPlan() {
  const data = useData();
  const nav = useNav();
  const p = data.programs.find((x) => x.active);
  if (!p) return null;
  const t = today();
  const pl = plannedOn(p, t);
  const sum = programSummary(p, data.sessions, t);
  const template = pl && data.templates.find((x) => x.id === pl.templateId);
  const status = pl ? planStatus(pl, data.sessions, t) : null;
  const exs = exerciseMap(data);
  return (
    <section className="card">
      <div className="section-head tight">
        <h2>{p.name}</h2>
        <button className="link" onClick={() => nav.push({ kind: 'program', id: p.id })}>Edit</button>
      </div>
      {pl ? (
        <>
          <p className="small">Today, week {pl.week} of {p.weeks}{pl.deload ? ', deload: half the sets, 2 more reps in reserve' : ''}:
            {' '}<strong>{template?.name ?? 'missing template'}</strong></p>
          {template && template.items.some((i) => limitsFor(exs.get(i.exerciseId), data.limitations, t).length) &&
            <p className="warn small">This session has an exercise you marked as limited.</p>}
          {status === 'done' ? <p className="muted small">Done.</p> : template &&
            <button className="btn primary" onClick={() => startSession(template, { deload: pl.deload, programDay: pl.from ?? pl.date })}>Start {template.name}</button>}
        </>
      ) : <p className="muted small">{addDays(p.start, p.weeks * 7) <= t ? 'This program has ended.' : 'Rest day.'}</p>}
      <p className="muted tiny">{sum.done} done, {sum.missed} missed, {sum.upcoming + sum.today} to go of {sum.total} planned sessions.</p>
    </section>
  );
}

export function ProgramEditor({ id }: { id?: string }) {
  const data = useData();
  const nav = useNav();
  const existing = data.programs.find((x) => x.id === id);
  const [p, setP] = useState<Program>(existing ?? { id: uid(), name: '', start: weekStart(today()), weeks: 6, days: [], deloadWeek: null, active: true });
  const [start] = useState(() => JSON.stringify(p));
  useLeaveGuard(JSON.stringify(p) !== start);
  const exs = exerciseMap(data);
  const programExercises = [...new Set(p.days.flatMap((d) => data.templates.find((t) => t.id === d.templateId)?.items.map((i) => i.exerciseId) ?? []))];
  const setRule = (exerciseId: string, rule: ProgressionRule | null) => {
    const rules = { ...(p.rules ?? {}) };
    if (rule) rules[exerciseId] = rule; else delete rules[exerciseId];
    setP({ ...p, rules });
  };
  const setDay = (dow: number, templateId: string) =>
    setP({ ...p, days: [...p.days.filter((d) => d.dow !== dow), ...(templateId ? [{ dow, templateId }] : [])] });
  return (
    <Page title={existing ? 'Edit program' : 'New program'} back
      action={<button className="btn primary small" disabled={!p.name.trim() || !p.days.length}
        onClick={() => { leaveGuard.current = null; saveProgram({ ...p, name: p.name.trim(), start: weekStart(p.start) }); nav.pop(); }}>Save</button>}>
      {data.templates.length === 0 && <p className="small">Create templates first; a program plans templates on weekdays.</p>}
      <label className="field"><span>Name</span><input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} placeholder="Upper / lower" /></label>
      <div className="template-fields two">
        <label className="field compact"><span>Starts (week of)</span><input type="date" value={p.start} onChange={(e) => setP({ ...p, start: e.target.value || p.start })} /></label>
        <label className="field compact"><span>Weeks</span><input inputMode="numeric" value={p.weeks} onChange={(e) => setP({ ...p, weeks: Math.max(1, Math.min(52, Number(e.target.value) || 1)) })} /></label>
      </div>
      <label className="field"><span>Deload week (optional)</span>
        <select value={p.deloadWeek ?? ''} onChange={(e) => setP({ ...p, deloadWeek: e.target.value ? Number(e.target.value) : null })}>
          <option value="">None</option>
          {Array.from({ length: p.weeks }, (_, i) => <option key={i} value={i + 1}>Week {i + 1}</option>)}
        </select></label>
      {DAYS.map((d, dow) => (
        <label key={d} className="field compact"><span>{d}</span>
          <select value={p.days.find((x) => x.dow === dow)?.templateId ?? ''} onChange={(e) => setDay(dow, e.target.value)}>
            <option value="">Rest</option>
            {data.templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>
      ))}
      <label className="perm"><input type="checkbox" checked={!!p.active} onChange={(e) => setP({ ...p, active: e.target.checked })} />
        <span><span>Active</span><span className="muted tiny">The Train tab shows today's planned session.</span></span></label>
      {programExercises.length > 0 && (
        <details className="card"><summary>Progression per exercise</summary>
          <p className="muted tiny">Double progression: reps climb in the range, then the load goes up by the step. Fixed load step: the load goes up every session at the same reps. RIR ramp: reps in reserve fall from the first value in week 1 to the second in the last week before the deload.</p>
          <ul className="list">{programExercises.map((eid) => {
            const r = p.rules?.[eid];
            return (
              <li key={eid} className="stack rule-row">
                <span className="small">{exs.get(eid)?.name ?? 'Exercise'}</span>
                <div className="template-fields three">
                  <select aria-label="Rule" value={r?.kind ?? ''} onChange={(e) => setRule(eid, e.target.value === 'load' ? { kind: 'load', step: 2.5 } : e.target.value === 'rir' ? { kind: 'rir', from: 3, to: 0 } : e.target.value === 'double' ? { kind: 'double' } : null)}>
                    <option value="">Default (double)</option><option value="double">Double progression</option><option value="load">Fixed load step</option><option value="rir">RIR ramp</option>
                  </select>
                  {r?.kind === 'load' && <input aria-label="Step in kg" inputMode="decimal" value={r.step} onChange={(e) => setRule(eid, { kind: 'load', step: Number(e.target.value.replace(',', '.')) || 0 })} />}
                  {r?.kind === 'rir' && <><input aria-label="RIR in week 1" inputMode="numeric" value={r.from} onChange={(e) => setRule(eid, { ...r, from: Number(e.target.value) || 0 })} />
                    <input aria-label="RIR in the last week" inputMode="numeric" value={r.to} onChange={(e) => setRule(eid, { ...r, to: Number(e.target.value) || 0 })} /></>}
                  {r?.kind === 'double' && <><input aria-label="Lowest reps" placeholder="low" inputMode="numeric" value={r.low ?? ''} onChange={(e) => setRule(eid, { ...r, low: Number(e.target.value) || null })} />
                    <input aria-label="Highest reps" placeholder="high" inputMode="numeric" value={r.high ?? ''} onChange={(e) => setRule(eid, { ...r, high: Number(e.target.value) || null })} /></>}
                </div>
              </li>
            );
          })}</ul>
        </details>
      )}
      {existing && <ProgramCalendar p={p} onChange={setP} />}
      {existing && <ProgramReport p={existing} />}
      {existing && <button className="btn" onClick={() => { const copy = duplicateProgram(existing, uid(), today()); saveProgram(copy); nav.pop(); nav.push({ kind: 'program', id: copy.id }); }}>Duplicate program</button>}
      {existing && <button className="link danger" onClick={() => { if (confirm(`Delete program “${existing.name}”?`)) { deleteProgram(existing.id); nav.pop(); } }}>Delete program</button>}
    </Page>
  );
}

const STATUS_CLASS = { done: 'chip-good', missed: 'chip-warn', today: 'chip-neutral', upcoming: '', skipped: '' } as const;

/** Planned sessions week by week; tap one to move it to another day or skip it. Changes save with the program. */
function ProgramCalendar({ p, onChange }: { p: Program; onChange: (p: Program) => void }) {
  const data = useData();
  const t = today();
  const days = plannedDays(p);
  const adherence = weeklyAdherence(p, data.sessions, t);
  const [moving, setMoving] = useState<string | null>(null);
  const move = (to: string | null) => { if (moving) onChange(moveSession(p, moving, to)); setMoving(null); };
  return (
    <section className="card stack">
      <h2>Calendar</h2>
      {adherence.map((w) => (
        <div key={w.week} className="stack">
          <div className="section-head tight"><span className="small">Week {w.week}{p.deloadWeek === w.week ? ', deload' : ''}</span>
            <span className="muted tiny">{w.done} of {w.planned} done{w.missed ? `, ${w.missed} missed` : ''}{w.skipped ? `, ${w.skipped} skipped` : ''}</span></div>
          <div className="chips wrap">{days.filter((d) => d.week === w.week).map((d) => {
            const st = planStatus(d, data.sessions, t);
            return <button key={(d.from ?? d.date) + d.templateId} className={`chip ${STATUS_CLASS[st]}`} onClick={() => setMoving(d.date)}>
              {fmtDate(d.date, { weekday: 'short', day: 'numeric' })} {data.templates.find((x) => x.id === d.templateId)?.name ?? '?'}{st === 'skipped' ? ' (skipped)' : d.from ? ' (moved)' : ''}</button>;
          })}</div>
        </div>
      ))}
      <p className="muted tiny">Done needs a finished session of the planned template on that day; a missed day is never counted as done. Tap a session to move or skip it, then Save.</p>
      <DatePicker open={moving != null} onClose={() => setMoving(null)} title="Move session to" value={moving ?? today()} onPick={move}>
        <button className="btn" onClick={() => move(null)}>Skip this session</button>
      </DatePicker>
    </section>
  );
}

/** Adherence and e1RM change per exercise over the program, shown once it has started. */
function ProgramReport({ p }: { p: Program }) {
  const data = useData();
  const t = today();
  if (p.start > t) return null;
  const end = programEnd(p) < t ? programEnd(p) : t;
  const sum = programSummary(p, data.sessions, t);
  const changes = periodChanges(data.sets, sessionMap(data), p.start, end);
  const exs = exerciseMap(data);
  return (
    <section className="card stack">
      <h2>{programEnd(p) < t ? 'End-of-program report' : 'Report so far'}</h2>
      <p className="small">{sum.done} of {sum.done + sum.missed} sessions due were done{sum.skipped ? `, ${sum.skipped} skipped` : ''}.</p>
      <ul className="list">{changes.map((c) => (
        <li key={c.exerciseId} className="row tight-row"><span className="row-main small">{exs.get(c.exerciseId)?.name ?? 'Exercise'}</span>
          <span className="small">{c.changePct >= 0 ? '+' : '−'}{fmt1(Math.abs(c.changePct))}% e1RM</span><span className="muted tiny">{c.sessions} sessions</span></li>))}</ul>
      {!changes.length && <p className="muted tiny">Exercise changes need two sessions of an exercise in the program.</p>}
    </section>
  );
}

export function ProgramsRow() {
  const data = useData();
  const nav = useNav();
  return (
    <>
      {data.programs.filter((p) => !p.active).map((p) => (
        <button key={p.id} className="row nav-row" onClick={() => nav.push({ kind: 'program', id: p.id })}>
          <span className="row-main"><span>{p.name}</span><span className="muted small">Inactive program</span></span><Icon name="chevron" size={18} />
        </button>
      ))}
      <button className="row nav-row" onClick={() => nav.push({ kind: 'program' })}>
        <span className="row-main"><span>New program</span><span className="muted small">Weeks of planned sessions from your templates</span></span>
        <Icon name="chevron" size={18} />
      </button>
    </>
  );
}
