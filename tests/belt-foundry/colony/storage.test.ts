import { describe, expect, it } from 'vitest';
import { problems } from '../../../src/games/belt-foundry/core/audit';
import { slotSpot } from '../../../src/games/belt-foundry/core/floor';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { step } from '../../../src/games/belt-foundry/core/step';
import { stored } from '../../../src/games/belt-foundry/core/store';
import { GOODS, MODULES, boxOf, levelOf, slotSpots, type ModuleDef, type ModuleType } from '../../../src/games/belt-foundry/shared';
import { colonyMatch } from './fixture';

const STORES = (Object.keys(MODULES) as ModuleType[]).filter((t) => (MODULES[t] as ModuleDef).storage);

describe('storage rooms', () => {
  it('have a place inside the room for every stack, whichever way they are turned', () => {
    const state = colonyMatch();
    const [hull] = state.hulls;
    expect(STORES).toHaveLength(4);
    for (const type of STORES)
      for (const rot of [0, 1, 2, 3] as const) {
        const part = { ...structuredClone(hull.parts[0]), type, rot, x: -5, y: 3 };
        const { x, y, w, h } = boxOf(part);
        const seen = new Set<string>();
        for (let slot = 0; slot < (MODULES[type] as ModuleDef).storage!.slots; slot++) {
          const spot = slotSpot(part, slot);
          expect(spot.x > x && spot.x < x + w && spot.y > y && spot.y < y + h, `${type} ${rot} ${slot}`).toBe(true);
          seen.add([spot.x, spot.y, levelOf(type, slot)].join());
        }
        expect(seen.size, type).toBe((MODULES[type] as ModuleDef).storage!.slots);
        expect(slotSpots(type).length).toBeLessThanOrEqual((MODULES[type] as ModuleDef).storage!.slots);
      }
  });

  it('are filled from the exchange up to the last stack, by bots that arrive', () => {
    const state = colonyMatch();
    const ship = state.hulls.find((h) => h.owner === 0)!;
    const [at] = state.world.stations;
    Object.assign(ship, { x: at.x + at.radius + 14_000, y: at.y });
    const steel = GOODS.indexOf('steel');
    const { stock } = state.accounts[0];
    stock[0][steel] += 320;
    state.ledger.start[steel] += 320;
    state.ledger.stations[0].start[steel] += 320;
    const stores = ship.parts.filter((p) => p.store);
    const free = stores.reduce((sum, p) => sum + p.store!.filter((stack) => !stack).length, 0);
    expect(free).toBeGreaterThan(8);
    expect(perform(state, 0, { type: 'transfer', from: 'depot', to: ship.id, goods: { steel: free * 20 } })).toMatchObject({ ok: true });
    const have = () => stores.reduce((sum, p) => sum + stored(p, steel), 0);
    const start = have();
    for (let i = 0; i < 4000 && have() < start + free * 20; i++) step(state);
    expect(have()).toBe(start + free * 20);
    expect(stores.every((p) => p.store!.every(Boolean))).toBe(true);
    expect(problems(state)).toEqual([]);
  });
});
