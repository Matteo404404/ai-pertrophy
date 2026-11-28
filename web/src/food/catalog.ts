import { useEffect, useMemo, useState } from 'react';
import type { UserFood } from '../core/types';
import { useData } from '../store';
import { indexFoods, parseFoodTable, type Food, type FoodTableFile, type Per100 } from './core';

let tablePromise: Promise<Food[]> | null = null;

/** The bundled table (web/public/foods.json), fetched once and cached by the service worker. */
export function loadTable(): Promise<Food[]> {
  tablePromise ??= fetch('./foods.json')
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((t: FoodTableFile) => parseFoodTable(t))
    .catch((e) => { tablePromise = null; throw e; });
  return tablePromise;
}

export const SOURCE_LABEL: Record<string, string> = {
  'usda-sr': 'USDA', 'usda-foundation': 'USDA', custom: 'Your food', recipe: 'Recipe', off: 'Open Food Facts', nevo: 'NEVO',
};

export function userFoodToFood(u: UserFood): Food {
  return {
    key: `user:${u.id}`, source: u.kind, sourceId: u.sourceId ?? u.id, name: u.name, names: u.names, alt: u.alt, per100: u.per100 as Per100,
    portions: u.portions, licence: u.licence ?? undefined, brand: u.brand, barcode: u.barcode,
  };
}

/** Bundled foods plus the user's own, with a search index. */
export function useCatalog() {
  const data = useData();
  const [table, setTable] = useState<Food[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => { loadTable().then(setTable).catch(() => setError(true)); }, []);
  const user = useMemo(() => data.foods.map(userFoodToFood), [data.foods]);
  const all = useMemo(() => [...user, ...(table ?? [])], [user, table]);
  const index = useMemo(() => indexFoods(all), [all]);
  const byKey = useMemo(() => new Map(all.map((f) => [f.key, f])), [all]);
  const boost = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of data.food) if (e.foodId) m.set(e.foodId, (m.get(e.foodId) ?? 0) + 1);
    for (const f of user) m.set(f.key, (m.get(f.key) ?? 0) + 0.5);
    return m;
  }, [data.food, user]);
  return { ready: table != null, error, index, byKey, boost };
}
