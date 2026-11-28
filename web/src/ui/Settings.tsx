import { useEffect, useRef, useState } from 'react';
import { makeBackup, parseBackup } from '../core/backup';
import { today } from '../core/dates';
import { getFull, importData, saveSettings, useData } from '../store';
import { DEFAULT_PROGRESSION } from '../core/types';
import { chooseFolder, device, folderSupport, getFolder, renameDevice, syncNow, useSyncStatus } from '../sync';
import { Page, Segmented } from './kit';

export function SettingsPage() {
  const data = useData();
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const s = data.settings;

  function exportAll() {
    const blob = new Blob([JSON.stringify(makeBackup(getFull()))], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ai-pertrophy-backup-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function importFile(f: File) {
    let json: unknown;
    try {
      json = JSON.parse(await f.text());
    } catch {
      return setMsg('That file is not valid JSON.');
    }
    const r = parseBackup(json);
    if (!r.ok) return setMsg(r.error);
    const summary = Object.entries(r.counts).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(', ');
    if (!confirm(`Import ${summary || 'nothing'}? A record that already exists is replaced only by a newer copy.`)) return;
    try {
      await importData(r.data);
      if (r.patch) saveSettings(r.patch);
      setMsg(`Imported ${summary}${r.patch ? `; settings: ${Object.entries(r.patch).map(([k, v]) => `${k} ${v}`).join(', ')}` : ''}.`);
    } catch {
      setMsg('Import failed while saving. Nothing was lost; try again.');
    }
  }

  return (
    <Page title="Settings" back>
      <section className="card stack">
        <h2>Appearance</h2>
        <Segmented label="Theme" value={s.theme} onChange={(theme) => saveSettings({ theme })}
          options={[['system', 'System'], ['dark', 'Dark'], ['light', 'Light']]} />
      </section>
      <section className="card stack">
        <h2>Food names</h2>
        <Segmented label="Food name language" value={s.foodLanguage ?? 'en'} onChange={(foodLanguage) => saveSettings({ foodLanguage })}
          options={[['en', 'English'], ['nl', 'Nederlands'], ['it', 'Italiano']]} />
        <p className="muted tiny">Used where a source has the name in that language (NEVO in Dutch, Open Food Facts products in Dutch or Italian). Search always matches every language.</p>
      </section>
      <section className="card stack">
        <h2>Rest timer</h2>
        <Segmented label="Default rest" value={String(s.restSec)} onChange={(v) => saveSettings({ restSec: Number(v) })}
          options={[['60', '1:00'], ['90', '1:30'], ['120', '2:00'], ['180', '3:00'], ['240', '4:00']]} />
      </section>
      <section className="card stack">
        <h2>Photos and videos</h2>
        <label className="perm"><input type="checkbox" checked={!!s.mediaSync} onChange={(e) => saveSettings({ mediaSync: e.target.checked })} />
          <span><span>Share photos and videos between devices</span><span className="muted tiny">Progress photos and set videos stay on this device, outside backups and the sync folder. Turned on, they are copied to the sync folder (files over 40 MB are skipped) and read from your other devices. Turn it on on each device.</span></span></label>
      </section>
      <section className="card stack">
        <h2>Heart rate</h2>
        <label className="field compact"><span>Maximum heart rate (bpm)</span>
          <input inputMode="numeric" defaultValue={s.maxHr ?? ''} placeholder={s.profile?.age ? `${Math.round(208 - 0.7 * s.profile.age)} (estimate)` : 'not set'} aria-label="Maximum heart rate"
            onBlur={(e) => { const n = Math.round(Number(e.target.value)); saveSettings({ maxHr: n >= 120 && n <= 230 ? n : null }); }} /></label>
        <p className="muted tiny">Used for heart-rate zones in Progress, Cardio. Left empty, zones use 208 − 0.7 × age from your profile, labelled as an estimate.</p>
      </section>
      <SyncSettings />
      <ProgressionSettings />
      <section className="card stack">
        <h2>Optional modules</h2>
        <label className="perm"><input type="checkbox" checked={!!s.cycleEnabled} onChange={(e) => saveSettings({ cycleEnabled: e.target.checked })} />
          <span><span>Cycle tracking</span><span className="muted tiny">Off by default. Adds period starts and cycle day to the Body tab.</span></span></label>
      </section>
      <section className="card stack">
        <h2>Your data</h2>
        <p className="muted small">Everything stays in this browser. {data.sessions.length} workouts, {data.sets.length} sets,
          {' '}{data.weighins.length} weigh-ins, {data.food.length} food entries. Export a backup now and then.</p>
        <div className="button-row">
          <button className="btn" onClick={exportAll}>Export backup</button>
          <button className="btn" onClick={() => file.current?.click()}>Import</button>
        </div>
        <input ref={file} type="file" accept="application/json,.json" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
        {msg && <p className="small" role="status">{msg}</p>}
        <p className="muted tiny">Import also takes a file made by web/scripts/import_tracked.py from a Tracked database.</p>
      </section>
      <section className="card stack">
        <h2>About the numbers</h2>
        <p className="muted small">Estimated 1RM uses the Epley formula on reps plus reps in reserve, only for sets of
          {' '}12 or fewer reps to failure. Weekly volume counts hard sets, 1 per primary muscle and 0.5 per secondary
          muscle. Bodyweight trend is an exponentially smoothed average. These are estimates, not medical advice.</p>
      </section>
      <section className="card stack">
        <h2>About</h2>
        <p className="muted small">ai-pertrophy is free software under the GNU General Public License v3.0.</p>
        <ul className="muted tiny credits">
          <li>3D body: muscles from Z-Anatomy (github.com/LluisV/Z-Anatomy), CC BY-SA 4.0, built on BodyParts3D, © The Database
            Center for Life Science, CC BY 4.0. Simplified and grouped for this app; the modified model is shared under CC BY-SA 4.0.</li>
          <li>three.js, MIT licence.</li>
          <li>Food data: USDA FoodData Central (public domain); Open Food Facts (ODbL) for barcode lookups.</li>
        </ul>
      </section>
    </Page>
  );
}

function ProgressionSettings() {
  const { settings } = useData();
  const pg = settings.progression ?? DEFAULT_PROGRESSION;
  const set = (k: keyof typeof pg, v: string) => {
    const n = Number(v.replace(',', '.'));
    if (Number.isFinite(n) && n >= 0) saveSettings({ progression: { ...pg, [k]: n } });
  };
  return (
    <section className="card stack">
      <h2>Next-set suggestions</h2>
      <p className="muted small">Double progression. Used when a template gives no rep range or RIR for the exercise.</p>
      <div className="template-fields two">
        <label className="field compact"><span>Reps, low</span><input inputMode="numeric" defaultValue={pg.low} onBlur={(e) => set('low', e.target.value)} /></label>
        <label className="field compact"><span>Reps, high</span><input inputMode="numeric" defaultValue={pg.high} onBlur={(e) => set('high', e.target.value)} /></label>
        <label className="field compact"><span>RIR target</span><input inputMode="numeric" defaultValue={pg.rir} onBlur={(e) => set('rir', e.target.value)} /></label>
        <label className="field compact"><span>Load step (kg)</span><input inputMode="decimal" defaultValue={pg.step} onBlur={(e) => set('step', e.target.value)} /></label>
      </div>
    </section>
  );
}

function SyncSettings() {
  const st = useSyncStatus();
  const [folder, setFolder] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const support = folderSupport();
  useEffect(() => {
    getFolder().then((f) => setFolder(f?.name ?? null));
    device().then((d) => setName(d.name));
  }, []);
  return (
    <section className="card stack">
      <h2>Sync between your devices</h2>
      <p className="muted small">Pick a folder that Syncthing shares between your phone and laptop. Each device writes only its own file
        there and reads the others, so Syncthing never sees a conflict. No server.</p>
      {support ? (
        <>
          <label className="field compact"><span>This device's name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => renameDevice(name)} /></label>
          <div className="button-row">
            <button className="btn" onClick={async () => { const f = await chooseFolder().catch(() => null); if (f) { setFolder(f.name); setBusy(true); await syncNow(true); setBusy(false); } }}>
              {folder ? `Folder: ${folder}` : 'Choose folder'}</button>
            <button className="btn primary" disabled={!folder || busy} onClick={async () => { setBusy(true); await syncNow(true); setBusy(false); }}>{busy ? 'Syncing…' : 'Sync now'}</button>
          </div>
          {st && <p className={st.ok ? 'small' : 'small warn'} role="status">Last sync {new Date(st.at).toLocaleString()}: {st.message}</p>}
          <p className="muted tiny">Syncs when the app opens, when it comes back to the front, and with this button.</p>
        </>
      ) : <p className="small">This browser cannot open a folder. Export a backup here and import it on the other device, or use a Chromium browser.</p>}
    </section>
  );
}
