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

/**
 * Every stored record carries a stable id (UUID), the time of its last change and a
 * soft-delete flag, so devices can later sync by last-writer-wins and deletions
 * travel as tombstones instead of disappearing.
 */
export interface Synced {
  id: string;
  updatedAt?: number;
  deleted?: boolean;
}

export interface Exercise extends Synced {
  id: string;
  name: string;
  equipment?: string | null;
  compound?: boolean;
  unilateral?: boolean;
  /** the logged load includes the lifter's bodyweight (pull-ups, dips); e1RM and volume then include it too */
  bodyweight?: boolean;
  primary: Muscle[];
  secondary: Muscle[];
  custom?: boolean;
}

/** A training day. date is the local calendar day, YYYY-MM-DD. */
export interface Session extends Synced {
  id: string;
  date: string;
  startedAt: number;
  endedAt?: number | null;
  name?: string | null;
  templateId?: string | null;
}

export interface SetEntry extends Synced {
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

export interface Template extends Synced {
  id: string;
  name: string;
  items: TemplateItem[];
}

export type WeighInSource = 'manual' | 'tracked' | 'health-connect';

export interface WeighIn extends Synced {
  id: string;
  date: string;
  kg: number;
  /** where the value came from; missing means manual */
  source?: WeighInSource;
  /** for Health Connect: the app that wrote it, e.g. com.fitbit.FitbitMobile */
  origin?: string | null;
}

export const HEALTH_KINDS = ['sleep', 'restingHr', 'hrv', 'steps', 'heartRate', 'activeKcal', 'totalKcal', 'exercise', 'bodyFat'] as const;
export type HealthKind = (typeof HEALTH_KINDS)[number];

export interface SleepStage {
  start: number;
  end: number;
  /** Health Connect stage code: 1 awake, 2 sleeping, 3 out of bed, 4 light, 5 deep, 6 REM, 7 awake in bed */
  stage: number;
}

/**
 * One measurement or daily total read from Health Connect. date is the local day it
 * belongs to (for sleep, the day you woke up). value holds bpm (restingHr, heartRate
 * average), milliseconds (hrv, RMSSD), steps, kcal or body-fat percent.
 */
export interface HealthRecord extends Synced {
  kind: HealthKind;
  date: string;
  start?: number | null;
  end?: number | null;
  value?: number | null;
  min?: number | null;
  max?: number | null;
  stages?: SleepStage[];
  title?: string | null;
  exerciseType?: number | null;
  source: 'health-connect';
  origin?: string | null;
}

export interface FoodEntry extends Synced {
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
  /** last successful Health Connect read, epoch ms */
  healthSyncedAt?: number | null;
  updatedAt?: number;
}

export interface AppData {
  exercises: Exercise[]; // custom, imported and edited exercises; the library is bundled
  sessions: Session[];
  sets: SetEntry[];
  templates: Template[];
  weighins: WeighIn[];
  food: FoodEntry[];
  health: HealthRecord[];
  settings: Settings;
}

export const DEFAULT_SETTINGS: Settings = { theme: 'system', restSec: 120, profile: null };
