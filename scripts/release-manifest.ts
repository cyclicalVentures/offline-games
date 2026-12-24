import { createHash, createPublicKey, sign } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { zlibSync } from 'fflate';
import publisher from '../src/peer-update/publisher.json' with { type: 'json' };
import partner from '../src/library/publisher.json' with { type: 'json' };
import { splitFile, encodeParts, decodeParts, type Part } from '../src/peer-update/delta.js';

const keyFile =
  process.env.LAST_LIGHT_SIGNING_KEY_FILE ?? join(homedir(), '.config', 'last-light', 'release-signing.pem');
export const canSignRelease = () => !!process.env.LAST_LIGHT_SIGNING_KEY || existsSync(keyFile);
const digest = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

export function describeAsset(path: string, bytes: Uint8Array) {
  const parts: Part[] = splitFile(bytes).map((b) => [b.length, digest(b)]);
  return { path, size: bytes.length, hash: digest(bytes), parts };
}

// Sign each table's digest. Peers can derive the table from a verified
// file on demand and skip it completely when the file matches.
export function finishRelease(dir: string, paths: string[], version: string, built: number, signed: boolean) {
  const files = paths
    .filter((p) => p !== './peer-release.bin')
    .sort()
    .map((p) => {
      const path = p.replace(/^\.\//, '');
      return describeAsset(path, readFileSync(join(dir, path)));
    });
  // Only download addresses and integrity data are published here. The
  // browser obtains the installed package from its publisher or a paired phone.
  const packages = partner.files.map((f) => {
    const parts: Part[] = JSON.parse(readFileSync('src/library/' + f.sha256 + '.json', 'utf8'));
    decodeParts(encodeParts(parts), f.maxBytes);
    return {
      path: 'packages/' + f.sha256 + '.bin',
      hash: f.sha256,
      size: f.maxBytes,
      parts,
      source: new URL(f.name, partner.site).href,
    };
  });
  const plan = [...files, ...packages];
  if (signed) {
    const key = process.env.LAST_LIGHT_SIGNING_KEY || readFileSync(keyFile, 'utf8');
    const pub = createPublicKey(key).export({ format: 'jwk' });
    if (pub.x !== publisher.x || pub.y !== publisher.y)
      throw new Error('Release key does not match the installed publisher.');
    const list = plan.map(({ path, size, hash, parts }) => ({
      path,
      size,
      hash,
      ...(parts.length > 1 ? { parts: parts.length, partsHash: digest(encodeParts(parts)) } : {}),
    }));
    const body = Buffer.from(JSON.stringify({ format: 1, version, built, files: list }));
    const signature = sign('sha256', body, { key, dsaEncoding: 'ieee-p1363' });
    const envelope = Buffer.concat([signature, zlibSync(body)]);
    if (body.length > 128 * 1024 || envelope.length > 65535)
      throw Error('Release list is too large to share.');
    writeFileSync(join(dir, 'peer-release.bin'), envelope);
    plan.push(describeAsset('peer-release.bin', envelope));
  }
  const sw = join(dir, 'sw.js');
  writeFileSync(
    sw,
    readFileSync(sw, 'utf8').replace('__RELEASE_PLAN__', () => JSON.stringify(plan)),
  );
}
