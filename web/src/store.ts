import { useSyncExternalStore } from 'react';
import { mergeData } from './core/backup';
import { deloadItem } from './core/program';
import { nextStamp } from './core/devicesync';
import { COVERAGE_VERSION } from './health/sync';
import { today } from './core/dates';
import library from './data/exercises.json';
import { emptyData, LIST_KEYS, type CardioEntry, type DayMeal, type Experiment, type Gym, type Measurement, type MealPlan, type Phase, type Limitation, type Program, type Synced, type AppData, type Exercise, type FoodEntry, type Session, type SetEntry, type Settings, type Template, type WeighIn, type HealthRecord, type UserFood } from './core/types';
import { commit, loadAll, type Change, type StoreName } from './db';

const LIBRARY = library as Exercise[];

const EMPTY: AppData = emptyData();
// full holds every stored record including tombstones; data is the live view the UI reads.
let full: AppData = EMPTY;
let data: AppData = EMPTY;
let ready = false;
const listeners = new Set<() => void>();

export const uid = () => crypto.randomUUID();

function emit() {
  for (const l of listeners) l();
}

const alive = <T extends Synced>(rows: T[]) => rows.filter((r) => !r.deleted);

function liveView(f: AppData): AppData {
  const out = { ...f };
  for (const k of LIST_KEYS) (out as unknown as Record<string, Synced[]>)[k] = alive(f[k] as Synced[]);
  return out;
}

type Rows = Partial<{ [K in StoreName]: AppData[K] }>;

/** Stamp, store and publish changed records. Every write goes through here. */
function write(rows: Rows, settings?: Settings) {
  const now = Date.now();
  const put: Change['put'] = {};
  const next = { ...full };
  for (const [store, list] of Object.entries(rows) as [StoreName, Synced[]][]) {
    if (!list.length) continue;
    const prev = new Map((full[store] as Synced[]).map((r) => [r.id, r.updatedAt]));
    const stamped = list.map((r) => ({ ...r, updatedAt: nextStamp(prev.get(r.id), now) }));
    const byId = new Map(stamped.map((r) => [r.id, r]));
    const kept = (full[store] as Synced[]).filter((r) => !byId.has(r.id));
    (next as unknown as Record<StoreName, Synced[]>)[store] = [...kept, ...stamped];
    put[store] = stamped;
  }
  if (settings) next.settings = { ...settings, updatedAt: now };
  full = next;
  data = liveView(full);
  emit();
  commit({ put, settings: settings && next.settings }).catch((e) => {
    console.error(e);
    alert('Saving failed. Export a backup before closing the app.');
  });
}

const tomb = <T extends Synced>(rows: T[]) => rows.map((r) => ({ ...r, deleted: true }));

export async function init() {
  full = await loadAll();
  data = liveView(full);
  ready = true;
  emit();
}

/** Everything stored, tombstones included, for backups. */
export function getFull() {
  return full;
}

export function useData(): AppData {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => data);
}

export function useReady(): boolean {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => ready);
}

export function getData() {
  return data;
}

/** Bundled library plus custom and imported exercises (those win on id clashes). */
export function exerciseMap(d: AppData): Map<string, Exercise> {
  return new Map([...LIBRARY, ...d.exercises].map((e) => [e.id, e]));
}

export function sessionMap(d: AppData): Map<string, Session> {
  return new Map(d.sessions.map((s) => [s.id, s]));
}

export function activeSession(d: AppData): Session | undefined {
  return d.sessions.find((s) => s.endedAt == null);
}

// --- Training ---

export function startSession(template?: Template, opts: { deload?: boolean; date?: string; programDay?: string | null } = {}): Session {
  const date = opts.date ?? today();
  // A session logged for an earlier day starts at noon of that day.
  const startedAt = date === today() ? Date.now() : new Date(date + 'T12:00:00').getTime();
  const s: Session = { id: uid(), date, startedAt, endedAt: null, name: template?.name ?? null, templateId: template?.id ?? null,
    gymId: data.settings.gymId ?? null, programDay: opts.programDay ?? null };
  const sets: SetEntry[] = [];
  let order = 0;
  for (const item of (template?.items ?? []).map((i) => (opts.deload ? deloadItem(i) : i))) {
    const last = lastSetsFor(item.exerciseId)[0];
    for (let i = 0; i < Math.max(1, item.sets); i++) {
      sets.push({
        id: uid(), sessionId: s.id, exerciseId: item.exerciseId, order: order++,
        weight: last?.weight ?? 0, reps: last?.reps ?? 0, rir: item.rir ?? last?.rir ?? null, done: false,
        holdSec: item.holdSec ?? last?.holdSec ?? null,
      });
    }
  }
  write({ sessions: [s], sets });
  return s;
}

/** Sets of the most recent finished session that trained this exercise. */
export function lastSetsFor(exerciseId: string, beforeSessionId?: string): SetEntry[] {
  const sessions = sessionMap(data);
  const done = data.sets.filter((x) => x.exerciseId === exerciseId && x.done && x.sessionId !== beforeSessionId);
  if (!done.length) return [];
  const latest = done.reduce((a, b) => {
    const sa = sessions.get(a.sessionId), sb = sessions.get(b.sessionId);
    return (sb?.startedAt ?? 0) > (sa?.startedAt ?? 0) ? b : a;
  }).sessionId;
  return done.filter((x) => x.sessionId === latest).sort((a, b) => a.order - b.order);
}

export function addSet(sessionId: string, exerciseId: string): SetEntry {
  const mine = data.sets.filter((x) => x.sessionId === sessionId);
  const prev = mine.filter((x) => x.exerciseId === exerciseId).sort((a, b) => b.order - a.order)[0]
    ?? lastSetsFor(exerciseId, sessionId)[0];
  const order = Math.max(-1, ...mine.map((x) => x.order)) + 1;
  // A first set of a bodyweight exercise starts at the latest weigh-in.
  const body = exerciseMap(data).get(exerciseId)?.bodyweight
    ? [...data.weighins].sort((a, b) => b.date.localeCompare(a.date))[0]?.kg ?? 0 : 0;
  const s: SetEntry = {
    id: uid(), sessionId, exerciseId, order,
    weight: prev?.weight ?? body, reps: prev?.reps ?? 0, rir: prev?.rir ?? null, done: false, holdSec: prev?.holdSec ?? null,
  };
  write({ sets: [s] });
  return s;
}

export function updateSet(id: string, patch: Partial<SetEntry>) {
  const s = data.sets.find((x) => x.id === id);
  if (!s) return;
  write({ sets: [{ ...s, ...patch }] });
}

export function deleteSet(id: string) {
  write({ sets: tomb(data.sets.filter((x) => x.id === id)) });
}

export function removeExerciseFromSession(sessionId: string, exerciseId: string) {
  write({ sets: tomb(data.sets.filter((x) => x.sessionId === sessionId && x.exerciseId === exerciseId)) });
}

/** Ends the session. Unfinished sets are dropped; an empty session is deleted. */
export function finishSession(id: string) {
  const s = data.sessions.find((x) => x.id === id);
  if (!s) return;
  const drop = data.sets.filter((x) => x.sessionId === id && !x.done);
  if (!data.sets.some((x) => x.sessionId === id && x.done)) return deleteSession(id);
  write({ sessions: [{ ...s, endedAt: Date.now() }], sets: tomb(drop) });
}

export function updateSession(id: string, patch: Partial<Session>) {
  const s = data.sessions.find((x) => x.id === id);
  if (!s) return;
  write({ sessions: [{ ...s, ...patch }] });
}

export function deleteSession(id: string) {
  write({ sessions: tomb(data.sessions.filter((x) => x.id === id)), sets: tomb(data.sets.filter((x) => x.sessionId === id)) });
}

// --- Phases and schedule ---

export function savePhase(p: Phase) {
  write({ phases: [p] });
}

export function deletePhase(id: string) {
  write({ phases: tomb(data.phases.filter((x) => x.id === id)) });
}

export function scheduleTemplate(templateId: string, date: string) {
  write({ schedule: [{ id: uid(), date, templateId }] });
}

export function deleteSchedule(id: string) {
  write({ schedule: tomb(data.schedule.filter((x) => x.id === id)) });
}

// --- Programs ---

export function saveProgram(p: Program) {
  // Only one program is active at a time.
  const others = p.active ? data.programs.filter((x) => x.id !== p.id && x.active).map((x) => ({ ...x, active: false })) : [];
  write({ programs: [...others, p] });
}

export function deleteProgram(id: string) {
  write({ programs: tomb(data.programs.filter((x) => x.id === id)) });
}

// --- Experiments ---

export function saveExperiment(e: Experiment) {
  write({ experiments: [e] });
}

export function deleteExperiment(id: string) {
  write({ experiments: tomb(data.experiments.filter((x) => x.id === id)) });
}

// --- Cycle ---

export function addCycleStart(date: string) {
  write({ cycle: [{ id: uid(), date }] });
}

export function deleteCycleStart(id: string) {
  write({ cycle: tomb(data.cycle.filter((x) => x.id === id)) });
}

// --- Water ---

export function addWater(ml: number, date: string, at = Date.now()) {
  write({ water: [{ id: uid(), date, ml, at }] });
}

export function deleteWater(id: string) {
  write({ water: tomb(data.water.filter((x) => x.id === id)) });
}

// --- Cardio ---

export function saveCardio(c: CardioEntry) {
  write({ cardio: [c] });
}

export function deleteCardio(id: string) {
  write({ cardio: tomb(data.cardio.filter((x) => x.id === id)) });
}

// --- Limitations ---

export function saveLimitation(l: Limitation) {
  write({ limitations: [l] });
}

export function deleteLimitation(id: string) {
  write({ limitations: tomb(data.limitations.filter((x) => x.id === id)) });
}

// --- Templates and exercises ---

export function saveTemplate(t: Template) {
  write({ templates: [t] });
}

export function deleteTemplate(id: string) {
  write({ templates: tomb(data.templates.filter((x) => x.id === id)) });
}

export function templateFromSession(sessionId: string, name: string): Template {
  const sets = data.sets.filter((x) => x.sessionId === sessionId && x.done).sort((a, b) => a.order - b.order);
  const items: Template['items'] = [];
  for (const s of sets) {
    const last = items[items.length - 1];
    if (last && last.exerciseId === s.exerciseId) last.sets++;
    else items.push({ exerciseId: s.exerciseId, sets: 1, reps: String(s.reps), rir: s.rir, restSec: null });
  }
  const t = { id: uid(), name, items };
  saveTemplate(t);
  return t;
}

export function saveExercise(e: Exercise) {
  write({ exercises: [{ ...e, custom: true, deleted: false }] });
}

// --- Gyms and body measurements ---

export function saveGym(g: Gym) {
  write({ gyms: [{ ...g, deleted: false }] });
}

/** Deleting a gym clears it from settings; sessions keep the id and show no gym. */
export function deleteGym(id: string) {
  write({ gyms: tomb(data.gyms.filter((x) => x.id === id)) }, data.settings.gymId === id ? { ...data.settings, gymId: null } : undefined);
}

export function saveMeasurement(m: Measurement) {
  write({ measurements: [{ ...m, deleted: false }] });
}

export function deleteMeasurement(id: string) {
  write({ measurements: tomb(data.measurements.filter((x) => x.id === id)) });
}

// --- Body and food ---

export function addWeighIn(kg: number, date = today()) {
  const w: WeighIn = { id: uid(), date, kg, source: 'manual' };
  write({ weighins: [w] });
}

export function deleteWeighIn(id: string) {
  write({ weighins: tomb(data.weighins.filter((x) => x.id === id)) });
}

export function addFood(f: Omit<FoodEntry, 'id'>) {
  write({ food: [{ ...f, id: uid() }] });
}

export function saveUserFood(f: UserFood) {
  write({ foods: [{ ...f, deleted: false }] });
}

export function deleteUserFood(id: string) {
  write({ foods: tomb(data.foods.filter((x) => x.id === id)) });
}

export function addFoods(list: Omit<FoodEntry, 'id'>[]) {
  write({ food: list.map((f) => ({ ...f, id: uid() })) });
}

export function savePlan(p: MealPlan) {
  write({ plans: [p] });
}

export function deletePlan(id: string) {
  write({ plans: tomb(data.plans.filter((x) => x.id === id)) });
}

/** Rename, reorder or hide a meal of a day; hiding also deletes the foods in it. */
export function saveMeal(m: DayMeal, deleteFoodIds: string[] = []) {
  write({ meals: [m], food: tomb(data.food.filter((x) => deleteFoodIds.includes(x.id))) });
}

export function deleteFood(id: string) {
  write({ food: tomb(data.food.filter((x) => x.id === id)) });
}

export function saveSettings(patch: Partial<Settings>) {
  write({}, { ...data.settings, ...patch });
}

/** Store records read from Health Connect. Ids are stable, so a re-read replaces rather than duplicates. */
export function saveHealthChunk(health: HealthRecord[], weighins: WeighIn[]) {
  if (health.length || weighins.length) write({ health, weighins });
}

/** Delete health records by id (nights logged by hand). */
export function deleteHealthRecords(ids: string[]) {
  write({ health: tomb(data.health.filter((x) => ids.includes(x.id))) });
}

export function saveHealthSync(coverage: Settings['healthCoverage'], syncedAt: number) {
  write({}, { ...data.settings, healthCoverage: coverage, healthCoverageVersion: COVERAGE_VERSION, healthSyncedAt: syncedAt });
}

// --- Backup ---

/**
 * Merge an imported backup by last-writer-wins. Records keep their own updatedAt
 * (not stamped with now), so importing an older backup cannot undo newer edits.
 */
export function importData(incoming: AppData) {
  const merged = mergeData(full, incoming);
  const put: Change['put'] = {};
  for (const s of LIST_KEYS) {
    const before = new Map((full[s] as Synced[]).map((r) => [r.id, r]));
    put[s] = (merged[s] as Synced[]).filter((r) => before.get(r.id) !== r);
  }
  full = merged;
  data = liveView(full);
  emit();
  return commit({ put, settings: merged.settings });
}
