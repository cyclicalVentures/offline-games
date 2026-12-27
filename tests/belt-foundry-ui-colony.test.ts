import { describe, expect, it } from 'vitest';
import { MODULES, boxOf, goodsIn, inspect, isBuildableIn, spotIn, stackSize, strangersIn, type PersonView, type View } from '../src/games/belt-foundry/shared';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { viewFor } from '../src/games/belt-foundry/core/seat';
import { heapsOf } from '../src/games/belt-foundry/ui/stacks';
import { baysOf } from '../src/games/belt-foundry/ui/bays';
import { initial } from '../src/games/belt-foundry/ui/editor';
import { placed } from '../src/games/belt-foundry/ui/plan';
import { instruments } from '../src/games/belt-foundry/ui/presentation';
import { stationName, stationNear, stops } from '../src/games/belt-foundry/ui/station';
import { figures, suitsOut, waitingAt } from '../src/games/belt-foundry/ui/colony/figures';
import { planOf } from '../src/games/belt-foundry/ui/colony/art/town';

const match = (mode: 'warp' | 'colony') => viewFor(newMatch({ match: 'ui', seed: 3, mode, minutes: 30, players: [{ name: 'A', human: true }, { name: 'B', human: true }] }), 0);
const colony = match('colony'),
  warp = match('warp');
const [ship] = Object.keys(colony.ships).filter((id) => colony.ships[+id].own).map(Number);

describe('a colony match on the screens', () => {
  it('names the colony, and never takes it for a depot', () => {
    const last = colony.map.stations.length - 1;
    expect(colony.map.stations[last].colony).toBe(true);
    expect(colony.map.stations.map((_, i) => stationName(colony, i))).toEqual(['Depot 1', 'Depot 2', 'Colony']);
    expect(stops(colony, ship).map((s) => s.name)).toEqual(['Depot 1', 'Depot 2']);
    // Even for a ship that lies at the colony, goods are fetched at an exchange.
    const { x, y } = colony.map.stations[last];
    const there: View = { ...colony, ships: { ...colony.ships, [ship]: { ...colony.ships[ship], x, y } } };
    expect(stationNear(there, ship)).not.toBe(last);
    expect(warp.map.stations.map((_, i) => stationName(warp, i))).toEqual(['Depot 1', 'Depot 2']);
  });
  it('trades the goods that each kind of match knows', () => {
    for (const v of [warp, colony]) expect(instruments(v).map((i) => i.id)).toEqual([...goodsIn(v.mode)]);
    // One place for each exchange, none for the colony.
    expect(instruments(colony)[0].free).toHaveLength(2);
  });
  it('begins a new ship with rooms that the match knows, all in one piece that works', () => {
    for (const mode of ['warp', 'colony'] as const)
      for (const kind of ['ship', 'station'] as const) {
        const rooms = initial(kind, undefined, mode).map(placed);
        expect(strangersIn(mode, rooms)).toEqual([]);
        expect(inspect(rooms).issues, mode + ' ' + kind).toEqual([]);
        expect(rooms.every((m) => isBuildableIn(mode, m.type))).toBe(true);
        const stores = rooms.filter((p) => MODULES[p.type].storage);
        expect(stores.map((p) => p.type)).toEqual([isBuildableIn(mode, 'smallStorage') ? 'smallStorage' : 'storage']);
      }
  });
  it('has a bay inside the room for every stack, and calls 5 of food as full as 20 of steel', () => {
    for (const type of ['storage', 'smallStorage', 'largeStorage', 'denseStorage'] as const) {
      const { slots, size, lift } = MODULES[type].storage as { slots: number; size: number; lift?: { levels: number } };
      const bays = baysOf(type);
      expect(bays).toHaveLength(slots / (lift?.levels ?? 1));
      for (const b of bays) {
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.w).toBeLessThanOrEqual(MODULES[type].w);
      }
      const stacks = Array.from({ length: slots }, (_, i) => [i % 2 ? 'food' : 'steel', i % 2 ? stackSize('food') : size] as [never, number]);
      const heaps = heapsOf({ stacks, size, allow: null, held: {}, incoming: {} }, type);
      expect(heaps).toHaveLength(slots);
      expect(heaps.every((h) => h.full && h.pieces.length === 4)).toBe(true);
    }
  });
});

describe('people on the map', () => {
  const [cabin] = [900];
  const room = { ...colony.ships[ship].modules[Number(Object.keys(colony.ships[ship].modules)[0])], type: 'cabin' as const, x: 0, y: 0, rot: 1 as const };
  const person = (over: Partial<PersonView>): PersonView => ({
    looks: 5,
    ship,
    berth: { ship, module: cabin, bed: 1 },
    place: { ship, path: [[1.5, 0.5]], start: 0 },
    state: 'aboard',
    doing: 'idle',
    since: 0,
    until: null,
    needs: [100, 80, 80, 80, 70],
    health: 100,
    happiness: 70,
    ...over,
  });
  const scene = (people: Record<number, PersonView>): View => ({
    ...colony,
    ships: { ...colony.ships, [ship]: { ...colony.ships[ship], modules: { [cabin]: room } } as never },
    colony: { ...colony.colony!, people, strangers: {} },
  });
  const pose = () => undefined;

  it('stand where the host says and do what it says, turned with the room', () => {
    const spot = spotIn(room, { x: 0.5, y: 0.45 });
    const v = scene({
      1: person({ place: { ship, path: [[spot.x, spot.y]], start: 0 }, doing: 'rest', at: { module: cabin, spot: 0 } }),
      2: person({ place: { ship, path: [[0, 0], [1, 0]], start: 10 }, says: 'hungry' }),
      3: person({ place: { from: { x: 0, y: 0 }, to: { x: 5000, y: 0 }, start: 0, end: 100 }, ship: null, suit: 400, state: 'boarding' }),
      4: person({ place: 'depot' }),
    });
    const at = Object.fromEntries(figures(v, 11, pose).map((f) => [f.id, f]));
    expect(at[1]).toMatchObject({ x: spot.x, y: spot.y, lying: true, face: Math.PI / 2, doing: 'rest' });
    expect(at[2]).toMatchObject({ moving: true, doing: 'walk', face: 0, says: 'hungry' });
    expect(at[2].x).toBeCloseTo(1 / 3);
    expect(at[3]).toMatchObject({ ship: null, doing: 'cross', suit: true, x: 550 });
    // Inside a station nobody can be seen.
    expect(at[4]).toBeUndefined();
    // The suit of the second bed is out.
    expect([...suitsOut(v, ship)]).toEqual([[cabin, [undefined, true]]]);
    const { w, h } = boxOf(room);
    expect(at[1].x < w && at[1].y < h).toBe(true);
  });
  it.each(['rest', 'suitUp'] as const)('turns with the cabin during %s even without a service spot', (doing) => {
    const v = scene({ 1: person({ doing }) });
    v.colony!.strangers = {
      9: { looks: 3, owner: 1, place: { ship, path: [[1, 1]], start: 0 }, doing },
      10: { looks: 3, owner: 1, place: { ship, path: [[3, 3]], start: 0 }, doing },
    };
    const [own, visitor, outside] = figures(v, 5, pose);
    expect(own).toMatchObject({ face: Math.PI / 2, lying: doing === 'rest' });
    expect(visitor).toMatchObject({ own: false, face: own.face, lying: own.lying });
    expect(outside.lying).toBe(false);
  });
  it('say nothing about how strangers feel', () => {
    const v = scene({});
    v.colony!.strangers = { 9: { looks: 3, owner: 1, place: { ship, path: [[1, 1]], start: 0 }, doing: 'idle' } };
    expect(figures(v, 5, pose)).toMatchObject([{ id: 9, own: false, says: undefined }]);
  });
  it('wait side by side at an exchange, as many as the host names', () => {
    const v = scene({});
    v.colony!.waiting = [{ count: 30, looks: [1, 2, 3, 4] }, { count: 0, looks: [] }, { count: 0, looks: [] }];
    const row = waitingAt(v, 0, 50),
      { x, y, radius } = v.map.stations[0];
    expect(row.map((f) => f.looks)).toEqual([1, 2, 3, 4]);
    for (const f of row) expect(Math.hypot(f.x - x, f.y - y)).toBeLessThan(radius);
    for (const [i, f] of row.entries()) if (i) expect(Math.hypot(f.x - row[i - 1].x, f.y - row[i - 1].y)).toBeGreaterThan(700);
    expect(waitingAt(v, 1, 50)).toEqual([]);
    expect(waitingAt(warp, 0, 50)).toEqual([]);
  });
  it('get a town that grows with real homes and farms', () => {
    const town = colony.colony!.town;
    expect(planOf({ homes: 0, farms: { built: 0, working: 0 }, works: [] }))
      .toMatchObject({ houses: 0, farms: 0, homes: null, farm: null });
    const start = planOf(town);
    expect(start.houses + start.tall).toBe(Math.ceil(town.homes / 4));
    expect(start.farms).toBe(town.farms.built);
    expect(start.working).toBe(town.farms.working);
    const later = planOf({ homes: 41, farms: { built: 3, working: 2 }, works: [{ what: 'homes', done: { steel: 3 }, missing: { steel: 1 } }] });
    expect(later).toMatchObject({ houses: 11, farms: 3, working: 2, homes: 0.75, farm: null });
  });
});
