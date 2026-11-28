import { useEffect, useMemo, useState } from 'react';
import { writeHealth } from '../health/writer';
import { WRITE_KINDS, writePermission } from '../health/write';
import { hcLabel } from '../core/cardio';
import { addDays, daysBetween, today } from '../core/dates';
import type { HealthRecord } from '../core/types';
import { HealthConnect, hasHealthConnect, type Availability } from '../health/bridge';
import { band, baseline, daily, dailyWithSource, oneSourcePerDay, originLabel, originsOf, recentMean, sleepByNight, type Baseline, type Night } from '../health/core';
import { COVERAGE_VERSION, PERMISSIONS, readHealth, type SyncResult } from '../health/sync';
import { saveHealthChunk, saveHealthSync, saveSettings, useData } from '../store';
import { fmt1, fmtDate, fmtDuration, LineChart, Num, Page, useNav } from './kit';

const hm = (ms: number) => {
  const m = Math.round(ms / 60000);
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
};

export function RecoveryTab() {
  const data = useData();
  const health = data.health;
  return (
    <Page title="Recovery">
      {hasHealthConnect() ? <Connect /> : (
        <section className="card">
          <p className="small">Sleep, heart rate, HRV and steps come from Health Connect on your Android phone.
            A browser cannot read Health Connect.</p>
          <p className="muted small">{health.length
            ? `Showing data imported from the phone, last day ${fmtDate(health.reduce((m, r) => (r.date > m ? r.date : m), ''))}.`
            : 'Open the app on your phone to read it there. To see it here, export a backup on the phone and import it in Settings.'}</p>
        </section>
      )}
      <Sleep health={health} />
      <Metric health={health} kind="restingHr" title="Resting heart rate" unit="bpm" log={false}
        note="Lower than usual often follows good recovery; higher than usual can follow illness, alcohol, heat or hard training." />
      <Metric health={health} kind="hrv" title="Heart rate variability (RMSSD)" unit="ms" log
        note="RMSSD as measured by your device, usually overnight. Compare with your own baseline only; values differ a lot between people and devices." />
      <Steps health={health} />
      <Exercise health={health} />
      <Sources health={health} />
    </Page>
  );
}

type ConnState = { kind: 'checking' } | { kind: 'unavailable'; status: Availability } | { kind: 'ready'; granted: string[] };

function Connect() {
  const data = useData();
  const [state, setState] = useState<ConnState>({ kind: 'checking' });
  const [chosen, setChosen] = useState<string[]>(PERMISSIONS.filter((p) => p.type !== 'history').map((p) => p.type));
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [progress, setProgress] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  async function check() {
    try {
      const { status } = await HealthConnect.availability();
      if (status !== 'available') return setState({ kind: 'unavailable', status });
      const { granted } = await HealthConnect.grantedPermissions();
      setState({ kind: 'ready', granted });
    } catch {
      setState({ kind: 'unavailable', status: 'not_installed' });
    }
  }
  useEffect(() => { check(); }, []);

  async function request() {
    setBusy(true);
    try {
      const { granted } = await HealthConnect.requestHealthPermissions({ types: chosen });
      setState({ kind: 'ready', granted });
    } catch {
      setError('Health Connect did not open. Try again, or open Health Connect and allow access there.');
    } finally {
      setAsked(true);
      setBusy(false);
    }
  }

  async function sync(granted: string[]) {
    setBusy(true);
    setError('');
    setResult(null);
    setProgress({});
    try {
      const now = Date.now();
      // Marks from before COVERAGE_VERSION may claim history that was never read; drop them once.
      const coverage = data.settings.healthCoverageVersion === COVERAGE_VERSION ? data.settings.healthCoverage ?? {} : {};
      const res = await readHealth(HealthConnect, granted, now, coverage, {
        onChunk: (c) => saveHealthChunk(c.health, c.weighins),
        onStatus: (type, status) => setProgress((p) => ({ ...p, [type]: status })),
      });
      saveHealthSync(res.coverage, now);
      setResult(res);
      writeHealth(HealthConnect, granted).catch(() => {});
    } catch {
      setError('Reading from Health Connect failed.');
    } finally {
      setBusy(false);
    }
  }

  if (state.kind === 'checking') return <section className="card"><p className="muted small">Checking Health Connect…</p></section>;
  if (state.kind === 'unavailable') {
    return (
      <section className="card stack">
        <h2>{state.status === 'update_required' ? 'Health Connect needs an update' : state.status === 'unsupported' ? 'Health Connect is not supported' : 'Health Connect is not installed'}</h2>
        <p className="muted small">{state.status === 'unsupported'
          ? 'This Android version is too old for Health Connect.'
          : 'Your Fitbit and other apps share sleep, heart rate and steps through Health Connect. On Android 14 and newer it is part of the system settings.'}</p>
        {state.status !== 'unsupported' && <button className="btn" onClick={() => HealthConnect.openHealthConnect().catch(() => {})}>Open Health Connect</button>}
        <button className="link" onClick={check}>Check again</button>
      </section>
    );
  }
  const granted = state.granted;
  const missing = PERMISSIONS.filter((p) => !granted.includes(p.type));
  return (
    <section className="card stack">
      {granted.length === 0 ? (
        <>
          <h2>Read from Health Connect</h2>
          <p className="muted small">Choose what to read. Writing what you log here is a separate choice below, after the first permission. Nothing is uploaded.</p>
          {asked && <p className="small" role="status">No permission was given. You can choose again, or allow access in Health Connect.</p>}
        </>
      ) : (
        <>
          <h2>Health Connect</h2>
          <p className="muted small">
            {data.settings.healthSyncedAt ? `Last read ${new Date(data.settings.healthSyncedAt).toLocaleString()}.` : 'Not read yet.'}
            {' '}Allowed: {PERMISSIONS.filter((p) => granted.includes(p.type)).map((p) => p.label.toLowerCase()).join(', ')}.
          </p>
          <button className="btn primary" disabled={busy} onClick={() => sync(granted)}>{busy ? 'Reading…' : 'Read now'}</button>
        </>
      )}
      {missing.length > 0 && (
        <details open={granted.length === 0}>
          <summary className="small">{granted.length ? 'Allow more' : 'Permissions'}</summary>
          <ul className="list perm-list">
            {missing.map((p) => (
              <li key={p.type}>
                <label className="perm">
                  <input type="checkbox" checked={chosen.includes(p.type)}
                    onChange={(e) => setChosen(e.target.checked ? [...chosen, p.type] : chosen.filter((x) => x !== p.type))} />
                  <span><span>{p.label}</span><span className="muted tiny">{p.why}</span></span>
                </label>
              </li>
            ))}
          </ul>
          <button className="btn" disabled={busy || !chosen.some((c) => missing.some((m) => m.type === c))} onClick={request}>Allow in Health Connect</button>
        </details>
      )}
      {granted.length > 0 && <WriteSection granted={granted} onGranted={(g) => setState({ kind: 'ready', granted: g })} />}
      {busy && <ReadProgress progress={progress} />}
      {result && <SyncReport result={result} />}
      {error && <p className="small" role="alert">{error}</p>}
    </section>
  );
}

/** Writing to Health Connect: a switch per kind, on once its permission is granted. */
function WriteSection({ granted, onGranted }: { granted: string[]; onGranted: (g: string[]) => void }) {
  const data = useData();
  const [msg, setMsg] = useState('');
  const missing = WRITE_KINDS.filter((k) => !granted.includes(writePermission(k.kind)));
  const allow = async () => {
    try {
      const { granted: g } = await HealthConnect.requestHealthPermissions({ types: missing.map((k) => writePermission(k.kind)) });
      onGranted(g);
      const r = await writeHealth(HealthConnect, g);
      setMsg(`Written: ${r.written}${r.failed ? `, refused by Health Connect: ${r.failed}` : ''}.`);
    } catch {
      setMsg('Health Connect did not open. Try again.');
    }
  };
  const writeNow = async () => {
    setMsg('Writing…');
    try {
      const r = await writeHealth(HealthConnect, granted);
      setMsg(`Written: ${r.written}, deleted: ${r.removed}${r.failed ? `, refused by Health Connect: ${r.failed}` : ''}.`);
    } catch {
      setMsg('Writing failed. Nothing in the app changed; it tries again after the next change.');
    }
  };
  return (
    <details>
      <summary className="small">Write to Health Connect</summary>
      <p className="muted tiny">What you log here goes to Health Connect, so other apps see it. Editing replaces the record there and deleting removes it. The app never reads back its own records, and a watch session that matches a logged one is counted once.</p>
      <ul className="list perm-list">
        {WRITE_KINDS.map((k) => {
          const ok = granted.includes(writePermission(k.kind));
          return (
            <li key={k.kind}>
              <label className="perm">
                <input type="checkbox" disabled={!ok} checked={ok && data.settings.healthWrite?.[k.kind] !== false}
                  onChange={(e) => saveSettings({ healthWrite: { ...data.settings.healthWrite, [k.kind]: e.target.checked } })} />
                <span><span>{k.label}{ok ? '' : ' (not allowed yet)'}</span><span className="muted tiny">{k.why}</span></span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="button-row">
        {missing.length > 0 && <button className="btn small" onClick={allow}>Allow writing</button>}
        {missing.length < WRITE_KINDS.length && <button className="btn small" onClick={writeNow}>Write now</button>}
      </div>
      {msg && <p className="small" role="status">{msg}</p>}
    </details>
  );
}

const STATUS_TEXT: Record<string, string> = { reading: 'reading…', done: 'done', timeout: 'timed out', permission_denied: 'no permission', error: 'error' };

function ReadProgress({ progress }: { progress: Record<string, string> }) {
  const label = (t: string) => PERMISSIONS.find((p) => p.type === t)?.label ?? t;
  return (
    <ul className="list small" role="status">
      {Object.entries(progress).map(([t, s]) => <li key={t} className="row tight-row"><span className="row-main">{label(t)}</span><span className="muted">{STATUS_TEXT[s] ?? s}</span></li>)}
    </ul>
  );
}

export const timeOf = (ms?: number | null) => (ms ? new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');

function SyncReport({ result }: { result: SyncResult }) {
  const label = (t: string) => PERMISSIONS.find((p) => p.type === t)?.label ?? t;
  const empty = Object.entries(result.counts).filter(([, n]) => n === 0).map(([t]) => label(t));
  const got = Object.entries(result.counts).filter(([, n]) => n! > 0).map(([t, n]) => `${label(t)} ${n}`);
  const denied = Object.entries(result.errors).map(([t, code]) => `${label(t)} (${STATUS_TEXT[code!] ?? 'error'})`);
  return (
    <div className="small" role="status">
      <p>{denied.length ? 'Read finished with some types missing.' : 'Read finished.'}</p>
      {got.length > 0 && <details><summary className="small">Details</summary><p className="muted">Records read: {got.join(', ')}.</p></details>}
      {empty.length > 0 && <p className="muted">No data in Health Connect for: {empty.join(', ')}.</p>}
      {denied.length > 0 && <p className="muted">Not read: {denied.join(', ')}. What arrived before is kept; the next read continues.</p>}
    </div>
  );
}

function BaselineLine({ b, unit, log }: { b: Baseline | null; unit: string; log: boolean }) {
  if (!b) return <span className="muted small">Your baseline appears after 7 days of data in 4 weeks.</span>;
  const [lo, hi] = band(b, log);
  return <span className="muted small">Your 28-day baseline: {fmt1(b.mean)} {unit} (usual range {fmt1(lo)}–{fmt1(hi)}, {b.n} days)</span>;
}

function Metric({ health, kind, title, unit, log, note }: {
  health: HealthRecord[]; kind: 'restingHr' | 'hrv'; title: string; unit: string; log: boolean; note: string;
}) {
  const pref = useData().settings.healthSources?.[kind];
  const withSource = useMemo(() => dailyWithSource(health, kind, pref), [health, kind, pref]);
  const series = useMemo(() => new Map([...withSource].map(([d, v]) => [d, v.value])), [withSource]);
  if (!series.size) return <section className="card"><h2>{title}</h2><p className="muted small">No data yet.</p></section>;
  const days = [...series.keys()];
  const last = days[days.length - 1];
  const from = addDays(today(), -60);
  const shown = days.filter((d) => d >= from);
  const origin = shown[0] ?? last;
  const b = baseline(series, last, { log });
  const week = recentMean(series, last);
  const bandPts = shown.map((d) => ({ d, b: baseline(series, d, { log }) })).filter((x) => x.b)
    .map(({ d, b: bb }) => { const [lo, hi] = band(bb!, log); return { x: daysBetween(origin, d), lo, hi }; });
  return (
    <section className="card">
      <h2>{title}</h2>
      <div className="metric-row">
        <div><Num value={fmt1(series.get(last)!)} unit={unit} size="lg" /><span className="muted tiny">{fmtDate(last)}, {originLabel(withSource.get(last)?.origin)}</span></div>
        {week != null && <div><Num value={fmt1(week)} unit={unit} size="md" /><span className="muted tiny">7-day average</span></div>}
      </div>
      <BaselineLine b={b} unit={unit} log={log} />
      <LineChart line={shown.map((d) => ({ x: daysBetween(origin, d), y: series.get(d)! }))} band={bandPts}
        xLabel={(x) => fmtDate(addDays(origin, x), { day: 'numeric', month: 'short' })} />
      <p className="muted tiny">Shaded: your baseline range on each day (previous 28 days). {note}</p>
    </section>
  );
}

function Sleep({ health }: { health: HealthRecord[] }) {
  const pref = useData().settings.healthSources?.sleep;
  const nav = useNav();
  const nights = useMemo(() => sleepByNight(health, pref), [health, pref]);
  if (!nights.length) return <section className="card"><h2>Sleep</h2><p className="muted small">No sleep data yet.</p><button className="btn small" onClick={() => nav.push({ kind: 'sleep' })}>Log a night</button></section>;
  const last = nights[0];
  const asleep = new Map(nights.map((n) => [n.date, n.asleepMs / 3_600_000]));
  const b = baseline(asleep, last.date);
  const total = last.inBedMs || 1;
  const st = last.stages;
  const parts = (n: Night) => (n.parts > 1 ? `, ${n.parts} parts (split night or nap)` : '');
  return (
    <section className="card">
      <h2>Sleep</h2>
      <div className="metric-row">
        <div><Num value={hm(last.asleepMs)} size="lg" /><span className="muted tiny">asleep, night to {fmtDate(last.date)}, {originLabel(last.origin)}{parts(last)}</span></div>
      </div>
      {b ? <span className="muted small">Your 28-day average: {hm(b.mean * 3_600_000)} ({b.n} nights)</span>
        : <span className="muted small">Your average appears after 7 nights.</span>}
      {last.hasStages ? (
        <>
          <div className="stage-bar" aria-hidden="true">
            {(['deep', 'rem', 'light', 'awake'] as const).map((k) => <span key={k} className={`stage-${k}`} style={{ width: `${(st[k] / total) * 100}%` }} />)}
          </div>
          <p className="muted tiny">Deep {hm(st.deep)} · REM {hm(st.rem)} · Light {hm(st.light)} · Awake {hm(st.awake)}. Stages are the device's estimate.</p>
        </>
      ) : <p className="muted tiny">No stage data for this night.</p>}
      <ul className="list">
        {nights.slice(1, 7).map((n) => (
          <li key={n.date} className="row"><span className="row-main"><span className="muted small">{fmtDate(n.date)}</span>
            {n.parts > 1 && <span className="muted tiny">{n.parts} parts</span>}</span>
            <span className="num-inline">{hm(n.asleepMs)}</span></li>
        ))}
      </ul>
      <button className="btn small" onClick={() => nav.push({ kind: 'sleep' })}>All sleep: averages, months, log a night</button>
    </section>
  );
}

function Steps({ health }: { health: HealthRecord[] }) {
  const series = useMemo(() => daily(health, 'steps'), [health]);
  if (!series.size) return <section className="card"><h2>Steps</h2><p className="muted small">No step data yet.</p></section>;
  const days = Array.from({ length: 14 }, (_, i) => addDays(today(), i - 13));
  const max = Math.max(1, ...days.map((d) => series.get(d) ?? 0));
  const avg = recentMean(series, today(), 28);
  return (
    <section className="card">
      <h2>Steps</h2>
      {avg != null && <span className="muted small">28-day average: {Math.round(avg).toLocaleString()} per day</span>}
      <div className="step-bars" role="img" aria-label="Steps per day, last 14 days">
        {days.map((d) => {
          const v = series.get(d);
          return (
            <div key={d} className="step-col" title={`${d}: ${v ?? 'no data'}`}>
              <span className="step-fill" style={{ height: `${((v ?? 0) / max) * 100}%` }} />
              <span className="tiny muted">{fmtDate(d, { weekday: 'narrow' })}</span>
            </div>
          );
        })}
      </div>
      <p className="muted tiny">Today: {series.get(today())?.toLocaleString() ?? 'no data yet'}. Days without data show empty, not zero.</p>
    </section>
  );
}

function Exercise({ health }: { health: HealthRecord[] }) {
  const pref = useData().settings.healthSources?.exercise;
  const list = oneSourcePerDay(health, 'exercise', pref).sort((a, b) => (b.start ?? 0) - (a.start ?? 0)).slice(0, 10);
  if (!list.length) return null;
  return (
    <section className="card">
      <h2>Recorded activity</h2>
      <ul className="list">
        {list.map((r) => (
          <li key={r.id} className="row">
            <span className="row-main">
              <span>{hcLabel(r)}</span>
              <span className="muted small">{fmtDate(r.date)} {timeOf(r.start)} · {fmtDuration((r.end ?? 0) - (r.start ?? 0))} · {originLabel(r.origin)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Which app to trust per measure when several write the same thing. */
function Sources({ health }: { health: HealthRecord[] }) {
  const { settings } = useData();
  const kinds = [['sleep', 'Sleep'], ['restingHr', 'Resting heart rate'], ['hrv', 'HRV (RMSSD)'], ['exercise', 'Exercise sessions']] as const;
  const rows = kinds.map(([k, label]) => ({ k, label, origins: originsOf(health, k) })).filter((r) => r.origins.length > 1);
  if (!rows.length) return null;
  return (
    <section className="card stack">
      <h2>Sources</h2>
      <p className="muted tiny">Several apps write these. Values from different apps are never mixed: each day uses your choice when it has
        data that day, otherwise the app with the most days of data.</p>
      {rows.map(({ k, label, origins }) => (
        <label key={k} className="field compact"><span>{label}</span>
          <select value={settings.healthSources?.[k] ?? ''} onChange={(e) => saveSettings({ healthSources: { ...settings.healthSources, [k]: e.target.value || undefined } })}>
            <option value="">Automatic (most days)</option>
            {origins.map(([o, n]) => <option key={o} value={o}>{originLabel(o)} ({n} days)</option>)}
          </select></label>
      ))}
    </section>
  );
}
