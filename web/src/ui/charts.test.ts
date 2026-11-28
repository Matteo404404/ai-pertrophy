import { describe, expect, it } from 'vitest';
import { clampDomain, niceTicks } from './charts';

describe('niceTicks', () => {
  it('gives round steps inside the range', () => {
    expect(niceTicks(0, 13.2)).toEqual([0, 5, 10]);
    expect(niceTicks(98.3, 131)).toEqual([100, 120]);
    expect(niceTicks(98.3, 125, 4)).toEqual([100, 110, 120]);
    expect(niceTicks(0, 1)).toEqual([0, 0.5, 1]);
    expect(niceTicks(5, 5)).toEqual([5]);
  });
});

describe('clampDomain', () => {
  it('keeps the zoomed range inside the data and at least minSpan wide', () => {
    expect(clampDomain(-10, 20, 0, 100, 5)).toEqual([0, 30]);
    expect(clampDomain(90, 120, 0, 100, 5)).toEqual([70, 100]);
    expect(clampDomain(50, 51, 0, 100, 10)).toEqual([45.5, 55.5]);
    expect(clampDomain(-50, 200, 0, 100, 10)).toEqual([0, 100]);
  });
});
