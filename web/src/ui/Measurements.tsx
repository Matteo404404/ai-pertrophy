import { useMemo, useState } from 'react';
import { siteKey, siteLabel, siteSummaries, SITES } from '../core/measurements';
import { POSES, type Pose } from '../core/media';
import { today } from '../core/dates';
import { addMedia, removeMedia, useMedia } from '../media';
import { deleteMeasurement, saveMeasurement, uid, useData } from '../store';
import { TimeChart } from './charts';
import { Empty, fmt1, fmtDate, Icon, Page, Segmented, Sheet } from './kit';
import { toX, xLabel } from './TrainingAnalytics';
import { useMediaUrl } from './MediaView';

const signed = (v: number) => `${v > 0.04 ? '+' : v < -0.04 ? '−' : ''}${Math.abs(v).toFixed(1)}`;

/** Body measurements with trends, and progress photos kept on this device. */
export function MeasurementsPage() {
  const data = useData();
  const sums = useMemo(() => siteSummaries(data.measurements), [data.measurements]);
  const [site, setSite] = useState('');
  const [custom, setCustom] = useState('');
  const [value, setValue] = useState('');
  const [date, setDate] = useState(today());
  const [pick, setPick] = useState<string | null>(null);
  const chosen = site === '_custom' ? siteKey(custom) : site;
  const v = Number(value.replace(',', '.'));
  const valid = chosen !== '' && chosen !== 'body_fat' && v > 5 && v < 300;
  const sel = sums.find((s) => s.site === (pick ?? sums[0]?.site));
  return (
    <Page title="Measurements" back>
      <section className="card stack">
        <h2>Log a measurement</h2>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); if (valid) { saveMeasurement({ id: uid(), date, site: chosen, value: v, unit: 'cm' }); setValue(''); } }}>
          <label className="field compact"><span>Site</span>
            <select value={site} onChange={(e) => setSite(e.target.value)}>
              <option value="">Choose</option>{SITES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              {sums.filter((s) => !SITES.some(([k]) => k === s.site)).map((s) => <option key={s.site} value={s.site}>{siteLabel(s.site)}</option>)}
              <option value="_custom">Custom…</option></select></label>
          {site === '_custom' && <label className="field compact"><span>Custom site</span><input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Left calf" /></label>}
          <div className="template-fields two">
            <label className="field compact"><span>Value (cm)</span><input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="80.5" /></label>
            <label className="field compact"><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value || today())} /></label>
          </div>
          <button className="btn primary" disabled={!valid}>Save</button>
        </form>
        <p className="muted tiny">Measure the same place, relaxed, at the same time of day. Body fat is logged under Bodyweight.</p>
      </section>
      {sums.length === 0 ? <Empty title="No measurements yet">Log your first one above.</Empty> : <section className="card stack">
        <h2>Trends</h2>
        <ul className="list">{sums.map((s) => (
          <li key={s.site}><button className="row" onClick={() => setPick(s.site)} aria-pressed={sel?.site === s.site}>
            <span className="row-main"><span>{siteLabel(s.site)}</span><span className="muted tiny">{s.readings} readings, last {fmtDate(s.latest.date, { day: 'numeric', month: 'short', year: 'numeric' })}</span></span>
            <span className="row-value"><span className="num-inline">{fmt1(s.latest.cm)} cm</span><span className="muted tiny"> {s.previous ? `${signed(s.previous.change)} since last` : 'first reading'}</span></span></button></li>))}</ul>
        {sel && <>
          <h2 className="month">{siteLabel(sel.site)}</h2>
          <div className="stat-grid three">
            <div><span className="num-inline">{sel.change30 == null ? '–' : signed(sel.change30)}</span><span className="tiny muted">cm vs 30+ days ago</span></div>
            <div><span className="num-inline">{sel.change90 == null ? '–' : signed(sel.change90)}</span><span className="tiny muted">cm vs 90+ days ago</span></div>
            <div><span className="num-inline">{sel.readings}</span><span className="tiny muted">readings</span></div>
          </div>
          {sel.readings >= 2 ? <TimeChart label={siteLabel(sel.site)} series={[{ kind: 'line', points: sel.series.map((p) => ({ x: toX(p.date), y: p.cm })), label: 'cm' }, { kind: 'dots', points: sel.series.map((p) => ({ x: toX(p.date), y: p.cm })) }]}
            xLabel={xLabel} minSpan={30} yFmt={fmt1} height={150} /> : <p className="muted small">A chart needs 2 readings.</p>}
          <ul className="list">{[...sel.series].reverse().slice(0, 8).map((p) => {
            const m = data.measurements.find((x) => siteKey(x.site) === sel.site && x.date === p.date);
            return <li key={p.date} className="row tight-row"><span className="row-main small">{fmtDate(p.date, { day: 'numeric', month: 'short', year: 'numeric' })}</span><span className="num-inline small">{fmt1(p.cm)} cm</span>
              {m && <button className="icon-btn" aria-label={`Delete ${siteLabel(sel.site)} of ${p.date}`} onClick={() => confirm('Delete this reading?') && deleteMeasurement(m.id)}><Icon name="trash" size={16} /></button>}</li>;
          })}</ul>
        </>}
        <p className="muted tiny">Changes compare the latest reading with the most recent one at least 30 or 90 days older. Readings imported in inches are shown in cm.</p>
      </section>}
      <Photos />
    </Page>
  );
}

function Photo({ id, onOpen }: { id: string; onOpen: () => void }) {
  const url = useMediaUrl(id);
  return <button className="photo" onClick={onOpen} aria-label="Open photo">{url && <img src={url} alt="" loading="lazy" />}</button>;
}

/** Progress photos: front, side, back; stored on this device. */
function Photos() {
  const media = useMedia();
  const data = useData();
  const [pose, setPose] = useState<Pose>('front');
  const [view, setView] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | Pose>('all');
  const photos = media.filter((m) => m.kind === 'photo' && !m.deleted && (filter === 'all' || m.pose === filter)).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
  const url = useMediaUrl(view);
  const open = media.find((m) => m.id === view);
  return (
    <section className="card stack">
      <h2>Progress photos</h2>
      <p className="muted tiny">{data.settings.mediaSync ? 'Kept on this device and copied to your sync folder (Settings, Share photos and videos is on).' : 'Kept on this device only: not in backups, and not synced unless you turn on Share photos and videos in Settings.'}</p>
      <Segmented label="Pose for a new photo" value={pose} onChange={setPose} options={POSES.map(([k, l]) => [k, l] as [Pose, string])} />
      <label className="btn primary file-btn">Add {pose} photo<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) await addMedia({ kind: 'photo', blob: f, pose }); }} /></label>
      <Segmented label="Show" value={filter} onChange={setFilter} options={[['all', 'All'], ...POSES.map(([k, l]) => [k, l] as ['all' | Pose, string])]} />
      {photos.length === 0 ? <p className="muted small">No photos yet.</p> : <div className="photo-grid">{photos.map((p) => <div key={p.id}><Photo id={p.id} onOpen={() => setView(p.id)} /><span className="muted tiny">{fmtDate(p.date, { day: 'numeric', month: 'short', year: '2-digit' })}, {p.pose}</span></div>)}</div>}
      <Sheet open={view != null} onClose={() => setView(null)} title={open ? `${open.pose ?? 'Photo'}, ${fmtDate(open.date, { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Photo'}>
        {url && <img className="photo-full" src={url} alt={`Progress photo, ${open?.pose ?? ''}`} />}
        <button className="btn danger" onClick={async () => { if (view && confirm('Delete this photo?')) { await removeMedia(view); setView(null); } }}>Delete photo</button>
      </Sheet>
    </section>
  );
}
