import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';
import type { UserFood } from '../core/types';
import { getData, saveUserFood } from '../store';
import { isValidBarcode } from './core';
import { OFF_USER_AGENT, offUrl, parseOffProduct } from './off';

export type Lookup = { ok: true; food: UserFood; cached: boolean } | { ok: false; reason: 'invalid' | 'not_found' | 'offline' | 'error' };

/**
 * Cached product first; otherwise one request to Open Food Facts, stored on the device.
 * In the Android app the request goes through the native HTTP client so it can carry
 * our User-Agent, as Open Food Facts asks; a browser does not allow setting it.
 */
export async function lookupBarcode(code: string, refresh = false): Promise<Lookup> {
  const c = code.replace(/\D/g, '');
  if (!isValidBarcode(c)) return { ok: false, reason: 'invalid' };
  const cached = getData().foods.find((f) => f.barcode === c);
  if (cached && !refresh) return { ok: true, food: cached, cached: true };
  try {
    let body: unknown, status: number;
    if (Capacitor.isNativePlatform()) {
      const r = await CapacitorHttp.get({ url: offUrl(c), headers: { 'User-Agent': OFF_USER_AGENT } });
      body = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      status = r.status;
    } else {
      const r = await fetch(offUrl(c));
      status = r.status;
      body = await r.json().catch(() => null);
    }
    const food = parseOffProduct(c, body);
    if (!food) return status === 404 || (body as { status?: number })?.status === 0 ? { ok: false, reason: 'not_found' } : { ok: false, reason: 'error' };
    saveUserFood(cached ? { ...food, id: cached.id } : food);
    return { ok: true, food, cached: false };
  } catch {
    return { ok: false, reason: navigator.onLine === false ? 'offline' : 'error' };
  }
}

// --- Scanning ---

interface NativeScanner {
  scan(): Promise<{ code: string | null }>;
}
const Native = registerPlugin<NativeScanner>('BarcodeScanner');

/** Native ZXing scanner in the Android app; BarcodeDetector in browsers that have it. */
export function scannerKind(): 'native' | 'browser' | null {
  if (Capacitor.getPlatform() === 'android') return 'native';
  return 'BarcodeDetector' in globalThis ? 'browser' : null;
}

export async function scanNative(): Promise<string | null> {
  return (await Native.scan()).code;
}
