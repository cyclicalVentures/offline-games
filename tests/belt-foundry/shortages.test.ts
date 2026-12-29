import { expect, it } from 'vitest';
import { CELL, COURIER, PROSPECTOR } from '../../src/games/belt-foundry/shared';
import { shortageActions, shortageBill, supplyOptions } from '../../src/games/belt-foundry/ui/shortages';
import { Scene, at } from './scene';
import { along } from './colony/people-ships';

for (const mode of ['warp', 'colony'] as const) {
  it.each(['make', 'maintain'] as const)(mode + ' %s separates the first batch and the whole order from bot claims', kind => {
    const scene = new Scene({ mode });
    scene.strip(scene.hull());
    const works = scene.ship(along(['command', 'quarters', 'reactor', 'largeStorage', 'fab1']), { dy: 80, cargo: { copper: 4 } });
    const donor = scene.ship(PROSPECTOR.modules, { dy: 100, cargo: { copper: 12 } });
    scene.ok({ type: 'setSharing', ship: donor.id, on: false });
    scene.ok({ type: 'produce', good: 'wire', kind, qty: 24, ship: works.id });
    const before = () => shortageBill(scene.own(works), 'p1');
    expect(before()).toMatchObject({ next: {}, missing: { copper: 8 } });
    const draft = supplyOptions(scene.view(), works.id, 'p1', 'copper')?.stock?.draft;
    expect(draft?.n).toBe(8);
    expect(scene.state.corps[0].transfers).toEqual([]);
    scene.ok({ type: 'transfer', from: donor.id, to: works.id, goods: { copper: 4 } });
    // An accepted ordinary transfer gets a storage claim when a bot takes the job.
    expect(supplyOptions(scene.view(), works.id, 'p1', 'copper')?.stock).toBeUndefined();
    scene.until(() => scene.own(works).cargo.incoming.copper === 4, 100);
    expect(before()?.missing.copper).toBe(4);
    expect(shortageActions(scene.view(), works.id, 'p1')).toContain('4 to hold');
    expect(supplyOptions(scene.view(), works.id, 'p1', 'copper')?.stock).toBeUndefined();
    expect(scene.own(works).production?.[0]).toMatchObject({ kind, id: 1, qty: 24 });
    scene.ok({ type: 'productionOrder', action: 'cancel', ship: works.id, order: 1 });
    expect(supplyOptions(scene.view(), works.id, 'p1', 'copper')).toBeUndefined();
    scene.check();
  });

  it(mode + ' prices a Core job against the entire unfunded target, without opening an order', () => {
    const scene = new Scene({ mode });
    const works = scene.ship(along(['command', 'quarters', 'automationCore', 'reactor', 'largeStorage', 'fab1']),
      { dy: 80, cargo: { copper: 2 } });
    scene.ok({ type: 'automate', ship: works.id,
      plan: { kind: 'industry', target: 'make', good: 'wire', qty: 20 } });
    const old = JSON.stringify(scene.state);
    const s = scene.own(works);
    expect(shortageBill(s, 'p1')).toMatchObject({ next: { copper: 2 }, missing: { copper: 10 } });
    expect(supplyOptions(scene.view(), works.id, 'p1', 'copper')?.n).toBe(10);
    expect(shortageActions(scene.view(), works.id, 'p1')).toContain('Next batch short 2');
    expect(JSON.stringify(scene.state)).toBe(old);
  });

  it(mode + ' prefers actionable nearby stock over a distant starter and respects full holds and claims', () => {
    const scene = new Scene({ mode });
    const ship = scene.ship(COURIER.modules, { dy: 80, cargo: { iron: 320 } });
    const donor = scene.ship(PROSPECTOR.modules, { dy: 100, cargo: { steel: 16 } });
    scene.ok({ type: 'setSharing', ship: donor.id, on: false });
    expect(scene.add(ship, at('largeStorage', -2, 3))).toMatchObject({ ok: true });
    const id = ship.ghosts[0].id, ref = 'g' + id;
    expect(scene.own(ship).ghosts[id].blocker).toMatchObject({ ship: donor.id, reason: 'sharing' });
    expect(supplyOptions(scene.view(), ship.id, ref, 'steel')?.stock).toBeUndefined();
    scene.strip(ship);
    expect(supplyOptions(scene.view(), ship.id, ref, 'steel')?.stock?.draft.n).toBe(16);
    donor.x += 100 * CELL;
    expect(supplyOptions(scene.view(), ship.id, ref, 'steel')?.stock).toBeUndefined();
    donor.x -= 100 * CELL;
    scene.ok({ type: 'setSharing', ship: donor.id, on: true });
    expect(supplyOptions(scene.view(), ship.id, ref, 'steel')).toBeUndefined();
    scene.check();
  });
}

