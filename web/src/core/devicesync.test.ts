import { describe, expect, it } from 'vitest';
import { mergeData } from './backup';
import { deviceFile, deviceFileName, mergeDeviceFiles, nextStamp } from './devicesync';
import { emptyData, type AppData, type WeighIn } from './types';

const w = (id: string, kg: number, updatedAt: number, deleted = false): WeighIn => ({ id, date: '2026-11-28', kg, updatedAt, deleted });
const withW = (...ws: WeighIn[]): AppData => ({ ...emptyData(), weighins: ws });
/** One sync round for a device: read the others' files, merge, return its new state. */
function sync(local: AppData, id: string, folder: Map<string, string>): AppData {
  const files = [...folder].map(([name, text]) => ({ name, text }));
  const merged = mergeData(local, mergeDeviceFiles(files, id).incoming);
  folder.set(deviceFileName(id), deviceFile(merged, id, id));
  return merged;
}
const kgs = (d: AppData) => d.weighins.filter((x) => !x.deleted).map((x) => [x.id, x.kg]).sort();

describe('device sync through a shared folder', () => {
  it('two devices end with the same data, each writing only its own file', () => {
    const folder = new Map<string, string>();
    let phone = withW(w('a', 75, 100)), laptop = withW(w('b', 74.8, 200));
    phone = sync(phone, 'phone', folder);
    laptop = sync(laptop, 'laptop', folder);
    phone = sync(phone, 'phone', folder);
    expect(kgs(phone)).toEqual(kgs(laptop));
    expect([...folder.keys()].sort()).toEqual([deviceFileName('laptop'), deviceFileName('phone')]);
  });
  it('a delete on one device reaches the others, also through a third device', () => {
    const folder = new Map<string, string>();
    let a = withW(w('x', 75, 100)), b = emptyData(), c = emptyData();
    a = sync(a, 'a', folder); b = sync(b, 'b', folder); c = sync(c, 'c', folder);
    b = mergeData(b, withW(w('x', 75, 300, true))); // deleted on b
    b = sync(b, 'b', folder);
    a = sync(a, 'a', folder); c = sync(c, 'c', folder);
    expect(kgs(a)).toEqual([]); expect(kgs(c)).toEqual([]);
    expect(c.weighins[0].deleted).toBe(true); // the tombstone travels
  });
  it('the newer edit wins; an edit stamped after the seen version wins despite a slow clock', () => {
    const folder = new Map<string, string>();
    let fast = withW(w('x', 75, 10_000)); // clock ahead
    let slow = emptyData();
    fast = sync(fast, 'fast', folder);
    slow = sync(slow, 'slow', folder);
    const seen = slow.weighins[0];
    slow = mergeData(slow, withW({ ...seen, kg: 76, updatedAt: nextStamp(seen.updatedAt, 5_000) })); // its clock says 5000
    slow = sync(slow, 'slow', folder);
    fast = sync(fast, 'fast', folder);
    expect(kgs(fast)).toEqual([['x', 76]]);
  });
  it('reports unreadable files and skips conflict copies and its own file', () => {
    const files = [
      { name: deviceFileName('other'), text: 'not json' },
      { name: 'ai-pertrophy-device-other.sync-conflict-20261128.json', text: deviceFile(withW(w('z', 1, 1)), 'x', 'x') },
      { name: deviceFileName('me'), text: deviceFile(withW(w('m', 1, 1)), 'me', 'me') },
      { name: 'notes.txt', text: '' },
    ];
    const r = mergeDeviceFiles(files, 'me');
    expect(r.report.read).toEqual([{ name: deviceFileName('other'), ok: false, error: 'not JSON' }]);
    expect(r.incoming.weighins).toEqual([]);
  });
});
