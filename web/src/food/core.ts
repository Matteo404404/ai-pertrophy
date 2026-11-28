import { addDays, daysBetween } from '../core/dates';
import type { FoodEntry, Profile, WeighIn } from '../core/types';
import { bodyweightTrend } from '../core/metrics';

/** Nutrients tracked per 100 g, in the units shown. Order matches web/public/foods.json. */
export const NUTRIENTS = [
  ['kcal', 'Energy', 'kcal'], ['protein', 'Protein', 'g'], ['carbs', 'Carbohydrate', 'g'], ['fat', 'Fat', 'g'],
  ['fibre', 'Fibre', 'g'], ['sugars', 'Sugars', 'g'], ['satFat', 'Saturated fat', 'g'], ['sodium', 'Sodium', 'mg'],
  ['potassium', 'Potassium', 'mg'], ['calcium', 'Calcium', 'mg'], ['iron', 'Iron', 'mg'], ['magnesium', 'Magnesium', 'mg'],
  ['zinc', 'Zinc', 'mg'], ['vitC', 'Vitamin C', 'mg'], ['vitD', 'Vitamin D', 'µg'], ['b12', 'Vitamin B12', 'µg'],
  ['folate', 'Folate', 'µg'], ['vitA', 'Vitamin A (RAE)', 'µg'], ['vitE', 'Vitamin E', 'mg'], ['vitK', 'Vitamin K', 'µg'],
  ['thiamin', 'Thiamin (B1)', 'mg'], ['riboflavin', 'Riboflavin (B2)', 'mg'], ['b6', 'Vitamin B6', 'mg'], ['niacin', 'Niacin', 'mg'],
  ['phosphorus', 'Phosphorus', 'mg'], ['selenium', 'Selenium', 'µg'], ['iodine', 'Iodine', 'µg'], ['copper', 'Copper', 'mg'],
  ['omega3', 'Omega-3 fats', 'g'], ['alcohol', 'Alcohol', 'g'], ['water', 'Water in food', 'g'],
] as const;
export type NutrientKey = (typeof NUTRIENTS)[number][0];
/** null means the source does not report it, which is not the same as 0. */
export type Per100 = Partial<Record<NutrientKey, number | null>>;

export type FoodLanguage = 'en' | 'nl' | 'it';

export interface Food {
  key: string; // source:sourceId
  source: string;
  sourceId: string;
  name: string;
  /** names by language where the source gives them, e.g. NEVO: { nl, en } */
  names?: Partial<Record<FoodLanguage, string>>;
  /** other names to search on, e.g. Dutch or Italian */
  alt?: string[];
  per100: Per100;
  portions: [string, number][];
  licence?: string;
  brand?: string | null;
  barcode?: string | null;
}

export interface FoodTableFile {
  version: number;
  nutrients: NutrientKey[];
  sources: { id: string; name: string; version: string; licence: string; url: string }[];
  foods: [number, string, string, (number | null)[], [string, number][]][];
}

export function parseFoodTable(t: FoodTableFile): Food[] {
  return t.foods.map(([si, id, name, values, portions]) => {
    const src = t.sources[si];
    const per100: Per100 = {};
    t.nutrients.forEach((k, i) => (per100[k] = values[i] ?? null));
    return { key: `${src.id}:${id}`, source: src.id, sourceId: id, name, per100, portions, licence: src.licence };
  });
}

/** The name in the chosen language when the source has one, else the main name. */
export function displayName(f: Pick<Food, 'name' | 'names'>, lang: FoodLanguage = 'en'): string {
  return f.names?.[lang] ?? f.name;
}

// --- Search ---

/** Lower case, accents removed, punctuation as spaces: "Café-crème" -> "cafe creme". */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export interface Indexed {
  food: Food;
  words: string[];
  primaryLen: number;
}

export function indexFoods(foods: Food[]): Indexed[] {
  return foods.map((food) => {
    const names = [food.name, ...Object.values(food.names ?? {}), ...(food.alt ?? []), food.brand ?? ''].map(normalize);
    return { food, words: names.join(' ').split(' ').filter(Boolean), primaryLen: names[0].split(' ').length };
  });
}

/**
 * Every query word must start a word of the food's names (in any language). Ranked by:
 * foods used before, then shorter primary names, then alphabetically.
 */
export function searchFoods(index: Indexed[], query: string, opts: { limit?: number; boost?: Map<string, number> } = {}): Food[] {
  const q = normalize(query).split(' ').filter(Boolean);
  if (!q.length) return [];
  const hits = index.filter((x) => q.every((t) => x.words.some((w) => w.startsWith(t))));
  const boost = opts.boost ?? new Map();
  hits.sort((a, b) => (boost.get(b.food.key) ?? 0) - (boost.get(a.food.key) ?? 0) || a.primaryLen - b.primaryLen
    || a.food.name.localeCompare(b.food.name));
  return hits.slice(0, opts.limit ?? 50).map((x) => x.food);
}

// --- Amounts and totals ---

export function scale(per100: Per100, grams: number): Per100 {
  const out: Per100 = {};
  for (const [k] of NUTRIENTS) {
    const v = per100[k];
    out[k] = v == null ? null : Math.round(v * grams) / 100;
  }
  return out;
}

export interface DayTotals {
  values: Record<NutrientKey, number>;
  /** entries with no value for the nutrient; the total is then a lower bound */
  missing: Record<NutrientKey, number>;
  entries: number;
}

export function dayTotals(entries: FoodEntry[]): DayTotals {
  const values = {} as Record<NutrientKey, number>;
  const missing = {} as Record<NutrientKey, number>;
  for (const [k] of NUTRIENTS) { values[k] = 0; missing[k] = 0; }
  for (const e of entries) {
    const n = entryNutrients(e);
    for (const [k] of NUTRIENTS) {
      const v = n[k];
      if (v == null) missing[k]++;
      else values[k] += v;
    }
  }
  return { values, missing, entries: entries.length };
}

/** Nutrients of a logged entry (stored as eaten, not per 100 g). */
export function entryNutrients(e: FoodEntry): Per100 {
  return { ...(e.nutrients ?? {}), kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat, fibre: e.fibre ?? e.nutrients?.fibre ?? null };
}

/**
 * Per-100 g values of a recipe from its ingredients. With cookedGrams the result is per
 * 100 g of the cooked dish (water lost or gained in cooking), else per 100 g of raw
 * ingredients. A nutrient missing from any ingredient is null for the recipe.
 */
export function recipePer100(items: { per100: Per100; grams: number }[], cookedGrams?: number | null): Per100 {
  const raw = items.reduce((a, i) => a + i.grams, 0);
  const weight = cookedGrams && cookedGrams > 0 ? cookedGrams : raw;
  const out: Per100 = {};
  if (!weight) return out;
  for (const [k] of NUTRIENTS) {
    let sum = 0, known = true;
    for (const i of items) {
      const v = i.per100[k];
      if (i.grams > 0 && v == null) known = false;
      else if (v != null) sum += (v * i.grams) / 100;
    }
    out[k] = known ? Math.round((sum / weight) * 10000) / 100 : null;
  }
  return out;
}

// --- Energy targets ---

/** Mifflin-St Jeor resting energy (Mifflin et al. 1990), kcal/day. */
export function mifflinStJeor(p: Pick<Profile, 'sex' | 'age' | 'heightCm'>, kg: number): number {
  return 10 * kg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
}

/** Starting estimate of daily energy needs: Mifflin-St Jeor times the activity factor. */
export function estimatedExpenditure(p: Profile, kg: number): number {
  return Math.round(mifflinStJeor(p, kg) * p.activity);
}

export const KCAL_PER_KG = 7700;
export const ADAPTIVE = { windowDays: 28, minLoggedDays: 14, minWeighIns: 8 };

export type Adaptive =
  | { ok: true; tdee: number; intake: number; trendChangeKg: number; loggedDays: number; weighIns: number; from: string; to: string }
  | { ok: false; loggedDays: number; weighIns: number; need: string };

/**
 * Energy expenditure from your own data (energy balance): over the last 28 complete days,
 * mean intake on logged days minus the change of the smoothed weight trend times
 * 7700 kcal/kg, per day. Needs at least 14 logged days and 8 weigh-ins in the window.
 * Assumes logged days are complete and representative, and that the trend change is
 * mostly tissue; early weeks of a diet (water, glycogen) bias it.
 */
export function adaptiveExpenditure(food: FoodEntry[], weighins: WeighIn[], today: string): Adaptive {
  const to = addDays(today, -1);
  const from = addDays(to, -(ADAPTIVE.windowDays - 1));
  const perDay = new Map<string, number>();
  for (const e of food) if (e.date >= from && e.date <= to) perDay.set(e.date, (perDay.get(e.date) ?? 0) + e.kcal);
  const inWindow = weighins.filter((w) => w.date >= from && w.date <= to);
  const loggedDays = perDay.size, weighIns = inWindow.length;
  if (loggedDays < ADAPTIVE.minLoggedDays || weighIns < ADAPTIVE.minWeighIns) {
    return { ok: false, loggedDays, weighIns, need: `${ADAPTIVE.minLoggedDays} logged days and ${ADAPTIVE.minWeighIns} weigh-ins in the last ${ADAPTIVE.windowDays} days` };
  }
  const trend = bodyweightTrend(weighins.filter((w) => w.date <= to));
  const start = [...trend].reverse().find((p) => p.date <= from) ?? trend.find((p) => p.date >= from)!;
  const end = trend[trend.length - 1];
  const span = Math.max(1, daysBetween(start.date, end.date));
  const intake = [...perDay.values()].reduce((a, b) => a + b, 0) / loggedDays;
  const change = end.trend - start.trend;
  return { ok: true, tdee: Math.round(intake - (change * KCAL_PER_KG) / span), intake: Math.round(intake), trendChangeKg: change, loggedDays, weighIns, from, to };
}

/** Daily energy target from expenditure and goal; protein from bodyweight. */
export function targets(expenditure: number, p: Profile, kg: number) {
  const factor = p.goal === 'lose' ? 0.85 : p.goal === 'gain' ? 1.1 : 1;
  // 1.6 g/kg/day: the point past which extra protein added little to muscle gain (Morton et al. 2018).
  return { kcal: Math.round((expenditure * factor) / 10) * 10, protein: Math.round(1.6 * kg) };
}

// --- Barcodes ---

/** Valid EAN-13, EAN-8 or UPC-A (check digit verified). */
export function isValidBarcode(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(code)) return false;
  const d = code.split('').map(Number);
  const check = d.pop()!;
  const sum = d.reverse().reduce((a, x, i) => a + x * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}
