/** Two mobile browser sessions from the picker. Only the initial hull and match progress
 * are supplied. --match=... caches the same two-seat start as the guest trip.
 * Run with --engines=chromium,webkit and BELT_SHOTS set to a directory. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import type { State } from '../src/games/belt-foundry/core/state';
import { clock } from '../src/games/belt-foundry/ui/icons';
import { timeLeft } from '../src/games/belt-foundry/ui/expedition/guide';
import { action, choose, tap } from './belt-foundry-input';
import { comeBack, home, joinLobby, key, openBelt, phones, seen, watch } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { PEOPLE, beginWith, checkPayment, engines, openTransfer, tripMatch } from './belt-foundry-trip';
import { flaws, viewport } from './belt-foundry-viewport';

const pair = engines();
const file = process.argv.find((a) => a.startsWith('--match='))?.slice(8);
const start = tripMatch({ file, seats: 2, seat: 1 });
const ship = start.hulls.find((h) => h.name === 'Express')!.id;
const { station } = start.colony!;
const errors: string[] = [];
const server = await site('dev');
const origin = server.resolvedUrls!.local[0];
const seats = await phones(2, errors, pair);
const [host, guest] = seats.map((s) => s.page);
const both = <T>(work: (p: Page, i: number) => Promise<T>) => Promise.all([host, guest].map(work));
const prefix = (i: number) => pair[i] + (i ? '-guest-' : '-host-');
const count = async () => {
  const state = JSON.parse((await host.evaluate(() => window.beltTable.real())).state) as State;
  assert.deepEqual(problems(state), []);
  assert.deepEqual(tallyProblems(state), []);
  return state;
};
const playing = (after: number) => both((p) => p.waitForFunction((tick) => {
  const s = window.beltTable.state;
  return s && !s.pause && s.link === 'connected' && s.tick > tick;
}, after, { timeout: 35_000 }));
const delivered = (p: Page) => p.evaluate(() => {
  const v = window.beltTable.view;
  return {
    lines: Object.entries(v.feed).filter(([, n]) => n.code === 'delivered'),
    total: v.colony!.town.brought[1], cash: v.me.cash, match: v.match, seat: v.seat, leaks: window.beltTable.leaks,
  };
});
const banner = 'Ben delivered 4 settlers';
const shown: string[][] = [[], []];
async function openAlerts(p: Page) {
  // The small landscape HUD makes room for passenger needs by moving Alerts into Menu.
  if (!await action(p, 'alerts').isVisible()) await tap(p, 'menu');
  await tap(p, 'alerts');
}

async function advance(to: number) {
  for (;;) {
    const left = await host.evaluate(() => {
      const v = window.beltTable.view;
      return v.colony!.clock.ends - v.tick;
    });
    if (left <= to * 10) return;
    await host.evaluate((n) => window.beltTable.skip(n), Math.min(200, left - to * 10));
    await host.waitForTimeout(350);
  }
}

async function checkClock(label: string, tone: string, background: string) {
  await both(async (p, i) => {
    const btn = action(p, 'race');
    // Buttons animate between fills for 140 ms. Require the final color during the exact second.
    await p.waitForFunction(([label, background]) => {
      const clock = document.querySelector('.hud .deadline');
      return clock?.textContent === label && getComputedStyle(clock).backgroundColor === background;
    }, [label, background], { timeout: 10_000 });
    const actual = await btn.evaluate((b) => [b.className, getComputedStyle(b).backgroundColor, b.getAttribute('aria-label')]);
    assert.deepEqual(actual, [tone + ' deadline', background, label]);
    await shot(p, prefix(i) + 'deadline-' + label.replace(':', '-'));
  });
  console.log('Both clocks', label, tone, background);
}
try {
  await both(async (p, i) => {
    // Observe visible messages, including any transient ones during reload.
    await p.exposeFunction('recordBatch', (s: string) => shown[i].push(s));
    await p.addInitScript(() => {
      new MutationObserver((records) => {
        for (const r of records) if (r.target instanceof Element && r.target.matches('.bf .toast'))
          for (const n of r.addedNodes) if (n.textContent?.includes('delivered'))
            (window as unknown as { recordBatch(s: string): void }).recordBatch(n.textContent);
      }).observe(document, { subtree: true, childList: true });
    });
  });
  await beginWith(host, guest, origin, start);
  await playing(start.tick + 10);
  const match = (await delivered(host)).match;
  const areas = await both(async (p, i) => {
    const [w, h, safe] = pair[i] === 'chromium' ? [568, 320, 0] : [844, 390, 47];
    const cdp = pair[i] === 'chromium' ? await p.context().newCDPSession(p) : undefined;
    const area = await viewport(p, cdp, w, h, safe);
    const capture = async (name: string) => {
      await p.waitForTimeout(220);
      await shot(p, prefix(i) + name);
      assert.deepEqual(await flaws(p, area), [], prefix(i) + name);
    };
    const deadline = action(p, 'race');
    const current = await deadline.innerText();
    assert.match(current, /^\d+:\d\d$/);
    await capture('clock');
    await p.waitForFunction((t) => document.querySelector('.hud .deadline')?.textContent !== t, current);
    assert.notEqual(await deadline.innerText(), current);
    const v = await p.evaluate(() => window.beltTable.view);
    assert([clock(timeLeft(v)), clock(timeLeft(v) + 1), clock(timeLeft(v) - 1)].includes(await deadline.innerText()));
    const id = i ? ship : await p.evaluate(() => window.beltTable.ship);
    const s = v.ships[id];
    assert(s.own && s.near.station !== station);
    await tap(p, 'resources');
    await tap(p, 'floor:colony');
    const panel = p.locator('.manifest-pane');
    assert.match(await panel.innerText(), /1 settler\b/);
    assert.match(await panel.innerText(), /Base fares/);
    assert.match(await panel.innerText(), /waiting/);
    assert.match(await panel.innerText(), /short/);
    assert.match(await p.locator('.journey').innerText(), /Direct flight ≈/);
    assert.equal(await p.locator('.bf select').count(), 0);
    await capture('remote');
    await viewport(p, cdp, h, w, safe);
    await p.locator('.bf .turn').waitFor();
    assert.match(await p.locator('.bf .turn').innerText(), /Turn your phone sideways/);
    await shot(p, prefix(i) + 'upright');
    await viewport(p, cdp, w, h, safe);
    await p.locator('.bf .turn').waitFor({ state: 'hidden' });
    await panel.locator('summary').filter({ hasText: 'Base fares' }).tap();
    assert.match(await panel.locator('details[open]').innerText(), /cr/);
    await capture('fares');
    await tap(p, 'leaveMarket');
    return capture;
  });
  console.log('Both clocks, remote overview, fares, portrait and return passed');
  await openTransfer(guest, ship, 'station:0');
  for (const k of ['manifest:passengers', 'transferMax', 'sendTransfer']) await tap(guest, k);
  await guest.waitForFunction(() => Object.values(window.beltTable.view.colony!.people).filter((p) => p.state === 'aboard').length === 4);
  await choose(guest, 'transferWith', 'station:' + station);
  await tap(guest, 'approach');
  await guest.waitForFunction((id) => {
    const s = window.beltTable.view.ships[id];
    return s.own && s.route.length && s.near.station === null;
  }, ship);
  for (let k = 0; k < 30; k++) {
    const there = await guest.evaluate(([id, station]) => {
      const s = window.beltTable.view.ships[id];
      return s.own && s.near.station === station && !s.route.length;
    }, [ship, station]);
    if (there) break;
    await host.evaluate(() => window.beltTable.skip(100));
  }
  console.log('Guest flew to the colony with four passengers');
  await openTransfer(guest, ship, 'station:' + station);
  await tap(guest, 'manifest:passengers');
  await tap(guest, 'selectAboard');
  await action(guest, 'sendTransfer').and(guest.locator(':enabled')).waitFor();
  const before = await count();
  const [observer, owner] = await both(delivered);
  assert.equal(owner.total, 0);
  await tap(guest, 'sendTransfer');
  await both(async (p, i) => {
    const toast = p.locator('.bf .toast').filter({ hasText: banner });
    await toast.waitFor({ timeout: 40_000 });
    if (i) assert.match(await toast.innerText(), / cr$/);
    else assert.equal(await toast.innerText(), banner);
    await areas[i]('arrival');
  });
  assert(await guest.evaluate(() => window.beltTable.repeat(3)) >= 3);
  await host.waitForTimeout(1100);
  const after = await count();
  const [publicLine, privateLine] = await both(delivered);
  assert.equal(observer.cash, publicLine.cash);
  assert.equal(privateLine.total, PEOPLE);
  assert.equal(publicLine.total, PEOPLE);
  assert.equal(publicLine.lines.length, 1);
  assert.equal(privateLine.lines.length, 1);
  const receipt = privateLine.lines[0][1];
  assert.equal(receipt.price, privateLine.cash - owner.cash);
  assert.equal(receipt.ship, ship);
  assert.deepEqual(publicLine.lines[0][1], { code: 'delivered', seat: 1, tick: receipt.tick, n: PEOPLE, urgent: true });
  await checkPayment(host, before, after, 1, privateLine.cash - owner.cash);
  console.log('Single public alert, private owner receipt, 3 replays and exact payment passed');
  await both(async (p, i) => {
    if (await action(p, 'leaveMarket').isVisible()) await tap(p, 'leaveMarket');
    await p.locator('.bf .toast').waitFor({ state: 'hidden' });
    await openAlerts(p);
    const [id] = (i ? privateLine : publicLine).lines[0];
    const row = action(p, 'notice:' + id);
    assert((await row.innerText()).includes(banner));
    await areas[i]('history');
    await tap(p, 'notice:' + id);
    const summary = p.locator('.deliveries summary');
    await summary.tap();
    assert.match(await p.locator('.deliveries').innerText(), /Ben\s+4/);
    await areas[i]('companies');
    await p.locator('.town-stock').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    assert.equal(await p.evaluate(() => window.beltTable.view.colony!.town.population), 5);
    assert.match(await p.locator('.town-stock').innerText(), /5\/min/);
    await areas[i]('supplies');
    await tap(p, 'leaveMarket');
  });
  await comeBack(host, guest, origin);
  await playing(after.tick);
  console.log('Guest rejoined');
  await tap(guest, 'pause');
  await both((p) => key(p, 'resume').waitFor());
  const paused = await count();
  for (const p of [guest, host]) {
    await tap(p, 'menu');
    await tap(p, 'exit');
    await key(p, 'slots').waitFor();
  }
  await both((p, i) => home(p, origin, seats[i].name));
  await joinLobby(host, [guest]);
  for (const p of [host, guest]) {
    await openBelt(p);
    await watch(p);
    await tap(p, 'slots');
    await tap(p, 'slot:0');
  }
  await both((p) => key(p, 'resume').waitFor());
  await tap(guest, 'resume');
  await tap(host, 'resume');
  await playing(paused.tick + 50);
  await both(async (p, i) => {
    const cdp = pair[i] === 'chromium' ? await p.context().newCDPSession(p) : undefined;
    if (cdp) await viewport(p, cdp, 568, 320, 0);
    else await viewport(p, undefined, 844, 390, 47);
    const result = await delivered(p);
    assert.equal(result.match, match);
    assert.equal(result.seat, i);
    assert.equal(result.total, PEOPLE);
    assert.deepEqual(result.lines, (i ? privateLine : publicLine).lines);
    assert.deepEqual(result.leaks, []);
    assert.equal(shown[i].length, 1);
    assert(shown[i][0].startsWith(banner));
    await shot(p, prefix(i) + 'resumed');
  });
  await count();
  console.log('Saved and reopened, no historical toast or duplicate delivery', shown);
  // Enter each transition at normal speed after running full simulation ticks between them.
  await advance(606);
  await checkClock('10:01', 'plain', 'rgba(0, 0, 0, 0)');
  await checkClock('10:00', 'warn', 'rgb(99, 59, 32)');
  await advance(420);
  await both(async (p, i) => {
    const news = await p.evaluate(() => {
      const v = window.beltTable.view;
      const c = Object.values(v.news).find((c) => c.state === 'announced')!;
      const [notice] = Object.entries(v.feed).find(([, n]) => n.code === 'contractPosted' && n.good === c.good)!;
      return { notice, c };
    });
    await openAlerts(p);
    await tap(p, 'notice:' + news.notice);
    const bid = p.locator('.outside-bid').filter({ hasText: 'Planned' });
    const text = await bid.innerText();
    assert(text.includes(news.c.qty + ' × ' + news.c.price / 100 + ' cr'));
    assert.match(text, /Opens in .*Closes in/);
    await areas[i]('buyer');
    await tap(p, 'leaveMarket');
    await tap(p, 'close');
  });
  console.log('Both outside-buyer notices opened the announced item in Market depth');
  await advance(66);
  await checkClock('1:01', 'warn', 'rgb(99, 59, 32)');
  await checkClock('1:00', 'danger', 'rgb(123, 46, 52)');
  await advance(0);
  await key(host, 'extend').waitFor();
  assert.equal(await key(guest, 'extend').count(), 0);
  await tap(host, 'extend');
  await both(async (p, i) => {
    await p.waitForFunction(() => window.beltTable.view.colony!.clock.extended === 1);
    await action(p, 'race').waitFor();
    assert.equal(await action(p, 'race').getAttribute('class'), 'plain deadline');
    assert.match(await action(p, 'race').innerText(), /^(20:00|19:5\d)$/);
    await shot(p, prefix(i) + 'extended');
    assert.equal(shown[i].length, 1);
  });
  await count();
  assert.deepEqual(errors, []);
  console.log('PASS', pair, 'clock reset on host extension, no errors');
} catch (err) {
  await both(async (p, i) => {
    console.log(prefix(i), await seen(p));
    await shot(p, prefix(i) + 'failed');
  }).catch(() => {});
  console.log({ errors, shown });
  throw err;
} finally {
  await Promise.all(seats.map((s) => s.browser.close()));
  await server.close();
}
process.exit(0);
