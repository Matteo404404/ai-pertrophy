import { isDate } from './dates';
import { DEFAULT_SETTINGS, HEALTH_KINDS, LIST_KEYS, MUSCLES, PATTERNS, PHASE_TYPES, POSITIONS, PROFILES, type ListKey, type Synced, type AppData, type Settings } from './types';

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
const meta = (r: Obj) => optNum(r.updatedAt) && (r.deleted == null || typeof r.deleted === 'boolean');
const numMap = (v: unknown) => isObj(v) && Object.values(v).every((x) => x == null || num(x));
const scale = (v: unknown, lo: number, hi: number) => v == null || (num(v) && (v as number) >= lo && (v as number) <= hi);
function checkIn(c: unknown): boolean {
  if (!isObj(c)) return false;
  const b = c.before, a = c.after;
  const okB = b == null || (isObj(b) && scale(b.sleep, 1, 5) && scale(b.jointPain, 0, 3) && optStr(b.painNote) &&
    ['energy', 'mood', 'sorenessLevel', 'stress'].every((k) => scale(b[k], 1, 5)) &&
    (b.soreness == null || (isObj(b.soreness) && Object.entries(b.soreness).every(([m, v]) => (MUSCLES as readonly string[]).includes(m) && scale(v, 0, 3)))));
  const okA = a == null || (isObj(a) && scale(a.pump, 0, 3) && scale(a.effort, 1, 10) &&
    ['satisfaction', 'intensity', 'progress', 'motivation', 'enjoyment'].every((k) => scale(a[k], 1, 5)));
  return okB && okA;
}
const oneOf = (v: unknown, o: object) => v == null || (typeof v === 'string' && Object.hasOwn(o, v));
/** Only http(s) links are kept, so an imported file cannot add a javascript: link. */
export const isVideoUrl = (v: unknown) => typeof v === 'string' && /^https?:\/\/[^\s]+$/i.test(v) && v.length <= 500;
const optBool = (v: unknown) => v == null || typeof v === 'boolean';
const strList = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');
const pos = (v: unknown) => num(v) && (v as number) >= 0;
function rule(v: unknown): boolean {
  if (!isObj(v)) return false;
  if (v.kind === 'double') return optNum(v.low) && optNum(v.high) && optNum(v.step);
  if (v.kind === 'load') return pos(v.step);
  return v.kind === 'rir' && pos(v.from) && pos(v.to);
}
function exerciseDetail(d: unknown): boolean {
  if (!isObj(d)) return false;
  const nums = ['distanceM', 'kcal', 'steps', 'elevationM', 'avgSpeed', 'avgWatts', 'maxWatts', 'avgCadence'].every((k) => optNum(d[k]));
  const hr = d.hr == null || (Array.isArray(d.hr) && d.hr.every((p) => Array.isArray(p) && p.length === 2 && num(p[0]) && num(p[1])));
  const spans = (v: unknown) => v == null || (Array.isArray(v) && v.every((s) => isObj(s) && num(s.start) && num(s.end)));
  return nums && hr && spans(d.segments) && spans(d.laps);
}
const muscles = (v: unknown) => Array.isArray(v) && v.every((m) => (MUSCLES as readonly string[]).includes(m as string));

const checks = {
  exercises: (r: Obj) =>
    str(r.id) && str(r.name) && muscles(r.primary) && muscles(r.secondary ?? []) && (r.bodyweight == null || typeof r.bodyweight === 'boolean') &&
    oneOf(r.pattern, PATTERNS) && oneOf(r.position, POSITIONS) && oneOf(r.profile, PROFILES) && optStr(r.cues) &&
    (r.videos == null || (Array.isArray(r.videos) && r.videos.length <= 3 && r.videos.every(isVideoUrl))) &&
    (r.defaults == null || (isObj(r.defaults) && optStr(r.defaults.reps) && optNum(r.defaults.rir) && optNum(r.defaults.restSec))),
  sessions: (r: Obj) => str(r.id) && isDate(r.date) && num(r.startedAt) && optNum(r.endedAt) && optStr(r.name) &&
    optStr(r.notes) && (r.exerciseNotes == null || (isObj(r.exerciseNotes) && Object.values(r.exerciseNotes).every((v) => typeof v === 'string'))) &&
    (r.checkIn == null || checkIn(r.checkIn)) && optStr(r.gymId) && optStr(r.programDay) && optBool(r.deload) &&
    (r.programRef == null || isObj(r.programRef)),
  sets: (r: Obj) =>
    str(r.id) && str(r.sessionId) && str(r.exerciseId) && num(r.order) && num(r.weight) && (r.weight as number) >= 0 &&
    num(r.reps) && (r.reps as number) >= 0 && optNum(r.rir) && typeof r.done === 'boolean' && scale(r.holdSec, 0, 36000) &&
    optStr(r.note) && optStr(r.method) && optStr(r.videoId) && optStr(r.videoRef) && optBool(r.failure) && optBool(r.warmup) &&
    (r.side2 == null || (isObj(r.side2) && num(r.side2.weight) && num(r.side2.reps) && optNum(r.side2.rir) && optStr(r.side2.note))),
  templates: (r: Obj) =>
    str(r.id) && str(r.name) && Array.isArray(r.items) &&
    r.items.every((i) => isObj(i) && str(i.exerciseId) && num(i.sets) && optNum(i.restSec) && optNum(i.rir) && optStr(i.superset) &&
      optNum(i.holdSec) && optNum(i.holds) && optStr(i.tempo)) &&
    optStr(r.folder) && optStr(r.tag) && optStr(r.description),
  weighins: (r: Obj) =>
    str(r.id) && isDate(r.date) && num(r.kg) && (r.kg as number) > 0 &&
    (r.source == null || r.source === 'manual' || r.source === 'tracked' || r.source === 'health-connect'),
  health: (r: Obj) =>
    str(r.id) && (HEALTH_KINDS as readonly string[]).includes(r.kind as string) && isDate(r.date) && str(r.source) &&
    optNum(r.start) && optNum(r.end) && optNum(r.value) && optNum(r.min) && optNum(r.max) &&
    (r.stages == null || (Array.isArray(r.stages) && r.stages.every((s) => isObj(s) && num(s.start) && num(s.end) && num(s.stage)))) &&
    optNum(r.asleepMin) && (r.stageMin == null || numMap(r.stageMin)) && optNum(r.efficiency) && scale(r.quality, 1, 5) &&
    (r.detail == null || exerciseDetail(r.detail)),
  food: (r: Obj) =>
    str(r.id) && isDate(r.date) && str(r.name) && num(r.grams) && num(r.kcal) && num(r.protein) && num(r.carbs) && num(r.fat) &&
    optNum(r.fibre) && (r.nutrients == null || numMap(r.nutrients)) && optStr(r.foodId) && optStr(r.portion) && optStr(r.meal) &&
    (r.kind == null || r.kind === 'food' || r.kind === 'supplement') && optNum(r.amount) && optStr(r.unit) && optNum(r.at),
  foods: (r: Obj) =>
    str(r.id) && str(r.name) && ['custom', 'recipe', 'off', 'nevo'].includes(r.kind as string) && numMap(r.per100) &&
    Array.isArray(r.portions) && r.portions.every((p) => Array.isArray(p) && typeof p[0] === 'string' && num(p[1])) &&
    optStr(r.barcode) && optStr(r.licence),
  programs: (r: Obj) =>
    str(r.id) && str(r.name) && isDate(r.start) && num(r.weeks) && (r.weeks as number) >= 1 && optNum(r.deloadWeek) &&
    Array.isArray(r.days) && r.days.every((d) => isObj(d) && num(d.dow) && (d.dow as number) >= 0 && (d.dow as number) <= 6 && str(d.templateId)) &&
    (r.rules == null || (isObj(r.rules) && Object.values(r.rules).every(rule))) &&
    (r.moves == null || (Array.isArray(r.moves) && r.moves.every((m) => isObj(m) && isDate(m.from) && (m.to == null || isDate(m.to))))),
  limitations: (r: Obj) =>
    str(r.id) && (r.kind === 'muscle' ? (MUSCLES as readonly string[]).includes(r.muscle as string) : r.kind === 'exercise' && str(r.exerciseId)) &&
    isDate(r.from) && (r.to == null || isDate(r.to)) && optStr(r.note),
  cardio: (r: Obj) =>
    str(r.id) && isDate(r.date) && num(r.minutes) && (r.minutes as number) > 0 && str(r.type) && optNum(r.start) &&
    optNum(r.distanceKm) && optNum(r.kcal) && optStr(r.note) && optStr(r.name) && optNum(r.avgHr) && optNum(r.maxHr) && scale(r.rpe, 1, 10) &&
    (r.fields == null || numMap(r.fields)) && optStr(r.hcId) && (r.unlinked == null || (Array.isArray(r.unlinked) && r.unlinked.every(str))) &&
    (r.rounds == null || (Array.isArray(r.rounds) && r.rounds.every((x) => isObj(x) && num(x.workSec) && optNum(x.restSec) && (x.values == null || numMap(x.values))))),
  water: (r: Obj) => str(r.id) && isDate(r.date) && num(r.ml) && (r.ml as number) > 0 && (r.ml as number) <= 5000 && optNum(r.at),
  cycle: (r: Obj) => str(r.id) && isDate(r.date),
  experiments: (r: Obj) => str(r.id) && str(r.name) && isDate(r.start) && isDate(r.end) && (r.end as string) >= (r.start as string) && str(r.outcome),
  plans: (r: Obj) => str(r.id) && str(r.name) && Array.isArray(r.entries) &&
    r.entries.every((e) => isObj(e) && str(e.name) && num(e.grams) && num(e.kcal) && num(e.protein) && num(e.carbs) && num(e.fat)),
  phases: (r: Obj) => str(r.id) && (PHASE_TYPES as readonly string[]).includes(r.type as string) && isDate(r.start) && isDate(r.end) &&
    (r.end as string) >= (r.start as string) && isObj(r.goals) && Object.values(r.goals).every((v) => v == null || num(v)),
  schedule: (r: Obj) => str(r.id) && isDate(r.date) && str(r.templateId),
  meals: (r: Obj) => str(r.id) && isDate(r.date) && str(r.key) && typeof r.name === 'string' && num(r.order) && (r.hidden == null || typeof r.hidden === 'boolean'),
  gyms: (r: Obj) => str(r.id) && str(r.name) && strList(r.equipment) && (r.items == null || strList(r.items)) && (r.exerciseIds == null || strList(r.exerciseIds)),
  measurements: (r: Obj) => str(r.id) && isDate(r.date) && str(r.site) && num(r.value) && str(r.unit),
} satisfies Record<ListKey, (r: Obj) => boolean>;

/** Settings an import may set (from the Tracked importer), each checked; everything else in settings stays as it is. */
export type SettingsPatch = Partial<Pick<Settings, 'restSec' | 'waterGoalMl' | 'sessionsPerWeek'>>;
export function parsePatch(v: unknown): SettingsPatch | null {
  if (!isObj(v)) return null;
  const out: SettingsPatch = {};
  for (const k of ['restSec', 'waterGoalMl', 'sessionsPerWeek'] as const) if (num(v[k]) && (v[k] as number) > 0 && (v[k] as number) < 100_000) out[k] = v[k] as number;
  return Object.keys(out).length ? out : null;
}

export type ParseResult = { ok: true; data: AppData; counts: Record<string, number>; patch?: SettingsPatch | null } | { ok: false; error: string };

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
    const bad = list.findIndex((r) => !isObj(r) || !meta(r) || !ok(r));
    if (bad >= 0) return { ok: false, error: `Invalid record ${bad + 1} in "${key}".` };
    (out as unknown as Record<string, unknown[]>)[key] = list.map((r) => ({ ...(r as Obj) }));
    counts[key] = list.length;
  }
  if (isObj(d.settings)) out.settings = parseSettings(d.settings);
  out.sets = out.sets.map((s) => ({ ...s, rir: s.rir ?? null }));
  out.exercises = out.exercises.map((e) => ({ ...e, secondary: e.secondary ?? [] }));
  return { ok: true, data: out, counts, patch: parsePatch(d.settingsPatch) };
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
  const healthSyncedAt = num(s.healthSyncedAt) ? (s.healthSyncedAt as number) : null;
  const pg = s.progression;
  const progression = isObj(pg) && num(pg.low) && num(pg.high) && num(pg.rir) && num(pg.step) && (pg.low as number) > 0 && (pg.high as number) >= (pg.low as number)
    ? { low: pg.low as number, high: pg.high as number, rir: pg.rir as number, step: pg.step as number } : DEFAULT_SETTINGS.progression;
  const foodLanguage = s.foodLanguage === 'nl' || s.foodLanguage === 'it' ? s.foodLanguage : 'en';
  const containers = Array.isArray(s.waterContainers) && s.waterContainers.every((c) => isObj(c) && typeof c.name === 'string' && num(c.ml) && (c.ml as number) > 0 && (c.ml as number) <= 5000)
    ? (s.waterContainers as Settings['waterContainers']) : null;
  const posOrNull = (v: unknown) => (num(v) && (v as number) > 0 ? (v as number) : null);
  return { ...s, theme, restSec, profile, healthSyncedAt, progression, foodLanguage, cycleEnabled: s.cycleEnabled === true,
    waterContainers: containers, waterGoalMl: posOrNull(s.waterGoalMl), maxHr: posOrNull(s.maxHr), sessionsPerWeek: posOrNull(s.sessionsPerWeek),
    gymId: typeof s.gymId === 'string' ? s.gymId : null, mediaSync: s.mediaSync === true, updatedAt: num(s.updatedAt) ? (s.updatedAt as number) : 0 } as Settings;
}

/**
 * Last writer wins per record: the copy with the later updatedAt is kept, and on a
 * tie (or when neither has a time) the incoming copy. Tombstones merge like any
 * other record, so a deletion made elsewhere is applied.
 */
export function mergeById<T extends Synced>(base: T[], incoming: T[]): T[] {
  const map = new Map(base.map((r) => [r.id, r]));
  for (const r of incoming) {
    const cur = map.get(r.id);
    if (!cur || (r.updatedAt ?? 0) >= (cur.updatedAt ?? 0)) map.set(r.id, r);
  }
  return [...map.values()];
}

export function mergeData(base: AppData, incoming: AppData): AppData {
  const out = { ...base };
  for (const k of LIST_KEYS) (out as unknown as Record<string, Synced[]>)[k] = mergeById(base[k] as Synced[], (incoming[k] ?? []) as Synced[]);
  out.settings = (incoming.settings.updatedAt ?? 0) > (base.settings.updatedAt ?? 0) ? incoming.settings : base.settings;
  return out;
}
