// Writes a synthetic ai-pertrophy backup for screenshots and manual checks. No real data.
//   node web/scripts/synthetic_backup.mjs out.json [YYYY-MM-DD]
// The end date defaults to today; the data covers the 16 weeks before it.
import { writeFileSync } from 'node:fs';

const out = process.argv[2] ?? 'synthetic-backup.json';
const end = process.argv[3] ?? new Date().toISOString().slice(0, 10);
let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
const day = (offset) => { const d = new Date(end + 'T12:00:00'); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10); };
const at = (date, h, m = 0) => new Date(date + 'T' + String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':00').getTime();
const dow = (date) => (new Date(date + 'T12:00:00').getDay() + 6) % 7;
const DAYS = 112;

const data = { exercises: [], sessions: [], sets: [], templates: [], weighins: [], food: [], foods: [], health: [], programs: [], limitations: [],
  cardio: [], water: [], cycle: [], experiments: [], plans: [], phases: [], schedule: [], meals: [], gyms: [], measurements: [] };

data.exercises.push({ id: 'syn-plank', name: 'Weighted plank', equipment: 'Bodyweight', primary: ['abs'], secondary: ['lower_back'], custom: true, hold: true });
data.gyms.push({ id: 'syn-gym-1', name: 'City gym', equipment: ['Barbell', 'Dumbbell', 'Cable', 'Machine', 'Smith Machine'], items: ['Rack', 'Leg press', 'Cable tower'] });
data.gyms.push({ id: 'syn-gym-2', name: 'Home', equipment: ['Dumbbell', 'Bands', 'Bodyweight'] });

const upper = [['flat-barbell-bench-press', 3, '6-8', 80], ['chest-supported-t-bar-row', 3, '8-10', 60], ['overhead-press-db', 3, '8-12', 24],
  ['lat-pulldown-wide', 3, '10-12', 65], ['cable-lateral-raise', 3, '12-15', 8], ['ez-bar-curl', 2, '10-12', 30], ['cable-pushdown', 2, '10-12', 30]];
const lower = [['barbell-back-squat', 3, '5-8', 100], ['romanian-deadlift', 3, '8-10', 90], ['leg-press', 3, '10-12', 180],
  ['seated-leg-curl', 3, '10-12', 50], ['standing-calf-raise', 3, '10-15', 70], ['syn-plank', 2, null, 0]];
const tpl = (id, name, items) => ({ id, name, folder: 'Upper / lower', items: items.map(([exerciseId, sets, reps]) =>
  exerciseId === 'syn-plank' ? { exerciseId, sets, holdSec: 45, holds: 1, restSec: 60 } : { exerciseId, sets, reps, rir: 2, restSec: 120 }) });
data.templates.push(tpl('syn-upper', 'Upper', upper), tpl('syn-lower', 'Lower', lower));
const start = day(-DAYS + 1 - dow(day(-DAYS + 1)));
data.programs.push({ id: 'syn-prog', name: 'Upper / lower block', start: day(-27 - dow(day(-27))), weeks: 6, deloadWeek: 6, active: true,
  days: [{ dow: 0, templateId: 'syn-upper' }, { dow: 1, templateId: 'syn-lower' }, { dow: 3, templateId: 'syn-upper' }, { dow: 4, templateId: 'syn-lower' }],
  rules: { 'barbell-back-squat': { kind: 'load', step: 2.5 }, 'flat-barbell-bench-press': { kind: 'rir', from: 3, to: 0 } } });
data.phases.push({ id: 'syn-phase', type: 'hypertrophy', name: 'Hypertrophy block', start: day(-56), end: day(28),
  goals: { sessionsPerWeek: 4, stepsPerDay: 9000, cardioMinPerWeek: 90, proteinPerDay: 150, weightRatePerWeek: 0.15 } });

// Training: Mon, Tue, Thu, Fri; loads climb slowly, a few sessions are missed.
for (let i = 0; i < DAYS; i++) {
  const date = day(-DAYS + 1 + i);
  const d = dow(date);
  if (![0, 1, 3, 4].includes(d) || rnd() < 0.08 || date > end) continue;
  const isUpper = d === 0 || d === 3;
  const items = isUpper ? upper : lower;
  const sid = 'syn-s-' + date;
  const t0 = at(date, 17, 30 + Math.floor(rnd() * 20));
  let order = 0, clock = t0;
  const week = Math.floor(i / 7);
  for (const [ex, sets, , base] of items) {
    for (let k = 0; k < sets; k++) {
      clock += (90 + rnd() * 90) * 1000 + 40000;
      if (ex === 'syn-plank') {
        data.sets.push({ id: sid + '-' + order, sessionId: sid, exerciseId: ex, order: order++, weight: week > 8 ? 10 : 5, reps: 0,
          holdSec: Math.round(35 + week * 1.5 + rnd() * 8), rir: 1, done: true, at: clock });
        continue;
      }
      const reps = 8 + Math.floor(rnd() * 4) - (k > 1 ? 1 : 0);
      const weight = round((base * (1 + week * 0.012)) / 2.5, 0) * 2.5;
      const rir = Math.max(0, Math.min(5, 2 - (k === sets - 1 ? 1 : 0) + Math.floor(rnd() * 2) - (rnd() < 0.1 ? 2 : 0)));
      data.sets.push({ id: sid + '-' + order, sessionId: sid, exerciseId: ex, order: order++, weight, reps, rir, done: true, at: clock });
    }
  }
  data.sessions.push({ id: sid, date, startedAt: t0, endedAt: clock + 60000, name: isUpper ? 'Upper' : 'Lower', templateId: isUpper ? 'syn-upper' : 'syn-lower',
    gymId: rnd() < 0.85 ? 'syn-gym-1' : 'syn-gym-2',
    checkIn: { before: { sleep: 3 + Math.floor(rnd() * 3), energy: 2 + Math.floor(rnd() * 4), mood: 3 + Math.floor(rnd() * 3), sorenessLevel: 1 + Math.floor(rnd() * 3), stress: 1 + Math.floor(rnd() * 3) },
      after: { effort: 7 + Math.floor(rnd() * 3), pump: 2, satisfaction: 3 + Math.floor(rnd() * 3), intensity: 3 + Math.floor(rnd() * 3), progress: 3 + Math.floor(rnd() * 3), motivation: 3 + Math.floor(rnd() * 3), enjoyment: 3 + Math.floor(rnd() * 3) } } });
}

// Body: weigh-ins most mornings, slow gain; measurements every two weeks; photos stay out of backups.
for (let i = 0; i < DAYS; i++) {
  const date = day(-DAYS + 1 + i);
  if (rnd() < 0.8) data.weighins.push({ id: 'syn-w-' + date, date, kg: round(76 + i * 0.012 + (rnd() - 0.5) * 1.1), source: 'manual' });
  if (i % 14 === 0) {
    data.measurements.push({ id: 'syn-m-waist-' + date, date, site: 'waist', value: round(80 + i * 0.008 + rnd() * 0.4), unit: 'cm' });
    data.measurements.push({ id: 'syn-m-arm-' + date, date, site: 'upper_arm', value: round(35.5 + i * 0.01 + rnd() * 0.2), unit: 'cm' });
    data.measurements.push({ id: 'syn-m-bf-' + date, date, site: 'body_fat', value: round(15 + rnd() * 0.6), unit: '%' });
  }
}

// Food: three or four meals, a protein shake and creatine; 85 percent of days logged.
const FOODS = [
  ['Oats', 'breakfast', 80, { kcal: 379, protein: 13, carbs: 66, fat: 7, fibre: 10, iron: 4.3, magnesium: 138 }],
  ['Greek yogurt', 'breakfast', 250, { kcal: 97, protein: 9, carbs: 4, fat: 5, calcium: 110, b12: 0.8 }],
  ['Chicken breast', 'lunch', 180, { kcal: 165, protein: 31, carbs: 0, fat: 3.6, b6: 0.6, niacin: 14 }],
  ['Rice, cooked', 'lunch', 220, { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 }],
  ['Salmon', 'dinner', 160, { kcal: 208, protein: 20, carbs: 0, fat: 13, vitD: 11, omega3: 2.2 }],
  ['Potatoes', 'dinner', 300, { kcal: 77, protein: 2, carbs: 17, fat: 0.1, potassium: 425, vitC: 20 }],
  ['Banana', 'snack', 120, { kcal: 89, protein: 1.1, carbs: 23, fat: 0.3, potassium: 358 }],
];
for (let i = 0; i < DAYS; i++) {
  const date = day(-DAYS + 1 + i);
  if (rnd() < 0.15) continue;
  FOODS.forEach(([name, meal, g, per], k) => {
    if (rnd() < 0.12) return;
    const grams = Math.round(g * (0.85 + rnd() * 0.3));
    const s = (v) => round((v ?? 0) * grams / 100, 2);
    const { kcal, protein, carbs, fat, fibre, ...rest } = per;
    data.food.push({ id: 'syn-f-' + date + '-' + k, date, name, grams, meal, kcal: s(kcal), protein: s(protein), carbs: s(carbs), fat: s(fat), fibre: fibre ? s(fibre) : null,
      nutrients: Object.fromEntries(Object.entries(rest).map(([n, v]) => [n, s(v)])), amount: grams, unit: 'g', at: at(date, { breakfast: 8, lunch: 13, dinner: 19, snack: 16 }[meal]), kind: 'food' });
  });
  data.food.push({ id: 'syn-sh-' + date, date, name: 'Whey protein', grams: 30, meal: 'post', kcal: 120, protein: 24, carbs: 3, fat: 1.5, nutrients: {}, amount: 1, unit: 'scoop', kind: 'food', at: at(date, 19, 30) });
  data.meals.push({ id: 'syn-meal-' + date, date, key: 'post', name: 'After training', order: 2.5 });
  data.food.push({ id: 'syn-cr-' + date, date, name: 'Creatine monohydrate', grams: 5, meal: 'snack', kcal: 0, protein: 0, carbs: 0, fat: 0, nutrients: {}, amount: 5, unit: 'g', kind: 'supplement', at: at(date, 8, 5) });
  for (let w = 0; w < 4 + Math.floor(rnd() * 5); w++) data.water.push({ id: 'syn-wa-' + date + '-' + w, date, ml: pick([250, 250, 500, 330]), at: at(date, 8 + w * 2, Math.floor(rnd() * 59)) });
}

// Health Connect style records: nights with stages, steps, resting heart rate, HRV and recorded workouts.
for (let i = 0; i < DAYS; i++) {
  const date = day(-DAYS + 1 + i);
  const bed = at(day(-DAYS + i), 23, Math.floor(rnd() * 50));
  const asleepH = 6.3 + rnd() * 1.8;
  const endMs = bed + asleepH * 3600000 + 25 * 60000;
  const stages = [];
  let t = bed;
  while (t < endMs) {
    const stage = pick([4, 4, 4, 5, 6, 6, 1]);
    const len = (stage === 1 ? 5 : 20 + rnd() * 30) * 60000;
    stages.push({ start: t, end: Math.min(endMs, t + len), stage });
    t += len;
  }
  data.health.push({ id: 'syn-hc-sleep-' + date, kind: 'sleep', date, start: bed, end: endMs, stages, source: 'health-connect', origin: 'com.fitbit.FitbitMobile' });
  data.health.push({ id: 'syn-hc-steps-' + date, kind: 'steps', date, value: Math.round(6000 + rnd() * 7000), source: 'health-connect', origin: 'com.fitbit.FitbitMobile' });
  data.health.push({ id: 'syn-hc-rhr-' + date, kind: 'restingHr', date, value: Math.round(54 + rnd() * 6), source: 'health-connect', origin: 'com.fitbit.FitbitMobile' });
  data.health.push({ id: 'syn-hc-hrv-' + date, kind: 'hrv', date, value: Math.round(48 + rnd() * 25), source: 'health-connect', origin: 'com.fitbit.FitbitMobile' });
}

// Cardio: bike after Monday sessions (also recorded by the watch), rower intervals, weekend runs.
const hr = (s, e, base) => { const pts = []; for (let t = s; t <= e; t += 60000) pts.push([t, Math.round(base + 25 * Math.sin((t - s) / 600000) + rnd() * 6)]); return pts; };
for (let i = 0; i < DAYS; i++) {
  const date = day(-DAYS + 1 + i);
  const d = dow(date);
  if (d === 2 && rnd() < 0.8) {
    const s = at(date, 18, 0), min = 25 + Math.floor(rnd() * 15), e = s + min * 60000;
    const watts = Math.round(150 + i * 0.4 + rnd() * 15);
    data.cardio.push({ id: 'syn-c-bike-' + date, date, start: s, minutes: min, type: 'bike', distanceKm: round(min * 0.5, 1), rpe: 6, fields: { avgWatts: watts, maxWatts: watts + 80, level: 8, cadence: 88 } });
    data.health.push({ id: 'syn-hc-ex-' + date, kind: 'exercise', date, start: s + 60000, end: e + 60000, exerciseType: 9, title: 'Spinning', source: 'health-connect', origin: 'com.fitbit.FitbitMobile',
      detail: { kcal: Math.round(min * 9.5), hr: hr(s, e, 128), avgWatts: null, distanceM: null } });
  }
  if (d === 5 && rnd() < 0.7) {
    const s = at(date, 10, 0);
    const rounds = Array.from({ length: 8 }, () => ({ workSec: 60, restSec: 60, values: { watts: Math.round(210 + rnd() * 30), strokeRate: 28 } }));
    data.cardio.push({ id: 'syn-c-row-' + date, date, start: s, minutes: 20, type: 'rower', distanceKm: 4.2, rpe: 8, rounds, fields: { avgWatts: 190, damper: 5, split500: 118 } });
  }
  if (d === 6 && rnd() < 0.8) {
    const s = at(date, 9, 30), min = 35 + Math.floor(rnd() * 15), km = round(min / (5.6 - i * 0.004), 2);
    data.health.push({ id: 'syn-hc-run-' + date, kind: 'exercise', date, start: s, end: s + min * 60000, exerciseType: 56, title: 'Run', source: 'health-connect', origin: 'com.fitbit.FitbitMobile',
      detail: { distanceM: km * 1000, kcal: Math.round(min * 11), steps: Math.round(min * 165), elevationM: 42, avgSpeed: (km * 1000) / (min * 60), hr: hr(s, s + min * 60000, 150) } });
  }
}

writeFileSync(out, JSON.stringify({ format: 'ai-pertrophy-backup', version: 1, exportedAt: new Date().toISOString(), data }));
console.error('Wrote ' + out + ': ' + Object.entries(data).map(([k, v]) => v.length + ' ' + k).join(', '));
