import { createHash, createPublicKey, sign } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { zlibSync } from 'fflate';
import publisher from '../src/peer-update/publisher.json' with { type: 'json' };

const keyFile =
  process.env.LAST_LIGHT_SIGNING_KEY_FILE ?? join(homedir(), '.config', 'last-light', 'release-signing.pem');
export const canSignRelease = () => !!process.env.LAST_LIGHT_SIGNING_KEY || existsSync(keyFile);
export function signRelease(dir: string, paths: string[], version: string, built: number) {
  const key = process.env.LAST_LIGHT_SIGNING_KEY || readFileSync(keyFile, 'utf8');
  const pub = createPublicKey(key).export({ format: 'jwk' });
  if (pub.x !== publisher.x || pub.y !== publisher.y)
    throw new Error('Release key does not match the installed publisher.');
  const files = paths
    .filter((p) => p !== './peer-release.bin')
    .sort()
    .map((p) => {
      const path = p.replace(/^\.\//, ''),
        bytes = readFileSync(join(dir, path));
      return { path, size: bytes.length, hash: createHash('sha256').update(bytes).digest('hex') };
    });
  const body = Buffer.from(JSON.stringify({ format: 1, version, built, files }));
  const signature = sign('sha256', body, { key, dsaEncoding: 'ieee-p1363' });
  writeFileSync(join(dir, 'peer-release.bin'), Buffer.concat([signature, zlibSync(body)]));
}
