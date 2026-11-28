import { MUSCLES, type Muscle } from './types';

/** One mesh of the body model: decoded positions (cm, y up, +z front) and triangle indices. */
export interface BodyPart {
  id: Muscle | 'other';
  positions: Float32Array;
  indices: Uint16Array | Uint32Array;
}

/**
 * Reads public/body.bin as written by scripts/build_body.mjs: u32 header length, JSON
 * header, then per group Int16 positions quantized to the header's box and Uint16
 * (Uint32 above 65535 vertices) indices, each block padded to 4 bytes.
 */
export function parseBody(buf: ArrayBuffer): BodyPart[] {
  const view = new DataView(buf);
  const n = view.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as {
    min: number[]; max: number[]; groups: { id: string; v: number; i: number }[];
  };
  const pad = (o: number) => o + ((4 - (o % 4)) % 4);
  let off = pad(4 + n);
  const out: BodyPart[] = [];
  for (const g of head.groups) {
    if (g.id !== 'other' && !(MUSCLES as readonly string[]).includes(g.id)) throw new Error(`body.bin: unknown group ${g.id}`);
    const q = new Int16Array(buf, off, g.v * 3);
    off = pad(off + g.v * 6);
    const positions = new Float32Array(g.v * 3);
    for (let i = 0; i < q.length; i++) {
      const a = i % 3;
      positions[i] = ((q[i] + 32768) / 65535) * (head.max[a] - head.min[a]) + head.min[a];
    }
    const big = g.v > 65535;
    const indices = big ? new Uint32Array(buf, off, g.i) : new Uint16Array(buf, off, g.i);
    off = pad(off + g.i * (big ? 4 : 2));
    out.push({ id: g.id as BodyPart['id'], positions, indices });
  }
  if (off !== buf.byteLength) throw new Error('body.bin: size does not match its header');
  return out;
}

type RGB = [number, number, number];

export function hexRgb(hex: string): RGB {
  const h = hex.trim().replace('#', '');
  const v = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;

/**
 * Colour for a shade in [-1, 1]: 0 is the base (untrained) colour, positive values run
 * through a mid stop to the accent, negative ones to the cool colour. Values outside the
 * range are clamped; a null shade means no data and returns the base colour.
 */
export function shadeColor(v: number | null | undefined, base: string, accent: string, cool: string): RGB {
  const b = hexRgb(base);
  if (v == null || !Number.isFinite(v) || v === 0) return b;
  const t = Math.min(1, Math.abs(v));
  const end = hexRgb(v > 0 ? accent : cool);
  const mid = mix(b, end, 0.55);
  // a visible step for any non-zero value, so one set is never confused with none
  const s = 0.18 + 0.82 * t;
  return s < 0.5 ? mix(b, mid, s / 0.5) : mix(mid, end, (s - 0.5) / 0.5);
}
