import { describe, expect, it } from 'vitest';
import type { FoodEntry, WeighIn } from '../core/types';
import { addDays } from '../core/dates';
import {
  adaptiveExpenditure, dayTotals, displayName, estimatedExpenditure, indexFoods, isValidBarcode, mifflinStJeor, normalize,
  parseFoodTable, recipePer100, scale, searchFoods, targets, type Food,
} from './core';
import { parseOffProduct } from './off';
import { waterOn } from './water';
import { asTemplate, copyTo, frequentFoods } from './days';

const food = (key: string, name: string, alt: string[] = [], kcal = 100): Food => ({
  key, source: 'test', sourceId: key, name, alt, per100: { kcal, protein: 10, fibre: null }, portions: [],
});

describe('search', () => {
  const index = indexFoods([
    food('a', 'Cheese, gouda', ['Kaas Goudse 48+']), food('b', 'Bread, white', ['Pane bianco']),
    food('c', 'Café crème'), food('d', 'Cheese, gouda, aged, extra long name'), food('e', 'Macaroni, cooked'),
  ]);
  it('ignores accents and case', () => {
    expect(normalize('Café-Crème')).toBe('cafe creme');
    expect(searchFoods(index, 'CAFE').map((f) => f.key)).toEqual(['c']);
  });
  it('matches Dutch and Italian names and word prefixes', () => {
    expect(searchFoods(index, 'kaas').map((f) => f.key)).toEqual(['a']);
    expect(searchFoods(index, 'pane bia').map((f) => f.key)).toEqual(['b']);
    expect(searchFoods(index, 'roni')).toEqual([]); // not a word start
  });
  it('ranks used foods first, then short names', () => {
    expect(searchFoods(index, 'gouda').map((f) => f.key)).toEqual(['a', 'd']);
    expect(searchFoods(index, 'gouda', { boost: new Map([['d', 3]]) }).map((f) => f.key)).toEqual(['d', 'a']);
  });
});

describe('amounts, totals and recipes', () => {
  it('scales per-100 g values and keeps missing as null', () => {
    expect(scale({ kcal: 143, protein: 12.6, fibre: null }, 150)).toMatchObject({ kcal: 214.5, protein: 18.9, fibre: null });
  });
  it('sums a day and counts entries without a value', () => {
    const e = (kcal: number, fibre: number | null): FoodEntry => ({ id: String(kcal), date: '2026-11-28', name: 'x', grams: 100, kcal, protein: 1, carbs: 2, fat: 3, fibre });
    const t = dayTotals([e(200, 3), e(300, null)]);
    expect(t.values.kcal).toBe(500);
    expect(t.values.fibre).toBe(3);
    expect(t.missing.fibre).toBe(1);
  });
  it('computes recipe values per 100 g, raw or cooked', () => {
    const rice = { per100: { kcal: 360, protein: 7, fibre: 1 }, grams: 100 };
    const oil = { per100: { kcal: 884, protein: 0, fibre: null }, grams: 10 };
    const raw = recipePer100([rice, oil]);
    expect(raw.kcal).toBeCloseTo((360 + 88.4) / 1.1, 1);
    expect(raw.fibre).toBeNull(); // oil has no fibre value
    expect(recipePer100([rice, oil], 300).kcal).toBeCloseTo(448.4 / 3, 1);
  });
});

describe('food table file', () => {
  it('keeps source and source id on every food', () => {
    const [f] = parseFoodTable({
      version: 1, nutrients: ['kcal', 'protein'], foods: [[0, '171287', 'Egg, whole, raw, fresh', [143, 12.56], [['1 large', 50]]]],
      sources: [{ id: 'usda-sr', name: 'USDA', version: '2018-04', licence: 'CC0 1.0', url: '' }],
    });
    expect(f).toMatchObject({ key: 'usda-sr:171287', source: 'usda-sr', sourceId: '171287', licence: 'CC0 1.0', per100: { kcal: 143 } });
  });
});

describe('energy', () => {
  const p = { sex: 'male' as const, age: 25, heightCm: 180, activity: 1.55, goal: 'maintain' as const };
  it('uses Mifflin-St Jeor', () => {
    expect(mifflinStJeor(p, 75)).toBe(10 * 75 + 6.25 * 180 - 125 + 5);
    expect(mifflinStJeor({ ...p, sex: 'female' }, 75)).toBe(10 * 75 + 6.25 * 180 - 125 - 161);
    expect(estimatedExpenditure(p, 75)).toBe(Math.round(1755 * 1.55));
    expect(targets(2700, { ...p, goal: 'lose' }, 75)).toEqual({ kcal: 2300, protein: 120 });
  });
  it('shows no adaptive value before enough data', () => {
    const r = adaptiveExpenditure([], [], '2026-11-28');
    expect(r.ok).toBe(false);
  });
  it('derives expenditure from intake and the weight trend', () => {
    const today = '2026-11-28';
    const food: FoodEntry[] = [], weighins: WeighIn[] = [];
    // 60 days at 2500 kcal while losing 0.25 kg/week steadily
    for (let i = 60; i >= 1; i--) {
      const d = addDays(today, -i);
      food.push({ id: 'f' + i, date: d, name: 'x', grams: 1, kcal: 2500, protein: 0, carbs: 0, fat: 0 });
      weighins.push({ id: 'w' + i, date: d, kg: 80 - ((60 - i) * 0.25) / 7 });
    }
    const r = adaptiveExpenditure(food, weighins, today);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.intake).toBe(2500);
      // true expenditure: 2500 + 0.25 * 7700 / 7 = 2775
      expect(r.tdee).toBeGreaterThan(2700);
      expect(r.tdee).toBeLessThan(2850);
    }
  });
});

describe('food language', () => {
  it('shows the name in the chosen language when the source has it', () => {
    const f = { name: 'Cheese Gouda 48+', names: { nl: 'Kaas Goudse 48+', en: 'Cheese Gouda 48+' } };
    expect(displayName(f, 'nl')).toBe('Kaas Goudse 48+');
    expect(displayName(f, 'it')).toBe('Cheese Gouda 48+');
    expect(searchFoods(indexFoods([{ ...food('n', 'Cheese Gouda 48+'), names: f.names }]), 'goudse').map((x) => x.key)).toEqual(['n']);
  });
});

describe('copying and frequent foods', () => {
  const e = (id: string, date: string, foodId: string, meal: 'lunch' | 'dinner' = 'lunch'): FoodEntry =>
    ({ id, date, name: foodId, grams: 100, kcal: 100, protein: 5, carbs: 10, fat: 2, foodId, meal, updatedAt: 5 });
  it('copies a meal or a day to another date without ids or sync fields', () => {
    const t = asTemplate(e('a', '2026-11-27', 'usda-sr:1'));
    expect(t).not.toHaveProperty('id');
    expect(t).not.toHaveProperty('updatedAt');
    expect(copyTo([t], '2026-11-28')).toEqual([{ ...t, date: '2026-11-28' }]);
    expect(copyTo([t], '2026-11-28', 'dinner')[0].meal).toBe('dinner');
  });
  it('lists the most frequent foods of the last 60 days', () => {
    const list = [e('1', '2026-11-20', 'x'), e('2', '2026-11-21', 'y'), e('3', '2026-11-22', 'y'), e('4', '2026-08-01', 'z'), e('5', '2026-08-02', 'z'), e('6', '2026-08-03', 'z')];
    expect(frequentFoods(list, '2026-11-28')).toEqual(['y', 'x']);
  });
});

describe('water', () => {
  it('sums a day and skips deleted entries', () => {
    expect(waterOn([{ id: 'a', date: '2026-11-28', ml: 250 }, { id: 'b', date: '2026-11-28', ml: 500 },
      { id: 'c', date: '2026-11-28', ml: 250, deleted: true }, { id: 'd', date: '2026-11-27', ml: 330 }], '2026-11-28')).toBe(750);
  });
});

describe('barcodes and Open Food Facts', () => {
  it('checks EAN check digits', () => {
    expect(isValidBarcode('8710400000000'.slice(0, 12) + '0')).toBe(false);
    expect(isValidBarcode('4006381333931')).toBe(true); // a valid EAN-13
    expect(isValidBarcode('96385074')).toBe(true); // a valid EAN-8
    expect(isValidBarcode('123')).toBe(false);
  });
  it('parses a product and converts units', () => {
    const f = parseOffProduct('4006381333931', {
      status: 1,
      product: {
        product_name: 'Volle yoghurt', product_name_it: 'Yogurt intero', brands: 'Merk, Other', serving_size: '150 g', serving_quantity: 150,
        nutriments: { 'energy-kj_100g': 255, proteins_100g: 3.5, carbohydrates_100g: 4.5, fat_100g: 3.0, salt_100g: 0.125, 'calcium_100g': 0.12 },
      },
    }, 1)!;
    expect(f).toMatchObject({ id: 'off-4006381333931', kind: 'off', name: 'Volle yoghurt', alt: ['Yogurt intero'], brand: 'Merk', barcode: '4006381333931' });
    expect(f.per100.kcal).toBeCloseTo(60.9, 1);
    expect(f.per100.sodium).toBe(50); // 0.125 g salt = 0.05 g sodium = 50 mg
    expect(f.per100.calcium).toBe(120);
    expect(f.per100.fibre).toBeNull();
    expect(f.portions).toEqual([['150 g', 150]]);
    expect(parseOffProduct('1', { status: 0 })).toBeNull();
  });
});
