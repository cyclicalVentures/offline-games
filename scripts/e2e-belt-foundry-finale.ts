/**
 * The end of a match over the whole screen: it comes by itself when somebody wins, every page is readable on a small
 * phone, the map is one tap away, and a finished match that is opened again shows it again.
 *   npx tsx scripts/e2e-belt-foundry-finale.ts [--webkit] [--width=568] [--rivals=3] [--lost] [--old]
 *   ... --phones [--webkit] [--lost]   host and guest, the host wins, or with --lost the guest
 */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { launch, shot, site, solo } from './belt-foundry-play';
import { action, drag, middle, observe, pinch, tap } from './belt-foundry-input';
import { home, joinLobby, openBelt, phones } from './belt-foundry-party';

const flag = (name: string) => process.argv.includes('--' + name);
const value = (name: string, or: number) => Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? or);
const engine = flag('webkit') ? webkit : chromium;
const [width, rivals] = [value('width', 844), value('rivals', 1)];
const height = ({ 568: 320, 844: 390, 956: 440 } as Record<number, number>)[width];
const lost = flag('lost'),
  old = flag('old');
const server = await site('dev');
const url = server.resolvedUrls!.local[0];
const errors: string[] = [];
const picture = (p: Page, what: string) => shot(p, `finale-${width}-${rivals + 1}${lost ? '-lost' : ''}${old ? '-old' : ''}-${what}-${engine.name()}${flag('phones') ? '-phones' : ''}`);
/** Nothing sticks out sideways, except a table that can be pushed, and no text is cut off. */
const faults = (p: Page) =>
  p.evaluate(() => {
    const bad: string[] = [];
    const page = document.querySelector<HTMLElement>('.outcome')!;
    const { left, right } = page.getBoundingClientRect();
    if (page.scrollWidth > page.clientWidth + 1) bad.push('the page is too wide');
    for (const b of page.querySelectorAll<HTMLElement>('button')) {
      const r = b.getBoundingClientRect();
      if (r.width < 43.9 || r.height < 43.9) bad.push(b.innerText + ' is small');
      if (r.left < left || r.right > right + 1) bad.push(b.innerText + ' is off the screen');
      if (b.scrollWidth > b.clientWidth + 1) bad.push(b.innerText + ' is cut off');
    }
    for (const e of page.querySelectorAll<HTMLElement>('td, tbody th, .worth small, .warp li')) if (e.scrollWidth > e.clientWidth + 1) bad.push(`"${e.innerText}" is cut off`);
    if (page.querySelector('select, input, dialog')) bad.push('a control of the browser');
    return bad;
  });
/** The match goes back to its last seconds on this phone, with a deal and a lost ship of known numbers. */
async function finish(p: Page) {
  const made = await p.evaluate(async ([path, winner, counted]) => ((await import(path as string)) as typeof import('../tests/belt-foundry-ui-finale')).saveFinale({ winner: winner as number, counted: counted as boolean }), ['/tests/belt-foundry-ui-finale.ts', lost ? 1 : 0, !old] as const);
  assert.deepEqual(made.deal, [true, true, true, true]);
}
/** Everything one player sees and does at the end. Gives back what the overview says, to be seen again later. */
async function read(p: Page, who: string) {
  const good = (what: string) => console.log(`  ✓ ${who}: ${what}`);
  const page = p.locator('.outcome');
  await page.waitFor({ timeout: 60000 });
  const { winners, names, seat } = await p.evaluate(() => {
    const { view } = window.watchBelt;
    return { winners: view.result!.winners, names: Object.values(view.corps).map((c) => c.name), seat: view.seat };
  });
  assert.deepEqual(winners, [lost ? 1 : 0]);
  assert.equal(await page.locator('h2').innerText(), seat === winners[0] ? 'You won' : `${names[winners[0]]} won`);
  assert.match(await page.locator('header small').innerText(), /Warp drive running after \d+:\d\d/);
  const cover = await page.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return [r.left, r.top, r.width, r.height, document.elementFromPoint(innerWidth / 2, innerHeight - 8)?.closest('.outcome') === e];
  });
  assert.deepEqual(cover, [0, 0, width, height, true], 'the whole screen');
  assert.equal(await page.locator('.card').count(), names.length, 'every company');
  assert.match(await page.locator('.card').first().innerText(), new RegExp(names[winners[0]].slice(0, 5)), 'the winner first');
  assert.equal((await page.locator('.card').first().innerText()).match(/\bOn\b/g)?.length, 3);
  const overview = await page.locator('.scroll').innerText();
  await picture(p, who + '-overview');
  assert.deepEqual(await faults(p), []);
  good(`${names[winners[0]]} wins, and the end comes by itself over the whole screen with all ${names.length} companies`);
  const text = async (which: string) => {
    await tap(p, 'page:' + which);
    await page.locator(`[data-key=page-${which}]`).waitFor();
    await picture(p, `${who}-${which}`);
    assert.deepEqual(await faults(p), [], which);
    return page.locator('.scroll').innerText();
  };
  if (old) {
    for (const which of ['goods', 'trade', 'fights']) assert.match(await text(which), /Not recorded[^]*earlier version/, which);
    assert.match(await text('ships'), /Lost ships were not recorded/);
    good('a match from before says that it was not recorded, and shows no zeros');
  } else {
    assert.match(await text('goods'), /Ore brought in[^]*Iron[^]*Worth[^]*Made[^]*last price paid/);
    const trade = await text('trade');
    const all = await page.locator('thead th').evaluateAll((all) => all.map((th) => th.textContent!));
    // Everybody reads the numbers of everybody.
    const column = (label: string, seat: number) =>
      page.locator('tr', { has: p.locator('th', { hasText: label }) }).locator('td').nth(all.findIndex((t) => t.startsWith(names[seat]))).innerText();
    assert.match(trade, /With other companies[^]*Profit from selling them again[^]*bought and sold again/);
    // The deal with known numbers, and nothing else was traded by the first company.
    assert.match(await column('Bought', 0), /80 units\s*800 cr spent/);
    assert.match(await column('Sold', 0), /30 units\s*420 cr earned/);
    assert.match(await column('Earned minus spent', 0), /-380 cr/);
    assert.match(await column('Profit from selling', 0), /\+120 cr\s*30 units: paid 300 cr, sold for 420 cr/);
    good('trades: 80 bought for 800, 30 sold for 420, 120 profit, 380 less money');
    // Below that, what the factories and traders of nobody did, each with a name and a profit.
    const neutral = page.locator('table.neutral');
    await neutral.scrollIntoViewIfNeeded();
    const rows = await neutral.locator('tbody tr').evaluateAll((all) => all.map((tr) => (tr as HTMLElement).innerText.replace(/\s+/g, ' ')));
    assert(rows.length >= 6 && rows.some((r) => r.startsWith('Harrow Smelters')) && rows.some((r) => r.startsWith('Orrin Ore & Supply')), rows.join(' | '));
    for (const line of rows) assert.match(line, /[+-]?[\d,]+ cr [+-]?[\d,]+ cr in cash, [+-]?[\d,]+ cr in goods$/, line);
    await picture(p, `${who}-factories`);
    assert.deepEqual(await faults(p), [], 'factories');
    good(`${rows.length} factories and traders, each with what it earned`);
    assert.match(await text('fights'), /Damage to rivals[^]*Ships lost/);
    assert.match(await text('ships'), /Farsight[^]*3 of 3 warp rooms/);
    assert.match(await page.locator('.scroll').innerText(), /Lantern[^]*Lost at/);
    await page.locator('.gone button').filter({ hasText: 'Lantern' }).first().tap();
    assert.match(await p.locator('.final-ship').innerText(), /Lantern[^]*Lost at/);
    await tap(p, 'shipIn');
    await picture(p, who + '-lost-ship');
    await tap(p, 'shipBack');
    good('goods, trades, fights and ships are readable, with the ship that fell');
  }
  await tap(p, 'startingMap');
  const survey = p.locator('dialog.starting-map');
  await survey.waitFor();
  const map = await p.evaluate(() => window.watchBelt.view.report!.startingMap);
  await picture(p, who + '-start');
  if (!map) {
    assert(old);
    assert.match(await survey.innerText(), /Starting map unavailable/);
    assert.equal(await survey.locator('canvas').count(), 0);
  } else {
    assert(!old);
    assert.deepEqual(map.players.map(player => player.name), names);
    assert.deepEqual(await survey.locator('button').evaluateAll(all => all.filter(b => {
      const r = b.getBoundingClientRect();
      return r.width < 43.9 || r.height < 43.9 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || b.scrollWidth > b.clientWidth + 1;
    }).map(b => b.textContent)), []);
    assert(await survey.locator('aside').evaluate(e => e.scrollHeight <= e.clientHeight+1), 'legend fits vertically');
    const canvas = survey.locator('canvas');
    const total = map.sites.reduce((sum, s) => sum + (s.stock.iron ?? 0), 0);
    assert.equal(await action(p, 'filter:iron').locator('b').innerText(), total.toLocaleString('en-US'));
    await tap(p, 'filter:iron');
    await picture(p, who + '-iron');
    const first = map.sites.filter(s => s.stock.iron).sort((a,b) => b.stock.iron! - a.stock.iron!)[0];
    await tap(p, 'nextSite');
    assert.match(await survey.locator('.browse').innerText(), /Rock 1/);
    for (const [g,n] of Object.entries(first.stock))
      assert.equal(await survey.locator(`.contents .packet[aria-label^="${g}" i]`).locator('..').innerText(), String(n));
    await picture(p, who + '-deposit');
    await tap(p, 'filter:wreck');
    await tap(p, 'prevSite');
    assert.match(await survey.locator('.browse').innerText(), /Wreck 4/);
    await tap(p, 'filter:all');
    const rect = (await canvas.boundingBox())!;
    const center = await middle(canvas);
    if (p.context().browser()?.browserType().name() === 'chromium') {
      const session = await p.context().newCDPSession(p);
      const pixels = () => canvas.evaluate(c => (c as HTMLCanvasElement).toDataURL());
      const fit = await pixels();
      await pinch(session, center);
      const zoomed = await pixels();
      assert(fit !== zoomed, 'pinch zooms');
      await drag(session, center, { x: center.x + 50, y: center.y - 20 });
      assert(zoomed !== await pixels(), 'one finger pans');
      await session.detach();
      await tap(p, 'startMapFit');
    }
    const scale = Math.min(rect.width - 100,rect.height - 16)/(2*map.radius);
    await p.touchscreen.tap(center.x + first.x * scale, center.y + first.y * scale);
    await survey.locator('.contents .packet').first().waitFor();
    await tap(p, 'startMapIn');
    await tap(p, 'startMapOut');
    await tap(p, 'startMapFit');
    good('starting deposits, exact units, filters, tap, browse and zoom');
  }
  await tap(p, 'startMapBack');
  await survey.waitFor({ state: 'detached' });
  // Held upright there is the sign to turn it, and then it is where it was.
  await p.setViewportSize({ width: height, height: width });
  await p.getByText('Turn your phone sideways').waitFor();
  await p.setViewportSize({ width, height });
  await p.getByText('Turn your phone sideways').waitFor({ state: 'hidden' });
  await page.locator('[data-key=page-ships]').waitFor();
  assert.deepEqual(await faults(p), [], 'after turning');
  // To the map and back.
  await tap(p, 'seeMap');
  await page.waitFor({ state: 'hidden' });
  await tap(p, 'menu');
  await tap(p, 'result', '.sheet');
  await page.locator('[data-key=page-ships]').waitFor();
  good('turning the phone and returning from the final map keep the selected report');
  return { overview, map, title: await page.locator('h2').innerText() };
}
type Read = Awaited<ReturnType<typeof read>>;
/** A finished match that is opened again. It has nothing to go on with, so there is nobody to wait for. */
async function again(p: Page, who: string, before: Read) {
  await tap(p, 'slots');
  await tap(p, 'slot:0');
  const page = p.locator('.outcome');
  await page.waitFor({ timeout: 20000 });
  assert.equal(await page.locator('h2').innerText(), before.title);
  await page.locator('[data-key=page-ships]').waitFor();
  await tap(p, 'page:overall');
  assert.equal(await page.locator('.scroll').innerText(), before.overview);
  await tap(p, 'startingMap');
  assert.deepEqual(await p.evaluate(() => window.watchBelt.view.report!.startingMap), before.map);
  await p.keyboard.press('Escape');
  await p.locator('.starting-map').waitFor({state: 'detached'});
  await page.locator('button.hull').first().tap();
  await tap(p, 'shipIn');
  await picture(p, who + '-reopened');
  await tap(p, 'shipBack');
  console.log(`  ✓ ${who}: opened again from the saved matches it shows the same`);
  await leave(p);
}
async function leave(p: Page) {
  await tap(p, 'exit');
  await action(p, 'slots').waitFor();
}
const close: (() => Promise<void>)[] = [() => server.close()];
try {
  if (flag('phones')) {
    const seats = await phones(2, errors, ['chromium', flag('webkit') ? 'webkit' : 'chromium'], { width, height });
    for (const s of seats) close.unshift(() => s.browser.close());
    const [host, guest] = seats.map((s) => s.page);
    await Promise.all(seats.map((s) => home(s.page, url, s.name)));
    await joinLobby(host, [guest]);
    for (const [i, p] of [host, guest].entries()) {
      await openBelt(p, i ? 'guest' : 'host');
      await observe(p);
      await action(p, 'ready').waitFor();
    }
    for (const p of [host, guest]) await tap(p, 'ready');
    await host.locator('[data-do=start]:enabled').waitFor();
    await tap(host, 'start');
    const running = (p: Page) =>
      p.waitForFunction(() => {
        try {
          return !!window.watchBelt.ship;
        } catch {
          return false;
        }
      });
    for (const p of [host, guest]) await running(p);
    assert.equal(await guest.evaluate(() => 'report' in window.watchBelt.view), false);
    // The host leaves to its title, its save goes on to the last seconds, and both come back.
    await tap(host, 'menu');
    await leave(host);
    await finish(host);
    await tap(host, 'slots');
    await tap(host, 'slot:0');
    await Promise.all([host, guest].map((p) => tap(p, 'resume')));
    const [a, b] = await Promise.all([read(host, 'host'), read(guest, 'guest')]);
    assert.notEqual(a.title, b.title);
    assert.deepEqual(a.map, b.map);
    // The guest first, while the host is still there, then each one without the other.
    for (const p of [guest, host]) await leave(p);
    await again(guest, 'guest', b);
    await again(host, 'host', a);
  } else {
    const browser = await engine.launch();
    close.unshift(() => browser.close());
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const fresh = async () => {
      const p = await context.newPage();
      await launch(p, url, errors);
      await observe(p);
      return p;
    };
    let p = await fresh();
    await solo(p, 7, rivals);
    await p.waitForFunction(() => !!window.watchBelt.ship);
    // Nobody sees the numbers of others before the end.
    assert.equal(await p.evaluate(() => 'report' in window.watchBelt.view), false);
    await tap(p, 'menu');
    assert.equal(await action(p, 'result').count(), 0);
    await leave(p);
    await finish(p);
    await p.close();
    p = await fresh();
    await tap(p, 'slots');
    await tap(p, 'slot:0');
    await tap(p, 'resume');
    const seen = await read(p, 'player');
    await p.close();
    await again(await fresh(), 'player', seen);
  }
  assert.deepEqual(errors, []);
  console.log(`PASS finale ${engine.name()} ${width}${flag('phones') ? ', host and guest' : ` with ${rivals + 1} companies`}${lost ? ', lost' : ''}${old ? ', older match' : ''}`);
} finally {
  for (const end of close) await end();
}
