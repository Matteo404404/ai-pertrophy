import type { UserFood } from '../core/types';
import type { Per100 } from './core';

export const OFF_LICENCE = 'Open Food Facts, ODbL';
export const OFF_USER_AGENT = 'ai-pertrophy/0.1 (open-source fitness app)';
const FIELDS = 'code,product_name,product_name_nl,product_name_it,product_name_en,generic_name,brands,nutriments,serving_size,serving_quantity';
export const offUrl = (code: string) => `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${FIELDS}`;

type Obj = Record<string, unknown>;
const n = (v: unknown): number | null => {
  const x = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
  return typeof x === 'number' && Number.isFinite(x) ? x : null;
};

/**
 * Turn an Open Food Facts v2 product response into a stored food. Nutriments are
 * per 100 g (keys ending _100g). Sodium comes in grams and is stored in mg; energy
 * in kcal is used, or kJ / 4.184 when only kJ is given.
 */
export function parseOffProduct(code: string, body: unknown, now = Date.now()): UserFood | null {
  const b = body as Obj;
  if (!b || b.status !== 1 || typeof b.product !== 'object' || !b.product) return null;
  const p = b.product as Obj;
  const m = (p.nutriments ?? {}) as Obj;
  const kcal = n(m['energy-kcal_100g']) ?? (n(m['energy-kj_100g']) != null ? Math.round((n(m['energy-kj_100g'])! / 4.184) * 10) / 10 : null);
  const sodiumG = n(m['sodium_100g']) ?? (n(m['salt_100g']) != null ? n(m['salt_100g'])! / 2.5 : null);
  const per100: Per100 = {
    kcal, protein: n(m['proteins_100g']), carbs: n(m['carbohydrates_100g']), fat: n(m['fat_100g']),
    fibre: n(m['fiber_100g']), sugars: n(m['sugars_100g']), satFat: n(m['saturated-fat_100g']),
    sodium: sodiumG == null ? null : Math.round(sodiumG * 100000) / 100,
    potassium: mg(m['potassium_100g']), calcium: mg(m['calcium_100g']), iron: mg(m['iron_100g']),
    magnesium: mg(m['magnesium_100g']), zinc: mg(m['zinc_100g']), vitC: mg(m['vitamin-c_100g']),
    vitD: ug(m['vitamin-d_100g']), b12: ug(m['vitamin-b12_100g']), folate: ug(m['folates_100g']),
    vitA: ug(m['vitamin-a_100g']), vitE: mg(m['vitamin-e_100g']), vitK: ug(m['vitamin-k_100g']),
    thiamin: mg(m['vitamin-b1_100g']), riboflavin: mg(m['vitamin-b2_100g']), b6: mg(m['vitamin-b6_100g']), niacin: mg(m['vitamin-pp_100g']),
    phosphorus: mg(m['phosphorus_100g']), selenium: ug(m['selenium_100g']), iodine: ug(m['iodine_100g']), copper: mg(m['copper_100g']),
    omega3: n(m['omega-3-fat_100g']),
  };
  const names = [p.product_name, p.product_name_nl, p.product_name_it, p.product_name_en, p.generic_name]
    .filter((s): s is string => typeof s === 'string' && s.trim() !== '').map((s) => s.trim());
  const name = names[0] ?? `Product ${code}`;
  const serving = n(p.serving_quantity);
  return {
    id: `off-${code}`, kind: 'off', name, alt: [...new Set(names.slice(1))], per100,
    names: Object.fromEntries((['nl', 'it', 'en'] as const).map((l) => [l, p[`product_name_${l}`]]).filter(([, v]) => typeof v === 'string' && (v as string).trim())
      .map(([l, v]) => [l, (v as string).trim()])),
    portions: serving && serving > 0 ? [[typeof p.serving_size === 'string' ? p.serving_size : 'serving', serving]] : [],
    brand: typeof p.brands === 'string' ? p.brands.split(',')[0].trim() || null : null,
    barcode: code, sourceId: code, licence: OFF_LICENCE, fetchedAt: now,
  };
}

// OFF stores minerals and vitamins in grams per 100 g.
const mg = (v: unknown) => (n(v) == null ? null : Math.round(n(v)! * 1e5) / 100);
const ug = (v: unknown) => (n(v) == null ? null : Math.round(n(v)! * 1e8) / 100);
