import { MUSCLE_LABEL, PATTERNS, type Exercise, type Gym, type Muscle, type Pattern, type Session, type SetEntry } from './types';

export interface LibraryFilter {
  q: string;
  muscles: Muscle[];
  equipment: string | null;
  pattern: Pattern | null;
  /** only exercises used in the last 30 days, most recent first */
  recent: boolean;
  favourite: boolean;
  mine: boolean;
  /** only exercises that can be done at this gym */
  gym: Gym | null;
}

/** An exercise can be done at a gym when it is listed for it, uses bodyweight or no set equipment, or its equipment is there. */
export function atGym(e: Exercise, g: Gym): boolean {
  if (g.exerciseIds?.includes(e.id)) return true;
  return !e.equipment || e.equipment === 'Bodyweight' || g.equipment.includes(e.equipment);
}
export const NO_FILTER: LibraryFilter = { q: '', muscles: [], equipment: null, pattern: null, recent: false, favourite: false, mine: false, gym: null };

export interface Usage { count: number; last: string }

/** Finished sets and the last date per exercise. */
export function usage(sets: SetEntry[], sessions: Map<string, Session>): Map<string, Usage> {
  const out = new Map<string, Usage>();
  for (const s of sets) {
    if (!s.done) continue;
    const d = sessions.get(s.sessionId)?.date ?? '';
    const u = out.get(s.exerciseId) ?? { count: 0, last: '' };
    u.count++;
    if (d > u.last) u.last = d;
    out.set(s.exerciseId, u);
  }
  return out;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Number of active filters other than the search text. */
export const filterCount = (f: LibraryFilter) => f.muscles.length + (f.equipment ? 1 : 0) + (f.pattern ? 1 : 0) + (f.recent ? 1 : 0) + (f.favourite ? 1 : 0) + (f.mine ? 1 : 0) + (f.gym ? 1 : 0);

/**
 * Exercises matching every search word (in the name, equipment, pattern or muscles) and
 * every filter; a muscle filter matches primary or secondary muscles. Sorted by most
 * used, or by last use when recent is on, then by name.
 */
export function filterExercises(list: Exercise[], f: LibraryFilter, use: Map<string, Usage>, today: string): Exercise[] {
  const words = fold(f.q).split(/\s+/).filter(Boolean);
  const since = new Date(Date.parse(today + 'T00:00:00Z') - 30 * 864e5).toISOString().slice(0, 10);
  return list.filter((e) => {
    const hay = fold([e.name, e.equipment ?? '', e.pattern ? PATTERNS[e.pattern] : '', ...e.primary.map((m) => MUSCLE_LABEL[m])].join(' '));
    if (!words.every((w) => hay.includes(w))) return false;
    if (f.muscles.length && !f.muscles.some((m) => e.primary.includes(m) || e.secondary.includes(m))) return false;
    if (f.equipment && e.equipment !== f.equipment) return false;
    if (f.pattern && e.pattern !== f.pattern) return false;
    if (f.favourite && !e.favourite) return false;
    if (f.mine && !e.custom) return false;
    if (f.gym && !atGym(e, f.gym)) return false;
    if (f.recent && !((use.get(e.id)?.last ?? '') >= since)) return false;
    return true;
  }).sort((a, b) => {
    const ua = use.get(a.id), ub = use.get(b.id);
    if (f.recent) return (ub?.last ?? '').localeCompare(ua?.last ?? '') || a.name.localeCompare(b.name);
    return (ub?.count ?? 0) - (ua?.count ?? 0) || a.name.localeCompare(b.name);
  });
}

/** Library names close to a typed name, to avoid creating a duplicate: every typed word starts a word of the name. */
export function similarNames(list: Exercise[], name: string, limit = 4): Exercise[] {
  const words = fold(name).split(/[^a-z0-9]+/).filter((w) => w.length > 1);
  if (!words.length) return [];
  return list.filter((e) => {
    const nw = fold(e.name).split(/[^a-z0-9]+/);
    return words.every((w) => nw.some((x) => x.startsWith(w)));
  }).slice(0, limit);
}
