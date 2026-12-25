import { expect, it } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { planBuild, recordBuild } from '../scripts/build-version';
import { canAdvance, compareVersion, versionLabel } from '../src/pwa/version.js';

const live = { version: '0.6.1-b1224.0624.ee9d03c', built: 1798093459821 };
const record = { version: '0.6.1', built: live.built };
const now = Date.UTC(2026, 11, 25, 1, 2);
it('keeps the old update parser working while showing only semver and UTC', () => {
  const next = planBuild('0.7.0', record, true, now);
  expect(next.version).toMatch(/^\d+[.]\d+[.]\d+-[\w.-]+$/);
  expect(versionLabel(next.version)).toBe('0.7.0 (2026-12-25 01:02 UTC)');
  expect(versionLabel(live.version, live.built)).toBe('0.6.1 (2026-12-24 06:24 UTC)');
  expect(canAdvance(live, next)).toBe(true);
  expect(canAdvance(next, { ...live, built: now + 1 })).toBe(false);
});
it('compares numeric versions, rejects label-only changes, and requires an explicit version advance', () => {
  expect(compareVersion('0.10.0', '0.9.20')).toBeGreaterThan(0);
  for (const bad of ['0.6.0', '0.6.1', '0.06.2', '0.6.2-rebuilt', '0.6.2.1'])
    expect(() => planBuild(bad, record, true, now)).toThrow();
  expect(() => planBuild('0.6.2', record, true, live.built)).toThrow();
  expect(() => planBuild('0.6.2', record, false, now)).toThrow();
  expect(canAdvance(live, { version: '0.6.1-b1225.0102', built: now })).toBe(false);
  expect(canAdvance(live, { version: '0.7.0-alpha', built: live.built })).toBe(false);
});
it('replays an identical build and refuses even a worker-only change under the same release', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lobby-lock-'));
  try {
    const file = join(dir, 'record.json');
    for (const asset of ['index.html', 'sw.js', 'version.json']) writeFileSync(join(dir, asset), asset);
    recordBuild(dir, ['index.html'], { ...record, signature: 'proof' }, file);
    const lock = JSON.parse(readFileSync(file, 'utf8'));
    expect(planBuild(record.version, lock, false, now).built).toBe(live.built);
    recordBuild(dir, ['index.html'], lock, file);
    writeFileSync(join(dir, 'sw.js'), 'changed');
    expect(() => recordBuild(dir, ['index.html'], lock, file)).toThrow(/Increment/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
