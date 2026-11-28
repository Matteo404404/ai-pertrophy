import { Capacitor, registerPlugin } from '@capacitor/core';
import type { RawRecord, ReadType } from './core';
import type { OutRecord, WriteKind } from './write';

export type Availability = 'available' | 'not_installed' | 'update_required' | 'unsupported';

/** Native side: web/android/app/src/main/java/.../HealthConnectPlugin.kt */
export interface HealthConnectPlugin {
  availability(): Promise<{ status: Availability }>;
  openHealthConnect(): Promise<void>;
  grantedPermissions(): Promise<{ granted: string[] }>;
  requestHealthPermissions(options: { types: string[] }): Promise<{ granted: string[] }>;
  read(options: { type: ReadType; startMs: number; endMs: number }): Promise<{ records: RawRecord[] }>;
  /** Insert or replace by clientRecordId; returns the clientIds written and those Health Connect refused. */
  write(options: { records: OutRecord[] }): Promise<{ ok: string[]; failed: string[] }>;
  remove(options: { kind: WriteKind; clientIds: string[] }): Promise<void>;
}

export const HealthConnect = registerPlugin<HealthConnectPlugin>('HealthConnect');

/** True only inside the Android app; in a browser Health Connect cannot be reached. */
export const hasHealthConnect = () => Capacitor.getPlatform() === 'android';
