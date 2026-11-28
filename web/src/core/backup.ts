import { isDate } from './dates';
import { DEFAULT_SETTINGS, MUSCLES, type AppData, type Exercise, type FoodEntry, type Session, type SetEntry, type Settings, type Template, type WeighIn } from './types';

export const BACKUP_FORMAT = 'ai-pertrophy-backup';
export const BACKUP_VERSION = 1;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  data: AppData;
}

export function makeBackup(data: AppData, now = new Date()): Backup {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now.toISOString(), data };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown) => typeof v === 'string' && v.length > 0;
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const optNum = (v: unknown) => v == null || num(v);
const optStr = (v: unknown) => v == null || typeof v === 'string';
const muscles = (v: unknown) => Array.isArray(v) && v.every((m) => (MUSCLES as readonly string[]).includes(m as string));

const checks = {
  exercises: (r: Obj) => str(r.id) && str(r.name) && muscles(r.primary) && muscles(r.secondary ?? []),
  sessions: (r: Obj) => str(r.id) && isDate(r.date) && num(r.startedAt) && optNum(r.endedAt) && optStr(r.name),
  sets: (r: Obj) =>
    str(r.id) && str(r.sessionId) && str(r.exerciseId) && num(r.order) && num(r.weight) && r.weight >= 0 &&
    num(r.reps) && r.reps >= 0 && optNum(r.rir) && typeof r.done === 'boolean',
  templates: (r: Obj) =>
    str(r.id) && str(r.name) && Array.isArray(r.items) &&
    r.items.every((i) => isObj(i) && str(i.exerciseId) && num(i.sets) && optNum(i.restSec) && optNum(i.rir)),
  weighins: (r: Obj) => str(r.id) && isDate(r.date) && num(r.kg) && r.kg > 0,
  food: (r: Obj) =>
    str(r.id) && isDate(r.date) && str(r.name) && num(r.grams) && num(r.kcal) && num(r.protein) && num(r.carbs) && num(r.fat),
} satisfies Record<Exclude<keyof AppData, 'settings'>, (r: Obj) => boolean>;

export type ParseResult = { ok: true; data: AppData; counts: Record<string, number> } | { ok: false; error: string };

/** Validate an untrusted backup file. Any invalid record rejects the whole file. */
export function parseBackup(input: unknown): ParseResult {
  if (!isObj(input) || input.format !== BACKUP_FORMAT) return { ok: false, error: 'Not an ai-pertrophy backup file.' };
  if (!num(input.version) || (input.version as number) > BACKUP_VERSION)
    return { ok: false, error: 'This backup comes from a newer version of the app.' };
  const d = input.data;
  if (!isObj(d)) return { ok: false, error: 'The backup has no data section.' };
  const out = { settings: DEFAULT_SETTINGS } as AppData;
  const counts: Record<string, number> = {};
  for (const [key, ok] of Object.entries(checks) as [keyof typeof checks, (r: Obj) => boolean][]) {
    const list = d[key] ?? [];
    if (!Array.isArray(list)) return { ok: false, error: `"${key}" is not a list.` };
    const bad = list.findIndex((r) => !isObj(r) || !ok(r));
    if (bad >= 0) return { ok: false, error: `Invalid record ${bad + 1} in "${key}".` };
    (out as unknown as Record<string, unknown[]>)[key] = list.map((r) => ({ ...(r as Obj) }));
    counts[key] = list.length;
  }
  if (isObj(d.settings)) out.settings = parseSettings(d.settings);
  out.sets = out.sets.map((s) => ({ ...s, rir: s.rir ?? null }));
  out.exercises = out.exercises.map((e) => ({ ...e, secondary: e.secondary ?? [] }));
  return { ok: true, data: out, counts };
}

function parseSettings(s: Obj): Settings {
  const theme = s.theme === 'dark' || s.theme === 'light' || s.theme === 'system' ? s.theme : DEFAULT_SETTINGS.theme;
  const restSec = num(s.restSec) && (s.restSec as number) > 0 ? (s.restSec as number) : DEFAULT_SETTINGS.restSec;
  const p = s.profile;
  const profile =
    isObj(p) && (p.sex === 'male' || p.sex === 'female') && num(p.age) && num(p.heightCm) && num(p.activity) &&
    (p.goal === 'lose' || p.goal === 'maintain' || p.goal === 'gain')
      ? (p as unknown as Settings['profile'])
      : null;
  return { theme, restSec, profile };
}

function mergeById<T extends { id: string }>(base: T[], incoming: T[]): T[] {
  const map = new Map(base.map((r) => [r.id, r]));
  for (const r of incoming) map.set(r.id, r);
  return [...map.values()];
}

/** Records with the same id are replaced by the incoming copy; nothing is deleted. */
export function mergeData(base: AppData, incoming: AppData, keepSettings = true): AppData {
  return {
    exercises: mergeById<Exercise>(base.exercises, incoming.exercises),
    sessions: mergeById<Session>(base.sessions, incoming.sessions),
    sets: mergeById<SetEntry>(base.sets, incoming.sets),
    templates: mergeById<Template>(base.templates, incoming.templates),
    weighins: mergeById<WeighIn>(base.weighins, incoming.weighins),
    food: mergeById<FoodEntry>(base.food, incoming.food),
    settings: keepSettings ? base.settings : incoming.settings,
  };
}
