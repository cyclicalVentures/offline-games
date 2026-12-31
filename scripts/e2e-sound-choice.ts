/** The sound choice in the pairing window on the real Games page: always there, says what is missing, and works
 * whatever Audio check or an old version saved. Nothing of the player's may be lost on the way.
 * Run with node_modules/.bin/tsx scripts/e2e-sound-choice.ts [--webkit] [--only=fresh,channel,…] [--look] */
import { strict as assert } from 'node:assert';
import { chromium, webkit, type Page } from 'playwright-core';
import { createServer } from 'vite';
import { connectAir } from './sound-air';
import { background, exchangeCodes } from './wifi-pair';

const safari = process.argv.includes('--webkit');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const server = await (
  await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, logLevel: 'error' })
).listen();
const url = server.resolvedUrls!.local[0];
/** With --old=<folder> Bo is still on the version in that folder. Only for the checks named mixed…. */
const older = process.argv.find((a) => a.startsWith('--old='))?.slice(6);
const oldServer =
  older &&
  (await (
    await createServer({ root: older, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, logLevel: 'error' })
  ).listen());
const oldUrl = oldServer ? oldServer.resolvedUrls!.local[0] : url;
const browser = safari
  ? await webkit.launch()
  : await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
const errors: string[] = [];
const dialog = 'dialog.ll-pairing[open]';
async function allowTestCamera(page: Page) {
  if (!safari) return;
  await page.context().grantPermissions(['camera']);
  await page.evaluate(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    stream.getTracks().forEach(track => track.stop());
  });
}
type Store = Record<string, string>;

const shot = async (page: Page, name: string, host?: boolean) => {
  if (!process.env.BELT_SHOTS) return;
  if (host !== undefined) await open(page, host);
  for (const [w, h] of [[390, 844], [844, 390]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(500);
    const wide = await page.locator(dialog).evaluate((d) => d.scrollWidth - d.clientWidth);
    assert(wide <= 0, `the window is ${wide} px too wide at ${w}`);
    await page.screenshot({ path: `${process.env.BELT_SHOTS}/${name}-${safari ? 'w' : 'c'}-${w}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  if (host !== undefined) await cancel(page);
};
async function phones(
  stores: Store[] = [{}, {}],
  prepare?: (page: Page, i: number) => Promise<unknown>,
  microphone: 'granted' | 'prompt' | 'denied' = 'granted',
) {
  const pages: Page[] = [];
  for (const [i, store] of stores.entries()) {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    page.setDefaultTimeout(20000);
    page.on('pageerror', (e) => errors.push(`${i}: ${e.message}`));
    await page.addInitScript('globalThis.__name = (f) => f');
    await page.addInitScript(
      (s) => {
        if (localStorage.getItem('test.ready')) return;
        for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
        localStorage.setItem('test.ready', '1');
      },
      { 'player.displayName': ['Ana', 'Bo'][i], 'belt.example-save': 'kept', ...store },
    );
    await prepare?.(page, i);
    await page.goto(i ? oldUrl : url);
    await page.locator('.game-library').waitFor();
    // WebKitGTK masks the local ICE address until capture has been allowed.
    // As in the mixed-engine lobby test, enable only the test camera. Sound
    // permissions are still exercised independently by the microphone fixture.
    await allowTestCamera(page);
    pages.push(page);
  }
  const air = await connectAir(pages, { microphone });
  return { pages, air, close: () => Promise.all(pages.map((p) => p.context().close())) };
}
const open = async (page: Page, host: boolean) => {
  const button = page.locator(`[data-lobby="${host ? 'host' : 'join'}"]`);
  if (!(await button.isVisible())) await page.locator('summary', { hasText: 'Wi-Fi lobby' }).click();
  await button.click();
  await page.locator(dialog).waitFor();
  // The window grows when its code appears, and a click at that moment would miss.
  if (host) await page.locator(`${dialog} canvas, ${dialog} [data-retry]`).filter({ visible: true }).first().waitFor();
};
const cancel = async (page: Page) => {
  await page.locator(`${dialog} [data-cancel]`).click();
  await page.locator(dialog).waitFor({ state: 'detached' });
};
const text = (page: Page) => page.locator(dialog).innerText();
const linked = async (page: Page, ms: number) =>
  page.locator('.lib-roster [data-disconnect]').first().waitFor({ timeout: ms });
const byCode = async (host: Page, guest: Page) => {
  await open(host, true);
  await open(guest, false);
  await exchangeCodes(host, guest);
  await Promise.all([linked(host, 20000), linked(guest, 20000)]);
};
/** Both pages again, as after closing the app. The phones still remember each other. */
const reopen = async (pages: Page[]) => {
  for (const page of pages) {
    await page.reload();
    await page.locator('.game-library').waitFor();
    await allowTestCamera(page);
  }
};
/** How long two phones that met before need by sound, or nothing after this long. */
const bySound = async (host: Page, guest: Page, ms: number) => {
  for (const page of [guest, host]) {
    await open(page, page === host);
    // Once it was allowed it starts by itself, and a tap would turn it off again.
    const off = page.locator(`${dialog} [data-sound]`, { hasText: 'Use sound' });
    if (await off.isVisible()) await off.click();
  }
  const start = Date.now();
  try {
    await Promise.all([linked(host, ms), linked(guest, ms)]);
    return (Date.now() - start) / 1000;
  } catch {
    console.log('  host:', (await text(host)).replace(/\s+/g, ' ').slice(0, 160));
    return;
  }
};
const kept = async (page: Page) => assert.equal(await page.evaluate(() => localStorage.getItem('belt.example-save')), 'kept');
const channel = (carrierHz: number, volume = 0.65): Store => ({
  'radio.settings.v2': JSON.stringify({ modem: { carrierHz }, audio: { volume } }),
});

/** Stands in for a browser that keeps its address to itself, always or until the microphone was opened. */
function hideAddress() {
  const w = window as unknown as { noAddress?: true | string; soundAir?: { open: number } };
  const real = Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype, 'localDescription')!;
  Object.defineProperty(RTCPeerConnection.prototype, 'localDescription', {
    configurable: true,
    get() {
      const d = real.get!.call(this) as RTCSessionDescription | null;
      if (!d || !w.noAddress || (w.noAddress !== true && w.soundAir?.open)) return d;
      return { type: d.type, sdp: d.sdp.replace(/^a=candidate:.*\r?\n/gm, '') };
    },
  });
}
const checks: Record<string, () => Promise<string>> = {
  async ofdm() {
    const { pages, air, close } = await phones([channel(17500), {}]);
    const [host, guest] = pages;
    try {
      for (const page of pages) {
        await open(page, page === host);
        const choice = page.locator(`${dialog} [data-ofdm]`);
        assert.equal(await choice.isChecked(), false);
        await choice.check();
        assert.equal(air.asked(page), 0);
        await cancel(page);
      }
      await byCode(host, guest);
      await reopen(pages);
      const seconds = await bySound(host, guest, 30000);
      assert(seconds, 'could not pair by sound');
      // Each OFDM packet has exactly six acquisition blocks then whole RS groups.
      for (const from of [0, 1]) assert(air.said.some(s => s.from === from && s.seconds > 1 &&
        Math.abs((s.seconds * 75 - 6) / 7 - Math.round((s.seconds * 75 - 6) / 7)) < 0.0001),
        'no OFDM call or answer from phone ' + from + ': ' + JSON.stringify(air.said));
      for (const page of pages) {
        await kept(page);
        assert.equal(await air.open(page), 0);
        assert.equal(await page.locator('dialog[open]').count(), 0);
      }
      return `verified OFDM call and reply in ${seconds.toFixed(1)} s`;
    } finally { await close(); }
  },
  async fresh() {
    const { pages, air, close } = await phones(undefined, undefined, 'prompt');
    const [ana, bo] = pages;
    for (const page of pages)
      for (const host of [true, false]) {
        await open(page, host);
        await page.locator(`${dialog} [data-sound]`).waitFor({ timeout: 2000 });
        assert.match(await text(page), /Set up sound[\s\S]*has not met another one yet/);
        await cancel(page);
        assert.equal(air.asked(page), 0, 'asked for the microphone without a tap');
      }
    await shot(ana, 'fresh', true);
    // One of them sets sound up first, the other does not. The code works for both.
    await open(ana, true);
    await ana.locator(`${dialog} [data-sound]`).click();
    await ana.locator(`${dialog} [data-sound]:disabled`, { hasText: 'Sound is set up' }).waitFor();
    assert.equal(await air.open(ana), 0, 'the microphone stayed open');
    await open(bo, false);
    await exchangeCodes(ana, bo);
    await Promise.all([linked(ana, 20000), linked(bo, 20000)]);
    await reopen(pages);
    const s = await bySound(ana, bo, 40000);
    assert(s, 'no link by sound after the first meeting by code');
    for (const page of pages) await kept(page);
    await close();
    return `sound choice there from the start, code first, then linked by sound in ${s.toFixed(1)} s`;
  },
  async channel() {
    const { pages, close } = await phones([{}, channel(17500)]);
    await byCode(pages[0], pages[1]);
    await reopen(pages);
    const s = await bySound(pages[0], pages[1], 40000);
    await close();
    assert(s, 'phones with different saved channels never heard each other');
    return `different saved channels, linked by sound in ${s.toFixed(1)} s`;
  },
  async same() {
    const { pages, close } = await phones();
    await byCode(pages[0], pages[1]);
    await reopen(pages);
    const s = await bySound(pages[0], pages[1], 40000);
    await close();
    assert(s, 'two usual phones did not link by sound');
    return `same channel, linked by sound in ${s.toFixed(1)} s`;
  },
  async noCode() {
    // A browser that gives no address before the microphone is allowed cannot make a code.
    const { pages, close } = await phones(undefined, (page) => page.addInitScript(hideAddress));
    await byCode(pages[0], pages[1]);
    await reopen(pages);
    await pages[0].evaluate(() => ((window as unknown as { noAddress: boolean }).noAddress = true));
    await open(pages[0], true);
    await pages[0].waitForTimeout(1500);
    const seen = await text(pages[0]);
    const there = await pages[0].locator(`${dialog} [data-sound]`).isVisible();
    await close();
    assert(there, 'no sound choice when the code could not be made: ' + seen.replace(/\s+/g, ' '));
    return 'sound choice stays when the code cannot be made';
  },
};
checks.noCodeSound = async () => {
  // The same browser gives its address once the microphone is open.
  const { pages, close } = await phones(undefined, (page) => page.addInitScript(hideAddress));
  await byCode(pages[0], pages[1]);
  await reopen(pages);
  for (const page of pages) await page.evaluate(() => ((window as unknown as { noAddress: string }).noAddress = 'until sound'));
  const s = await bySound(pages[0], pages[1], 40000);
  await close();
  assert(s, 'sound did not help the phone that could not make a code');
  return `a phone that cannot make a code before the microphone is on still links by sound, ${s.toFixed(1)} s`;
};
checks.muted = async () => {
  const { pages, close } = await phones([{}, channel(19000, 0)]);
  const [ana, bo] = pages;
  await byCode(ana, bo);
  await reopen(pages);
  await open(bo, false);
  assert.match(await text(bo), /Sound is turned off in Audio check/);
  await shot(bo, 'muted');
  await bo.locator(`${dialog} [data-sound]`).click();
  await bo.locator(`${dialog} [data-note]`, { hasText: 'turned all the way down' }).waitFor();
  await bo.locator(`${dialog} [data-louder]`).click();
  assert.equal(await bo.locator(`${dialog} [data-louder]`).isVisible(), false);
  const saved = await bo.evaluate(() => JSON.parse(localStorage.getItem('radio.settings.v2')!));
  assert.deepEqual([saved.audio.volume, saved.modem.carrierHz], [0.65, 19000], 'only the volume may change');
  await cancel(bo);
  const s = await bySound(ana, bo, 40000);
  for (const page of pages) await kept(page);
  await close();
  assert(s, 'no link by sound after turning the sound up');
  return `muted phone says so, one tap turns it up, linked by sound in ${s.toFixed(1)} s`;
};
checks.denied = async () => {
  const { pages, air, close } = await phones();
  const [ana, bo] = pages;
  await byCode(ana, bo);
  await reopen(pages);
  await air.microphone(bo, 'denied');
  await open(bo, false);
  await bo.locator(`${dialog} [data-sound]`).click();
  await bo.locator(`${dialog} [data-note]`, { hasText: 'does not let the app use the microphone' }).waitFor();
  await shot(bo, 'denied');
  assert(await bo.locator(`${dialog} [data-sound]`).isVisible());
  // The code still works from the same window.
  await open(ana, true);
  await exchangeCodes(ana, bo);
  await Promise.all([linked(ana, 20000), linked(bo, 20000)]);
  for (const page of pages) await kept(page);
  await close();
  return 'blocked microphone is explained and the code works from the same window';
};
checks.interrupted = async () => {
  const { pages, air, close } = await phones();
  const [ana, bo] = pages;
  await byCode(ana, bo);
  await reopen(pages);
  await open(bo, false);
  await bo.locator(`${dialog} [data-sound]`).click();
  await bo.waitForTimeout(2500);
  // Another app, a call or the lock screen takes the microphone.
  await background(bo, true);
  await bo.waitForTimeout(1500);
  await background(bo, false);
  await bo.waitForTimeout(500);
  const button = bo.locator(`${dialog} [data-sound]`);
  assert(await button.isVisible(), 'the sound choice went away');
  if ((await button.innerText()) === 'Use sound') await button.click();
  await open(ana, true);
  await ana.locator(`${dialog} [data-sound]`).click();
  const start = Date.now();
  await Promise.all([linked(ana, 40000), linked(bo, 40000)]);
  await ana.waitForTimeout(500);
  assert.equal((await air.open(ana)) + (await air.open(bo)), 0, 'a microphone stayed open');
  await close();
  return `sound goes on after an interruption, linked in ${((Date.now() - start) / 1000).toFixed(1)} s`;
};
checks.alone = async () => {
  // Nobody answers: the window says what to try and gives the microphone back when sound is turned off.
  const { pages, air, close } = await phones();
  const [ana, bo] = pages;
  await byCode(ana, bo);
  await reopen(pages);
  await open(ana, true);
  await ana.locator(`${dialog} [data-sound]`).click();
  await ana.locator(`${dialog} [data-why]`, { hasText: 'Nothing heard yet' }).waitFor({ timeout: 30000 });
  await shot(ana, 'alone');
  await ana.locator(`${dialog} [data-sound]`, { hasText: 'Turn sound off' }).click();
  await ana.waitForTimeout(800);
  assert.equal(await air.open(ana), 0, 'the microphone stayed open');
  assert(await ana.locator(`${dialog} canvas`).isVisible(), 'the code went away');
  await close();
  return 'says what to try when nobody answers, and the code stays';
};
checks.elsewhere = async () => {
  // Last Light and a new Catan table open the same window without the sound choice. The code pairs there as before.
  const { pages, air, close } = await phones();
  for (const [i, page] of pages.entries())
    await page.evaluate(
      async ([host, name]) => {
        const { pairWifi } = await import(/* @vite-ignore */ '/src/transport/wifi/pair.ts' as string);
        const here = window as unknown as { paired?: string };
        const options = { local: { game: 'g', name, client: name, match: '', revision: 0 }, check() {} };
        pairWifi(host, new AbortController().signal, options).then(
          (peer: { identity: { name: string } }) => (here.paired = peer.identity.name),
          (error: Error) => (here.paired = 'failed: ' + error.message),
        );
      },
      [i === 0, 'phone ' + i] as const,
    );
  for (const page of pages) {
    await page.locator(dialog).waitFor();
    await page.locator(`${dialog} [data-why]`, { hasText: 'Here the phones need the code' }).waitFor();
    assert.equal(await page.locator(`${dialog} [data-sound]`).isVisible(), false);
  }
  await exchangeCodes(pages[0], pages[1]);
  for (const [i, page] of pages.entries()) {
    await page.waitForFunction(() => (window as unknown as { paired?: string }).paired);
    assert.equal(await page.evaluate(() => (window as unknown as { paired?: string }).paired), 'phone ' + (1 - i));
    assert.equal(air.asked(page), 0);
  }
  await close();
  return 'other games say that they need the code here, and it pairs';
};
for (const [name, ana, bo] of [
  ['mixed', undefined, undefined],
  ['mixedOwn', 17500, undefined],
  ['mixedBoth', 17500, 17500],
] as const)
  if (older)
    checks[name] = async () => {
      const { pages, close } = await phones([
        { ...(ana ? channel(ana) : {}), 'offline-games.sound.ofdm': '1' }, bo ? channel(bo) : {},
      ]);
      await byCode(pages[0], pages[1]);
      const times: string[] = [];
      for (const [host, guest] of [pages, [...pages].reverse()]) {
        await reopen(pages);
        const s = await bySound(host, guest, 45000);
        assert(s, `no link by sound, host ${host === pages[0] ? 'new' : 'old'}`);
        times.push(s.toFixed(1));
      }
      await close();
      return `with a phone on the older version, linked by sound in ${times.join(' and ')} s (new, then old hosts)`;
    };
let failed = 0;
for (const [name, run] of Object.entries(checks)) {
  if (only ? !only.includes(name) : older && !name.startsWith('mixed')) continue;
  try {
    console.log(`PASS ${name}: ${await run()}`);
  } catch (error) {
    failed++;
    console.log(`FAIL ${name}: ${error instanceof Error ? error.message.split('\n').slice(0, 4).join(' / ') : error}`);
  }
}
if (errors.length) console.log('page errors', errors), failed++;
await browser.close();
await server.close();
if (oldServer) await oldServer.close();
process.exit(failed ? 1 : 0);
