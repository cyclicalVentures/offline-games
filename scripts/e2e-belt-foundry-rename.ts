/** Two owners, two ships each. Use the launcher, fleet selector, durable saves and real peer reconnect. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { selection, action, tap } from './belt-foundry-input';
import { comeBack, home, joinLobby, NAMES, openBelt, phones, watch } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { flaws, viewport } from './belt-foundry-viewport';

const server = await site('dev');
const origin = server.resolvedUrls!.local[0];
const errors: string[] = [];
const seats = await phones(2, errors, ['chromium', 'webkit']);
const [host, guest] = seats.map(s => s.page);
const each = <T>(run: (p: Page, i: number) => Promise<T>) => Promise.all([host, guest].map(run));
const fleet = (p: Page) => p.evaluate(() => Object.entries(window.beltTable.view.ships)
  .flatMap(([id, s]) => s.own ? [{ id, name: s.name }] : []));
const press = async (p: Page, ...keys: string[]) => {
  for (const key of keys) await tap(p, key);
};
const names = [['Starlight', 'Blue Horizon Freight One'], ['Peregrine', 'Evening Post']];
const ready = (p: Page) => p.waitForFunction(() => !!window.beltTable.state && !window.beltTable.state.pause);
try {
  await each((p, i) => home(p, origin, NAMES[i]));
  await joinLobby(host, [guest]);
  await openBelt(host, 'host');
  await openBelt(guest, 'guest');
  await each(async p => {
    await watch(p);
    p.on('dialog', d => { errors.push('Native dialog ' + d.type()); void d.dismiss(); });
  });
  await press(host, 'mode:colony', 'minutes:30', 'rivals:0');
  await each(p => tap(p, 'ready'));
  await tap(host, 'start');
  await each(ready);
  const expected = await each(async (p, seat) => {
    const area = await viewport(p, seat ? undefined : await p.context().newCDPSession(p), 568, 320, 0);
    const ships = await fleet(p);
    assert.deepEqual(ships.map(s => s.name), ['Prospector', 'Courier']);
    if (await action(p, 'close').isVisible()) await tap(p, 'close');
    const prefix = 'rename-' + (seat ? 'webkit-' : 'chromium-');
    // Observe the label actually drawn on the game canvas.
    await p.evaluate(() => {
      const draw = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(text, x, y, width) {
        if (text.startsWith('You · ')) this.canvas.setAttribute('data-printed-' + text.length, text);
        if (width === undefined) draw.call(this, text, x, y);
        else draw.call(this, text, x, y, width);
      };
    });
    for (const [slot, ship] of ships.entries()) {
      if (slot) await tap(p, 'switchShip:' + ship.id);
      await tap(p, 'ships');
      const row = p.locator('.ship-choice');
      assert.equal(await row.locator('[data-do^="choose:"]').getAttribute('data-do'), 'choose:' + ship.id);
      assert.equal(await p.locator('.sheet [data-do=rename]').count(), 1);
      await shot(p, prefix + slot + '-selector');
      assert.deepEqual(await flaws(p, area, 'rename'), []);
      await tap(p, 'rename');
      const field = p.locator('.sheet input[name=name]');
      assert.equal(await field.inputValue(), ship.name);
      assert.equal(await field.getAttribute('maxlength'), '24');
      for (const bad of ['', '   ', 'Bad <name>']) {
        await field.fill(bad);
        assert(await action(p, 'nameShip').isDisabled());
        assert(await p.locator('.sheet [role=alert]').isVisible());
      }
      const name = names[seat][slot];
      await field.fill(name);
      assert(await action(p, 'nameShip').isEnabled());
      await shot(p, prefix + slot + '-dialog');
      await tap(p, 'nameShip');
      await p.waitForFunction(({ id, name }) => window.beltTable.view.ships[+id].name === name, { id: ship.id, name });
      await field.waitFor({ state: 'hidden' });
      ship.name = name;
      assert.deepEqual(await fleet(p), ships);
      assert.equal(await action(p, 'ships').locator('span').textContent(), name);
      await p.locator('canvas[data-surface=map]').dispatchEvent('wheel', { clientX: 284, clientY: 160, deltaY: 360 });
      await p.locator(`canvas[data-printed-${name.length + 6}="You · ${name}"]`).first().waitFor({ state: 'attached', timeout: 4000 });
      await shot(p, prefix + slot + '-map');
      await press(p, 'resources', 'resource:steel');
      assert.equal(await selection(p, 'rateShip', '.ship-work').innerText(), name);
      await shot(p, prefix + slot + '-production');
      await tap(p, 'floor:transfer');
      assert.equal(await selection(p, 'transferShip').innerText(), name);
      await shot(p, prefix + slot + '-transfer');
      await tap(p, 'leaveMarket');
      console.log(prefix, ship.id, name, name.length);
    }
    await press(p, 'ships', 'rename');
    assert.equal(await p.locator('.sheet input[name=name]').inputValue(), ships[1].name);
    await tap(p, 'close');
    return ships;
  });
  assert.equal(names[0][1].length, 24);
  assert.equal(await host.evaluate(() => window.beltTable.applied.filter(a => a.type === 'rename' && a.ok).length), 4);
  const other = Number(expected[0][0].id);
  const denied = await guest.evaluate(ship => window.beltTable.order({ type: 'rename', ship, name: 'Forged' }), other);
  assert.equal(denied.ok, false);
  assert.deepEqual(await fleet(host), expected[0]);
  const match = await host.evaluate(() => window.beltTable.state!.match);
  await tap(host, 'pause');
  await each(p => p.waitForFunction(() => !!window.beltTable.state?.pause && !window.beltTable.state.pending));
  await each(p => p.goto('about:blank'));
  await host.goto(origin);
  await host.locator('.lib-lobby').waitFor();
  await openBelt(host);
  await watch(host);
  await tap(host, 'slots');
  await host.locator('.save .row').first().tap();
  await host.waitForFunction(m => window.beltTable.state?.match === m, match);
  await comeBack(host, guest, origin);
  await each(async (p, seat) => {
    await ready(p);
    assert.equal(await p.evaluate(() => window.beltTable.state!.match), match);
    assert.deepEqual(await fleet(p), expected[seat]);
    await tap(p, 'ships');
    await shot(p, 'rename-restored-' + seat);
  });
  assert.deepEqual(errors, []);
  console.log('PASS two seats, four unique ship updates, rejected cross-owner, reloaded host and reconnected guest');
} catch (e) {
  await each(async (p, i) => {
    await shot(p, 'rename-failure-' + i);
    console.log(i, (await p.locator('body').innerText()).slice(-460));
  });
  console.log(errors);
  throw e;
} finally {
  await Promise.all(seats.map(s => s.browser.close()));
  await server.close();
}
