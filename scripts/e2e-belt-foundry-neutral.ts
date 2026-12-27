/**
 * What belongs to nobody, by real touch in a real match: goods bought at one depot and fetched at the other fly there in a
 * freighter, and the factory ships beside the depots. A tap says what each is, and none can be attacked.
 *   npx tsx scripts/e2e-belt-foundry-neutral.ts [--webkit] [--only=freight|factories]     WIDTH=568 or 844 for one phone
 */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { action, observe, tap } from './belt-foundry-input';
import { quote } from '../src/games/belt-foundry/shared';
import { launch, shot, site, solo } from './belt-foundry-play';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const server = await site('dev');
const browser = await engine.launch();
const errors: string[] = [];

for (const [width, height] of [[844, 390], [568, 320]]) {
  if (process.env.WIDTH && +process.env.WIDTH !== width) continue;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const p = await context.newPage();
  const key = (k: string) => tap(p, k);
  const text = (q: string) => p.locator(q).evaluateAll((all) => all.map((e) => (e as HTMLElement).innerText).join(' ').replace(/\s+/g, ' '));
  let n = 0;
  const look = (name: string) => shot(p, `neutral-${engine.name()}-${width}-${String(++n).padStart(2, '0')}-${name}`);
  const good = (what: string) => console.log(`  ✓ ${width}: ${what}`);
  const shut = async () => {
    if (await action(p, 'close').count()) await key('close');
  };
  /** Nothing in the open panel gives an order against it. */
  const peaceful = async () => {
    assert.match(await text('.sheet'), /It belongs to no company\. Nobody can attack it\./);
    assert.equal(await p.locator('.sheet [data-do^="attack"]:visible').count(), 0);
  };
  try {
    await launch(p, server.resolvedUrls!.local[0], errors);
    p.setDefaultTimeout(40000);
    await observe(p);
    await solo(p, 7, 1);
    await p.waitForFunction(() => new Set(window.watchBelt.view.market.iron.asks.map(([, , at]) => at)).size === 2);
    if (only !== 'factories') await freight(p);
    if (only !== 'freight') await factories(p);
    assert.deepEqual(errors, []);
  } catch (e) {
    await shot(p, `neutral-${engine.name()}-${width}-failed`);
    console.log(await text('.sheet').catch(() => ''), await text('.detail').catch(() => ''));
    throw e;
  }
  await context.close();

  async function freight(p: Page) {
    // More iron than lies at one depot for the best price. Two of them come from the other.
    const [to, from] = [0, 1];
    const { iron } = await p.evaluate(() => window.watchBelt.view.market);
    let n = 1;
    while (quote(iron, 'buy', to, n).apart < 2) n++;
    await key('resources');
    await key('floor:market');
    if (width <= 765 && (await action(p, 'list').count())) await key('list');
    await key('good:iron');
    await key('side:buy');
    await p.locator('[name=qty]').fill(String(n));
    await action(p, 'fetch:' + to).scrollIntoViewIfNeeded();
    await key('fetch:' + to);
    const said = await text('.delivery');
    assert.match(said, new RegExp(n === 2 ? `^A freighter brings all 2 to Depot ${to + 1} in about 0:\\d\\d\\.$` : `^${n - 2} (is|are) there\\. A freighter brings the other 2 to Depot ${to + 1} in about 0:\\d\\d\\.$`), said);
    await look('ticket');
    good(`the ticket says it before: ${said}`);
    await key('review');
    await look('review');
    await key('submit');
    await p.locator('.load').first().waitFor();
    const line = await text('.load');
    assert.match(line, new RegExp(`^2 iron ore to Depot ${to + 1} \\d:\\d\\d$`), line);
    await look('on-the-way');
    const seconds = (s: string) => s.match(/(\d+):(\d\d)$/)!.slice(1).reduce((all, part) => all * 60 + +part, 0);
    await p.waitForFunction((was) => document.querySelector('.load')?.textContent !== was, await p.locator('.load').first().textContent());
    assert(seconds(await text('.load')) < seconds(line), 'it counts down');
    good(`goods on the way: ${line}`);
    await key('leaveMarket');
    // The freighter is on the map, and a tap says what it is.
    const id = await p.evaluate(() => window.watchBelt.lookAtFreighter(12));
    assert(id !== undefined, 'a freighter flies');
    await look('freighter');
    const at = await p.evaluate(() => window.watchBelt.freighter());
    await p.touchscreen.tap(at!.x, at!.y);
    await p.locator('.sheet', { hasText: 'Freighter' }).waitFor();
    assert.match(await text('.sheet'), new RegExp(`Depot ${from + 1} to Depot ${to + 1} \\d:\\d\\d`));
    assert.match(await text('.sheet'), /Yours on board 2 iron ore/);
    await peaceful();
    await look('freighter-panel');
    await shut();
    good('a tap on the freighter says where it flies and what of it is mine');
    // Then the goods are there.
    await p.waitForFunction(([to, n]) => (window.watchBelt.view.me.depot.stations[to].stock.iron ?? 0) >= n, [to, n] as const, { timeout: 240000 });
    await key('resources');
    await key('floor:market');
    if (width <= 765 && (await action(p, 'list').count())) await key('list');
    await key('portfolio');
    assert.match(await text('.sheet'), new RegExp(`Depot ${to + 1} Iron ore ${n}`));
    await look('arrived');
    await shut();
    await key('leaveMarket');
    good('they arrive at the depot that was chosen');
  }

  async function factories(p: Page) {
    const all = await p.evaluate(() => window.watchBelt.factories);
    assert(all.length, 'there are factory ships');
    for (const [i, works] of all.entries()) {
      await p.evaluate(([x, y]) => window.watchBelt.lookAtPlace({ x, y }, 6), [works.x, works.y] as const);
      if (!i) await look('factory');
      const at = await p.evaluate(([x, y]) => window.watchBelt.place({ x, y }), [works.x, works.y] as const);
      await p.touchscreen.tap(at.x, at.y);
      await p.locator('.sheet h2', { hasText: works.name }).waitFor();
      for (const g of works.makes) assert(await action(p, 'resource:' + g, '.sheet').count(), g);
      await peaceful();
      if (!i) await look('factory-panel');
      await shut();
    }
    good(`a tap on each of ${all.length} factory ships says who it is and what it makes`);
    // While choosing what to attack, it is no target either.
    const [works] = all;
    await key('takeAim');
    await p.evaluate(([x, y]) => window.watchBelt.lookAtPlace({ x, y }, 6), [works.x, works.y] as const);
    const at = await p.evaluate(([x, y]) => window.watchBelt.place({ x, y }), [works.x, works.y] as const);
    await p.touchscreen.tap(at.x, at.y);
    await p.locator('.toast', { hasText: 'Nobody can attack it' }).waitFor();
    await look('no-target');
    good('it cannot be chosen as a target');
  }
}
await browser.close();
await server.close();
console.log(`PASS neutral ${engine.name()}`);
