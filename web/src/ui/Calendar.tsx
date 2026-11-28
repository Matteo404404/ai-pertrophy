import { useRef, useState, type PointerEvent } from 'react';
import { mergeActivities } from '../core/cardio';
import { addDays, today, weekStart } from '../core/dates';
import { dayMarks, monthGrid } from '../core/day';
import { plannedOn } from '../core/program';
import { useData } from '../store';
import { fmtDate, Icon, useNav } from './kit';

/**
 * Home calendar: a week that swipes, or a month. Each day shows dots for training,
 * cardio, other sessions and food; tapping a day opens everything for it.
 */
export function Calendar() {
  const data = useData();
  const nav = useNav();
  const t = today();
  const [anchor, setAnchor] = useState(t);
  const [month, setMonth] = useState(false);
  const down = useRef<number | null>(null);
  const acts = mergeActivities(data.sessions, data.cardio, data.health, data.settings.healthSources?.exercise);
  const marks = dayMarks(acts, data.food);
  const program = data.programs.find((p) => p.active);
  const days = month ? monthGrid(anchor) : Array.from({ length: 7 }, (_, i) => addDays(weekStart(anchor), i));
  const step = (dir: -1 | 1) => setAnchor(month ? shiftMonth(anchor, dir) : addDays(anchor, 7 * dir));
  const onDown = (e: PointerEvent) => { down.current = e.clientX; };
  const onUp = (e: PointerEvent) => {
    if (down.current == null) return;
    const dx = e.clientX - down.current;
    down.current = null;
    if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
  };
  const title = month ? fmtDate(anchor, { month: 'long', year: 'numeric' })
    : `${fmtDate(days[0], { day: 'numeric', month: 'short' })} – ${fmtDate(days[6], { day: 'numeric', month: 'short' })}`;
  return (
    <section className="cal" aria-label="Calendar">
      <div className="cal-head">
        <button className="icon-btn" aria-label={month ? 'Previous month' : 'Previous week'} onClick={() => step(-1)}><Icon name="back" /></button>
        <button className="cal-title" onClick={() => setMonth(!month)} aria-expanded={month}>{title} <span className="muted tiny">{month ? 'Week' : 'Month'}</span></button>
        <button className="icon-btn flip" aria-label={month ? 'Next month' : 'Next week'} onClick={() => step(1)}><Icon name="back" /></button>
      </div>
      {anchor !== t && <button className="link small cal-today" onClick={() => setAnchor(t)}>Back to today</button>}
      <div className={month ? 'cal-grid month' : 'cal-grid'} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => (down.current = null)}>
        {month && ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="cal-dow tiny muted">{d}</span>)}
        {days.map((d) => {
          const m = marks.get(d);
          const planned = data.schedule.find((x) => x.date === d) ?? (program ? plannedOn(program, d) : null);
          const plannedName = planned && !m?.training ? data.templates.find((x) => x.id === planned.templateId)?.name : null;
          const session = data.sessions.find((x) => x.date === d && x.endedAt != null);
          const out = month && d.slice(0, 7) !== anchor.slice(0, 7);
          return (
            <button key={d} className={`cal-day${d === t ? ' today' : ''}${m?.training ? ' trained' : ''}${out ? ' out' : ''}`}
              onClick={() => nav.push({ kind: 'day', date: d })} aria-label={fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}>
              {!month && <span className="tiny">{fmtDate(d, { weekday: 'short' })}</span>}
              <span className="num-inline">{Number(d.slice(8))}</span>
              <span className="cal-dots" aria-hidden="true">
                {m?.training && <i className="d-train" />}{m?.cardio && <i className="d-cardio" />}{m?.other && <i className="d-other" />}{m?.food && <i className="d-food" />}
              </span>
              {!month && <span className="tiny day-name">{session ? session.name || 'Workout' : plannedName ?? ''}</span>}
            </button>
          );
        })}
      </div>
      <p className="tiny muted cal-legend"><i className="d-train" /> training <i className="d-cardio" /> cardio <i className="d-other" /> other <i className="d-food" /> food · swipe for other weeks</p>
    </section>
  );
}

function shiftMonth(date: string, dir: -1 | 1): string {
  const [y, m] = date.split('-').map(Number);
  const d = new Date(y, m - 1 + dir, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}
