import { Capacitor, registerPlugin } from '@capacitor/core';
import type { RawRecord, ReadType } from './core';

export type Availability = 'available' | 'not_installed' | 'update_required' | 'unsupported';

/** Native side: web/android/app/src/main/java/.../HealthConnectPlugin.kt */
export interface HealthConnectPlugin {
  availability(): Promise<{ status: Availability }>;
  openHealthConnect(): Promise<void>;
  grantedPermissions(): Promise<{ granted: string[] }>;
  requestHealthPermissions(options: { types: string[] }): Promise<{ granted: string[] }>;
  read(options: { type: ReadType; startMs: number; endMs: number }): Promise<{ records: RawRecord[] }>;
}

export const HealthConnect = registerPlugin<HealthConnectPlugin>('HealthConnect');

/** True only inside the Android app; in a browser Health Connect cannot be reached. */
export const hasHealthConnect = () => Capacitor.getPlatform() === 'android';
