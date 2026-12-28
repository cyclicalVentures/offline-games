import { describe, expect, it, vi } from 'vitest';
import { CARRY, CELL, PRICES, addStock, bomOf, isProject, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { pour } from '../../src/games/belt-foundry/core/bag';
import { newMind, type Mind } from '../../src/games/belt-foundry/core/rivals';
import { FRONTS, shipWith } from '../../src/games/belt-foundry/core/rivals/design';
import { GROWTH, shipAfter } from '../../src/games/belt-foundry/core/rivals/growth';
import { GUARD } from '../../src/games/belt-foundry/core/rivals/guard';
import { makeAsteroid, oreIn } from '../../src/games/belt-foundry/core/rocks';
import { streamSeed } from '../../src/games/belt-foundry/core/random';
import { hullsOf } from '../../src/games/belt-foundry/core/hull';
import type { Hull } from '../../src/games/belt-foundry/core/state';
import { g, Scene } from './scene';

vi.setConfig({ testTimeout: 30_000 });
/** The ship a rival has after so many steps of its plan. The first ship is not one of them. */
const grown = (steps: number): Placed[] => shipAfter(GROWTH.slice(0, steps + 1));

/** A rival alone in the open with one ship of this design, and the rocks it is given. */
function alone(modules: Placed[], cargo: Stock, rocks: { x: number; y: number; ore: Stock; radius?: number }[] = [], y = 330) {
  const scene = new Scene({ players: 1 });
  const { state } = scene;
  const [first] = state.hulls;
  const ship = scene.ship(modules, { cargo });
  Object.assign(ship, { x: 0, y: y * CELL, heading: 0 });
  scene.strip(first);
  for (const part of first.parts) {
    pour(state.ledger.start, part.made, -1);
    scene.drain(part);
  }
  state.hulls = [ship];
  state.corps[0].bots = state.corps[0].bots.filter((b) => b.home === ship.id);
  const streams = { rock: streamSeed(9, 'rock') };
  for (const { x, y: down, ore, radius = 9 } of rocks) {
    const rock = makeAsteroid(streams, 'rock', state.nextBody++, x * CELL, down * CELL, radius, 0.55, ore);
    state.rocks.push(rock);
    pour(state.ledger.start, oreIn(rock));
  }
  state.corps[0].human = false;
  state.corps[0].mind = newMind();
  return { scene, state, ship, mind: () => state.corps[0].mind as Mind };
}
const others = (scene: Scene, ship: Hull) => hullsOf(scene.state, 0).filter((h) => h !== ship);

describe('selling what is left over', () => {
  /** Everything but the last project module stands, so most ore is of no use any more. */
  const late = grown(GROWTH.length - 2);
  it('takes a visit to the depot to sell what it will never need, and gets the price in the book', () => {
    const { scene, state, ship } = alone(late, { ice: 100, copper: 60, steel: 60 }, [], 130);
    let bids: number[] = [];
    const account = state.accounts[0];
    const sold = () => account.fills.filter((f) => f.side === 'sell');
    scene.until(() => {
      if (sold().length) return true;
      bids = state.books.flatMap((b) => b.bids.map((o) => o.limit!));
      return false;
    }, 3000);
    // At a price that somebody offered, for goods its bots carried over.
    for (const f of sold()) expect(bids).toContain(f.price);
    const sum = scene.stock(ship, 'ice') + scene.stock(ship, 'copper');
    expect(sum).toBeLessThan(160);
  });

  it('keeps everything when it has no use for the depot', () => {
    const { scene, state, mind } = alone(late, { ice: 100, copper: 60, steel: 60 }, [], 330);
    mind().shut = 1e9;
    scene.run(1500);
    expect(state.accounts[0].fills).toEqual([]);
  });
});

describe('a second ship', () => {
  /** Only a ship that has every gun and all the armor it can have gets company. */
  const full = shipWith(FRONTS.length - 1);
  const bill = GUARD.modules.reduce((sum, m) => addStock(sum, bomOf(m.type, { bom: {} as never, prices: PRICES })), {} as Stock);
  // Allow the running fabricators to load their bins as the guard is laid out.
  const plenty: Stock = { ...addStock({ ...bill }, bill), steel: 260, wafer: 24, polymer: 24 };
  const rocks = [
    { x: 34, y: 330, ore: { iron: 5, carbon: 2 }, radius: 13 },
    { x: 34, y: 380, ore: { copper: 3, silica: 3 }, radius: 13 },
    { x: 34, y: 280, ore: { iron: 3, ice: 2 }, radius: 13 },
    { x: -60, y: 330, ore: { iron: 3, stellium: 1 }, radius: 13 },
    { x: -60, y: 390, ore: { iron: 5, carbon: 3 }, radius: 13 },
    { x: -60, y: 270, ore: { copper: 5, silica: 3 }, radius: 13 },
  ];
  it('is laid out beside the first after somebody shot at it, built by bots, and stays near', () => {
    const { scene, state, ship, mind } = alone(full, plenty, rocks);
    scene.run(40);
    expect(others(scene, ship)).toEqual([]);
    mind().feuds = { 0: state.tick };
    scene.until(() => others(scene, ship).length, 2400);
    const [guard] = others(scene, ship);
    // It begins as a plan, and every piece of it comes out of the first ship.
    expect(guard.foundation || guard.parts.length < GUARD.modules.length).toBe(true);
    scene.until(() => !guard.foundation && !guard.ghosts.length, 2400);
    expect(guard.parts.length).toBe(GUARD.modules.length);
    expect(mind().guards).toBe(1);
    // Bots load the cannon from the hold, and leave out what is less than one of them carries. There has to be spare steel aboard too.
    const gun = scene.part(guard, 'cannon');
    scene.until(() => 20 - gun.input![g('steel')] < CARRY && scene.stock(guard, 'steel') > 0, 1800);
    scene.run(1200);
    // On a long flight they come apart for a while, since the second ship is quicker. Here the first one is at rest, digging.
    scene.until(() => Math.hypot(ship.vx, ship.vy) < 200 && !guard.route.length, 1500);
    expect(Math.hypot(guard.x - ship.x, guard.y - ship.y)).toBeLessThan(130 * CELL);
    expect(others(scene, ship)).toEqual([guard]);
  });

  it('gets finished wherever it is laid out', () => {
    // Its bots have to find the way out as soon as they live there, whatever was brought first.
    for (const far of [34, 37, 40, 43]) {
      const scene = new Scene({ players: 1 });
      const yard = scene.ship(grown(13), { cargo: addStock({ ...bill }, { steel: 60 }) });
      Object.assign(yard, { x: 0, y: 330 * CELL, heading: 0, collect: false });
      scene.ok({ type: 'buildShip', near: yard.id, x: far * CELL, y: 330 * CELL, heading: 0, blueprint: GUARD });
      const fresh = hullsOf(scene.state, 0).at(-1)!;
      scene.until(() => !fresh.ghosts.length, 1800);
    }
  });

  it('is not built as long as more guns or armor on the first one do more for less', () => {
    const { scene, state, ship, mind } = alone(grown(13), plenty, rocks);
    mind().feuds = { 0: state.tick };
    scene.run(1200);
    expect(others(scene, ship)).toEqual([]);
    expect(ship.parts.length + ship.ghosts.length).toBeGreaterThan(grown(13).length);
  });

  it('is not built without a reason, nor when the ore for it would be missing for the project', () => {
    const calm = alone(full, plenty, [...rocks, { x: 0, y: 420, ore: { ice: 5, carbon: 1 }, radius: 12 }]);
    calm.scene.run(1500);
    expect(others(calm.scene, calm.ship)).toEqual([]);
    const poor = alone(full, { steel: 40 }, rocks.slice(1, 2));
    poor.scene.run(40);
    poor.mind().feuds = { 0: poor.state.tick };
    poor.scene.run(1500);
    expect(others(poor.scene, poor.ship)).toEqual([]);
  });
});

describe('the last few units', () => {
  it('come off the ship itself when no rock has them, and the project gets done', () => {
    const { scene, state, ship, mind } = alone(grown(GROWTH.length - 2), {}, []);
    const last = GROWTH.at(-1)!.modules.find((m) => isProject(m.type))!;
    const need = addStock({}, bomOf(last.type, state.project));
    // All of it is aboard but for two units.
    addStock(need, { control: -2 });
    scene.give(ship, need);
    mind().shut = 1e9;
    const before = ship.parts.length;
    scene.until(() => mind().scrapped.length, 1200);
    scene.until(() => ship.parts.some((p) => p.type === last.type), 3000);
    expect(ship.parts.length).toBeLessThanOrEqual(before);
    scene.until(() => state.result, 1200);
    expect(state.result!.winners).toEqual([0]);
  });
});
