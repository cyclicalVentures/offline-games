import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { compareVersion, numericVersion } from '../src/pwa/version.js';

interface ReleaseLock {
  version: string;
  built: number;
  signature?: string;
  sha256?: string;
}
export function planBuild(version: string, lock: ReleaseLock, prepare: boolean, now: number) {
  if (numericVersion(version)?.join('.') !== version) throw Error('Use a numeric x.y.z release version.');
  const order = compareVersion(version, lock.version);
  if (!(order >= 0)) throw Error('Release version rollback.');
  if (order > 0 && (!prepare || now <= lock.built))
    throw Error('Use npm run release:prepare with a later UTC clock.');
  if (!order && (!lock.signature || !lock.sha256)) throw Error('The signed release record is missing.');
  const built = order ? now : lock.built;
  const stamp = new Date(built).toISOString().slice(0, 16).replace('T', '.').replace(/[-:]/g, '');
  // Older installed shells validate this suffix before requesting the new worker.
  return {
    version: version + '-b' + stamp,
    built,
    signature: order ? undefined : lock.signature,
    expected: order ? undefined : lock.sha256,
  };
}

export const bumpHint =
  'Release bytes changed. Increment the package version and run npm run release:prepare.';
export function recordBuild(dir: string, paths: string[], lock: ReleaseLock, path = 'release-lock.json') {
  const hash = createHash('sha256');
  for (const file of [...new Set([...paths, './sw.js', './version.json'])].sort()) {
    hash.update(file + '\0');
    hash.update(
      createHash('sha256')
        .update(readFileSync(join(dir, file)))
        .digest(),
    );
  }
  const sha256 = hash.digest('hex');
  if (lock.sha256) {
    if (lock.sha256 !== sha256) throw Error(bumpHint);
    return;
  }
  const tmp = path + '.' + process.pid;
  writeFileSync(tmp, JSON.stringify({ ...lock, sha256 }, null, 2) + '\n', { flag: 'wx' });
  renameSync(tmp, path);
}
