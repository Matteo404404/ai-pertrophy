import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

describe('release version', () => {
  it('is the same in package.json, the lockfile and build.gradle', () => {
    const pkg = JSON.parse(read('../../package.json')).version;
    const lock = JSON.parse(read('../../package-lock.json')).version;
    const gradle = read('../../android/app/build.gradle');
    expect(pkg).toMatch(/^\d+\.\d+\.\d+$/);
    expect(lock).toBe(pkg);
    expect(/versionName "([^"]+)"/.exec(gradle)![1]).toBe(pkg);
    expect(Number(/versionCode (\d+)/.exec(gradle)![1])).toBeGreaterThan(0);
  });
});
