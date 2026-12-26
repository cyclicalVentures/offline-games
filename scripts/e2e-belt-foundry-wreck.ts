/**
 * An abandoned ship is taken over by finger: tap the wreck, claim it, call that off, claim it again, see the ship fly over
 * and the bot go out, close the game meanwhile, go on, build what is missing, and have it run.
 *   npx tsx scripts/e2e-belt-foundry-wreck.ts [--webkit] [--width=568]
 *   ... --phones [--webkit]   host and guest go for the same wreck, and one of them gets it
 */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { launch, shot, site, solo } from './belt-foundry-play';
import { action, observe, tap } from './belt-foundry-input';
import { home, joinLobby, openBelt, phones } from './belt-foundry-party';

const flag = (name: string) => process.argv.includes('--' + name);
const width = Number(process.argv.find((a) => a.startsWith('--width='))?.split('=')[1] ?? 844);
const height = ({ 568: 320, 844: 390, 956: 440 } as Record<number, number>)[width];
const engine = flag('webkit') ? webkit : chromium;
const server = await site('dev');
const url = server.resolvedUrls!.local[0];
const errors: string[] = [];
const picture = (p: Page, what: string) => shot(p, `wreck-${width}-${what}-${engine.name()}${flag('phones') ? '-phones' : ''}`);
const save = (p: Page, beside: boolean) =>
  p.evaluate(async ([path, beside]) => ((await import(path as string)) as typeof import('../tests/belt-foundry-ui-wreck')).saveWreck({ beside: beside as boolean }), ['/tests/belt-foundry-ui-wreck.ts', beside] as const);
const running = (p: Page) =>
  p.waitForFunction(() => {
    try {
      return !!window.watchBelt.ship;
    } catch {
      return false;
    }
  });
async function leave(p: Page) {
  await tap(p, 'menu');
  await tap(p, 'exit');
  await action(p, 'slots').waitFor();
}
async function reopen(p: Page) {
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  await tap(p, 'resume');
  await running(p);
}
const panel = (p: Page) => p.locator('.sheet:visible').first();
/** Zooms out until the wreck is on the map beside the ship, and taps it. */
async function tapWreck(p: Page) {
  await p.waitForFunction(() => Object.values(window.watchBelt.view.rocks).some((r) => r.ship), null, { timeout: 15000 });
  const at = await p.evaluate(() => {
    const belt = window.watchBelt;
    const rock = Object.values(belt.view.rocks).find((r) => r.ship)!;
    if (!rock) throw new Error('no wreck with rooms in sight');
    for (let px = 8; px > 0.5; px *= 0.8) {
      belt.lookAt(undefined, px);
      const at = belt.world(rock);
      // Not under a bar or the list of goods.
      if (document.elementFromPoint(at.x, at.y)?.matches('canvas') && at.x > 60 && at.x < innerWidth - 40) return at;
    }
    throw new Error('the wreck is not on the map');
  });
  await p.touchscreen.tap(at.x, at.y);
  await p.getByText('Wreck of Lantern').first().waitFor().catch(async (e) => {
    await picture(p, 'not-tapped');
    throw new Error(`${JSON.stringify(at)} ${await p.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 200), at)} ${e.message}`);
  });
}
/** Nothing in the panel is cut off, and the buttons are as large as a finger. */
async function faults(p: Page) {
  return p.evaluate(() => {
    const bad: string[] = [];
    for (const b of document.querySelectorAll<HTMLElement>('.sheet button')) {
      const r = b.getBoundingClientRect();
      if (!r.width) continue;
      if (r.right > innerWidth + 1 || r.left < -1) bad.push(b.innerText + ' is off the screen');
      if (b.closest('footer, .foot') && (r.height < 43.9 || r.bottom > innerHeight + 1)) bad.push(b.innerText + ' is small or cut off');
      if (b.scrollWidth > b.clientWidth + 1) bad.push(b.innerText + ' does not fit');
    }
    return bad;
  });
}
const flying = (p: Page) =>
  p.waitForFunction(() => Object.values(window.watchBelt.view.bots).some((b) => b.task === 'claim' && b.place !== 'depot' && 'from' in b.place), null, { timeout: 60000 });
const lantern = (p: Page) =>
  p.evaluate((): string | undefined => {
    for (const s of Object.values(window.watchBelt.view.ships)) if (s.own && s.name === 'Lantern') return s.activity;
  });

async function alone(p: Page) {
  const good = (what: string) => console.log(`  ✓ ${engine.name()} ${width}: ${what}`);
  await tapWreck(p);
  const text = await panel(p).innerText();
  assert.match(text, /Nobody is aboard/);
  assert.match(text, /To fly again it needs a command module and bot quarters/);
  assert.match(text, /Steel\s*40/);
  await picture(p, 'far');
  assert.deepEqual(await faults(p), []);
  assert.equal(await p.evaluate(() => window.watchBelt.ship!.near.wrecks), undefined, 'too far for a bot');
  good('the wreck tells what is aboard and what it needs');
  await tap(p, 'claim');
  await panel(p).waitFor({ state: 'hidden' });
  await p.waitForFunction(() => window.watchBelt.ship!.claim !== undefined);
  assert.equal(await p.evaluate(() => window.watchBelt.ship!.route.length), 1, 'it flies there');
  await tapWreck(p);
  await panel(p).getByText('flies there, and then a bot goes over').waitFor();
  assert.deepEqual(await faults(p), []);
  await tap(p, 'callBack');
  await action(p, 'claim').waitFor();
  assert.equal(await p.evaluate(() => window.watchBelt.ship!.claim), undefined);
  good('one tap sends the ship there, and it can be called off');
  await tap(p, 'claim');
  await flying(p);
  await picture(p, 'flight');
  await leave(p);
  await reopen(p);
  assert.notEqual(await p.evaluate(() => window.watchBelt.ship!.claim), undefined, 'it goes on after a break');
  await tapWreck(p);
  await p.getByText('Lantern is yours now').waitFor({ timeout: 60000 });
  assert.equal(await p.evaluate(() => window.watchBelt.ship!.name), 'Lantern', 'the ship is chosen');
  assert.equal(await lantern(p), 'foundation');
  assert.equal(await action(p, 'move').isEnabled(), false, 'it does not fly yet');
  await picture(p, 'claimed');
  good('closed and opened with the bot outside, it gets there, and the ship is ours but does not run');
  await tap(p, 'construction');
  await panel(p).getByText('Core', { exact: true }).waitFor();
  await picture(p, 'missing');
  assert.deepEqual(await faults(p), []);
  await tap(p, 'close');
  await p.waitForFunction(() => window.watchBelt.ship!.activity !== 'foundation', null, { timeout: 240000 });
  good('bots build the missing rooms from real materials, and it runs');
  await leave(p);
  await reopen(p);
  assert.notEqual(await lantern(p), 'foundation');
  assert.equal(await p.evaluate(() => Object.values(window.watchBelt.view.rocks).filter((r) => r.ship).length), 0, 'the wreck is gone');
  await picture(p, 'flies');
  good('and it is still ours after another break');
}
const close: (() => Promise<void>)[] = [() => server.close()];
try {
  if (flag('phones')) {
    const seats = await phones(2, errors, ['chromium', flag('webkit') ? 'webkit' : 'chromium'], { width, height });
    for (const s of seats) close.unshift(() => s.browser.close());
    const pages = seats.map((s) => s.page);
    const [host, guest] = pages;
    await Promise.all(seats.map((s) => home(s.page, url, s.name)));
    await joinLobby(host, [guest]);
    for (const [i, p] of pages.entries()) {
      await openBelt(p, i ? 'guest' : 'host');
      await observe(p);
      await action(p, 'ready').waitFor();
    }
    for (const p of pages) await tap(p, 'ready');
    await host.locator('[data-do=start]:enabled').waitFor();
    await tap(host, 'start');
    for (const p of pages) await running(p);
    await leave(host);
    assert((await save(host, true)).wreck);
    await tap(host, 'slots');
    await tap(host, 'slot:0');
    await Promise.all(pages.map((p) => tap(p, 'resume')));
    for (const p of pages) await p.waitForFunction(() => Object.values(window.watchBelt.view.rocks).some((r) => r.ship), null, { timeout: 30000 });
    for (const p of pages) await tapWreck(p);
    await Promise.all(pages.map((p) => tap(p, 'claim')));
    await Promise.all(pages.map((p) => p.getByText(/Lantern is yours now|Could not take the wreck over/).waitFor({ timeout: 60000 })));
    const got = await Promise.all(pages.map(lantern));
    await Promise.all(pages.map((p, i) => picture(p, i ? 'guest' : 'host')));
    assert.deepEqual(got.map((g) => g === 'foundation').sort(), [false, true], got.join());
    const loser = pages[got.indexOf('foundation') ? 0 : 1];
    assert.equal(await loser.evaluate(() => Object.values(window.watchBelt.view.ships).filter((s) => s.name === 'Lantern' && !s.own).length), 1, 'the other one sees whose it is now');
    console.log(`  ✓ both sent a bot, and ${got.indexOf('foundation') ? 'the guest' : 'the host'} got it`);
  } else {
    const browser = await engine.launch();
    close.unshift(() => browser.close());
    const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    await launch(p, url, errors);
    await observe(p);
    await solo(p, 7, 1);
    await running(p);
    await leave(p);
    const made = await save(p, false);
    assert(made.wreck, JSON.stringify(made));
    console.log(JSON.stringify(made));
    await reopen(p);
    await alone(p);
  }
  assert.deepEqual(errors, []);
  console.log(`PASS wreck ${engine.name()} ${width}${flag('phones') ? ', host and guest' : ''}`);
} finally {
  for (const end of close) await end();
}
