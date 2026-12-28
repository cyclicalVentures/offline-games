import { describe, expect, it } from 'vitest';
import { MODULES, PACKET, RATE_TICKS, RECIPES, TICK_RATE, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { draw, energyRoom } from '../../src/games/belt-foundry/core/hull';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { advanceMeter, readMeter, recordGoods, recordPower } from '../../src/games/belt-foundry/core/throughput';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { colonyMatch, reopened } from './colony/fixture';
import { along, serve, shipAt } from './colony/people-ships';
import { Scene, UNARMED, at, g } from './scene';

describe('actual ship rates', () => {
  it('expires both sides of a completion on the exact tick, keeps a later tick and caps power history', () => {
    const scene = new Scene();
    const s = scene.state, h = scene.hull();
    expect(readMeter(h, 0)).toMatchObject({ generated: 0, consumed: 0, flow: { ticks: 0 } });
    s.tick = 9;
    recordPower(s, h, 'made', 18);
    recordPower(s, h, 'used', 3);
    recordPower(s, h, 'used', 6);
    recordGoods(s, h, 'made', g('steel'), 6);
    recordGoods(s, h, 'used', g('iron'), 6);
    expect(readMeter(h, 9)).toMatchObject({ generated: 20, consumed: 10, flow: { ticks: 9 } });
    s.tick++;
    recordPower(s, h, 'made', 60);
    recordGoods(s, h, 'mined', g('iron'), 5);
    const tick = 9 + RATE_TICKS;
    advanceMeter(h, tick - 1);
    const saved = JSON.stringify(h);
    expect(readMeter(h, tick - 1)).toMatchObject({ generated: 1.3, consumed: 0.15,
      flow: { ticks: RATE_TICKS, made: { steel: 6 }, used: { iron: 6 }, mined: { iron: 5 } } });
    expect(JSON.stringify(h)).toEqual(saved);
    const restored = JSON.parse(saved) as typeof h;
    advanceMeter(restored, tick);
    expect(readMeter(restored, tick)).toEqual({ generated: 1, consumed: 0, machines: new Map(),
      flow: { ticks: RATE_TICKS, made: {}, used: {}, mined: { iron: 5 } } });
    advanceMeter(restored, tick + 8 * RATE_TICKS);
    expect(restored.meter!.goods).toHaveLength(0);
    expect(restored.meter!.power).toHaveLength(2 * RATE_TICKS);
    expect(restored.meter!.power.every((n) => n === 0)).toBe(true);
  });

  it('uses only completed batches, keeps earlier products separate on recipe changes, and retains historical work', () => {
    const scene = new Scene(), h = scene.hull();
    scene.strip(h);
    scene.give(h, { steel: 60 });
    expect(scene.add(h, ...Array.from({ length: 9 }, (_, i) => at('corridor', -5 + i, -3))).ok).toBe(true);
    scene.give(h, MODULES.fab1.bom);
    expect(scene.add(h, at('fab1', -5, -3 - MODULES.fab1.h)).ok).toBe(true);
    scene.strip(h);
    const p = scene.part(h, 'fab1');
    const recipe = (good: 'steel' | 'wire' | null) => scene.ok({ type: 'setRecipe', ship: h.id, module: p.id, good, limit: null });
    const fab = () => scene.module(h, p).fab!;
    scene.give(h, { iron: 6, carbon: 2, copper: 4 });
    recipe('steel');
    scene.until(() => p.fab!.left > 0);
    expect(fab().flow!.used).toEqual({});
    recipe(null);
    expect(scene.own(h).flow).toMatchObject({ made: {}, used: {} });
    recipe('steel');
    scene.until(() => !!p.output![g('steel')]);
    const done = scene.state.tick;
    expect(fab().flow).toMatchObject({ made: { steel: 6 }, used: RECIPES.steel.inputs });
    expect(fab().rate).toBeCloseTo(6 * RATE_TICKS / done);
    recipe('wire');
    expect(fab().rate).toBe(0);
    expect(fab().bestRate).toBe(80);
    scene.until(() => scene.stock(h, 'wire') === 8);
    const ship = scene.own(h);
    expect(ship.flow).toEqual({ ticks: scene.state.tick, made: { steel: 6, wire: 8 }, used: { iron: 6, carbon: 2, copper: 4 }, mined: {} });
    expect(fab().flow!.made).toEqual(ship.flow!.made);
    expect(fab().rate).toBeCloseTo(8 * RATE_TICKS / scene.state.tick);
    const copy = reopened(scene.state);
    expect((viewFor(copy, 0).ships[h.id] as OwnShipView).flow).toEqual(ship.flow);
    scene.run(done + RATE_TICKS - scene.state.tick);
    expect(scene.own(h).flow).toEqual({ ticks: RATE_TICKS, made: { wire: 8 }, used: { copper: 4 }, mined: {} });
    expect(fab().rate).toBe(8);
  });

  it('counts real reactor output and energy draws, excluding start charge, losses, failed draws and packet hauling', () => {
    const scene = new Scene(), h = scene.hull(), s = scene.state;
    const thruster = scene.part(h, 'thruster');
    const before = s.ledger.energyMade;
    scene.drain(thruster);
    expect(draw(s, h, thruster, 50)).toBe(false);
    const power = () => scene.own(h).energy;
    expect(power()).toMatchObject({ output: 0, used: 0, rated: 90, delivery: { rooms: 1, needed: PACKET, assigned: 0 } });
    const reconcile = () => {
      const { buffer, output, used } = power();
      expect(buffer!.capacity).toBe(h.parts.reduce((n, p) => n + energyRoom(p), 0));
      expect(buffer!.stored + buffer!.carried).toBe(s.ledger.energyMade - s.ledger.energyUsed - s.ledger.energyLost);
      expect(output).toBeCloseTo((s.ledger.energyMade - before) * TICK_RATE / s.tick, 2);
      expect(used).toBeCloseTo(s.ledger.energyUsed * TICK_RATE / s.tick, 2);
    };
    scene.until(() => s.corps[0].bots.some((b) => b.packet > 0));
    expect(power().buffer!.carried).toBeGreaterThanOrEqual(PACKET);
    expect(power().delivery!.assigned).toBe(PACKET);
    reconcile();
    scene.until(() => thruster.energy > 0);
    expect(power().delivery!.rooms).toBe(0);
    reconcile();
    scene.run(260);
    reconcile();
    expect(power().output).toBeLessThan(power().rated!);
    expect(power().used).toBeGreaterThan(0);
  });

  it('treats a ship-to-ship shipment as neither manufacturing, use nor mining', () => {
    const scene = new Scene(), h = scene.hull();
    scene.strip(h);
    scene.give(h, { wire: 12 });
    const other = scene.ship(UNARMED.modules, { dy: 14 });
    scene.run(5);
    scene.ok({ type: 'transfer', from: h.id, to: other.id, goods: { wire: 12 } });
    scene.until(() => scene.stock(other, 'wire') === 12);
    for (const ship of [h, other]) expect(scene.own(ship).flow).toMatchObject({ made: {}, used: {}, mined: {} });
  });

  it('meters greenhouse harvests and opened water once on their own hull', () => {
    const state = colonyMatch(), first = state.hulls[0];
    for (let i = 0; i < 120; i++) step(state);
    const h = shipAt(state, 0, along(['command', 'greenhouse', 'smallStorage']));
    serve(state, h);
    const farm = h.parts.find((p) => p.type === 'greenhouse')!;
    for (let i = 0; i < 300; i++) {
      state.ledger.energyMade += MODULES.greenhouse.energy!.store - farm.energy;
      farm.energy = MODULES.greenhouse.energy!.store;
      step(state);
    }
    const view = viewFor(state, 0);
    expect((view.ships[h.id] as OwnShipView).flow).toEqual({ ticks: 300, made: { food: 2 }, used: { water: 1 }, mined: {} });
    expect((view.ships[first.id] as OwnShipView).flow!.made).toEqual({});
  });

  it.each(['warp', 'colony'] as const)('keeps %s guest totals private, paused and identical after checkpoint and reopen', async (mode) => {
    const table = openTable();
    let id = 0, module = 0;
    await table.start({ mode, rivals: 0 }, (s) => {
      const h = shipAt(s, 0, along(['command', 'reactor', 'quarters', 'fab1', 'smallStorage']), { iron: 12, carbon: 4 }, 1);
      id = h.id;
      module = h.parts.find((p) => p.fab)!.id;
      expect(perform(s, 1, { type: 'setRecipe', ship: id, module, good: 'steel', limit: null }).ok).toBe(true);
    });
    await table.advance(350);
    table.host.askPause();
    await table.advance(6);
    const view = () => table.guest.view!.ships[id] as OwnShipView;
    const before = structuredClone(view());
    expect(before.flow!.made.steel).toBeGreaterThan(0);
    expect(before.modules[module].fab!.flow!.made).toEqual(before.flow!.made);
    expect(table.host.view!.ships[id]?.own).not.toBe(true);
    expect(table.host.view!.ships[id] ?? {}).not.toHaveProperty('flow');
    expect(JSON.stringify(table.guest.view)).not.toContain('"meter"');
    await table.advance(750);
    expect(view().flow).toEqual(before.flow);
    expect(view().energy).toEqual(before.energy);
    await table.host.save();
    const restored = await Authority.restore(table.phones.host.store, 'table');
    const after = viewFor(restored.state, 1).ships[id] as OwnShipView;
    expect(after.flow).toEqual(before.flow);
    expect(after.energy).toEqual(before.energy);
    expect(after.modules[module].fab).toEqual(before.modules[module].fab);
    await table.guest.close();
    await table.host.close();
  }, 30000);
});
