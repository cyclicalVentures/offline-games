import { expect, it } from 'vitest';
import { STARTER, type Stock } from '../../src/games/belt-foundry/shared';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { Scene, at } from './scene';

/** What each seat gets to know about a ship of seat 0 with this in its stores. */
function told(cargo: Stock, charge: number) {
  const scene = new Scene({ players: 3 });
  const others = [1, 2].map((seat) => scene.hull(seat));
  const ship = scene.ship([...STARTER.modules, at('batteryRoom', -4, 3), at('corridor', -5, 3)], { cargo });
  const battery = scene.part(ship, 'batteryRoom');
  scene.state.ledger.energyMade += charge - battery.energy;
  battery.energy = charge;
  for (const other of others) Object.assign(other, { x: ship.x + 20_000, y: ship.y });
  scene.run(5);
  return [1, 2].map((seat) => {
    const seen = viewFor(scene.state, seat).ships[ship.id];
    expect(seen.own).toBe(false);
    return JSON.stringify(seen);
  });
}

it('tells nobody what is in the stores of others, nor that they are empty', () => {
  const full = told({ steel: 60, nav: 5, iron: 100 }, 3000);
  expect(told({}, 0)).toEqual(full);
  for (const text of full) expect(text).not.toMatch(/stock|energy|cargo|contents|"n":/);
});
