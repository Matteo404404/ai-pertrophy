import { useEffect, useMemo, useState } from 'react';
import { today, weekStart } from '../core/dates';
import { isHardSet, isRepPR } from '../core/metrics';
import { parseRange, ruleSuggestion } from '../core/progression';
import { plannedOn } from '../core/program';
import { suggestHold } from '../core/training';
import { RecordsCard } from './Records';
import { itemLabels } from '../core/template';
import { DEFAULT_PROGRESSION, MUSCLE_LABEL, SET_METHODS, type Session, type SetEntry, type Template } from '../core/types';
import {
  activeSession, addSet, deleteSchedule, deleteSession, deleteSet, deleteTemplate, exerciseMap, finishSession, lastSetsFor,
  removeExerciseFromSession, saveTemplate, sessionMap, startSession, uid, updateSession, updateSet, useData,
} from '../store';
import { ExercisePicker } from './ExercisePicker';
import { ProgramsRow, TodayPlan } from './Programs';
import { CheckInAfter, CheckInBefore } from './CheckIn';
import { LimitWarning } from './Limits';
import { addMedia, removeMedia } from '../media';
import { Empty, fmtDuration, fmtKg, Icon, leaveGuard, Num, Page, plural, Sheet, useLeaveGuard, useNav } from './kit';
import { useRest } from './rest';

export function TrainTab() {
  const data = useData();
  const active = activeSession(data);
  return active ? <SessionScreen session={active} /> : <TrainHome />;
}

function TrainHome() {
  const data = useData();
  const nav = useNav();
  const sessions = sessionMap(data);
  const monday = weekStart(today());
  const weekSessions = data.sessions.filter((s) => s.endedAt != null && weekStart(s.date) === monday).length;
  const weekSets = data.sets.filter((s) => isHardSet(s) && weekStart(sessions.get(s.sessionId)?.date ?? '1970-01-01') === monday).length;
  const templates = [...data.templates].sort((a, b) => (a.folder ?? '').localeCompare(b.folder ?? '') || a.name.localeCompare(b.name));
  return (
    <Page title="Train" action={<button className="icon-btn" aria-label="Settings" onClick={() => nav.push({ kind: 'settings' })}><Icon name="settings" /></button>}>
      <section className="card hero">
        <div className="hero-stats">
          <div><Num value={String(weekSessions)} /><span className="muted">sessions this week</span></div>
          <div><Num value={String(weekSets)} /><span className="muted">hard sets</span></div>
        </div>
        <button className="btn primary big" onClick={() => startSession()}>Start empty workout</button>
      </section>

      <TodayPlan />

      <div className="section-head">
        <h2>Templates</h2>
        <button className="link" onClick={() => nav.push({ kind: 'template' })}>New</button>
      </div>
      {templates.length === 0 && <Empty title="No templates yet">Save a finished session as a template, or create one.</Empty>}
      <ScheduledToday />
      <ul className="list">
        {templates.map((t, i) => (
          <li key={t.id} className="row">
            {t.folder && t.folder !== templates[i - 1]?.folder && <span className="sr-only">{t.folder}</span>}
            <button className="row-main" onClick={() => nav.push({ kind: 'breakdown', id: t.id })}>
              <span>{t.folder ? <span className="muted small">{t.folder} / </span> : null}{t.name}{t.tag && <span className="tag">{t.tag}</span>}</span>
              <span className="muted small">{plural(t.items.length, 'exercise')} · {plural(t.items.reduce((a, i) => a + i.sets, 0), 'set')}</span>
            </button>
            <button className="icon-btn" aria-label={`Edit ${t.name}`} onClick={() => nav.push({ kind: 'template', id: t.id })}><Icon name="settings" size={18} /></button>
            <button className="btn small" onClick={() => startSession(t)}>Start</button>
          </li>
        ))}
      </ul>

      <button className="row nav-row" onClick={() => nav.push({ kind: 'phases' })}>
        <span className="row-main"><span>Phases and goals</span><span className="muted small">Roadmap with weekly goals</span></span>
        <Icon name="chevron" size={18} />
      </button>
      <ProgramsRow />
      <button className="row nav-row" onClick={() => nav.push({ kind: 'limits' })}>
        <span className="row-main"><span>Injuries and limits</span><span className="muted small">{plural(data.limitations.filter((l) => !l.to || l.to >= today()).length, 'active limitation')}</span></span>
        <Icon name="chevron" size={18} />
      </button>
      <button className="row nav-row" onClick={() => nav.push({ kind: 'history' })}>
        <span className="row-main"><span>History</span><span className="muted small">{plural(data.sessions.filter((s) => s.endedAt != null).length, 'finished workout')}</span></span>
        <Icon name="chevron" size={18} />
      </button>
      <button className="row nav-row" onClick={() => nav.push({ kind: 'calculators' })}>
        <span className="row-main"><span>Calculators</span><span className="muted small">1RM, plates, warm-up</span></span>
        <Icon name="chevron" size={18} />
      </button>
      <button className="row nav-row" onClick={() => nav.push({ kind: 'library' })}>
        <span className="row-main"><span>Exercise library</span><span className="muted small">Records, history and muscles per exercise</span></span>
        <Icon name="chevron" size={18} />
      </button>
    </Page>
  );
}

function useElapsed(start: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return fmtDuration(now - start);
}

function SessionScreen({ session }: { session: Session }) {
  const data = useData();
  const nav = useNav();
  const rest = useRest();
  const [picking, setPicking] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const elapsed = useElapsed(session.startedAt);
  const sets = data.sets.filter((s) => s.sessionId === session.id).sort((a, b) => a.order - b.order);
  const exerciseIds = [...new Set(sets.map((s) => s.exerciseId))];
  const doneCount = sets.filter((s) => s.done).length;
  return (
    <Page
      title={<input className="title-input" value={session.name ?? ''} placeholder="Workout" aria-label="Workout name"
        onChange={(e) => updateSession(session.id, { name: e.target.value || null })} />}
      action={<button className="btn primary small" onClick={() => {
        if (doneCount === 0) {
          if (!confirm('No sets are checked. Discard this workout?')) return;
          finishSession(session.id);
          return rest.stop();
        }
        setFinishing(true);
      }}>Finish</button>}
    >
      <p className="muted small session-meta">{elapsed} · {doneCount} of {sets.length} sets done</p>
      {data.gyms.length > 0 && <label className="field compact"><span>Gym</span>
        <select value={session.gymId ?? ''} onChange={(e) => updateSession(session.id, { gymId: e.target.value || null })}>
          <option value="">Not set</option>{data.gyms.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
      <CheckInBefore session={session} muscles={[...new Set(exerciseIds.flatMap((id) => exerciseMap(data).get(id)?.primary ?? []))]} />
      {exerciseIds.length === 0 && <Empty title="Add your first exercise" />}
      {exerciseIds.map((id) => (
        <ExerciseBlock key={id} session={session} exerciseId={id} sets={sets.filter((s) => s.exerciseId === id)} />
      ))}
      <button className="btn big" onClick={() => setPicking(true)}><Icon name="plus" size={18} /> Add exercise</button>
      <NoteField label="Session notes" placeholder="Session notes" value={session.notes ?? ''} onSave={(v) => updateSession(session.id, { notes: v || null })} />
      <button className="link danger" onClick={() => confirm('Delete this workout and all its sets?') && deleteSession(session.id)}>Discard workout</button>
      <Sheet open={picking} onClose={() => setPicking(false)} title="Add exercise">
        <ExercisePicker onPick={(e) => { addSet(session.id, e.id); setPicking(false); }} />
      </Sheet>
      <Sheet open={finishing} onClose={() => setFinishing(false)} title="How did it go?">
        <CheckInAfter session={session} onDone={() => { setFinishing(false); finishSession(session.id); rest.stop(); nav.push({ kind: 'session', id: session.id }); }} />
      </Sheet>
    </Page>
  );
}

function ExerciseBlock({ session, exerciseId, sets }: { session: Session; exerciseId: string; sets: SetEntry[] }) {
  const data = useData();
  const nav = useNav();
  const ex = exerciseMap(data).get(exerciseId);
  const last = useMemo(() => lastSetsFor(exerciseId, session.id), [data.sets, exerciseId, session.id]);
  const earlier = useMemo(() => data.sets.filter((s) => s.exerciseId === exerciseId && s.sessionId !== session.id), [data.sets, exerciseId, session.id]);
  const pg = data.settings.progression ?? DEFAULT_PROGRESSION;
  const item = data.templates.find((t) => t.id === session.templateId)?.items.find((i) => i.exerciseId === exerciseId);
  const range = parseRange(item?.reps) ?? [pg.low, pg.high];
  const rirTarget = item?.rir ?? pg.rir;
  // The active program that plans this template on this day sets the week and the rule.
  const program = data.programs.find((p) => p.active && session.templateId && plannedOn(p, session.date)?.templateId === session.templateId);
  const planned = program ? plannedOn(program, session.date) : null;
  const rule = program?.rules?.[exerciseId];
  const ctx = program && planned ? { week: planned.week, weeks: program.weeks, deloadWeek: program.deloadWeek } : null;
  const hold = !!ex?.hold;
  const suggestion = hold ? null : ruleSuggestion(rule, last, range, rirTarget, pg.step, ctx);
  const holdNext = hold ? suggestHold(last, item?.holdSec) : null;
  const [records, setRecords] = useState(false);
  const lastSession = last[0] && data.sessions.find((s) => s.id === last[0].sessionId);
  const lastDate = lastSession?.date;
  const lastNote = lastSession?.exerciseNotes?.[exerciseId];
  return (
    <section className="card exercise">
      <header className="exercise-head">
        <button className="exercise-name" onClick={() => nav.push({ kind: 'exercise', id: exerciseId })}>
          {ex?.name ?? 'Unknown exercise'}
        </button>
        <button className="icon-btn" aria-label={`Remove ${ex?.name ?? 'exercise'}`}
          onClick={() => confirm('Remove this exercise and its sets from the workout?') && removeExerciseFromSession(session.id, exerciseId)}>
          <Icon name="trash" size={18} />
        </button>
      </header>
      {last.length > 0 && (
        <p className="muted small">Last time{lastDate ? ` (${lastDate})` : ''}: {last.map((s) => hold ? `${s.holdSec ?? 0} s${s.weight ? ` + ${fmtKg(s.weight)} kg` : ''}` : `${fmtKg(s.weight)} × ${s.reps}${s.rir != null ? ` @${s.rir}` : ''}`).join(', ')}</p>
      )}
      {item && <p className="muted small target-line">Target: {hold ? `${item.sets} × ${item.holds ?? 1} hold${(item.holds ?? 1) > 1 ? 's' : ''} of ${item.holdSec ?? '–'} s` : `${item.sets} × ${item.reps ?? '–'} reps${item.rir != null ? ` at ${item.rir} RIR` : ''}`}{item.tempo ? `, tempo ${item.tempo}` : ''}, rest {Math.round((item.restSec ?? data.settings.restSec) / 60 * 10) / 10} min</p>}
      {holdNext && <div className="suggestion"><p className="small"><strong>Next: {holdNext.sec} s</strong> · {holdNext.rule}</p>
        {sets.some((s) => !s.done) && <button className="btn ghost small" onClick={() => sets.filter((s) => !s.done).forEach((s) => updateSet(s.id, { holdSec: holdNext.sec }))}>Use for open sets</button>}</div>}
      <LimitWarning ex={ex} />
      {suggestion && (
        <div className="suggestion">
          <p className="small"><strong>Next: {fmtKg(suggestion.weight)} kg × {suggestion.reps}</strong> · {suggestion.rule}</p>
          <p className="muted tiny">{program ? `Program “${program.name}”, week ${ctx?.week} of ${program.weeks}: ${rule ? { double: 'double progression', load: 'fixed load step', rir: 'RIR ramp' }[rule.kind] : 'double progression'}.` : `Rule: double progression, ${range[0]}–${range[1]} reps at ${rirTarget} RIR${item ? ' (from the template)' : ' (your default, Settings)'}.`}
            {' '}Based on the heaviest sets above.</p>
          {sets.some((s) => !s.done) && <button className="btn ghost small" onClick={() => sets.filter((s) => !s.done)
            .forEach((s) => updateSet(s.id, { weight: suggestion.weight, reps: suggestion.reps, rir: suggestion.rir ?? rirTarget }))}>Use for open sets</button>}
        </div>
      )}
      <div className="set-grid set-head" aria-hidden="true">
        <span>Set</span><span>{ex?.bodyweight ? 'kg + body' : 'kg'}</span><span>{hold ? 'Sec' : 'Reps'}</span><span>RIR</span><span />
      </div>
      {sets.map((s, i) => (
        <SetRow key={s.id} set={s} index={i + 1} hold={hold} restSec={item?.restSec ?? data.settings.restSec}
          pr={s.done && earlier.length > 0 && isRepPR(s, [...earlier, ...sets.filter((x) => x.order < s.order)])} />
      ))}
      <div className="button-row">
        <button className="btn ghost" onClick={() => addSet(session.id, exerciseId)}><Icon name="plus" size={18} /> Add set</button>
        <button className="btn ghost" onClick={() => setRecords(true)}>Records</button>
      </div>
      <Sheet open={records} onClose={() => setRecords(false)} title={`Records: ${ex?.name ?? 'exercise'}`}><RecordsCard exerciseId={exerciseId} /></Sheet>
      <NoteField label={`Note for ${ex?.name ?? 'exercise'}`} placeholder={lastNote ? `Last time: ${lastNote}` : 'Note (seat, grip, cues)'}
        value={session.exerciseNotes?.[exerciseId] ?? ''}
        onSave={(v) => updateSession(session.id, { exerciseNotes: { ...session.exerciseNotes, [exerciseId]: v } })} />
      {ex && ex.primary.length > 0 && <p className="muted tiny">{ex.primary.map((m) => MUSCLE_LABEL[m]).join(', ')}</p>}
      {ex?.bodyweight && <p className="muted tiny">Bodyweight exercise: enter your bodyweight plus any added load, so records stay comparable.</p>}
    </section>
  );
}

function NumField({ value, onChange, label, step = 1, allowEmpty = false }: {
  value: number | null; onChange: (v: number | null) => void; label: string; step?: number; allowEmpty?: boolean;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  useEffect(() => {
    setText(value == null ? '' : String(value));
  }, [value]);
  return (
    <input className="num-input" inputMode="decimal" aria-label={label} value={text} placeholder={allowEmpty ? '–' : '0'}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const t = e.target.value.replace(',', '.');
        setText(t);
        if (t === '') return onChange(allowEmpty ? null : 0);
        const n = Number(t);
        if (Number.isFinite(n) && n >= 0) onChange(step === 1 ? Math.round(n) : n);
      }} />
  );
}

function SetRow({ set, index, pr, restSec, hold }: { set: SetEntry; index: number; pr: boolean; restSec: number; hold?: boolean }) {
  const rest = useRest();
  const [open, setOpen] = useState(false);
  const extras = [set.method && (SET_METHODS.find(([k]) => k === set.method)?.[1] ?? set.method.replace(/_/g, ' ')), set.failure && 'failure', set.note && 'note', set.videoId && 'video'].filter(Boolean).join(', ');
  return (
    <>
    <div className={set.done ? 'set-grid set-row done' : 'set-grid set-row'}>
      <button className={pr ? 'set-index pr' : 'set-index'} aria-label={`Delete set ${index}`} onClick={() => confirm(`Delete set ${index}?`) && deleteSet(set.id)}>
        {index}
        {pr && <span className="pr-tag">PR</span>}
      </button>
      <NumField label={`Set ${index} weight in kg`} value={set.weight} step={0.5} onChange={(v) => updateSet(set.id, { weight: v ?? 0 })} />
      {hold
        ? <NumField label={`Set ${index} seconds held`} value={set.holdSec ?? 0} onChange={(v) => updateSet(set.id, { holdSec: v ?? 0, reps: 0 })} />
        : <NumField label={`Set ${index} reps`} value={set.reps} onChange={(v) => updateSet(set.id, { reps: v ?? 0 })} />}
      <NumField label={`Set ${index} reps in reserve`} value={set.rir} allowEmpty onChange={(v) => updateSet(set.id, { rir: v })} />
      <button className={set.done ? 'check on' : 'check'} aria-pressed={set.done} aria-label={`Set ${index} done`}
        onClick={() => {
          const done = !set.done;
          updateSet(set.id, { done, at: done ? Date.now() : null });
          if (done) rest.start(restSec);
        }}>
        <Icon name="check" size={20} />
      </button>
    </div>
    <button className="link small set-extra" aria-expanded={open} onClick={() => setOpen(!open)}>Set {index}: {extras || 'note, method, failure'}</button>
    {open && (
      <div className="set-details">
        <div className="chips wrap" role="radiogroup" aria-label={`Set ${index} method`}>
          <button type="button" role="radio" aria-checked={!set.method} className={!set.method ? 'chip on' : 'chip'} onClick={() => updateSet(set.id, { method: null })}>Normal</button>
          {SET_METHODS.map(([k, label]) => <button key={k} type="button" role="radio" aria-checked={set.method === k} className={set.method === k ? 'chip on' : 'chip'} onClick={() => updateSet(set.id, { method: k })}>{label}</button>)}
          {set.method && !SET_METHODS.some(([k]) => k === set.method) && <button type="button" role="radio" aria-checked className="chip on">{set.method.replace(/_/g, ' ')}</button>}
        </div>
        <label className="perm"><input type="checkbox" checked={!!set.failure} onChange={(e) => updateSet(set.id, { failure: e.target.checked })} /><span><span>Taken to failure</span></span></label>
        <NoteField label={`Note for set ${index}`} placeholder="Note for this set" value={set.note ?? ''} onSave={(v) => updateSet(set.id, { note: v || null })} />
        <div className="button-row">
          <label className="btn small file-btn">{set.videoId ? 'Replace video' : 'Attach video'}
            <input type="file" accept="video/*" hidden aria-label={`Video for set ${index}`} onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = '';
              if (!f) return;
              const old = set.videoId;
              const rec = await addMedia({ kind: 'video', blob: f, setId: set.id });
              updateSet(set.id, { videoId: rec.id });
              if (old) removeMedia(old);
            }} /></label>
          {set.videoId && <button className="btn small ghost" onClick={() => { removeMedia(set.videoId!); updateSet(set.id, { videoId: null }); }}>Remove video</button>}
        </div>
        {set.videoId && <p className="muted tiny">The video stays on this device. It is not in backups.</p>}
      </div>
    )}
    </>
  );
}

export function TemplateEditor({ id }: { id?: string }) {
  const data = useData();
  const nav = useNav();
  const exercises = exerciseMap(data);
  const existing = data.templates.find((t) => t.id === id);
  const [t, setT] = useState<Template>(existing ?? { id: uid(), name: '', items: [] });
  const [start] = useState(() => JSON.stringify(t));
  useLeaveGuard(JSON.stringify(t) !== start);
  const [picking, setPicking] = useState(false);
  const labels = itemLabels(t.items);
  const setItem = (i: number, patch: Partial<Template['items'][number]>) =>
    setT({ ...t, items: t.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });
  return (
    <Page title={existing ? 'Edit template' : 'New template'} back
      action={<button className="btn primary small" disabled={!t.name.trim() || !t.items.length}
        onClick={() => { leaveGuard.current = null; saveTemplate({ ...t, name: t.name.trim() }); nav.pop(); }}>Save</button>}>
      <label className="field">
        <span>Name</span>
        <input value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} placeholder="Upper A" />
      </label>
      <div className="template-fields two">
        <label className="field compact"><span>Folder</span><input value={t.folder ?? ''} placeholder="Block 1" onChange={(e) => setT({ ...t, folder: e.target.value || null })} /></label>
        <label className="field compact"><span>Tag</span><input value={t.tag ?? ''} placeholder="Upper" list="template-tags" onChange={(e) => setT({ ...t, tag: e.target.value || null })} /></label>
      </div>
      <datalist id="template-tags">{['Full Body', 'Upper', 'Lower', 'Push', 'Pull', 'Legs', 'Arms'].map((x) => <option key={x} value={x} />)}</datalist>
      <ul className="list">
        {t.items.map((it, i) => (
          <li key={i} className="card template-item">
            <div className="row-main"><span><span className="item-label">{labels[i]}</span>{exercises.get(it.exerciseId)?.name ?? 'Unknown exercise'}</span></div>
            <div className="template-fields">
              <label className="field compact"><span>Sets</span>
                <input inputMode="numeric" value={it.sets} onChange={(e) => setItem(i, { sets: Math.max(1, Number(e.target.value) || 1) })} /></label>
              {exercises.get(it.exerciseId)?.hold ? <>
                <label className="field compact"><span>Hold (s)</span>
                  <input inputMode="numeric" value={it.holdSec ?? ''} placeholder="45" onChange={(e) => setItem(i, { holdSec: e.target.value === '' ? null : Number(e.target.value) || null })} /></label>
                <label className="field compact"><span>Holds per set</span>
                  <input inputMode="numeric" value={it.holds ?? ''} placeholder="1" onChange={(e) => setItem(i, { holds: e.target.value === '' ? null : Number(e.target.value) || null })} /></label>
              </> : <label className="field compact"><span>Reps</span>
                <input value={it.reps ?? ''} placeholder="6-10" onChange={(e) => setItem(i, { reps: e.target.value || null })} /></label>}
              <label className="field compact"><span>RIR</span>
                <input inputMode="numeric" value={it.rir ?? ''} onChange={(e) => setItem(i, { rir: e.target.value === '' ? null : Number(e.target.value) || 0 })} /></label>
              <button className="icon-btn" aria-label="Remove exercise" onClick={() => setT({ ...t, items: t.items.filter((_, j) => j !== i) })}>
                <Icon name="trash" size={18} />
              </button>
            </div>
            <div className="template-fields two">
              <label className="field compact"><span>Rest (s)</span>
                <input inputMode="numeric" value={it.restSec ?? ''} placeholder={String(data.settings.restSec)} onChange={(e) => setItem(i, { restSec: e.target.value === '' ? null : Number(e.target.value) || null })} /></label>
              {i > 0 && <label className="perm"><input type="checkbox" checked={!!it.superset && it.superset === t.items[i - 1].superset}
                onChange={(e) => {
                  const group = t.items[i - 1].superset ?? uid().slice(0, 6);
                  setT({ ...t, items: t.items.map((x, j) => (j === i - 1 && e.target.checked ? { ...x, superset: group } : j === i ? { ...x, superset: e.target.checked ? group : null } : x)) });
                }} /><span><span>Superset with {labels[i - 1]}</span></span></label>}
            </div>
          </li>
        ))}
      </ul>
      <button className="btn" onClick={() => setPicking(true)}><Icon name="plus" size={18} /> Add exercise</button>
      {existing && (
        <button className="link danger" onClick={() => { if (confirm(`Delete template “${existing.name}”?`)) { deleteTemplate(existing.id); nav.pop(); } }}>
          Delete template
        </button>
      )}
      <Sheet open={picking} onClose={() => setPicking(false)} title="Add exercise">
        <ExercisePicker onPick={(e) => { setT({ ...t, items: [...t.items, { exerciseId: e.id, sets: 3, reps: e.defaults?.reps ?? null, rir: e.defaults?.rir ?? null, restSec: e.defaults?.restSec ?? null }] }); setPicking(false); }} />
      </Sheet>
    </Page>
  );
}

/** A note saved when the field loses focus, so typing does not write on every key. */
function NoteField({ label, placeholder, value, onSave }: { label: string; placeholder: string; value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    setText(value);
  }, [value]);
  return <textarea className="note" aria-label={label} placeholder={placeholder} rows={1} value={text}
    onChange={(e) => setText(e.target.value)} onBlur={() => text !== value && onSave(text.trim())} />;
}

/** Templates put on today's date, with a start button. */
function ScheduledToday() {
  const data = useData();
  const list = data.schedule.filter((s) => s.date === today());
  if (!list.length) return null;
  return (
    <ul className="list">
      {list.map((s) => {
        const t = data.templates.find((x) => x.id === s.templateId);
        const done = data.sessions.some((x) => x.endedAt != null && x.date === s.date && x.templateId === s.templateId);
        return (
          <li key={s.id} className="row">
            <span className="row-main"><span>Scheduled today: {t?.name ?? 'missing template'}</span><span className="muted small">{done ? 'Done' : 'Not done yet'}</span></span>
            {!done && t && <button className="btn small primary" onClick={() => startSession(t)}>Start</button>}
            <button className="icon-btn" aria-label="Remove from schedule" onClick={() => deleteSchedule(s.id)}><Icon name="close" size={18} /></button>
          </li>
        );
      })}
    </ul>
  );
}
