/** Times pairing by sound in the simulated room, before (0.10.0) and now, and prints a table.
 * SOUND_TIMES=40 npx vitest run tests/sound-pairing-times.test.ts */
import { appendFileSync } from 'node:fs';
import { afterAll, afterEach, beforeEach, describe, it, vi } from 'vitest';
import { friends } from './sound-phones';
import { fakeBrowser, pass, type RoomOptions } from './sound-room';

const runs = Number(process.env.SOUND_TIMES ?? 0);
const phone = ['192.168.1.23', 'fd3a:e043:8dbb:3d69:f204:c880:5973:4534'];
const conditions: [string, RoomOptions, number][] = [
  ['nothing lost', {}, 1],
  ['1 in 10 lost', { loss: 0.1 }, 1],
  ['1 in 4 lost', { loss: 0.25 }, 1],
  ['real modem, quiet', { real: { snrDb: 12 } }, 0.3],
  ['real modem, noise -6 dB', { real: { snrDb: -6 } }, 0.3],
  ['real modem, echo, 0 dB', { real: { snrDb: 0, walls: true } }, 0.3],
];
type People = ReturnType<typeof friends>['phones'];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The second player taps somewhat later than the first. The time counts from that tap. */
const second = new WeakMap<object, number>();
async function later(host: People[0]) {
  await wait(700 + 5000 * host.room.random());
  second.set(host, Date.now());
}
const lines: string[] = [];
async function time(name: string, condition: (typeof conditions)[0], names: string[], go: (p: People) => Promise<unknown>) {
  const [about, options, share] = condition;
  const count = Math.max(3, Math.round(runs * share));
  const results: number[] = [];
  let failed = 0,
    said = 0;
  await pass(
    Promise.all(
      Array.from({ length: count }, async (_, i) => {
        const { phones, room } = friends(names, { ...options, seed: 100 + i }, phone);
        const start = Date.now();
        try {
          await go(phones);
          results.push((Date.now() - (second.get(phones[0]) ?? start)) / 1000);
        } catch {
          failed++;
        }
        said += room.said.reduce((sum, s) => sum + s.ms, 0) / 1000;
      }),
    ),
  );
  results.sort((a, b) => a - b);
  const at = (share: number) => results[Math.min(results.length - 1, Math.floor(results.length * share))]?.toFixed(1) ?? '-';
  lines.push(
    `| ${name} | ${about} | ${at(0.5)} s | ${at(0.9)} s | ${at(1)} s | ${failed} of ${count} | ${(said / count).toFixed(1)} s |`,
  );
}
describe.runIf(runs)('times', () => {
  beforeEach(() => void fakeBrowser());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  afterAll(() => {
    const table = ['| what | air | median | 9 in 10 | worst | never linked | sound per run |', '|---|---|---|---|---|---|---|', ...lines].join('\n');
    appendFileSync(process.env.SOUND_TIMES_FILE ?? '/dev/stderr', table + '\n');
  });
  for (const condition of conditions) {
    // From the second tap to a link. The old order: guest first, then host. A failure means both tap again.
    const old = (tries: number) => async ([host, guest]: People) => {
      const g = guest.pairOld(false, tries);
      await later(host);
      await Promise.all([g, host.pairOld(true, tries)]);
    };
    it.each([
      ['0.10.0 both, one try', old(1)],
      ['new both, guest first', async ([h, g]: People) => {
        const a = g.pair(false);
        await later(h);
        await Promise.all([a, h.pair(true)]);
      }],
      ['new both, host first', async ([h, g]: People) => {
        const a = h.pair(true);
        await later(h);
        await Promise.all([a, g.pair(false)]);
      }],
      ['new both, host first, one of its friends may be on 0.10.0', async ([h, g]: People) => {
        h.older = true;
        const a = h.pair(true);
        await later(h);
        await Promise.all([a, g.pair(false)]);
      }],
      ['0.10.0 host, new guest', async ([h, g]: People) => {
        g.newer = false;
        const a = g.pair(false);
        await later(h);
        await Promise.all([a, h.pairOld(true, 5)]);
      }],
      ['new host, 0.10.0 guest', async ([h, g]: People) => {
        h.older = true;
        const a = g.pairOld(false, 5);
        await later(h);
        await Promise.all([a, h.pair(true)]);
      }],
    ] as const)(`%s, ${condition[0]}`, (name, go) => time(name, condition, ['host', 'guest'], go), 900000);
    it.each([1, 3])(`by itself, %i lost, ${condition[0]}`, (lost) =>
      time(`by itself, ${lost} lost`, condition, ['host', 'a', 'b', 'c'].slice(0, lost + 1), async ([h, ...g]) => {
        await Promise.all([h.recover(true, g.map((p) => p.id)), ...g.map((p) => p.recover(false, [h.id]))]);
        if (h.found.length !== lost) throw Error('Not found.');
      }), 900000);
  }
});
