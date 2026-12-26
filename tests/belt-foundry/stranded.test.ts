import { describe, expect, it } from 'vitest';
import { CELL, type Good, type ModuleType, type Stock } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import { RELIEF } from '../../src/games/belt-foundry/core/rules';
import { piloted } from '../../src/games/belt-foundry/core/staff';
import type { Hull, Part, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Scene, UNARMED, at } from './scene';
import { SHIP, hallAt } from './two-halves';

/** What a ship has aboard at the start: enough for an airlock, and no coolant for a reactor. */
const START: Stock = { steel: 40, wire: 20, polymer: 10, wafer: 8 };
interface Loss {
  rooms?: readonly ModuleType[];
  cargo?: Stock;
  /** What broke off stays beside the ship. */
  loose?: boolean;
}
/** The only ship of a company far from everything, with some rooms shot away and no energy left. */
function crippled({ rooms = [], cargo = {}, loose = false }: Loss = {}) {
  const scene = new Scene({ players: 2 });
  const { state } = scene;
  const ship = scene.hull();
  Object.assign(ship, { x: 0, y: 330 * CELL, stance: 'hold' });
  scene.strip(ship);
  scene.give(ship, cargo);
  for (const type of rooms) for (const part of ship.parts.filter((p) => p.type === type)) shoot(state, ship, part);
  if (!loose) sweep(state);
  for (const part of ship.parts) scene.drain(part);
  return { scene, state, ship };
}
const shoot = (state: State, ship: Hull, part: Part) => hurt(state, ship, part, 9999, partCentre(ship, part));
function sweep(state: State) {
  for (const pile of state.piles) state.ledger.consumed[pile.good] += pile.n;
  state.piles = [];
}
/** How long until somebody sits at the helm with energy again, and until a new ship comes. Null for not within that time. */
function wait({ scene, state, ship }: ReturnType<typeof crippled>, ticks: number, seat = 0) {
  let flies: number | null = null,
    relief: number | null = null;
  for (let i = 1; i <= ticks; i++) {
    step(state);
    if (state.hulls.includes(ship) && piloted(state, ship)) flies ??= i;
    if (state.corps[seat].reliefs) relief ??= i;
  }
  scene.check();
  return { flies, relief };
}
const MINUTE = 600;

describe('a company whose only ship is adrift', () => {
  const lost: [string, Loss][] = [
    ['no reactor, no airlock and no cargo', { rooms: ['reactor', 'storage', 'airlock'] }],
    ['no reactor and nothing to build one from', { rooms: ['reactor'], cargo: START }],
    ['no bots', { rooms: ['quarters'], cargo: START, loose: true }],
  ];
  it.each(lost)('gets a new one, and keeps the old one where it is: %s', (_, loss) => {
    const s = crippled(loss);
    const place = [s.ship.x, s.ship.y];
    const { flies, relief } = wait(s, RELIEF + 60);
    expect(flies).toBeNull();
    expect(relief).toBeGreaterThanOrEqual(RELIEF);
    const own = s.state.hulls.filter((h) => h.owner === 0);
    expect(own).toHaveLength(2);
    expect(Math.hypot(s.ship.x - place[0], s.ship.y - place[1])).toBeLessThan(CELL);
    // The new one flies, and nobody gets a third.
    s.scene.ok({ type: 'move', ship: own[1].id, x: own[1].x + 20 * CELL, y: own[1].y, heading: null, queue: false });
    s.scene.until(() => !own[1].route.length, 600);
    s.scene.run(3 * RELIEF);
    expect(s.state.corps[0].reliefs).toBe(1);
  });

  it('gets one when the helm is cut off from the bots and there is no steel to close the gap', () => {
    const s = crippled();
    const gap = s.ship.parts.find((p) => p.type === 'corridor' && p.x === -3 && p.y === 0)!;
    shoot(s.state, s.ship, gap);
    sweep(s.state);
    expect(wait(s, RELIEF + 60)).toEqual({ flies: null, relief: expect.any(Number) });
  });

  /** The bots and the helm are in the west, the reactor is in the east, and nothing is aboard to join the two again. */
  const halves = [...SHIP.filter((m) => m.type !== 'reactor' && !(m.type === 'storage' && m.x === 1 && m.y === -2)), at('reactor', 1, -2)];
  it.each([
    ['none while bots fly from airlock to airlock', false],
    ['one when an airlock is gone as well', true],
  ])('with the reactor in one half and the helm in the other: %s', (_, gone) => {
    const scene = new Scene({ players: 2 });
    const { state } = scene;
    // The one from the start is a wreck without a helm, far away.
    const first = scene.hull();
    scene.strip(first);
    shoot(state, first, scene.part(first, 'command'));
    const ship = scene.ship(halves);
    Object.assign(ship, { x: 0, y: 330 * CELL, stance: 'hold' });
    scene.strip(ship);
    shoot(state, ship, hallAt(ship, 0)!);
    if (gone) shoot(state, ship, ship.parts.find((p) => p.type === 'airlock' && p.x > 0)!);
    sweep(state);
    for (const part of ship.parts) scene.drain(part);
    const { flies, relief } = wait({ scene, state, ship }, 3 * RELIEF);
    expect([flies === null, relief === null]).toEqual([gone, !gone]);
  });

  it('is told when it comes, a rival gets it by the same rule, and a save in between changes nothing', () => {
    const { scene, state, ship } = crippled(lost[0][1]);
    state.corps[1].human = false;
    const other = scene.hull(1);
    Object.assign(other, { x: 200 * CELL, y: 330 * CELL });
    scene.strip(other);
    for (const type of ['reactor', 'storage', 'airlock']) for (const part of other.parts.filter((p) => p.type === type)) shoot(state, other, part);
    sweep(state);
    for (const part of other.parts) scene.drain(part);
    for (let i = 0; i < MINUTE; i++) step(state);
    expect(scene.view(0).me.relief! - state.tick).toBeLessThanOrEqual(RELIEF - MINUTE + 10);
    const saved: State = JSON.parse(JSON.stringify(state));
    for (let i = 0; i < MINUTE; i++) {
      step(state);
      step(saved);
    }
    expect(hashOf(saved)).toBe(hashOf(state));
    expect(state.corps.map((c) => c.reliefs)).toEqual([1, 1]);
    expect(state.hulls).toContain(ship);
  });

  const mended: [string, Loss][] = [
    ['the pieces float beside it', { rooms: ['reactor'], cargo: START, loose: true }],
    ['it has the material', { rooms: ['reactor', 'airlock'], cargo: { ...START, coolant: 6 } }],
    ['only its energy was gone', {}],
  ];
  it.each(mended)('gets none when bots get it going again: %s', (_, loss) => {
    const { flies, relief } = wait(crippled(loss), 3 * RELIEF);
    expect(flies).not.toBeNull();
    expect(relief).toBeNull();
  });

  it('gets none at a station, where it can buy what is missing', () => {
    const s = crippled({ rooms: ['reactor'], cargo: START });
    const [depot] = s.state.world.stations;
    Object.assign(s.ship, { x: depot.x, y: depot.y + 30 * CELL });
    expect(wait(s, 3 * RELIEF)).toEqual({ flies: null, relief: null });
    for (const [good, qty] of Object.entries({ coolant: 6 }) as [Good, number][])
      s.scene.ok({ type: 'placeOrder', kind: 'market', side: 'buy', good, station: 0, qty, limit: null, stop: null, maxSpend: null });
    expect(wait(s, MINUTE).flies).not.toBeNull();
  });

  it('gets none while another ship of it flies', () => {
    const s = crippled(lost[0][1]);
    s.scene.ship(UNARMED.modules, { dx: 300, cargo: START });
    expect(wait(s, 3 * RELIEF).relief).toBeNull();
  });
});

describe('nobody gets a ship for making one useless', () => {
  it('by switching off what it needs', () => {
    for (const type of ['reactor', 'command', 'quarters'] as const) {
      const s = crippled({ cargo: START });
      const part = s.scene.part(s.ship, type);
      s.scene.do({ type: 'setActive', ship: s.ship.id, module: part.id, on: false });
      expect(wait(s, 3 * RELIEF).relief, type).toBeNull();
    }
  });

  it('by taking the last reactor apart without what the next one needs', () => {
    const s = crippled();
    const { scene, state, ship } = s;
    const old = scene.part(ship, 'reactor');
    const answer = scene.refit(ship, (d) => [...d.filter((p) => p.id !== old.id), { id: null, ...at('corridor', -5, 3) }, { id: null, ...at('reactor', -4, 3) }]);
    expect(answer).toMatchObject({ ok: true });
    // The corridor took some of the steel. The rest is thrown away.
    expect(ship.parts.some((p) => p.type === 'reactor')).toBe(false);
    scene.strip(ship);
    expect(wait(s, 3 * RELIEF)).toEqual({ flies: null, relief: null });
    // It counts again once the ship has been whole.
    scene.give(ship, { steel: 16, wire: 8, coolant: 6 });
    scene.until(() => piloted(state, ship), 600);
    scene.strip(ship);
    shoot(state, ship, scene.part(ship, 'reactor'));
    sweep(state);
    for (const part of ship.parts) scene.drain(part);
    // Bots may still have had energy in their hands.
    expect(wait(s, RELIEF + 2 * MINUTE).relief).not.toBeNull();
  });
});
