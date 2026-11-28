import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, today } from '../core/dates';
import { bodyweightTrend } from '../core/metrics';
import type { FoodEntry, Meal, Profile, UserFood } from '../core/types';
import { breakdown, dayMeals, energySplit, extraTotals, mealEntries, mealForHour, mealRecord, remaining, type MealSlot } from '../food/meals';
import { DEFAULT_CONTAINERS, waterStats } from '../food/water';
import { lookupBarcode, scanNative, scannerKind } from '../food/barcode';
import { SOURCE_LABEL, useCatalog } from '../food/catalog';
import {
  adaptiveExpenditure, dayTotals, estimatedExpenditure, NUTRIENTS, recipePer100, scale, searchFoods,
  displayName, type Food, type NutrientKey, type Per100,
} from '../food/core';
import { mergeWeighins } from '../health/core';
import { activePhase } from '../core/phase';
import { targetsFor } from '../food/targets';
import { waterOn } from '../food/water';
import { asTemplate, copyTo, frequentFoods } from '../food/days';
import { addFood, addFoods, addWater, deleteFood, deletePlan, deleteWater, saveMeal, savePlan, saveSettings, saveUserFood, uid, useData } from '../store';
import { fmt1, fmtDate, Icon, Num, Page, plural, Segmented, Sheet } from './kit';

const r0 = (n: number) => Math.round(n).toLocaleString();

export function FoodTab({ initialDate, back }: { initialDate?: string; back?: boolean } = {}) {
  const data = useData();
  const [date, setDate] = useState(initialDate ?? today());
  const [adding, setAdding] = useState<Meal | null>(null);
  const [supp, setSupp] = useState(false);
  const [detail, setDetail] = useState<{ title: string; entries: FoodEntry[] } | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const entries = data.food.filter((e) => e.date === date);
  const slots = dayMeals(data.meals, date, entries);
  const supplements = entries.filter((e) => e.kind === 'supplement');
  const totals = dayTotals(entries);
  const weight = bodyweightTrend(mergeWeighins(data.weighins)).at(-1)?.trend ?? null;
  const profile = data.settings.profile;
  const adaptive = useMemo(() => adaptiveExpenditure(data.food, mergeWeighins(data.weighins), today()), [data.food, data.weighins]);
  const expenditure = adaptive.ok ? adaptive.tdee : profile && weight ? estimatedExpenditure(profile, weight) : null;
  const phase = activePhase(data.phases, today());
  const goal = profile && weight && expenditure ? targetsFor(expenditure, profile, weight, phase, data.settings.fatShare ?? 0.25) : null;
  const hasNevo = data.foods.some((f) => f.kind === 'nevo');
  const split = energySplit({ ...totals.values });
  const kcalLeft = goal ? remaining(totals.values.kcal, goal.kcal) : null;
  const addMeal = () => {
    const name = prompt('Meal name', 'Meal');
    if (!name?.trim()) return;
    const order = Math.max(-1, ...slots.map((s) => s.order)) + 1;
    saveMeal({ id: uid(), date, key: uid(), name: name.trim(), order });
  };
  return (
    <Page title="Food" back={back}>
      <div className="week-nav">
        <button className="icon-btn" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}><Icon name="back" /></button>
        <span>{date === today() ? 'Today' : fmtDate(date)}</span>
        <button className="icon-btn flip" aria-label="Next day" disabled={date >= today()} onClick={() => setDate(addDays(date, 1))}><Icon name="back" /></button>
      </div>
      <section className="card hero">
        <span className="muted small">Energy eaten</span>
        <Num value={r0(totals.values.kcal)} unit={goal ? `of ${r0(goal.kcal)} kcal` : 'kcal'} />
        {goal && kcalLeft && <>
          <div className="bar-track"><span className={kcalLeft.over ? 'bar-fill over' : 'bar-fill'} style={{ width: `${Math.min(100, (totals.values.kcal / goal.kcal) * 100)}%` }} /></div>
          <span className={kcalLeft.over ? 'small over-text' : 'small'}>{r0(kcalLeft.left)} kcal {kcalLeft.over ? 'over' : 'left'}</span>
        </>}
        <div className="macro-list">
          {(['protein', 'carbs', 'fat'] as const).map((k) => {
            const t = goal?.[k];
            const rem = t ? remaining(totals.values[k], t) : null;
            return (
              <div key={k} className="macro-line">
                <span className="macro-name">{NUTRIENTS.find((n) => n[0] === k)![1]}{totals.missing[k] ? ' (partial)' : ''}</span>
                <span className="bar-track"><span className={rem?.over ? 'bar-fill over' : 'bar-fill'} style={{ width: `${t ? Math.min(100, (totals.values[k] / t) * 100) : 0}%` }} /></span>
                <span className="num-inline">{fmt1(totals.values[k])}{t ? ` / ${t}` : ''} g</span>
                {rem && <span className={rem.over ? 'tiny over-text' : 'tiny muted'}>{rem.left} g {rem.over ? 'over' : 'left'}</span>}
              </div>
            );
          })}
        </div>
        {split && (
          <div className="split" aria-label={`Energy from protein ${split.protein}%, carbohydrate ${split.carbs}%, fat ${split.fat}%`}>
            <div className="split-bar">
              <span className="split-p" style={{ width: `${split.protein}%` }} /><span className="split-c" style={{ width: `${split.carbs}%` }} />
              <span className="split-f" style={{ width: `${split.fat}%` }} />{split.alcohol > 0 && <span className="split-a" style={{ width: `${split.alcohol}%` }} />}
            </div>
            <span className="tiny muted"><i className="dot split-p" /> Protein {split.protein}% · <i className="dot split-c" /> Carbohydrate {split.carbs}% · <i className="dot split-f" /> Fat {split.fat}%{split.alcohol ? ` · Alcohol ${split.alcohol}%` : ''} of energy</span>
          </div>
        )}
        <div className="button-row">
          <button className="btn small" onClick={() => setDetail({ title: date === today() ? 'Today' : fmtDate(date), entries })} disabled={!entries.length}>All nutrients</button>
        </div>
        <TargetNote adaptive={adaptive} hasProfile={!!profile} weight={weight} onSetup={() => setProfileOpen(true)} />
      </section>
      {slots.map((slot, i) => (
        <MealCard key={slot.key} slot={slot} date={date} list={mealEntries(entries, slot.key)} slots={slots} index={i}
          onAdd={() => setAdding(slot.key)} onDetail={(title, list) => setDetail({ title, entries: list })} />
      ))}
      <button className="btn ghost" onClick={addMeal}><Icon name="plus" size={18} /> Add a meal</button>
      <section className="card">
        <div className="section-head tight"><h2>Supplements</h2><span className="muted small">{plural(supplements.length, 'entry', 'entries')}</span></div>
        <ul className="list">
          {supplements.map((e) => (
            <li key={e.id} className="row">
              <span className="row-main"><span>{e.name}</span><span className="muted small">{e.amount != null ? `${fmt1(e.amount)} ${e.unit ?? ''}` : e.portion ?? ''}{e.at ? ` · ${fmtTime(e.at)}` : ''}{e.kcal ? ` · ${r0(e.kcal)} kcal` : ''}</span></span>
              <button className="icon-btn" aria-label={`Delete ${e.name}`} onClick={() => confirm(`Delete ${e.name}?`) && deleteFood(e.id)}><Icon name="trash" size={18} /></button>
            </li>
          ))}
        </ul>
        <button className="btn ghost" onClick={() => setSupp(true)}><Icon name="plus" size={18} /> Add a supplement</button>
      </section>
      <Water date={date} />
      <DayTools date={date} entries={entries} />
      {entries.length > 0 && <Micros totals={totals} />}
      <p className="muted tiny">Food data: USDA FoodData Central (public domain); packaged products from Open Food Facts (ODbL).
        {hasNevo ? ' Based on data from NEVO online version 2025/9.0, RIVM, Bilthoven and other data sources.' : ''}</p>
      <Sheet open={adding != null} onClose={() => setAdding(null)} title="Add food">
        <AddFood date={date} meal={adding ?? mealForHour(slots, new Date().getHours())} slots={slots} onDone={() => setAdding(null)} />
      </Sheet>
      <Sheet open={supp} onClose={() => setSupp(false)} title="Add a supplement">
        <SupplementForm date={date} onDone={() => setSupp(false)} />
      </Sheet>
      <Sheet open={detail != null} onClose={() => setDetail(null)} title={detail ? `Nutrients: ${detail.title}` : 'Nutrients'}>
        {detail && <NutrientBreakdown entries={detail.entries} />}
      </Sheet>
      <Sheet open={profileOpen} onClose={() => setProfileOpen(false)} title="Targets">
        <ProfileForm initial={profile} onDone={() => setProfileOpen(false)} />
      </Sheet>
    </Page>
  );
}

const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

function MealCard({ slot, date, list, slots, index, onAdd, onDetail }: {
  slot: MealSlot; date: string; list: FoodEntry[]; slots: MealSlot[]; index: number; onAdd: () => void; onDetail: (title: string, list: FoodEntry[]) => void;
}) {
  const t = dayTotals(list).values;
  const rename = () => {
    const name = prompt('Meal name', slot.name);
    if (name?.trim()) saveMeal(mealRecord(slot, date, { name: name.trim() }));
  };
  const remove = () => {
    if (!confirm(list.length ? `Delete ${slot.name} and its ${plural(list.length, 'food')}?` : `Delete ${slot.name}?`)) return;
    saveMeal(mealRecord(slot, date, { hidden: true }), list.map((e) => e.id));
  };
  const move = (dir: -1 | 1) => {
    const other = slots[index + dir];
    if (!other) return;
    saveMeal(mealRecord(slot, date, { order: other.order }));
    saveMeal(mealRecord(other, date, { order: slot.order }));
  };
  return (
    <section className="card">
      <div className="section-head tight">
        <h2>{slot.name}</h2>
        <span className="muted small">{r0(t.kcal)} kcal</span>
        <details className="menu">
          <summary className="icon-btn" aria-label={`${slot.name} options`}><Icon name="more" /></summary>
          <div className="menu-list">
            <button onClick={rename}>Rename</button>
            {index > 0 && <button onClick={() => move(-1)}>Move up</button>}
            {index < slots.length - 1 && <button onClick={() => move(1)}>Move down</button>}
            <button onClick={() => onDetail(slot.name, list)} disabled={!list.length}>All nutrients</button>
            {date !== today() && list.length > 0 && <button onClick={() => addFoods(copyTo(list.map(asTemplate), today()))}>Copy to today</button>}
            <button className="danger" onClick={remove}>Delete meal</button>
          </div>
        </details>
      </div>
      {list.length > 0 && <p className="tiny muted">P {fmt1(t.protein)} g · C {fmt1(t.carbs)} g · F {fmt1(t.fat)} g{t.fibre ? ` · fibre ${fmt1(t.fibre)} g` : ''}</p>}
      <ul className="list">
        {list.map((e) => (
          <li key={e.id} className="row">
            <span className="row-main"><span>{e.name}</span><span className="muted small">{e.portion ?? `${fmt1(e.grams)} g`} · {fmt1(e.protein)} g protein{e.source === 'Tracked' ? ' · Tracked' : ''}</span></span>
            <span className="num-inline">{r0(e.kcal)}</span>
            <button className="icon-btn" aria-label={`Delete ${e.name}`} onClick={() => confirm(`Delete ${e.name}?`) && deleteFood(e.id)}><Icon name="trash" size={18} /></button>
          </li>
        ))}
      </ul>
      <button className="btn ghost" onClick={onAdd}><Icon name="plus" size={18} /> Add to {slot.name.toLowerCase()}</button>
    </section>
  );
}

/** Every nutrient the logged foods carry, with gaps stated. */
function NutrientBreakdown({ entries }: { entries: FoodEntry[] }) {
  const { totals, rows } = breakdown(entries);
  const extra = extraTotals(entries);
  return (
    <div className="stack">
      <p className="muted tiny">{plural(totals.entries, 'food')}. A total marked as a minimum leaves out foods whose source has no value for it.</p>
      <ul className="list">
        {rows.map((r) => (
          <li key={r.key} className="row">
            <span className="row-main"><span>{r.label}</span>{r.missing > 0 && <span className="muted tiny">minimum: {r.missing} of {totals.entries} without a value</span>}</span>
            <span className="num-inline">{fmt1(r.value)} {r.unit}</span>
          </li>
        ))}
        {extra.map(([name, v]) => (
          <li key={name} className="row"><span className="row-main"><span>{name}</span><span className="muted tiny">as the source stored it</span></span><span className="num-inline">{fmt1(v)}</span></li>
        ))}
      </ul>
    </div>
  );
}

function SupplementForm({ date, onDone }: { date: string; onDone: () => void }) {
  const data = useData();
  const known = [...new Map(data.food.filter((e) => e.kind === 'supplement').map((e) => [e.name, e])).values()].slice(-8).reverse();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState('g');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const n = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')));
  const save = (e: { name: string; amount: number | null; unit: string; kcal: number | null; protein: number | null }) => {
    addFood({ date, name: e.name, grams: e.unit === 'g' && e.amount ? e.amount : 0, kcal: e.kcal ?? 0, protein: e.protein ?? 0, carbs: 0, fat: 0,
      nutrients: {}, kind: 'supplement', amount: e.amount, unit: e.unit, at: date === today() ? Date.now() : null, meal: 'snack' });
    onDone();
  };
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); if (name.trim()) save({ name: name.trim(), amount: n(amount), unit, kcal: n(kcal), protein: n(protein) }); }}>
      {known.length > 0 && (
        <div className="chips">
          {known.map((k) => <button type="button" key={k.id} className="chip" onClick={() => save({ name: k.name, amount: k.amount ?? null, unit: k.unit ?? 'g', kcal: k.kcal || null, protein: k.protein || null })}>{k.name}{k.amount != null ? ` ${fmt1(k.amount)} ${k.unit ?? ''}` : ''}</button>)}
        </div>
      )}
      <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Creatine" /></label>
      <div className="template-fields two">
        <label className="field compact"><span>Dose</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="field compact"><span>Unit</span>
          <select value={unit} onChange={(e) => setUnit(e.target.value)}>{['g', 'mg', 'µg', 'IU', 'ml', 'capsules', 'tablets', 'scoops'].map((u) => <option key={u}>{u}</option>)}</select></label>
        <label className="field compact"><span>Energy, kcal (optional)</span><input inputMode="decimal" value={kcal} onChange={(e) => setKcal(e.target.value)} /></label>
        <label className="field compact"><span>Protein, g (optional)</span><input inputMode="decimal" value={protein} onChange={(e) => setProtein(e.target.value)} /></label>
      </div>
      <p className="muted tiny">Energy and protein count only when you enter them, for example for a protein powder.</p>
      <button className="btn primary" disabled={!name.trim()}>Add</button>
    </form>
  );
}

function TargetNote({ adaptive, hasProfile, weight, onSetup }: {
  adaptive: ReturnType<typeof adaptiveExpenditure>; hasProfile: boolean; weight: number | null; onSetup: () => void;
}) {
  if (adaptive.ok) {
    return <p className="muted tiny">Target from your own data: intake {r0(adaptive.intake)} kcal on {adaptive.loggedDays} logged days and a
      trend change of {fmt1(adaptive.trendChangeKg)} kg over the last 28 days give an expenditure of about {r0(adaptive.tdee)} kcal.
      {' '}<button className="link inline" onClick={onSetup}>Goal</button></p>;
  }
  if (!hasProfile || weight == null) {
    return <p className="muted tiny">{weight == null ? 'Log a weigh-in and set ' : 'Set '}your profile for a starting estimate.
      {' '}<button className="link inline" onClick={onSetup}>Set up targets</button></p>;
  }
  return <p className="muted tiny">Target is an estimate (Mifflin-St Jeor × activity). It switches to your own data after {adaptive.need}
    {' '}(now {adaptive.loggedDays} days, {adaptive.weighIns} weigh-ins). <button className="link inline" onClick={onSetup}>Edit</button></p>;
}

function Micros({ totals }: { totals: ReturnType<typeof dayTotals> }) {
  return (
    <details className="card">
      <summary>Other nutrients</summary>
      <ul className="list">
        {NUTRIENTS.slice(5).map(([k, label, unit]) => (
          <li key={k} className="row">
            <span className="row-main"><span>{label}</span>{totals.missing[k] > 0 && <span className="muted tiny">{totals.missing[k]} of {totals.entries} foods have no value, so this is a minimum</span>}</span>
            <span className="num-inline">{fmt1(totals.values[k])} {unit}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function ProfileForm({ initial, onDone }: { initial?: Profile | null; onDone: () => void }) {
  const [p, setP] = useState<Profile>(initial ?? { sex: 'male', age: 25, heightCm: 175, activity: 1.55, goal: 'maintain' });
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); saveSettings({ profile: p }); onDone(); }}>
      <Segmented label="Sex" value={p.sex} onChange={(sex) => setP({ ...p, sex })} options={[['male', 'Male'], ['female', 'Female']]} />
      <div className="template-fields two">
        <label className="field compact"><span>Age</span><input inputMode="numeric" value={p.age} onChange={(e) => setP({ ...p, age: Number(e.target.value) || 0 })} /></label>
        <label className="field compact"><span>Height (cm)</span><input inputMode="numeric" value={p.heightCm} onChange={(e) => setP({ ...p, heightCm: Number(e.target.value) || 0 })} /></label>
      </div>
      <label className="field"><span>Activity outside training</span>
        <select value={p.activity} onChange={(e) => setP({ ...p, activity: Number(e.target.value) })}>
          <option value={1.2}>Mostly sitting (1.2)</option><option value={1.375}>Light (1.375)</option>
          <option value={1.55}>Moderate (1.55)</option><option value={1.725}>Very active (1.725)</option>
        </select></label>
      <Segmented label="Goal" value={p.goal} onChange={(goal) => setP({ ...p, goal })} options={[['lose', 'Lose'], ['maintain', 'Maintain'], ['gain', 'Gain']]} />
      <p className="muted tiny">Lose is 15% below expenditure, gain 10% above. Protein target is 1.6 g per kg of bodyweight.</p>
      <button className="btn primary">Save</button>
    </form>
  );
}

// --- Adding food ---

function AddFood({ date, meal, slots, onDone }: { date: string; meal: Meal; slots: MealSlot[]; onDone: () => void }) {
  const [mode, setMode] = useState<'search' | 'barcode' | 'new' | 'recipe'>('search');
  const [picked, setPicked] = useState<Food | null>(null);
  if (picked) return <AmountForm food={picked} date={date} meal={meal} slots={slots} onBack={() => setPicked(null)} onDone={onDone} />;
  return (
    <div className="stack">
      <Segmented label="Add by" value={mode} onChange={setMode} options={[['search', 'Search'], ['barcode', 'Barcode'], ['new', 'New'], ['recipe', 'Recipe']]} />
      {mode === 'search' && <FoodSearch onPick={setPicked} />}
      {mode === 'barcode' && <BarcodeLookup onPick={setPicked} />}
      {mode === 'new' && <CustomFoodForm onSaved={setPicked} />}
      {mode === 'recipe' && <RecipeForm onSaved={setPicked} />}
    </div>
  );
}

function FoodSearch({ onPick, autoFocus = true }: { onPick: (f: Food) => void; autoFocus?: boolean }) {
  const cat = useCatalog();
  const lang = useData().settings.foodLanguage ?? 'en';
  const [q, setQ] = useState('');
  const hits = useMemo(() => searchFoods(cat.index, q, { boost: cat.boost, limit: 40 }), [cat.index, cat.boost, q]);
  const foodLog = useData().food;
  const frequent = useMemo(() => frequentFoods(foodLog, today()).map((k) => cat.byKey.get(k)).filter((f): f is Food => !!f), [foodLog, cat.byKey]);
  const shown = q.trim() ? hits : frequent;
  return (
    <>
      <label className="search">
        <Icon name="search" size={18} />
        <input autoFocus={autoFocus} placeholder="Search foods (English, Dutch, Italian)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search foods" />
      </label>
      {cat.error && <p className="small" role="alert">The food table could not be loaded.</p>}
      {!cat.ready && !cat.error && <p className="muted small">Loading the food table…</p>}
      {cat.ready && q.trim() && hits.length === 0 && <p className="muted small">No match. The bundled table has English names (USDA); Dutch names
        come with a NEVO import, and packaged Dutch and Italian products from a barcode lookup.</p>}
      <ul className="list">
        {!q.trim() && frequent.length > 0 && <li><h2 className="month">Frequent</h2></li>}
        {shown.map((f) => (
          <li key={f.key}>
            <button className="row" onClick={() => onPick(f)}>
              <span className="row-main"><span>{displayName(f, lang)}</span>
                <span className="muted tiny">{[f.brand, SOURCE_LABEL[f.source] ?? f.source].filter(Boolean).join(' · ')}</span></span>
              <span className="row-value"><span className="num-inline">{f.per100.kcal != null ? r0(f.per100.kcal) : '–'}</span><span className="muted tiny"> kcal/100 g</span></span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function AmountForm({ food, date, meal: initialMeal, slots, onBack, onDone }: { food: Food; date: string; meal: Meal; slots: MealSlot[]; onBack: () => void; onDone: () => void }) {
  const lang = useData().settings.foodLanguage ?? 'en';
  const [portion, setPortion] = useState(food.portions.length ? 0 : -1); // -1 = grams
  const [count, setCount] = useState('1');
  const [grams, setGrams] = useState('100');
  const [meal, setMeal] = useState<Meal>(initialMeal);
  const g = portion >= 0 ? (Number(count.replace(',', '.')) || 0) * food.portions[portion][1] : Number(grams.replace(',', '.')) || 0;
  const n = scale(food.per100, g);
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      if (g <= 0 || food.per100.kcal == null) return;
      const nutrients: Record<string, number | null> = {};
      for (const [k] of NUTRIENTS.slice(5)) nutrients[k] = n[k] ?? null;
      const entry: Omit<FoodEntry, 'id'> = {
        date, name: food.brand ? `${displayName(food, lang)} (${food.brand})` : displayName(food, lang), grams: g, meal,
        kcal: n.kcal ?? 0, protein: n.protein ?? 0, carbs: n.carbs ?? 0, fat: n.fat ?? 0, fibre: n.fibre ?? null, nutrients,
        portion: portion >= 0 ? `${count} × ${food.portions[portion][0]} (${fmt1(g)} g)` : null, foodId: food.key, source: food.source,
        amount: portion >= 0 ? Number(count.replace(',', '.')) || 0 : g, unit: portion >= 0 ? food.portions[portion][0] : 'g', at: date === today() ? Date.now() : null,
      };
      addFood(entry);
      onDone();
    }}>
      <button type="button" className="link" onClick={onBack}>‹ Back</button>
      <h2>{displayName(food, lang)}</h2>
      <p className="muted tiny">{SOURCE_LABEL[food.source] ?? food.source}{food.licence ? ` · ${food.licence}` : ''} · per 100 g: {food.per100.kcal ?? '–'} kcal, {food.per100.protein ?? '–'} g protein</p>
      {food.portions.length > 0 && (
        <label className="field"><span>Amount</span>
          <select value={portion} onChange={(e) => setPortion(Number(e.target.value))}>
            {food.portions.map(([label, w], i) => <option key={i} value={i}>{label} ({fmt1(w)} g)</option>)}
            <option value={-1}>Grams</option>
          </select></label>
      )}
      {portion >= 0
        ? <label className="field"><span>How many</span><input className="num-input big" inputMode="decimal" value={count} onChange={(e) => setCount(e.target.value)} /></label>
        : <label className="field"><span>Grams</span><input className="num-input big" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} autoFocus /></label>}
      <label className="field"><span>Meal</span>
        <select value={meal} onChange={(e) => setMeal(e.target.value)}>{slots.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select></label>
      <p className="small"><span className="num-inline">{r0(n.kcal ?? 0)}</span> kcal · {fmt1(n.protein ?? 0)} g protein · {fmt1(n.carbs ?? 0)} g carbohydrate · {fmt1(n.fat ?? 0)} g fat</p>
      <button className="btn primary" disabled={g <= 0 || food.per100.kcal == null}>Add {fmt1(g)} g</button>
    </form>
  );
}

function BarcodeLookup({ onPick }: { onPick: (f: Food) => void }) {
  const cat = useCatalog();
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [creating, setCreating] = useState(false);
  const kind = scannerKind();
  async function look(c: string) {
    setBusy(true); setMsg(''); setCreating(false);
    const r = await lookupBarcode(c);
    setBusy(false);
    if (r.ok) {
      const f = cat.byKey.get(`user:${r.food.id}`);
      onPick(f ?? { key: `user:${r.food.id}`, source: 'off', sourceId: c, name: r.food.name, per100: r.food.per100 as Per100, portions: r.food.portions, brand: r.food.brand, licence: r.food.licence ?? undefined });
      return;
    }
    setMsg({ invalid: 'That is not a valid EAN or UPC barcode.', not_found: 'Open Food Facts does not know this product. You can add it as your own food.',
      offline: 'No connection, and this product is not cached yet.', error: 'The lookup failed. Try again later.' }[r.reason]);
    if (r.reason === 'not_found') setCreating(true);
  }
  async function scan() {
    if (kind === 'native') {
      try { const c = await scanNative(); if (c) { setCode(c); look(c); } } catch { setMsg('The camera scanner could not start.'); }
    } else setScanning(true);
  }
  if (creating) return <CustomFoodForm barcode={code} onSaved={onPick} />;
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); look(code); }}>
      {kind && <button type="button" className="btn big" onClick={scan}>Scan with camera</button>}
      {scanning && <BrowserScanner onCode={(c) => { setScanning(false); setCode(c); look(c); }} onClose={() => setScanning(false)} />}
      <label className="field"><span>Barcode number</span>
        <input className="num-input big" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder="8710400000000" /></label>
      <button className="btn primary" disabled={busy || code.length < 8}>{busy ? 'Looking up…' : 'Look up'}</button>
      {msg && <p className="small" role="status">{msg}</p>}
      <p className="muted tiny">Products come from Open Food Facts (ODbL), one lookup at a time, and are kept on this device for offline use.</p>
    </form>
  );
}

/** Camera preview with the browser's BarcodeDetector (Chromium). */
function BrowserScanner({ onCode, onClose }: { onCode: (c: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let stream: MediaStream | null = null, stop = false;
    type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
    const Ctor = (globalThis as unknown as { BarcodeDetector: new (o: object) => Detector }).BarcodeDetector;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const det = new Ctor({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
        while (!stop) {
          const found = await det.detect(video.current).catch(() => []);
          if (found[0]?.rawValue) { onCode(found[0].rawValue); return; }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        setErr('Camera not available. Type the number instead.');
      }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [onCode]);
  return (
    <div className="scanner">
      <video ref={video} playsInline muted />
      {err && <p className="small" role="alert">{err}</p>}
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
    </div>
  );
}

const FIELDS: [NutrientKey, string][] = [['kcal', 'Energy (kcal)'], ['protein', 'Protein (g)'], ['carbs', 'Carbohydrate (g)'], ['fat', 'Fat (g)'], ['fibre', 'Fibre (g, optional)']];

function CustomFoodForm({ barcode, onSaved }: { barcode?: string; onSaved: (f: Food) => void }) {
  const [name, setName] = useState('');
  const [vals, setVals] = useState<Record<string, string>>({});
  const [portionName, setPortionName] = useState('');
  const [portionG, setPortionG] = useState('');
  const num = (s?: string) => (s == null || s.trim() === '' ? null : Number(s.replace(',', '.')));
  const valid = name.trim() && num(vals.kcal) != null && ['protein', 'carbs', 'fat'].every((k) => num(vals[k]) != null);
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      if (!valid) return;
      const per100: Record<string, number | null> = {};
      for (const [k] of FIELDS) per100[k] = num(vals[k]);
      const pg = num(portionG);
      const u: UserFood = { id: uid(), kind: 'custom', name: name.trim(), per100, portions: pg ? [[portionName.trim() || 'portion', pg]] : [], barcode: barcode ?? null };
      saveUserFood(u);
      onSaved({ key: `user:${u.id}`, source: 'custom', sourceId: u.id, name: u.name, per100: per100 as Per100, portions: u.portions, barcode: u.barcode });
    }}>
      {barcode && <p className="muted small">Barcode {barcode}</p>}
      <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <p className="muted tiny">Values per 100 g, from the label.</p>
      <div className="template-fields two">
        {FIELDS.map(([k, label]) => (
          <label key={k} className="field compact"><span>{label}</span>
            <input inputMode="decimal" value={vals[k] ?? ''} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} /></label>
        ))}
      </div>
      <div className="template-fields two">
        <label className="field compact"><span>Portion name (optional)</span><input value={portionName} onChange={(e) => setPortionName(e.target.value)} placeholder="1 slice" /></label>
        <label className="field compact"><span>Portion grams</span><input inputMode="decimal" value={portionG} onChange={(e) => setPortionG(e.target.value)} /></label>
      </div>
      <button className="btn primary" disabled={!valid}>Save food</button>
    </form>
  );
}

function RecipeForm({ onSaved }: { onSaved: (f: Food) => void }) {
  const [name, setName] = useState('');
  const [items, setItems] = useState<{ food: Food; grams: string }[]>([]);
  const [cooked, setCooked] = useState('');
  const [servings, setServings] = useState('');
  const [adding, setAdding] = useState(false);
  const parsed = items.map((i) => ({ per100: i.food.per100, grams: Number(i.grams.replace(',', '.')) || 0 }));
  const raw = parsed.reduce((a, i) => a + i.grams, 0);
  const cookedG = Number(cooked.replace(',', '.')) || null;
  const per100 = recipePer100(parsed, cookedG);
  const total = cookedG ?? raw;
  const nServ = Number(servings) || 0;
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      if (!name.trim() || !items.length || per100.kcal == null) return;
      const u: UserFood = {
        id: uid(), kind: 'recipe', name: name.trim(), per100: per100 as Record<string, number | null>,
        portions: nServ > 0 ? [['1 serving', Math.round((total / nServ) * 10) / 10]] : [],
        ingredients: items.map((i) => ({ foodId: i.food.key, name: i.food.name, grams: Number(i.grams) || 0 })), cookedGrams: cookedG,
      };
      saveUserFood(u);
      onSaved({ key: `user:${u.id}`, source: 'recipe', sourceId: u.id, name: u.name, per100, portions: u.portions });
    }}>
      <label className="field"><span>Recipe name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <ul className="list">
        {items.map((i, idx) => (
          <li key={idx} className="row">
            <span className="row-main"><span>{i.food.name}</span></span>
            <input className="num-input small-input" inputMode="decimal" aria-label={`Grams of ${i.food.name}`} value={i.grams}
              onChange={(e) => setItems(items.map((x, j) => (j === idx ? { ...x, grams: e.target.value } : x)))} />
            <span className="muted small">g</span>
            <button type="button" className="icon-btn" aria-label="Remove" onClick={() => setItems(items.filter((_, j) => j !== idx))}><Icon name="trash" size={18} /></button>
          </li>
        ))}
      </ul>
      {adding ? <FoodSearch onPick={(f) => { setItems([...items, { food: f, grams: '100' }]); setAdding(false); }} />
        : <button type="button" className="btn" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> Add ingredient</button>}
      <div className="template-fields two">
        <label className="field compact"><span>Cooked weight, g (optional)</span><input inputMode="decimal" value={cooked} onChange={(e) => setCooked(e.target.value)} placeholder={String(Math.round(raw))} /></label>
        <label className="field compact"><span>Servings (optional)</span><input inputMode="numeric" value={servings} onChange={(e) => setServings(e.target.value)} /></label>
      </div>
      {items.length > 0 && <p className="small">Per 100 g: {per100.kcal != null ? r0(per100.kcal) : '–'} kcal, {fmt1(per100.protein ?? 0)} g protein
        {per100.kcal == null ? ' (an ingredient has no energy value)' : ''}</p>}
      <button className="btn primary" disabled={!name.trim() || !items.length || per100.kcal == null}>Save recipe</button>
    </form>
  );
}


function Water({ date }: { date: string }) {
  const data = useData();
  const [custom, setCustom] = useState('');
  const [editing, setEditing] = useState(false);
  const total = waterOn(data.water, date);
  const log = data.water.filter((w) => w.date === date).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  const last = [...data.water].filter((w) => w.date === date).sort((a, b) => (a.updatedAt ?? 0) - (b.updatedAt ?? 0)).at(-1);
  const goal = data.settings.waterGoalMl ?? null;
  const containers = data.settings.waterContainers ?? DEFAULT_CONTAINERS;
  const s = waterStats(data.water, today(), goal);
  const L = (ml: number) => `${(ml / 1000).toLocaleString(undefined, { maximumFractionDigits: 2 })} L`;
  const at = date === today() ? Date.now() : null;
  return (
    <section className="card stack">
      <div className="section-head tight"><h2>Water</h2><span className="num-inline">{L(total)}{goal ? ` of ${L(goal)}` : ''}</span></div>
      {goal ? <div className="bar-track"><span className="bar-fill cool" style={{ width: `${Math.min(100, (total / goal) * 100)}%` }} /></div> : null}
      <div className="button-row">
        {containers.map((c) => <button key={c.name + c.ml} className="btn small" onClick={() => addWater(c.ml, date, at ?? undefined)}>+ {c.name} {c.ml} ml</button>)}
        {last && <button className="btn small ghost" onClick={() => deleteWater(last.id)}>Undo</button>}
      </div>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); const ml = Math.round(Number(custom)); if (ml > 0 && ml <= 5000) { addWater(ml, date, at ?? undefined); setCustom(''); } }}>
        <input className="num-input" inputMode="numeric" placeholder="Other amount, ml" aria-label="Other amount in ml" value={custom} onChange={(e) => setCustom(e.target.value)} />
        <button className="btn small" disabled={!(Number(custom) > 0 && Number(custom) <= 5000)}>Add</button>
      </form>
      {log.length > 0 && (
        <ul className="list">
          {log.map((w) => (
            <li key={w.id} className="row">
              <span className="row-main"><span>{w.ml} ml</span><span className="muted tiny">{w.at ? fmtTime(w.at) : 'no time'}</span></span>
              <button className="icon-btn" aria-label={`Delete ${w.ml} ml`} onClick={() => deleteWater(w.id)}><Icon name="trash" size={18} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="stat-grid">
        <div><span className="num-inline">{s.avg7 != null ? L(s.avg7) : '–'}</span><span className="tiny muted">7-day average{s.days7 ? ` (${s.days7} days)` : ''}</span></div>
        <div><span className="num-inline">{s.avg30 != null ? L(s.avg30) : '–'}</span><span className="tiny muted">30-day average{s.days30 ? ` (${s.days30} days)` : ''}</span></div>
        <div><span className="num-inline">{s.best ? L(s.best.ml) : '–'}</span><span className="tiny muted">best day{s.best ? `, ${fmtDate(s.best.date, { day: 'numeric', month: 'short' })}` : ''}</span></div>
        <div><span className="num-inline">{goal ? `${s.streak} d` : '–'}</span><span className="tiny muted">{goal ? `streak, best ${s.bestStreak} d` : 'streak needs a goal'}</span></div>
      </div>
      <p className="muted tiny">Averages use only days with water logged; a day without entries is unknown, not zero.</p>
      {editing ? <WaterSettings onDone={() => setEditing(false)} /> : <button className="link small" onClick={() => setEditing(true)}>Goal and containers</button>}
    </section>
  );
}

function WaterSettings({ onDone }: { onDone: () => void }) {
  const st = useData().settings;
  const [goal, setGoal] = useState(String(st.waterGoalMl ?? ''));
  const [list, setList] = useState((st.waterContainers ?? DEFAULT_CONTAINERS).map((c) => ({ name: c.name, ml: String(c.ml) })));
  const ok = list.every((c) => c.name.trim() && Number(c.ml) > 0 && Number(c.ml) <= 5000);
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      if (!ok) return;
      saveSettings({ waterGoalMl: Number(goal) > 0 ? Math.round(Number(goal)) : null, waterContainers: list.map((c) => ({ name: c.name.trim(), ml: Math.round(Number(c.ml)) })) });
      onDone();
    }}>
      <label className="field compact"><span>Daily goal, ml (empty for none)</span><input inputMode="numeric" value={goal} onChange={(e) => setGoal(e.target.value)} /></label>
      {list.map((c, i) => (
        <div key={i} className="inline-form">
          <input aria-label="Container name" value={c.name} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
          <input className="num-input small-input" inputMode="numeric" aria-label="Container ml" value={c.ml} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, ml: e.target.value } : x)))} />
          <button type="button" className="icon-btn" aria-label={`Remove ${c.name}`} onClick={() => setList(list.filter((_, j) => j !== i))}><Icon name="trash" size={18} /></button>
        </div>
      ))}
      <div className="button-row">
        <button type="button" className="btn small" onClick={() => setList([...list, { name: 'Cup', ml: '200' }])}>Add container</button>
        <button className="btn small primary" disabled={!ok}>Save</button>
      </div>
    </form>
  );
}

/** Copy a day to today, save a day as a meal plan, add a plan to this day. */
function DayTools({ date, entries }: { date: string; entries: FoodEntry[] }) {
  const data = useData();
  return (
    <section className="card stack">
      <h2>Days and plans</h2>
      <div className="button-row">
        {date !== today() && entries.length > 0 && <button className="btn small" onClick={() => addFoods(copyTo(entries.map(asTemplate), today()))}>Copy this day to today</button>}
        {entries.length > 0 && <button className="btn small" onClick={() => {
          const name = prompt('Plan name', fmtDate(date));
          if (name) savePlan({ id: uid(), name, entries: entries.map(asTemplate) });
        }}>Save day as plan</button>}
      </div>
      {data.plans.length === 0 ? <p className="muted tiny">A plan is a day of foods and recipes you can add again in one tap.</p> : (
        <ul className="list">
          {data.plans.map((p) => (
            <li key={p.id} className="row">
              <span className="row-main"><span>{p.name}</span><span className="muted small">{p.entries.length} foods · {r0(p.entries.reduce((a, e) => a + e.kcal, 0))} kcal</span></span>
              <button className="btn small" onClick={() => addFoods(copyTo(p.entries, date))}>Add</button>
              <button className="icon-btn" aria-label={`Delete plan ${p.name}`} onClick={() => confirm(`Delete plan “${p.name}”?`) && deletePlan(p.id)}><Icon name="trash" size={18} /></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
