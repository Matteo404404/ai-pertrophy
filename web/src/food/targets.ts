import { PHASE_ENERGY } from '../core/phase';
import { activePhase } from '../core/phase';
import { bodyweightTrend } from '../core/metrics';
import type { AppData, Phase, Profile } from '../core/types';
import { mergeWeighins } from '../health/core';
import { adaptiveExpenditure, estimatedExpenditure, targets } from './core';

/**
 * Daily targets. With an active phase its type sets the energy factor (cut 0.85, bulk
 * 1.1, others 1) and its protein goal, when set, replaces 1.6 g/kg. Carbohydrate and
 * fat split the energy left after protein: fat gets fatShare of all energy (default
 * 25%), carbohydrate the rest. 4 kcal/g protein and carbohydrate, 9 kcal/g fat.
 */
export function targetsFor(expenditure: number, p: Profile, kg: number, phase: Phase | null, fatShare = 0.25) {
  const base = targets(expenditure, { ...p, goal: 'maintain' }, kg);
  const factor = phase ? PHASE_ENERGY[phase.type] : p.goal === 'lose' ? 0.85 : p.goal === 'gain' ? 1.1 : 1;
  const kcal = Math.round((expenditure * factor) / 10) * 10;
  const protein = phase?.goals.proteinPerDay ?? base.protein;
  const fat = Math.round((kcal * fatShare) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { kcal, protein, fat, carbs };
}

/** Targets for a day from everything stored: own-data expenditure when there is enough, else the profile estimate; null without either. */
export function targetsOn(data: AppData, day: string) {
  const weighins = mergeWeighins(data.weighins);
  const kg = bodyweightTrend(weighins).at(-1)?.trend ?? null;
  const profile = data.settings.profile;
  const adaptive = adaptiveExpenditure(data.food, weighins, day);
  const expenditure = adaptive.ok ? adaptive.tdee : profile && kg ? estimatedExpenditure(profile, kg) : null;
  return profile && kg && expenditure ? targetsFor(expenditure, profile, kg, activePhase(data.phases, day), data.settings.fatShare ?? 0.25) : null;
}
