/** Open a saved match through the library after two real bot jobs at the
 * Colony and a market fill. Supply goods and docking, never volume counts.
 * BELT_SHOTS=/tmp/belt-volume npx tsx scripts/e2e-belt-foundry-volume.ts [--webkit] [--late] */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import { bag, indexOf } from '../src/games/belt-foundry/core/bag';
import { quotesOf } from '../src/games/belt-foundry/core/colony/town';
import { perform } from '../src/games/belt-foundry/core/orders';
import { step } from '../src/games/belt-foundry/core/step';
import { put } from '../src/games/belt-foundry/core/store';
import { countGift } from '../src/games/belt-foundry/core/tally';
import { RULES } from '../src/games/belt-foundry/net/authority';
import { colonyMatch } from '../tests/belt-foundry/colony/fixture';
import { endow } from '../tests/belt-foundry/colony/economy-hands';
import { park } from '../tests/belt-foundry/colony/people-ships';
import { action, observe, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';

const late = process.argv.includes('--late');
// The settlement has stopped bidding for carbon by minute 15.
const supply = late ? 'wire' : 'carbon';
const sold = late ? 1 : 10;
const state = colonyMatch({ seats: 1 });
const colony = state.colony!;
const ship = state.hulls[0];
function until(test: () => boolean, n = 1600) {
  for (let i = 0; i < n && !test(); i++) step(state);
  assert(test());
}
until(() => state.tick >= (late ? 9300 : 620), 9350);
park(state, ship, colony.station);
endow(state, { cultures: 60 });
let left = 20;
for (const part of ship.parts) if (part.store) left -= put(part, indexOf[supply], left);
assert.equal(left, 0);
state.ledger.start[indexOf[supply]] += 20;
countGift(state.corps[0], bag({ [supply]: 20 }));
until(() => !!quotesOf(state, colony).asks.cultures && !!quotesOf(state, colony).bids[supply]);
for (const [side, good, qty] of [
  ['sell', supply, sold],
  ['buy', 'cultures', 1],
] as const) {
  assert(perform(state, 0, { type: 'deal', ship: ship.id, side, good, qty, limit: null }).ok);
  until(() => !state.corps[0].transfers.length);
}
const { totals } = state.volumes!;
assert.equal(totals.colonyBuys[supply], sold);
assert.equal(totals.colonySells.cultures, 1);
assert(
  perform(state, 0, {
    type: 'placeOrder',
    kind: 'market',
    good: 'iron',
    qty: 3,
    side: 'buy',
    station: 0,
    limit: null,
    stop: null,
    maxSpend: null,
  }).ok,
);
assert((totals.market.iron ?? 0) >= 3);
assert.deepEqual([...problems(state), ...tallyProblems(state)], []);
console.log('Saved at tick', state.tick, totals);

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const server = await site('dev');
const errors: string[] = [];
try {
  for (const [width, height] of [
    [956, 440],
    [568, 320],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    });
    await launch(p, server.resolvedUrls!.local[0], errors);
    await observe(p);
    await p.evaluate(
      async ([path, state, rules]) => {
        const { BrowserStore } = (await import(path)) as typeof import('../src/games/belt-foundry/net/store');
        const { match, tick } = JSON.parse(state);
        await new BrowserStore().commit(match, {
          slot: {
            match,
            title: 'Volume',
            mode: 'solo',
            names: ['Pilot'],
            updated: Date.now(),
            tick,
            phase: 'playing',
            devices: [null],
            rules,
          },
          checkpoint: { state, tick, after: 0, seats: [{ last: 0, receipts: [] }], rules },
          journal: [],
        });
      },
      ['/src/games/belt-foundry/net/store.ts', JSON.stringify(state), RULES],
    );
    const see = async (label: string) => {
      await p.waitForTimeout(180);
      await shot(p, `volume-${late ? 'late-' : ''}${engine.name()}-${width}-${label}`);
      const clipped = await p
        .locator('.trade-volume:visible, .last-trade:visible, .town-offer:visible, .stockhead:visible')
        .evaluateAll((all) =>
          all
            .filter(
              (e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1,
            )
            .map((e) => e.textContent),
        );
      assert.deepEqual(clipped, []);
      const detail = p.locator('.deal-volume');
      if (await detail.count())
        assert(
          await detail.evaluate((e) => {
            const scroll = e.closest('.scroll')!.getBoundingClientRect();
            return e.getBoundingClientRect().bottom <= scroll.bottom;
          }),
          'the selected resource volume fits without scrolling',
        );
    };
    await tap(p, 'slots');
    await tap(p, 'slot:0');
    await p.locator('canvas[data-surface=map]').waitFor();
    if (await action(p, 'resume').isVisible()) await tap(p, 'resume');
    await p.waitForFunction(() => !!window.watchBelt.ship);
    if (await action(p, 'close').isVisible()) await tap(p, 'close');
    await tap(p, 'resources');
    await tap(p, 'floor:market');
    const list = p.locator('.listing .instrument');
    const iron = await action(p, 'good:iron').locator('.trade-volume').innerText();
    assert(Number(iron.replaceAll(',', '')) >= 3);
    assert((await list.locator('.trade-volume').allTextContents()).some((text) => text === '0'));
    await see('market');
    await tap(p, 'good:iron');
    const period = late ? 'in 15 min' : 'since start';
    assert((await p.locator('.last-trade').innerText()).includes('units ' + period));
    await see('detail');
    await tap(p, 'floor:colony');
    const soldText = sold + (sold === 1 ? ' unit ' : ' units ') + period;
    const sell = action(p, 'offer:' + supply + ':bids'),
      buy = action(p, 'offer:cultures:asks');
    assert((await sell.innerText()).includes(soldText));
    assert((await buy.innerText()).includes('1 unit ' + period));
    await sell.scrollIntoViewIfNeeded();
    await see('buys');
    await buy.scrollIntoViewIfNeeded();
    await see('sells');
    await buy.tap();
    assert.equal(await p.locator('.deal-volume').innerText(), 'Colony sells · 1 unit ' + period);
    await see('buy');
    await tap(p, 'floor:colony');
    await sell.tap();
    assert.equal(await p.locator('.deal-volume').innerText(), 'Colony buys · ' + soldText);
    await see('sell');
    await p.close();
    console.log('PASS', engine.name(), width);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
