import { describe, expect, it } from 'vitest';
import { cueSchedule, planSeconds, roundMean, roundsFromPlan, roundsMinutes, timerAt, timerElapsed } from './rounds';

const plan = { rounds: 3, workSec: 40, restSec: 20 };

describe('round timer', () => {
  it('has no rest after the last round', () => {
    expect(planSeconds(plan)).toBe(3 * 40 + 2 * 20);
    expect(roundsFromPlan(plan).map((r) => r.restSec)).toEqual([20, 20, null]);
    expect(roundsMinutes(roundsFromPlan(plan))).toBe(3);
  });
  it('finds the phase from elapsed time alone', () => {
    expect(timerAt(plan, 0)).toEqual({ phase: 'work', round: 1, secLeft: 40 });
    expect(timerAt(plan, 39_500)).toEqual({ phase: 'work', round: 1, secLeft: 1 });
    expect(timerAt(plan, 40_000)).toEqual({ phase: 'rest', round: 1, secLeft: 20 });
    expect(timerAt(plan, 60_000)).toEqual({ phase: 'work', round: 2, secLeft: 40 });
    expect(timerAt(plan, 160_000 - 1)).toEqual({ phase: 'work', round: 3, secLeft: 1 });
    expect(timerAt(plan, 160_000).phase).toBe('done');
    expect(timerAt(plan, 10 * 60_000).phase).toBe('done'); // the app came back long after the end
  });
  it('schedules a cue per phase, the last three seconds as ticks, and the end', () => {
    const s = cueSchedule({ rounds: 2, workSec: 10, restSec: 2 });
    expect(s.map((c) => [c.at, c.cue])).toEqual([[0, 'work'], [7, 'tick'], [8, 'tick'], [9, 'tick'], [10, 'rest'], [11, 'tick'], [12, 'work'], [19, 'tick'], [20, 'tick'], [21, 'tick'], [22, 'done']]);
    expect(cueSchedule({ rounds: 1, workSec: 2, restSec: 0 }).map((c) => c.cue)).toEqual(['work', 'tick', 'done']);
  });
  it('adds a paused run to the time banked before', () => {
    expect(timerElapsed({ base: 5000, startedAt: null }, 99_999)).toBe(5000);
    expect(timerElapsed({ base: 5000, startedAt: 1000 }, 4000)).toBe(8000);
  });
  it('averages a per-round value over the rounds that have it', () => {
    expect(roundMean([{ workSec: 1, values: { watts: 200 } }, { workSec: 1 }, { workSec: 1, values: { watts: 220 } }], 'watts')).toBe(210);
    expect(roundMean([{ workSec: 1 }], 'watts')).toBeNull();
  });
});
