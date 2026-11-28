import { useState } from 'react';
import { addDays, today, weekStart } from '../core/dates';
import { planStatus, plannedOn, programSummary } from '../core/program';
import type { Program } from '../core/types';
import { limitsFor } from '../core/limits';
import { deleteProgram, exerciseMap, saveProgram, startSession, uid, useData } from '../store';
import { Icon, Page, useNav } from './kit';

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
            <button className="btn primary" onClick={() => startSession(template, { deload: pl.deload })}>Start {template.name}</button>}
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
  const setDay = (dow: number, templateId: string) =>
    setP({ ...p, days: [...p.days.filter((d) => d.dow !== dow), ...(templateId ? [{ dow, templateId }] : [])] });
  return (
    <Page title={existing ? 'Edit program' : 'New program'} back
      action={<button className="btn primary small" disabled={!p.name.trim() || !p.days.length}
        onClick={() => { saveProgram({ ...p, name: p.name.trim(), start: weekStart(p.start) }); nav.pop(); }}>Save</button>}>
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
      {existing && <button className="link danger" onClick={() => { if (confirm(`Delete program “${existing.name}”?`)) { deleteProgram(existing.id); nav.pop(); } }}>Delete program</button>}
    </Page>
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
