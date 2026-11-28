import { useEffect, useRef, useState } from 'react';
import { ROUND_VALUES, type CardioType } from '../core/cardio';
import { cueSchedule, planSeconds, roundsFromPlan, roundsMinutes, timerAt, timerElapsed, type Cue, type RoundPlan } from '../core/rounds';
import type { CardioRound } from '../core/types';
import { Field, num, str } from './Cardio';

// --- Rounds ---

const ROUND_TYPES: CardioType[] = ['boxing', 'hiit', 'circuit', 'rope'];

export function Rounds({ type, rounds, setRounds, vals, onMinutes }: { type: CardioType; rounds: CardioRound[]; setRounds: (r: CardioRound[]) => void; vals: Record<string, string>; onMinutes: (m: number) => void }) {
  const [open, setOpen] = useState(rounds.length > 0 || ROUND_TYPES.includes(type));
  const [count, setCount] = useState(vals.roundCount ?? '8');
  const [work, setWork] = useState(vals.workSec ?? '60');
  const [rest, setRest] = useState(vals.restSec ?? '30');
  const plan: RoundPlan = { rounds: Math.min(99, Math.round(num(count) ?? 0)), workSec: Math.round(num(work) ?? 0), restSec: Math.round(num(rest) ?? 0) };
  const planOk = plan.rounds >= 1 && plan.workSec >= 1;
  const edit = (i: number, patch: Partial<CardioRound>) => setRounds(rounds.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const setValue = (i: number, key: string, text: string) => {
    const values = { ...(rounds[i].values ?? {}) };
    const n = num(text);
    if (n == null) delete values[key]; else values[key] = n;
    edit(i, { values: Object.keys(values).length ? values : null });
  };
  if (!open) return <button type="button" className="btn ghost" onClick={() => setOpen(true)}>Add rounds or intervals</button>;
  return (
    <section className="card stack">
      <h2>Rounds</h2>
      <div className="template-fields three">
        <Field label="Rounds" value={count} onChange={setCount} />
        <Field label="Work" unit="s" value={work} onChange={setWork} />
        <Field label="Rest" unit="s" value={rest} onChange={setRest} />
      </div>
      <div className="button-row">
        <button type="button" className="btn small" disabled={!planOk} onClick={() => { const rs = roundsFromPlan(plan); setRounds(rs); onMinutes(roundsMinutes(rs)); }}>{rounds.length ? 'Replace rounds' : 'Create rounds'}</button>
      </div>
      {planOk && <RoundTimer plan={plan} />}
      {rounds.map((r, i) => (
        <div key={i} className="stack round-row">
          <span className="small">Round {i + 1}</span>
          <div className="template-fields three">
            <Field label="Work" unit="s" value={String(r.workSec)} onChange={(v) => edit(i, { workSec: Math.round(num(v) ?? 0) })} />
            <Field label="Rest" unit="s" value={str(r.restSec)} onChange={(v) => edit(i, { restSec: num(v) })} />
            {ROUND_VALUES.map(([k, u]) => <Field key={k} label={k === 'watts' ? 'Power' : k === 'speedKmh' ? 'Speed' : k === 'level' ? 'Level' : 'Distance'} unit={u === 'level' ? undefined : u} value={str(r.values?.[k])} onChange={(v) => setValue(i, k, v)} />)}
          </div>
        </div>
      ))}
      {rounds.length > 0 && <button type="button" className="link danger" onClick={() => setRounds([])}>Remove all rounds</button>}
    </section>
  );
}

// --- Round timer ---

const KEY = 'round-timer';
interface Saved { plan: RoundPlan; base: number; startedAt: number | null }
const load = (): Saved | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };

const TONE: Record<Cue, [number, number]> = { work: [1320, 0.45], rest: [660, 0.45], tick: [880, 0.12], done: [1320, 0.2] };

/** Schedule every cue of the plan on the audio clock from elapsed seconds on, so they sound with the screen off while the app is alive. */
function scheduleCues(ctx: AudioContext, plan: RoundPlan, elapsedSec: number) {
  const t0 = ctx.currentTime;
  for (const { at, cue } of cueSchedule(plan)) {
    if (at < elapsedSec - 0.05) continue;
    for (const extra of cue === 'done' ? [0, 0.3, 0.6] : [0]) {
      const [freq, len] = TONE[cue];
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      const when = t0 + (at - elapsedSec) + extra;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(0.4, when + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + len);
      osc.connect(gain).connect(ctx.destination);
      osc.start(when);
      osc.stop(when + len + 0.05);
    }
  }
}

/**
 * Round timer from the plan. The state is a start time and the time banked before, kept
 * in local storage, so the right phase shows whenever the app comes back to the screen.
 * Sounds are scheduled on the audio clock. There is no foreground service: with the screen
 * off, Android may stop the web view's audio, and the timer is then only correct on return.
 */
function RoundTimer({ plan }: { plan: RoundPlan }) {
  const [saved, setSaved] = useState<Saved | null>(() => { const s = load(); return s && JSON.stringify(s.plan) === JSON.stringify(plan) ? s : null; });
  const [now, setNow] = useState(Date.now());
  const audio = useRef<AudioContext | null>(null);
  const lock = useRef<{ release: () => Promise<void> } | null>(null);
  const state = saved ?? { plan, base: 0, startedAt: null };
  const elapsed = timerElapsed(state, now);
  const cur = timerAt(plan, elapsed);
  const running = state.startedAt != null && cur.phase !== 'done';
  const persist = (s: Saved | null) => { setSaved(s); if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); };
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    const vis = () => setNow(Date.now());
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [running]);
  useEffect(() => () => { audio.current?.close(); lock.current?.release().catch(() => {}); }, []);
  async function start() {
    const at = Date.now();
    audio.current?.close();
    const ctx = new AudioContext();
    audio.current = ctx;
    scheduleCues(ctx, plan, timerElapsed(state, at) / 1000);
    persist({ plan, base: state.base, startedAt: at });
    setNow(at);
    try { lock.current = await (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null; } catch { /* the screen may sleep */ }
  }
  function pause() {
    persist({ plan, base: elapsed, startedAt: null });
    audio.current?.close(); audio.current = null;
    lock.current?.release().catch(() => {}); lock.current = null;
  }
  function reset() { pause(); persist(null); }
  const label = cur.phase === 'work' ? 'Work' : cur.phase === 'rest' ? 'Rest' : 'Done';
  return (
    <div className="stack round-timer" role="timer" aria-label="Round timer">
      <span className="muted small">{cur.phase === 'done' ? `${plan.rounds} rounds, ${Math.round(planSeconds(plan) / 6) / 10} min` : `Round ${cur.round} of ${plan.rounds}`}</span>
      <span className={cur.phase === 'rest' ? 'num num-xl rest-phase' : 'num num-xl'} aria-live="off">{cur.phase === 'done' ? '0' : cur.secLeft}<span className="num-unit">{label}</span></span>
      <div className="button-row">
        {cur.phase !== 'done' && (running ? <button type="button" className="btn" onClick={pause}>Pause</button> : <button type="button" className="btn primary" onClick={start}>{elapsed > 0 ? 'Resume' : 'Start timer'}</button>)}
        {elapsed > 0 && <button type="button" className="btn ghost" onClick={reset}>Reset</button>}
      </div>
      <p className="muted tiny">Cues: a tone at each work and rest start, ticks in the last 3 seconds, three tones at the end.</p>
    </div>
  );
}
