/** Two independently piloted ships in a fresh Wi-Fi match. The port is
 * protected. For a real staffed post the players need an actual encounter. */
import { strict as assert } from 'node:assert';
import type { Page } from 'playwright-core';
import { CELL, MODULES } from '../src/games/belt-foundry/shared';
import { film } from './belt-foundry-film';
import { enterAmount, action, choose, drag, reveal, tap } from './belt-foundry-input';

async function move(p: Page, x: number) {
  const goal = { x: x * CELL, y: 0 };
  await tap(p, 'fit');
  await tap(p, 'move');
  const where = await p.evaluate((q) => window.watchBelt.world(q), goal);
  const session = await p.context().newCDPSession(p);
  await drag(session, where, { x: where.x + 62, y: where.y });
  await session.detach();
  await p.waitForFunction(
    ({ x, cell }) => {
      const s = window.watchBelt.ship!;
      return Math.hypot(s.x - x, s.y) < 8 * cell && s.still;
    },
    { x: goal.x, cell: CELL },
    { timeout: 155000 },
  );
  await tap(p, 'center');
}
async function release(p: Page, count: number) {
  await tap(p, 'cargo');
  await tap(p, 'jettison');
  await choose(p, 'discardKind', 'steel');
  await enterAmount(p, 'discard', String(count));
  await tap(p, 'releaseCargo');
  await tap(p, 'yes');
  await p.waitForFunction(() => !window.watchBelt.ship!.collect);
}
export async function encounter(
  host: Page,
  guest: Page,
  ticket: (qty: number, good: string, budget: number) => Promise<void>,
  capture: (p: Page, name: string) => Promise<void>,
) {
  const key = (k: string) => tap(guest, k);
  const inspect = async () => {
    await key('systems');
    await guest
      .getByRole('button', { name: /Light cannon/ })
      .first()
      .tap();
  };
  async function prepare() {
    const cost = MODULES.cannon.bom;
    await key('transfer');
    await key('approach');
    await guest.waitForFunction((n) => window.watchBelt.view.market.motor.depth.asks[0] >= n, cost.motor!);
    await ticket(cost.motor!, 'motor', 250);
    await key('submit');
    // A freighter brings those from the other depot.
    await guest.waitForFunction((n) => window.watchBelt.view.me.depot.stations.some(({ stock }) => (stock.motor ?? 0) >= n), cost.motor!, { timeout: 90000 });
    // One button for each station that has some.
    await guest.locator('[data-do^="pickup:motor:"]').first().tap();
    await action(guest, 'sendTransfer').and(guest.locator(':enabled')).waitFor({ timeout: 145000 });
    await key('sendTransfer');
    await key('close');
    if (await action(guest, 'stop').count()) await key('stop');
    await guest.waitForFunction(
      (n) => window.watchBelt.ship?.still && window.watchBelt.ship.cargo.stock.motor === n,
      cost.motor!,
      { timeout: 60000 },
    );
    const steel = await guest.evaluate(() => window.watchBelt.ship!.cargo.stock.steel!);
    await release(guest, steel - cost.steel!);
    await key('build');
    await reveal(guest, 'category:Combat', 'family:Cannons');
    for (const k of ['part:cannon', 'place', 'apply']) await key(k);
    await guest.locator('.workshop').waitFor({ state: 'hidden' });
    console.log('Guest fitted a cannon using the motors brought from the depot.');
    await move(guest, 132);
  }
  await Promise.all([move(host, 165), prepare()]);
  await tap(host, 'route');
  await tap(host, 'stance:hold');
  await tap(host, 'close');
  // The light beam that every ship starts with would hit long before the cannon has steel.
  await key('systems');
  await guest.getByRole('button', { name: /Light beam/ }).first().tap();
  await guest.locator('.sheet .advanced summary').tap();
  await key('power');
  await guest.waitForFunction(() => Object.values(window.watchBelt.ship!.modules).some((m) => m.type === 'beam' && !m.on));
  await key('close');
  await key('route');
  await key('stance:attack');
  await key('close');
  await inspect();
  await guest.waitForFunction(
    () => {
      const m = Object.values(window.watchBelt.ship!.modules).find((m) => m.type === 'cannon')!;
      return (
        m.staff?.have === 1 &&
        m.energy?.stored &&
        m.status.blockers.some((b) => b.code === 'noMaterial' && !b.have && b.supply === 'none')
      );
    },
    undefined,
    { timeout: 40000 },
  );
  const panel = guest.locator('.sheet');
  assert.match(await panel.innerText(), /0 steel loaded/);
  assert.match(await panel.innerText(), /1\/1 staffed/);
  await capture(guest, 'encounter-empty');
  await key('close');
  await key('collect');
  await inspect();
  await release(host, 12);
  await guest.waitForFunction(
    () =>
      Object.values(window.watchBelt.ship!.modules).some(
        (m) =>
          m.type === 'cannon' &&
          m.status.blockers.some((b) => b.code === 'noMaterial' && b.supply === 'coming'),
      ),
    undefined,
    { timeout: 55000 },
  );
  await capture(guest, 'encounter-inbound');
  const footage = film(host, 'impact', 7, 110);
  await guest.waitForFunction(
    () => Object.values(window.watchBelt.view.shots).some((s) => s.weapon === 'cannon'),
    undefined,
    { timeout: 20000 },
  );
  await capture(guest, 'encounter-loaded');
  await host.waitForFunction(
    () => Object.values(window.watchBelt.ship!.modules).some((m) => m.health < 100),
    undefined,
    { timeout: 18000 },
  );
  const alert = await host.evaluate(() => {
    const { view, ship } = window.watchBelt;
    const attack = Object.values(view.feed).find((n) => n.code === 'attacked');
    if (!ship || attack?.seat === undefined) throw Error('No attacking seat');
    return ship.name + ' attacked by ' + view.corps[attack.seat].name;
  });
  assert.equal(await host.locator('.toast').innerText(), alert);
  await capture(host, 'encounter-impact');
  await key('close');
  await key('route');
  await key('stance:hold');
  await guest.waitForFunction(() => window.watchBelt.ship!.target === null);
  if (process.env.BELT_FILM) {
    await footage;
    await tap(host, 'center');
    await tap(host, 'in');
    const where = await host.evaluate(() => {
      const broken = Object.values(window.watchBelt.ship!.modules).find((m) => m.health < 100);
      return broken ? window.watchBelt.room(broken.type, true) : null;
    });
    if (where) {
      const shift = {
        x: Math.max(-300, Math.min(300, 430 - where.x)),
        y: Math.max(-135, Math.min(135, 210 - where.y)),
      };
      const cdp = await host.context().newCDPSession(host);
      await drag(cdp, { x: 445, y: 210 }, { x: 445 + shift.x, y: 210 + shift.y });
      await cdp.detach();
    }
    await film(host, 'repair', 13, 140);
  }
  await tap(host, 'menu');
  await host.locator('.sheet [data-do="alerts"]').tap();
  const notice = host.getByRole('button', { name: /attacked by/ }).first();
  assert((await notice.innerText()).includes(alert));
  await notice.tap();
  await host.locator('.sheet h2').filter({ hasText: 'Systems' }).waitFor();
  console.log(
    'PASS staffed powered empty cannon, inbound steel, fired shot, visible damage on other seat, Hold cleared target',
  );
}
