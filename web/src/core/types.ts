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

export const PATTERNS = {
  horizontal_push: 'Horizontal push', vertical_push: 'Vertical push', chest_fly: 'Chest fly', horizontal_pull: 'Horizontal pull',
  vertical_pull: 'Vertical pull', shoulder_extension: 'Shoulder extension', shoulder_abduction: 'Lateral raise', shoulder_flexion: 'Front raise',
  rear_delt_fly: 'Rear delt fly', squat: 'Squat', lunge: 'Lunge', hinge: 'Hinge', hip_extension: 'Hip extension',
  knee_extension: 'Knee extension', knee_flexion: 'Knee flexion', elbow_flexion: 'Elbow flexion', elbow_extension: 'Elbow extension',
  calf_raise: 'Calf raise', core: 'Core', carry: 'Carry', other: 'Other',
} as const;
export type Pattern = keyof typeof PATTERNS;

/** The range of muscle length the primary muscle is trained in. */
export const POSITIONS = { shortened: 'Shortened', mid_shortened: 'Mid-shortened', mid: 'Mid-range', mid_lengthened: 'Mid-lengthened', lengthened: 'Lengthened', full: 'Full range' } as const;
/** Where in the range the resistance is highest. */
export const PROFILES = {
  short: 'Short', mid_short: 'Mid-short', middle: 'Middle', mid_lengthened: 'Mid-lengthened', lengthened: 'Lengthened', descending: 'Descending',
  flat: 'Flat', matches_strength_curve: 'Matches the strength curve', eccentric_overload: 'Eccentric overload', variable_cable: 'Varies with cable angle',
} as const;

export const EQUIPMENT = ['Barbell', 'Dumbbell', 'Cable', 'Machine', 'Smith Machine', 'Bodyweight', 'Kettlebell', 'Bands', 'Trap bar', 'Other'] as const;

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
  pattern?: Pattern | null;
  position?: keyof typeof POSITIONS | null;
  profile?: keyof typeof PROFILES | null;
  /** one side at a time, switching sides each rep */
  alternating?: boolean;
  favourite?: boolean;
  /** short technique notes */
  cues?: string | null;
  /** up to three http(s) links to technique videos */
  videos?: string[];
  /** defaults when the exercise is added to a template */
  defaults?: { reps?: string | null; rir?: number | null; restSec?: number | null } | null;
  /** an isometric hold, logged in seconds instead of reps */
  hold?: boolean;
}

/**
 * Short, optional check-ins. Scales: sleep quality 1-5; soreness, joint pain and pump
 * 0 (none) to 3 (strong); effort is session RPE 1-10.
 */
export interface CheckIn {
  before?: {
    sleep?: number | null; soreness?: Partial<Record<Muscle, number>>; jointPain?: number | null; painNote?: string | null;
    /** readiness, 1 (low) to 5 (high); sorenessLevel and stress 1 (none) to 5 (strong) */
    energy?: number | null; mood?: number | null; sorenessLevel?: number | null; stress?: number | null;
  } | null;
  after?: {
    pump?: number | null; effort?: number | null;
    /** reflection, 1 (low) to 5 (high) */
    satisfaction?: number | null; intensity?: number | null; progress?: number | null; motivation?: number | null; enjoyment?: number | null;
  } | null;
}

export const READINESS = [['energy', 'Energy'], ['mood', 'Mood'], ['sleep', 'Sleep'], ['sorenessLevel', 'Soreness'], ['stress', 'Stress']] as const;
export const REFLECTION = [['satisfaction', 'Satisfaction'], ['intensity', 'Intensity'], ['progress', 'Progress'], ['motivation', 'Motivation'], ['enjoyment', 'Enjoyment']] as const;

/** A training day. date is the local calendar day, YYYY-MM-DD. */
export interface Session extends Synced {
  checkIn?: CheckIn | null;
  notes?: string | null;
  /** notes per exercise in this session */
  exerciseNotes?: Record<string, string> | null;
  id: string;
  date: string;
  startedAt: number;
  endedAt?: number | null;
  name?: string | null;
  templateId?: string | null;
  gymId?: string | null;
  /** the program day this session carries out, YYYY-MM-DD of the planned day */
  programDay?: string | null;
  deload?: boolean;
  /** where an imported session sat in a Tracked program */
  programRef?: { enrollmentId?: string; meso?: number; micro?: number; day?: number } | null;
}

/** Set methods the logger offers; a set with none is a normal set. Imported sets may hold other names. */
export const SET_METHODS = [['drop_set', 'Drop set'], ['rest_pause', 'Rest-pause'], ['cluster', 'Cluster'], ['myo_reps', 'Myo-reps'], ['partials', 'Partials']] as const;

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
  /** seconds held, for hold exercises (reps is then 0) */
  holdSec?: number | null;
  note?: string | null;
  /** taken to failure; method such as drop set or rest-pause, kept as given */
  failure?: boolean;
  method?: string | null;
  warmup?: boolean;
  /** the other side of a unilateral set, when it was logged on its own */
  side2?: { weight: number; reps: number; rir?: number | null; note?: string | null; failure?: boolean } | null;
  /** a set video: the id of a file kept on this device, or a reference to one recorded elsewhere */
  videoId?: string | null;
  videoRef?: string | null;
}

export interface TemplateItem {
  exerciseId: string;
  sets: number;
  reps?: string | null;
  rir?: number | null;
  restSec?: number | null;
  /** consecutive items with the same group form a superset, shown as 1A, 1B */
  superset?: string | null;
  /** hold exercises: target seconds per hold and holds per set */
  holdSec?: number | null;
  holds?: number | null;
  /** e.g. 3-1-1-0 */
  tempo?: string | null;
}

export interface Template extends Synced {
  id: string;
  name: string;
  items: TemplateItem[];
  folder?: string | null;
  tag?: string | null;
  description?: string | null;
}

export const PHASE_TYPES = ['hypertrophy', 'strength', 'cut', 'bulk', 'maintain'] as const;
export type PhaseType = (typeof PHASE_TYPES)[number];

/** A phase of the roadmap with weekly goals; the active one is the one whose dates cover today. */
export interface Phase extends Synced {
  type: PhaseType;
  name?: string | null;
  start: string;
  end: string;
  goals: { stepsPerDay?: number | null; cardioMinPerWeek?: number | null; proteinPerDay?: number | null; sessionsPerWeek?: number | null; weightRatePerWeek?: number | null };
}

/** A template planned on a date. */
export interface ScheduleEntry extends Synced {
  date: string;
  templateId: string;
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

export const HEALTH_KINDS = ['sleep', 'restingHr', 'hrv', 'steps', 'heartRate', 'activeKcal', 'totalKcal', 'exercise', 'bodyFat', 'vo2max'] as const;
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
export type HealthSource = 'health-connect' | 'tracked' | 'manual';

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
  source: HealthSource;
  origin?: string | null;
  /** sleep logged without a stage timeline (Tracked, by hand): minutes asleep and per stage */
  asleepMin?: number | null;
  stageMin?: { awake?: number; light?: number; deep?: number; rem?: number } | null;
  /** sleep efficiency in percent and quality 1-5, where the source gives them */
  efficiency?: number | null;
  quality?: number | null;
  /** exercise sessions: what Health Connect recorded inside the session */
  detail?: ExerciseDetail | null;
}

/** Values Health Connect holds for one exercise session, each read for the session's time range. */
export interface ExerciseDetail {
  distanceM?: number | null;
  kcal?: number | null;
  steps?: number | null;
  elevationM?: number | null;
  avgSpeed?: number | null; // m/s
  avgWatts?: number | null;
  maxWatts?: number | null;
  avgCadence?: number | null; // rpm
  /** heart-rate samples inside the session: [epoch ms, bpm] */
  hr?: [number, number][];
  segments?: { start: number; end: number; type: number; reps?: number | null }[];
  laps?: { start: number; end: number; lengthM?: number | null }[];
}

/** The four meals every day starts with; a day can rename, hide and add meals (DayMeal). */
export const DEFAULT_MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type Meal = string;

/** A meal on a day: key is what FoodEntry.meal holds. Default meals get a record only when changed. */
export interface DayMeal extends Synced {
  date: string;
  key: string;
  name: string;
  order: number;
  hidden?: boolean;
}

/** A logged food, with nutrients as eaten (already scaled to the amount). */
export interface FoodEntry extends Synced {
  id: string;
  date: string;
  name: string;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre?: number | null;
  /** other nutrients as eaten; null where the source has no value */
  nutrients?: Record<string, number | null>;
  meal?: Meal;
  /** e.g. "2 × 1 large (50 g)" when logged by portion */
  portion?: string | null;
  /** source:sourceId of the food, e.g. usda-sr:171287, off:8710400000000, custom:<uuid> */
  foodId?: string | null;
  source?: string | null;
  /** a supplement is its own kind: dose and unit, nutrients only where the source gives them */
  kind?: 'food' | 'supplement';
  /** amount and unit as logged (or as Tracked stored them), e.g. 1 cup, 5 g, 2 capsules */
  amount?: number | null;
  unit?: string | null;
  /** time eaten, epoch ms */
  at?: number | null;
}

/** Foods the user owns: custom foods, recipes, cached Open Food Facts products, imported NEVO foods. */
export interface UserFood extends Synced {
  name: string;
  /** names by language where the source gives them */
  names?: Partial<Record<'en' | 'nl' | 'it', string>>;
  alt?: string[];
  kind: 'custom' | 'recipe' | 'off' | 'nevo';
  /** per 100 g; null where the source has no value */
  per100: Record<string, number | null>;
  portions: [string, number][];
  brand?: string | null;
  barcode?: string | null;
  sourceId?: string | null;
  /** e.g. "ODbL, Open Food Facts" or "NEVO online version 2025/9.0, RIVM, Bilthoven" */
  licence?: string | null;
  ingredients?: { foodId: string; name: string; grams: number }[];
  cookedGrams?: number | null;
  fetchedAt?: number | null;
  /** where an imported food came from, e.g. "Tracked" */
  source?: string | null;
  supplement?: boolean | null;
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
  /** language of food names where a source has several (NEVO: Dutch and English) */
  foodLanguage?: 'en' | 'nl' | 'it';
  /** Home cards: order and hidden ones */
  dashboard?: { order: string[]; hidden: string[] } | null;
  /** share of energy from fat used to split carbohydrate and fat targets, default 0.25 */
  fatShare?: number | null;
  /** cycle tracking is an optional module, off unless turned on */
  cycleEnabled?: boolean;
  /** double progression defaults when a template gives no range */
  progression?: { low: number; high: number; rir: number; step: number };
  /** preferred Health Connect source app per measure, e.g. { restingHr: 'com.fitbit.FitbitMobile' } */
  healthSources?: Partial<Record<'restingHr' | 'hrv' | 'sleep' | 'exercise', string>> | null;
  /** writing to Health Connect per kind; a kind is written when its permission is granted and it is not switched off */
  healthWrite?: Partial<Record<string, boolean>> | null;
  /** time ranges already read from Health Connect per type, epoch ms */
  healthCoverage?: Record<string, { from: number; to: number }> | null;
  healthCoverageVersion?: number;
  /** last successful Health Connect read, epoch ms */
  healthSyncedAt?: number | null;
  /** daily water goal and the quick-add containers */
  waterGoalMl?: number | null;
  waterContainers?: { name: string; ml: number }[] | null;
  /** the gym trained at now; new sessions record it */
  gymId?: string | null;
  /** training sessions per week aimed at when no phase sets it */
  sessionsPerWeek?: number | null;
  /** maximum heart rate for zones; when unset, 208 - 0.7 x age (Tanaka) is used and labelled as an estimate */
  maxHr?: number | null;
  /** progress photos and set videos stay on this device unless this is on */
  mediaSync?: boolean;
  updatedAt?: number;
}

/**
 * A training program: a weekly pattern of templates repeated for a number of weeks,
 * starting on a Monday. dow: 0 = Monday ... 6 = Sunday. In the deload week sessions
 * start with half the sets and 2 more reps in reserve.
 */
export interface Program extends Synced {
  name: string;
  start: string;
  weeks: number;
  days: { dow: number; templateId: string }[];
  deloadWeek?: number | null;
  active?: boolean;
  /** progression rule per exercise id; exercises without one use double progression */
  rules?: Record<string, ProgressionRule> | null;
  /** a planned day moved to another date, or skipped (to: null) */
  moves?: { from: string; to: string | null }[] | null;
}

/**
 * How the next sets of an exercise are chosen in a program:
 * - double: reps climb inside low-high, then the load goes up by step and reps restart at low;
 * - load: the load goes up by step every week at the same reps;
 * - rir: reps in reserve fall from `from` in week 1 to `to` in the last week before the deload.
 */
export type ProgressionRule =
  | { kind: 'double'; low?: number | null; high?: number | null; step?: number | null }
  | { kind: 'load'; step: number }
  | { kind: 'rir'; from: number; to: number };

/** An injury or limitation: a muscle or an exercise to be careful with from a date. */
export interface Limitation extends Synced {
  kind: 'muscle' | 'exercise';
  muscle?: Muscle | null;
  exerciseId?: string | null;
  from: string;
  to?: string | null;
  note?: string | null;
}

/** One round of interval or circuit work, with optional values (watts, speed, level, distance). */
export interface CardioRound {
  workSec: number;
  restSec?: number | null;
  values?: Record<string, number> | null;
}

/**
 * Cardio logged by hand. type is a key of CARDIO_TYPES (older entries hold a free name);
 * fields holds the type's own values by field key; kcal is the device's estimate.
 * hcId links the Health Connect session merged into it; unlinked lists sessions the
 * user split off, which are never merged again.
 */
export interface CardioEntry extends Synced {
  date: string;
  start?: number | null;
  minutes: number;
  type: string;
  name?: string | null;
  distanceKm?: number | null;
  kcal?: number | null;
  note?: string | null;
  avgHr?: number | null;
  maxHr?: number | null;
  /** perceived effort 1-10 for the whole session (not RIR) */
  rpe?: number | null;
  fields?: Record<string, number> | null;
  rounds?: CardioRound[] | null;
  hcId?: string | null;
  unlinked?: string[] | null;
}

/** Water drunk, one entry per glass or bottle. */
export interface WaterEntry extends Synced {
  date: string;
  ml: number;
  /** time drunk, epoch ms */
  at?: number | null;
}

/** A gym: its equipment kinds (the EQUIPMENT names, for the picker), named items and exercises known to be there. */
export interface Gym extends Synced {
  name: string;
  equipment: string[];
  items?: string[];
  exerciseIds?: string[];
}

/** A body measurement: a circumference in cm (or in as imported), or body fat in percent (site body_fat). */
export interface Measurement extends Synced {
  date: string;
  site: string;
  value: number;
  unit: string;
}

/** Optional cycle tracking: the first day of each period. */
export interface CycleEntry extends Synced {
  date: string;
}

/**
 * A self-experiment: a named change from start to end (inclusive) and one outcome to
 * compare with the period of the same length just before. outcome: 'sleep',
 * 'restingHr', 'hrv', 'steps', 'weight', 'kcal' or 'e1rm:<exerciseId>'.
 */
export interface Experiment extends Synced {
  name: string;
  start: string;
  end: string;
  outcome: string;
}

/** A meal plan: logged foods (often recipes) saved to add to any day in one go. */
export interface MealPlan extends Synced {
  name: string;
  entries: Omit<FoodEntry, 'id' | 'date' | 'updatedAt' | 'deleted'>[];
}

/** Every list stored on the device; each is an IndexedDB store and a section of a backup. */
export const LIST_KEYS = ['exercises', 'sessions', 'sets', 'templates', 'weighins', 'food', 'foods', 'health', 'programs', 'limitations', 'cardio', 'water', 'cycle', 'experiments', 'plans', 'phases', 'schedule', 'meals', 'gyms', 'measurements'] as const;
export type ListKey = (typeof LIST_KEYS)[number];

export interface AppData {
  exercises: Exercise[]; // custom, imported and edited exercises; the library is bundled
  sessions: Session[];
  sets: SetEntry[];
  templates: Template[];
  weighins: WeighIn[];
  food: FoodEntry[];
  foods: UserFood[];
  health: HealthRecord[];
  programs: Program[];
  limitations: Limitation[];
  cardio: CardioEntry[];
  water: WaterEntry[];
  cycle: CycleEntry[];
  experiments: Experiment[];
  plans: MealPlan[];
  phases: Phase[];
  schedule: ScheduleEntry[];
  meals: DayMeal[];
  gyms: Gym[];
  measurements: Measurement[];
  settings: Settings;
}

export function emptyData(settings: Settings = DEFAULT_SETTINGS): AppData {
  return { ...(Object.fromEntries(LIST_KEYS.map((k) => [k, []])) as unknown as Omit<AppData, 'settings'>), settings };
}

export const DEFAULT_PROGRESSION = { low: 8, high: 12, rir: 2, step: 2.5 };
export const DEFAULT_SETTINGS: Settings = { theme: 'system', restSec: 120, profile: null, progression: DEFAULT_PROGRESSION };
