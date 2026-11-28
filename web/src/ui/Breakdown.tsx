import { parseRange } from '../core/progression';
import { breakdown, itemLabels } from '../core/template';
import { MUSCLE_LABEL, MUSCLES } from '../core/types';
import { isDate, today } from '../core/dates';
import { exerciseMap, scheduleTemplate, useData } from '../store';
import { BodyMap } from './BodyMap';
import { Empty, fmt1, Page } from './kit';

export function TemplateBreakdown({ id }: { id: string }) {
  const data = useData();
  const t = data.templates.find((x) => x.id === id);
  if (!t) return <Page title="Template" back><Empty title="This template no longer exists." /></Page>;
  const exs = exerciseMap(data);
  const b = breakdown(t, exs);
  const labels = itemLabels(t.items);
  const ranges = t.items.map((it) => parseRange(it.reps));
  const maxRep = Math.max(12, ...ranges.map((r) => r?.[1] ?? 0));
  const maxRir = Math.max(4, ...t.items.map((it) => it.rir ?? 0));
  return (
    <Page title={t.name} back action={<button className="btn small" onClick={() => {
      const d = prompt('Schedule on (YYYY-MM-DD)', today());
      if (d && isDate(d)) scheduleTemplate(t.id, d);
    }}>Schedule</button>}>
      <div className="stat-row">
        <div><span className="num-inline big">{b.exercises}</span><span className="muted tiny">exercises</span></div>
        <div><span className="num-inline big">{b.sets}</span><span className="muted tiny">working sets</span></div>
        <div><span className="num-inline big">{b.repsLo ? `${b.repsLo}–${b.repsHi}` : '–'}</span><span className="muted tiny">total reps</span></div>
        <div><span className="num-inline big">{b.avgRir != null ? fmt1(b.avgRir) : '–'}</span><span className="muted tiny">average RIR</span></div>
      </div>
      <section className="card">
        <h2>Muscles</h2>
        <BodyMap values={b.muscles} />
        <p className="muted small">{MUSCLES.filter((m) => b.muscles[m]).map((m) => `${MUSCLE_LABEL[m]} ${fmt1(b.muscles[m]!)}`).join(' · ')}</p>
        <p className="muted tiny">Sets per session: 1 for a primary muscle, 0.5 for a secondary one, as in the volume view.</p>
      </section>
      <section className="card">
        <h2>Rep range per exercise</h2>
        {t.items.map((it, i) => {
          const r = ranges[i];
          return (
            <div key={i} className="range-row">
              <span className="small">{labels[i]}. {exs.get(it.exerciseId)?.name ?? 'Unknown'}</span>
              <span className="bar-track">{r && <span className="bar-fill" style={{ left: `${(r[0] / maxRep) * 100}%`, width: `${Math.max(2, ((r[1] - r[0]) / maxRep) * 100)}%` }} />}</span>
              <span className="muted tiny">{it.reps ?? '–'}</span>
            </div>
          );
        })}
      </section>
      <section className="card">
        <h2>RIR target per exercise</h2>
        {t.items.map((it, i) => (
          <div key={i} className="range-row">
            <span className="small">{labels[i]}. {exs.get(it.exerciseId)?.name ?? 'Unknown'}</span>
            <span className="bar-track">{it.rir != null && <span className="bar-fill" style={{ width: `${Math.max(2, (it.rir / maxRir) * 100)}%` }} />}</span>
            <span className="muted tiny">{it.rir ?? '–'}</span>
          </div>
        ))}
      </section>
    </Page>
  );
}
