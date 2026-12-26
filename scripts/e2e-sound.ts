/** Pairing and finding phones again by sound between real browser pages, with the times it takes.
 * Run with node_modules/.bin/tsx scripts/e2e-sound.ts [--guests=1..3] [--runs=5] [--noise=0.02] [--webkit | --webkit-host] [--only=pair,find,rules] [--log] */
import { strict as assert } from 'node:assert';
import { chromium, webkit, type Page } from 'playwright-core';
import { createServer } from 'vite';
import { connectAir } from './sound-air';
import { background, exchangeCodes } from './wifi-pair';
import type { RecoveryStep } from '../src/transport/wifi/recover';

const option = (name: string, otherwise: string) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? otherwise;
const guestCount = Number(option('guests', '1')),
  runs = Number(option('runs', '5')),
  noise = Number(option('noise', '0.0005')),
  only = option('only', 'pair,find,rules').split(',');
const server = await (
  await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, logLevel: 'error' })
).listen();
const blank = server.resolvedUrls!.local[0] + 'sound-test.html';
const chrome = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
const safari = process.argv.some((a) => a.startsWith('--webkit')) ? await webkit.launch() : undefined;
const errors: string[] = [];
const pages: Page[] = [];
for (let i = 0; i <= guestCount; i++) {
  const kind = safari && (process.argv.includes('--webkit-host') ? !i : i) ? safari : chrome;
  const page = await (await kind.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  page.on('pageerror', (e) => errors.push(`page ${i}: ${e.message}`));
  await page.route('**/sound-test.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Sound</title><body><button id="allow">Allow</button>' }),
  );
  // tsx names every inner function through this helper.
  await page.addInitScript('globalThis.__name = (f) => f');
  await page.goto(blank);
  pages.push(page);
}
const [host, ...guests] = pages;

// Everything below runs in the pages and uses the app's own modules.
interface Lab {
  id: string;
  peers: Map<string, { close(): void; stopped: boolean }>;
  steps: RecoveryStep[];
  linked: Record<string, number>;
  ended?: number;
  life?: AbortController;
  state(): string;
  pair(host: boolean): void;
  find(host: boolean, ids: string[], afterMs: number): void;
}
type Here = Window & { lab: Lab };
const setUp = (page: Page) =>
  page.evaluate(async (name) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { pairWifi } = await load('/src/transport/wifi/pair.ts');
    const { trusted, deviceKey } = await load('/src/transport/wifi/identity.ts');
    const { recoverBySound, soundRecovery } = await load('/src/transport/wifi/recover.ts');
    const options = {
      local: { game: 'g', name, client: 'c', match: '', revision: 0 },
      check() {},
      sound: (x: { id: string }) => trusted(x.id),
    };
    const lab: Lab = {
      id: (await deviceKey()).id,
      peers: new Map(),
      steps: [],
      linked: {},
      state: () => soundRecovery.state,
      pair(host) {
        lab.linked = {};
        pairWifi(host, new AbortController().signal, options).then((peer: any) => {
          lab.linked[peer.identity.id] = Date.now();
          lab.peers.set(peer.identity.id, peer);
        });
      },
      find(host, ids, afterMs) {
        lab.life = new AbortController();
        lab.linked = {};
        lab.steps = [];
        lab.ended = undefined;
        const { signal } = lab.life;
        setTimeout(async () => {
          await recoverBySound({
            host,
            missing: () => ids.filter((id) => !(id in lab.linked)),
            options,
            signal,
            step: (step: RecoveryStep) => lab.steps.push(step),
            found(peer: any) {
              lab.linked[peer.identity.id] = Date.now();
              lab.peers.set(peer.identity.id, peer);
            },
          });
          lab.ended = Date.now();
        }, afterMs);
      },
    };
    document.querySelector<HTMLElement>('#allow')!.onclick = () => void soundRecovery.allow();
    (window as unknown as Here).lab = lab;
    return lab.id;
  }, 'Phone ' + pages.indexOf(page));
const linked = async (page: Page, n: number, timeout = 120000) => {
  await page.waitForFunction((n) => Object.keys((window as unknown as Here).lab.linked).length >= n, n, { timeout });
  return page.evaluate(() => Math.max(...Object.values((window as unknown as Here).lab.linked)));
};
const hangUp = () =>
  Promise.all(
    pages.map((page) =>
      page.evaluate(() => {
        const { lab } = window as unknown as Here;
        lab.life?.abort();
        for (const peer of lab.peers.values()) peer.close();
        lab.peers.clear();
      }),
    ),
  );
const find = (page: Page, ids: string[], afterMs = 0) =>
  page.evaluate(([h, i, a]) => (window as unknown as Here).lab.find(h, i, a), [page === host, ids, afterMs] as const);
const pair = (page: Page) => page.evaluate((h) => (window as unknown as Here).lab.pair(h), page === host);
const steps = (page: Page) => page.evaluate(() => (window as unknown as Here).lab.steps);
const until = async (what: string, met: () => Promise<boolean>, ms = 5000) => {
  for (const end = Date.now() + ms; !(await met()); await host.waitForTimeout(50))
    assert(Date.now() < end, what);
};
/** Who spoke when, in seconds after the start. */
const log = (start: number) => {
  if (process.argv.includes('--log'))
    console.log(
      air.said
        .filter((s) => s.at > start - 3000)
        .map((s) => `${s.from}@${((s.at - start) / 1000).toFixed(2)}+${s.seconds.toFixed(2)}`)
        .join(' '),
    );
};
const report = (what: string, times: number[]) => {
  const all = [...times].sort((a, b) => a - b).map((ms) => (ms / 1000).toFixed(1));
  console.log(`${what}: median ${all[all.length >> 1]} s, worst ${all.at(-1)} s, ${all.length} runs (${all.join(' ')})`);
};

const ids = await Promise.all(pages.map(setUp));
const [hostId, ...guestIds] = ids;
// They have to know each other from pairing with the code once.
for (const guest of guests) {
  await Promise.all([pair(host), pair(guest)]);
  await exchangeCodes(host, guest);
  await Promise.all([linked(host, 1), linked(guest, 1)]);
}
await hangUp();
const air = await connectAir(pages, { noise });
const forget = () =>
  Promise.all(pages.map((page) => page.evaluate(() => localStorage.removeItem('offline-games.sound.find'))));

if (only.includes('pair'))
  for (const [what, first, second] of [
    ['Pairing screen, guest taps first', guests[0], host],
    ['Pairing screen, host taps first', host, guests[0]],
  ] as const) {
    const times: number[] = [];
    for (let n = 0; n < runs; n++) {
      await forget();
      await Promise.all([pair(host), pair(guests[0])]);
      await first.locator('[data-sound]').click();
      await host.waitForTimeout(700 + 5000 * Math.random());
      const start = Date.now();
      await second.locator('[data-sound]').click();
      times.push(Math.max(...(await Promise.all([linked(host, 1), linked(guests[0], 1)]))) - start);
      log(start);
      await hangUp();
      await until('A microphone stayed open', async () => !(await air.open(host)) && !(await air.open(guests[0])));
    }
    report(what, times);
  }

const allow = async () => {
  for (const page of pages) {
    await page.locator('#allow').click();
    await until('Sound was not allowed', async () =>
      page.evaluate(() => (window as unknown as Here).lab.state() === 'ready'),
    );
  }
};
if (only.includes('find')) {
  await allow();
  for (const lost of new Set([1, guestCount])) {
    const times: number[] = [];
    for (let n = 0; n < runs; n++) {
      const some = guests.slice(0, lost);
      const start = Date.now();
      await Promise.all([
        find(host, guestIds.slice(0, lost), 800 * Math.random()),
        ...some.map((guest) => find(guest, [hostId], 800 * Math.random())),
      ]);
      times.push(Math.max(...(await Promise.all([linked(host, lost), ...some.map((g) => linked(g, 1))]))) - start);
      log(start);
      await hangUp();
      await until('A microphone stayed open', async () =>
        (await Promise.all(pages.map((p) => air.open(p)))).every((n) => !n),
      );
    }
    report(`Without a tap, ${lost} lost`, times);
  }
}

if (only.includes('rules')) {
  const [guest] = guests;
  const phase = async (page: Page) => (await steps(page)).at(-1)?.phase;
  // Never allowed: it waits for the player and does not even ask.
  await forget();
  let asked = air.asked(host);
  await find(host, [guestIds[0]]);
  await until('It should wait for a tap', async () => (await phase(host)) === 'tap');
  await host.waitForTimeout(1500);
  assert.equal(air.asked(host), asked, 'It opened the microphone without a yes');
  // One tap is the yes, and the search goes on with the microphone from that tap.
  await guest.locator('#allow').click();
  await find(guest, [hostId]);
  await host.locator('#allow').click();
  await Promise.all([linked(host, 1), linked(guest, 1)]);
  assert.equal(air.asked(host), asked + 1, 'One tap should open the microphone once');
  await hangUp();

  // A browser that forgets the permission gets a tap every time, never a question out of nowhere.
  await air.microphone(host, 'prompt');
  asked = air.asked(host);
  await find(host, [guestIds[0]]);
  await until('It should wait for a tap', async () => (await phase(host)) === 'tap');
  await host.waitForTimeout(1500);
  assert.equal(air.asked(host), asked, 'It asked for the microphone without a tap');
  await find(guest, [hostId]);
  await host.locator('#allow').click();
  await Promise.all([linked(host, 1), linked(guest, 1)]);
  await hangUp();

  await air.microphone(host, 'denied');
  asked = air.asked(host);
  await find(host, [guestIds[0]]);
  await until('It should say that the microphone is blocked', async () => (await phase(host)) === 'failed');
  assert.match((await steps(host)).at(-1)!.problem, /blocked/);
  assert.equal(air.asked(host), asked, 'It asked although the microphone is blocked');
  await air.microphone(host, 'granted');
  await allow();

  // Leaving in the middle of a message closes the microphone. The return starts over.
  await find(host, [guestIds[0]]);
  const before = air.said.length;
  await until('The host should call', async () => air.said.length > before);
  assert.equal(await air.open(host), 1);
  await background(host, true);
  await until('A hidden page kept its microphone', async () => !(await air.open(host)), 1500);
  const quiet = air.said.length;
  await host.waitForTimeout(3000);
  assert.equal(air.said.length, quiet, 'A hidden page made a sound');
  await background(host, false);
  await find(guest, [hostId]);
  await host.waitForTimeout(1500);
  await find(host, [guestIds[0]]);
  await Promise.all([linked(host, 1), linked(guest, 1)]);
  await hangUp();

  // Out of earshot nothing links. Back in the room it goes on by itself.
  air.far(guest, true);
  await Promise.all([find(host, [guestIds[0]]), find(guest, [hostId])]);
  await host.waitForTimeout(6000);
  assert.equal(await host.evaluate(() => Object.keys((window as unknown as Here).lab.linked).length), 0);
  air.far(guest, false);
  await Promise.all([linked(host, 1), linked(guest, 1)]);
  await hangUp();
  console.log('Permission, hidden page, middle of a message and out of earshot: as it should be');
}
assert.deepEqual(errors, []);
console.log(
  'PASS sound between',
  pages.map((p) => p.context().browser()!.browserType().name()).join(', '),
  '· microphone opened without a tap just before:',
  pages.map((p) => air.untapped(p)).join('/'),
);
await Promise.all([chrome.close(), safari?.close(), server.close()]);
