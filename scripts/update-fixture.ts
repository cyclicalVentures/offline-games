import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describeAsset } from './release-manifest';

export const testFile = 'docs/naval-game-rules.md';
type Descriptor = ReturnType<typeof describeAsset> & { source?: string };
const planPattern = /^const PLAN = (.*);$/m;

// The test HTTP server impersonates a second online install. Every changed
// byte in its cache must agree with the worker, just as for a published build.
// Only the unmodified, real release is offered as a signed P2P update.
export async function updateFixture(
  dist: string,
  current: string,
  version: string,
  previous: boolean,
  smallPackets = false,
) {
  const files = new Map<string, Buffer>();
  const worker = await readFile(join(dist, 'sw.js'), 'utf8');
  const plan: Descriptor[] = JSON.parse(worker.match(planPattern)![1]);
  const index = plan.findIndex((f) => f.path === testFile);
  const original = plan[index];
  for (const [i, f] of plan.entries()) {
    const link = smallPackets && /^assets\/link-.*\.js$/.test(f.path);
    if (!link && !f.path.endsWith('.html') && f.path !== testFile) continue;
    const file = await readFile(join(dist, f.path));
    let data: Buffer,
      path = f.path;
    if (link) {
      // Emulate an older client with a smaller Wi-Fi MTU. Interrupt the
      // updated file with 120 bytes left to complete over the acoustic link.
      const max = plan.find((p) => p.path === 'update.html')!.parts[0][0] - 120 + 16;
      data = Buffer.from(file.toString().replace('16384', String(max)));
      if (data.equals(file)) throw new Error('Could not configure the simulated Wi-Fi MTU.');
    } else if (path === testFile) {
      data = Buffer.from(file);
      // An edit away from chunk boundaries and a filename change.
      data[f.parts[0][0] + 100] ^= 1;
      path = 'docs/renamed-rulebook.md';
    } else {
      data = Buffer.from(file.toString().replaceAll(current, version));
    }
    files.set(path, data);
    plan[i] = describeAsset(path, data);
  }
  files.set('version.json', Buffer.from(JSON.stringify({ version })));
  files.set(
    'sw.js',
    Buffer.from(
      worker
        .replaceAll(current, version)
        .replace(/const BUILT = \d+;/, 'const BUILT = ' + (previous ? 1 : Date.now() + 1000) + ';')
        .replace(planPattern, () => 'const PLAN = ' + JSON.stringify(plan) + ';'),
    ),
  );
  const [source, target] = previous ? [plan[index], original] : [original, plan[index]];
  const known = new Set(source.parts.map((p) => p[1]));
  const ranges: number[][] = [];
  let at = 0;
  for (const [length, hash] of target.parts) {
    if (!known.has(hash)) ranges.push([at, length]);
    at += length;
  }
  return { files, index, ranges, target, packages: plan.flatMap((f, i) => (f.source ? [i] : [])) };
}
