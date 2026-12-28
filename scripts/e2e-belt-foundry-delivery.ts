/** Touch only, from the game library, one device at a time. Use --before on the base revision for the same trips. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { action, choose, observe, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';
import { flaws, viewport } from './belt-foundry-viewport';

const before = process.argv.includes('--before');
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const server = await site();
const browser = await engine.launch();
const errors: string[] = [];
try {
  for (const game of ['warp', 'colony'] as const) {
    const colony = game === 'colony';
    const p = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
    const name = engine.name() + '-' + game;
    await launch(p, server.resolvedUrls!.local[0], errors, true);
    await observe(p);
    let taps = 0;
    const key = async (k: string) => { await tap(p, k); taps++; };
    const look = async (scene: string, primary: string, small = false) => {
      for (const [w, h, inset] of small ? [[568, 320, 0], [844, 390, 47]] : [[844, 390, 47]]) {
        const area = await viewport(p, cdp, w, h, inset);
        await shot(p, name + '-' + scene + '-' + w);
        for (const issue of await flaws(p, area, primary)) errors.push([name, scene, w, issue].join(' '));
      }
    };
    const ship = () => p.evaluate(() => window.watchBelt.ship!);
    const me = () => p.evaluate(() => window.watchBelt.view.me);
    const amount = p.locator(colony ? '[name=transferQty]' : '[name=amount]');
    try {
      for (const k of ['solo', 'mode:' + game, 'rivals:0']) await key(k);
      await p.locator('[name=seed]').fill('7');
      await key('start');
      await p.locator('canvas[data-surface=map]').waitFor();
      if (colony && await action(p, 'close').isVisible()) await key('close');
      await p.waitForFunction(() => window.watchBelt.ship);
      await viewport(p, cdp, 844, 390, 47);
      if (!before) {
        assert.equal((await me()).depot.capacity, 2000);
        assert.equal((await me()).depot.expansion, null);
        await p.waitForFunction(() => window.watchBelt.view.market.steel.bids.length > 0, undefined, { timeout: 30000 });
        taps = 0;
        await key('resources');
        assert.equal(taps, 1);
        const inventory = p.locator('.inventory .listing');
        assert.match(await inventory.innerText(), /Liquidation estimate/);
        assert.match(await inventory.innerText(), /Sell now at depots · 0 cr/);
        assert.match(await inventory.locator('.valuation strong').innerText(), /^[1-9]/);
        await look('value', 'resource:steel', true);
        await key('resourcesFilter:owned');
        assert.equal(await inventory.locator('[data-do="resource:iron"]').count(), 0);
        await key('resourcesFilter:needed');
        assert.match(await inventory.innerText(), /No building parts missing/);
        await key('resourcesFilter:all');
        assert.equal(await inventory.locator('[data-do="resource:iron"]').count(), 1);
        await key('leaveMarket');
        taps = 0;
        await key('resources');
        await key('resource:steel');
        assert.equal(taps, 2);
        assert.match(await p.locator('.value-detail').innerText(), /80 out of range/);
        await look('value-detail', 'exchange:steel', true);
        assert.deepEqual((await me()).orders, {});
        assert.deepEqual((await me()).transfers, {});
        assert.equal((await me()).cash, 100000);
        console.log(name, 'liquidation overview 1 tap, individual resource 2 taps, no command');
        await key('floor:market');
        const ask = p.locator('[data-do^="level:buy:"]').first();
        await ask.waitFor();
        const price = await ask.getAttribute('data-do');
        await key(price!);
        assert.equal(Number(await p.locator('[name=price]').inputValue()), +price!.split(':')[2] / 100);
        assert(await action(p, 'review').isVisible());
        assert.deepEqual((await me()).orders, {});
        for (const k of ['market:book', 'side:sell']) await key(k);
        assert(await action(p, 'sellCargo').isDisabled());
        assert.match(await p.locator('.ticket-body').innerText(), /80 out of range/);
        assert.match(await p.locator('.ticket-body').innerText(), /After delivery · ≈ 0\/1 for 0 cr · 1 unfilled/);
        assert.match(await p.locator('.sale-stock').innerText(), /2,000 \/ 2,000 free/);
        assert.deepEqual((await ship()).route, []);
        await look('far', 'sellCargo');
        await key('market:book');
        await key('leaveMarket');
      }
      await key('transfer');
      await key('approach');
      await p.waitForFunction(() => window.watchBelt.ship!.near.station !== null && window.watchBelt.ship!.still, undefined, { timeout: 165000 });
      const depot = (await ship()).near.station!;
      assert.equal(await p.evaluate(i => !!window.watchBelt.view.map.stations[i].colony, depot), false);
      taps = 0;
      if (before) {
        await key('transfer');
        await key(colony ? 'inc:transferQty' : 'inc:amount');
        await key('sendTransfer');
        await p.waitForFunction(i => window.watchBelt.view.me.depot.stations[i].stock.steel === 2, depot, { timeout: 45000 });
        if (!colony) { await key('close'); await key('resources'); }
        for (const k of ['floor:market', 'side:sell', 'inc:qty']) await key(k);
      } else {
        for (const k of ['resources', 'trade:sell:steel', 'inc:qty']) await key(k);
        assert(await action(p, 'quantity:68').isVisible());
        assert.match(await p.locator('.ticket-body').innerText(), /avg .* cr/);
      }
      await look('sell', before ? 'review' : 'sellCargo', true);
      if (before) { await key('review'); await key('submit'); }
      else {
        assert.match(await p.locator('.ticket-body').innerText(), /After delivery · ≈ 2\/2/);
        await key('sellCargo');
        await p.locator('.trade-result [role=status]').filter({ hasText: 'Sale after delivery' }).waitFor();
        assert.equal(taps, 4);
        await tap(p, 'showOrders'); // Optional inspection after the sale was accepted.
        await p.locator('.sale-progress').waitFor();
        assert.equal(Object.keys((await me()).orders).length, 0);
        await look('moving', 'market:orders');
      }
      await p.waitForFunction(() => !!window.watchBelt.view.me.orders[1], undefined, { timeout: 45000 });
      const sold = await me();
      assert.equal(sold.orders[1].filled, 2);
      assert.equal(sold.cash, (before ? 60000 : 100000) + sold.orders[1].cash);
      assert.equal((await ship()).cargo.stock.steel, before ? 78 : 66);
      console.log(name, 'sell', taps, 'taps, received', sold.orders[1].cash, 'cents');
      assert.equal(taps, before ? (colony ? 8 : 10) : 4);
      if (!before) await p.locator('.toast').filter({ hasText: 'Sold 2 Steel' }).waitFor();
      await key('leaveMarket');
      if (!before) {
        await key('alerts');
        assert.match(await p.locator('.sheet').innerText(), /Filled #1.*Sold 2 Steel.*Received/);
        await look('alerts', 'close', true);
        await key('close');
        assert.equal(await action(p, 'alerts').evaluate((el) => el.classList.contains('warn')), false);
      }
      taps = 0;
      await key('transfer');
      const goods = ['wire', 'wafer', 'polymer'];
      if (before) {
        for (const good of goods) {
          if (colony) { await choose(p, 'transferGood', good); taps += 2; await key('transferMax'); }
          else { await key('cargoItem:' + good); await key('maximum'); }
          await key('sendTransfer');
          await p.waitForTimeout(350);
        }
      } else {
        assert.equal(await amount.inputValue(), '66');
        await look('transfer', 'sendTransfer', true);
        await key('bulk:' + depot);
        assert(await action(p, 'sendLoads').isDisabled());
        assert.match(await p.locator('.unload-action').innerText(), /2,000 spaces left of 2,000/);
        const id = await p.evaluate(() => Object.entries(window.watchBelt.view.ships).find(([, s]) => s.own)![0]);
        for (const good of goods) await key('load:' + id + ':' + good);
        assert.deepEqual((await me()).transfers, {});
        await look('bulk', 'sendLoads', true);
        await key('sendLoads');
      }
      console.log(name, 'three goods', taps, 'taps');
      assert.equal(taps, before ? (colony ? 13 : 10) : 6);
      await p.waitForFunction(({ depot, legacy }) => {
        const stock = window.watchBelt.view.me.depot.stations[depot].stock;
        return stock.wire === (legacy ? 20 : 14) && stock.wafer === 8 && stock.polymer === 10;
      }, { depot, legacy: before }, { timeout: 75000 });
      if (before) continue;
      await key('leaveMarket');
      await key('direction:receive');
      assert.equal(await amount.inputValue(), '14');
      const select = async (g: string) => colony ? choose(p, 'transferGood', g) : key('cargoItem:' + g);
      await key(colony ? 'dec:transferQty' : 'dec:amount');
      await select('wafer');
      assert.equal(await amount.inputValue(), '8');
      await select('wire');
      assert.equal(await amount.inputValue(), '13');
      await look('receive', 'sendTransfer');
      await key(colony ? 'leaveMarket' : 'close');
      await key('resources');
      await key('floor:market');
      await key('portfolio');
      assert.match(await p.locator('.sheet').innerText(), /32\/2,000 stored across all depots/);
      assert.equal(await action(p, 'expandDepot').count(), 0);
      await key('close');
      await key('market:orders');
      await key('pickup:wire:' + depot);
      assert.equal(await amount.inputValue(), '14');
      await key('sendTransfer');
      await p.waitForFunction(() => window.watchBelt.ship!.cargo.stock.wire === 14, undefined, { timeout: 45000 });
      assert.equal((await me()).cash, sold.cash);
      await key(colony ? 'leaveMarket' : 'close');
      taps = 0;
      await key('resources');
      await key('trade:sell:wafer');
      await key('submit');
      assert.equal(taps, 3);
      console.log(name, 'one depot sale', taps, 'taps');
      await p.waitForFunction(() => !!window.watchBelt.view.me.orders[2]);
      assert.equal((await me()).orders[2].qty, 1);
      await key('showOrders');
      await key('good:steel');
      await key('side:sell');
      await choose(p, 'kind', 'limit');
      for (const k of ['digits:price', 'digit:9', 'digit:9', 'acceptDigits']) await key(k);
      await look('limit', 'sellCargo', true);
      await key('sellCargo');
      await key('showOrders');
      await p.locator('.sale-progress [data-do^="cancelTransfer:"]').tap();
      await p.waitForFunction(() => !Object.keys(window.watchBelt.view.me.transfers).length);
      assert.equal(Object.keys((await me()).orders).length, 2);
      console.log(name, 'manual pickup, depot order and cancellation passed');
      const previous = (await me()).cash;
      await key('leaveMarket');
      taps = 0;
      for (const k of ['resources', 'trade:buy:wire', 'inc:qty']) await key(k);
      await choose(p, 'buyTo', 'depot');
      taps += 2;
      await look('buy', 'submit', true);
      await key('submit');
      assert.equal(taps, 6);
      console.log(name, 'buy two wire to depot', taps, 'taps');
      await p.waitForFunction(i => window.watchBelt.view.me.depot.stations[i].stock.wire === 2, depot, { timeout: 90000 });
      const bought = await me();
      assert.equal(bought.orders[3].filled, 2);
      assert.equal(bought.cash, previous - bought.orders[3].cash);
      const paid = await p.evaluate(() => Object.values(window.watchBelt.view.feed).filter((n) => n.order?.id === 3));
      assert.equal(paid.length, 1);
      assert.equal(paid[0].order?.cash, bought.orders[3].cash);
      assert.equal(paid[0].order?.side, 'buy');
      assert.equal((await ship()).cargo.stock.wire, 14);
      await key('showOrders');
      await key('pickup:wire:' + depot);
      assert.equal(await amount.inputValue(), '2');
      await key('sendTransfer');
      // A delivered load can appear in the hold before finishTransfers retires the job.
      // Start testing the presets with no prior transfer, then require that it stays empty.
      await p.waitForFunction(() => window.watchBelt.ship!.cargo.stock.wire === 16 &&
        !Object.keys(window.watchBelt.view.me.transfers).length, undefined, { timeout: 45000 });
      assert.equal((await me()).cash, bought.cash);
      console.log(name, 'bought two wire, fetched both with one explicit transfer');
      await key(colony ? 'leaveMarket' : 'close');
      for (const k of ['resources', 'trade:sell:steel', 'digits:qty', 'digit:5', 'acceptDigits']) await key(k);
      assert.equal(await p.locator('[name=qty]').inputValue(), '5');
      await key('quantity:66');
      assert.equal(await p.locator('[name=qty]').inputValue(), '66');
      assert.deepEqual((await me()).transfers, {});
      assert.equal(Object.keys((await me()).orders).length, 3);
      await key('leaveMarket');
      taps = 0;
      for (const k of ['resources', 'trade:sell:steel', 'sellCargo']) await key(k);
      assert.equal(taps, 3);
      await p.waitForFunction(() => window.watchBelt.view.me.orders[4]?.qty === 1, undefined, { timeout: 45000 });
      assert.equal((await ship()).cargo.stock.steel, 65);
      console.log(name, 'quantity presets sent nothing, one ship sale', taps, 'taps');
    } catch (e) {
      errors.push(name + ' ' + String(e) + ' ' + (await p.locator('.bf').innerText()).slice(-700));
      console.error(errors.at(-1));
      await shot(p, name + '-failure');
    } finally { await p.context().close(); }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
