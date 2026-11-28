import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MUSCLES } from './types';
import { hexRgb, parseBody, shadeColor } from './bodyfile';

function file(groups: { id: string; pos: number[]; idx: number[] }[], min: number[], max: number[]) {
  const json = new TextEncoder().encode(JSON.stringify({ min, max, groups: groups.map((g) => ({ id: g.id, v: g.pos.length / 3, i: g.idx.length })) }));
  const pad = (o: number) => o + ((4 - (o % 4)) % 4);
  let size = pad(4 + json.length);
  for (const g of groups) size = pad(pad(size + g.pos.length * 2) + g.idx.length * 2);
  const buf = new ArrayBuffer(size);
  new DataView(buf).setUint32(0, json.length, true);
  new Uint8Array(buf, 4).set(json);
  let off = pad(4 + json.length);
  for (const g of groups) {
    const q = new Int16Array(buf, off, g.pos.length);
    g.pos.forEach((p, i) => { q[i] = Math.round(((p - min[i % 3]) / (max[i % 3] - min[i % 3])) * 65535 - 32768); });
    off = pad(off + g.pos.length * 2);
    new Uint16Array(buf, off, g.idx.length).set(g.idx);
    off = pad(off + g.idx.length * 2);
  }
  return buf;
}

describe('parseBody', () => {
  it('decodes quantized positions and indices per group', () => {
    const buf = file([
      { id: 'chest', pos: [0, 0, 0, 10, 0, 0, 0, 20, 5], idx: [0, 1, 2] },
      { id: 'other', pos: [-10, 100, -5, 10, 100, 5, 0, 50, 0], idx: [2, 1, 0] },
    ], [-10, 0, -5], [10, 100, 5]);
    const [chest, other] = parseBody(buf);
    expect(chest.id).toBe('chest');
    expect([...chest.indices]).toEqual([0, 1, 2]);
    expect(chest.positions[3]).toBeCloseTo(10, 2);
    expect(chest.positions[7]).toBeCloseTo(20, 2);
    expect(other.positions[1]).toBeCloseTo(100, 2);
    expect(other.positions[0]).toBeCloseTo(-10, 2);
  });
  it('rejects unknown groups and truncated files', () => {
    expect(() => parseBody(file([{ id: 'neck', pos: [0, 0, 0], idx: [0, 0, 0] }], [0, 0, 0], [1, 1, 1]))).toThrow(/unknown group/);
    const ok = file([{ id: 'abs', pos: [0, 0, 0], idx: [0, 0, 0] }], [0, 0, 0], [1, 1, 1]);
    const longer = new ArrayBuffer(ok.byteLength + 4);
    new Uint8Array(longer).set(new Uint8Array(ok));
    expect(() => parseBody(longer)).toThrow(/size/);
  });
});

describe('public/body.bin', () => {
  it('has one mesh per app muscle plus the neutral rest, within the size budget', () => {
    const b = readFileSync(new URL('../../public/body.bin', import.meta.url));
    expect(b.byteLength).toBeLessThan(2_000_000);
    const parts = parseBody(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    expect(parts.map((p) => p.id).sort()).toEqual([...MUSCLES, 'other'].sort());
    const tris = parts.reduce((a, p) => a + p.indices.length / 3, 0);
    expect(tris).toBeLessThan(150_000);
    for (const p of parts) expect(Math.max(...p.indices)).toBeLessThan(p.positions.length / 3);
  });
});

describe('shadeColor', () => {
  const base = '#202226', accent = '#f0a63a', cool = '#5b8def';
  it('returns the base for zero or no data and the end colours at the extremes', () => {
    expect(shadeColor(0, base, accent, cool)).toEqual(hexRgb(base));
    expect(shadeColor(null, base, accent, cool)).toEqual(hexRgb(base));
    expect(shadeColor(1, base, accent, cool)).toEqual(hexRgb(accent));
    expect(shadeColor(5, base, accent, cool)).toEqual(hexRgb(accent));
    expect(shadeColor(-1, base, accent, cool)).toEqual(hexRgb(cool));
  });
  it('rises with the value and keeps a visible step above zero', () => {
    const r = (v: number) => shadeColor(v, base, accent, cool)[0];
    expect(r(0.01)).toBeGreaterThan(hexRgb(base)[0] + 20);
    expect(r(0.5)).toBeGreaterThan(r(0.1));
    expect(r(0.9)).toBeGreaterThan(r(0.5));
  });
});
