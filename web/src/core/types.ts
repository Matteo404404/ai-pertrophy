export const MUSCLES = [
  'chest', 'lats', 'upper_back', 'front_delts', 'side_delts', 'rear_delts',
  'biceps', 'triceps', 'forearms', 'quads', 'hamstrings', 'glutes', 'adductors',
  'calves', 'abs', 'lower_back',
] as const;
export type Muscle = (typeof MUSCLES)[number];

export const MUSCLE_LABEL: Record<Muscle, string> = {
  chest: 'Chest', lats: 'Lats', upper_back: 'Upper back', front_delts: 'Front delts',
  side_delts: 'Side delts', rear_delts: 'Rear delts', biceps: 'Biceps', triceps: 'Triceps',
  forearms: 'Forearms', quads: 'Quads', hamstrings: 'Hamstrings', glutes: 'Glutes',
  adductors: 'Adductors', calves: 'Calves', abs: 'Abs', lower_back: 'Lower back',
};

export interface Exercise {
  id: string;
  name: string;
  equipment?: string | null;
  compound?: boolean;
  unilateral?: boolean;
  primary: Muscle[];
  secondary: Muscle[];
  custom?: boolean;
}

/** A training day. date is the local calendar day, YYYY-MM-DD. */
export interface Session {
  id: string;
  date: string;
  startedAt: number;
  endedAt?: number | null;
  name?: string | null;
  templateId?: string | null;
}

export interface SetEntry {
  id: string;
  sessionId: string;
  exerciseId: string;
  /** position inside the session, used for ordering */
  order: number;
  weight: number; // kg
  reps: number;
  rir: number | null;
  done: boolean;
  at?: number | null;
}

export interface TemplateItem {
  exerciseId: string;
  sets: number;
  reps?: string | null;
  rir?: number | null;
  restSec?: number | null;
}

export interface Template {
  id: string;
  name: string;
  items: TemplateItem[];
}

export interface WeighIn {
  id: string;
  date: string;
  kg: number;
}

export interface FoodEntry {
  id: string;
  date: string;
  name: string;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  foodId?: string | null;
}

export interface Profile {
  sex: 'male' | 'female';
  age: number;
  heightCm: number;
  activity: number; // PAL multiplier
  goal: 'lose' | 'maintain' | 'gain';
}

export interface Settings {
  theme: 'dark' | 'light' | 'system';
  restSec: number;
  profile?: Profile | null;
}

export interface AppData {
  exercises: Exercise[]; // custom and imported exercises only; the library is bundled
  sessions: Session[];
  sets: SetEntry[];
  templates: Template[];
  weighins: WeighIn[];
  food: FoodEntry[];
  settings: Settings;
}

export const DEFAULT_SETTINGS: Settings = { theme: 'system', restSec: 120, profile: null };
