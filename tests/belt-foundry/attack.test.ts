import { describe, expect, it } from 'vitest';
import {
  CELL,
  MODULES,
  STARTER,
  TURN,
  aimProblem,
  cosine,
  headingTo,
  moduleId,
  parseCommand,
  sine,
  targetsOn,
  ticks,
  type Blueprint,
  type Command,
  type ModuleType,
  type OwnShipView,
  type RivalShipView,
} from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { partOf } from '../../src/games/belt-foundry/core/hull';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import type { Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { put, table } from './table';

/** Beyond every protected zone. */
const SPACE = 220 * CELL;
const HUNTER: Blueprint = {
  name: 'Hunter',
  modules: [...STARTER.modules.filter((m) => m.type !== 'miner'), put('heavyBeam', 7, 1)],
};

/** An armed ship of seat 0 and a freighter of seat 1, 30 cells apart. Each is number 2 of its company. */
function meeting(state?: State) {
  const t = table({ state });
  const hunter = t.spawn(0, HUNTER, -15 * CELL, SPACE, 0);
  const prey = t.spawn(1, STARTER, 15 * CELL, SPACE, TURN / 2);
  const aims = new Set<number>();
  return {
    ...t,
    hunter,
    prey,
    /** The rival's number on the player's own screen, or nothing while it is out of sight. */
    seen: () =>
      Object.entries(t.view(0).ships).find(([, s]) => !s.own) as [string, RivalShipView] | undefined,
    /** The number of one module on the player's own screen. */
    tile(type: ModuleType) {
      const [, ship] = this.seen()!;
      return Number(Object.entries(ship.modules).find(([, m]) => m.type === type)![0]);
    },
    /** Every module the hunter has aimed at so far. */
    aims,
    note: () => t.state.shots.forEach((s) => s.from.hull === hunter.id && aims.add(s.target.part)),
  };
}

describe('an attack a player orders', () => {
  it('goes for one module on the screen, for nothing else, and ends with it', () => {
    const t = meeting();
    t.run(2);
    const target = Number(t.seen()![0]);
    // Not the closest one, which is what guns take by themselves.
    const module = t.tile('cabin');
    expect(targetsOn(t.view(0), target)).toContain(module);
    expect(aimProblem(t.view(0), target, module)).toBeNull();
    t.order(0, { type: 'attack', ships: [2], target, module });
    t.run(1);
    const [stop] = (t.ship(0, 2) as OwnShipView).route;
    expect(stop).toMatchObject({ kind: 'attack', target, module });

    t.until(() => {
      t.note();
      return partOf(t.prey, module)?.phase !== 'built';
    }, ticks(120));
    // Even a gun that is ready at that very moment holds its fire.
    const gun = t.hunter.parts.find((p) => p.type === 'heavyBeam')!;
    expect(gun.energy).toBeGreaterThanOrEqual(MODULES.heavyBeam.weapon!.energy);
    gun.timer = 0;
    t.run(2, t.note);
    expect([...t.aims]).toEqual([module]);
    expect(t.ship(0, 2).route).toEqual([]);
    expect(Object.values(t.view(0).feed)).toContainEqual(
      expect.objectContaining({ code: 'targetGone', urgent: false, ship: 2 }),
    );
    // The rival is still in range, but choosing what comes next is up to the player.
    const { nextShot } = t.state;
    t.run(ticks(10));
    expect(t.state.nextShot).toBe(nextShot);
    expect(t.seen()).toBeDefined();
  });

  it('cannot be for a whole ship', () => {
    const order = { type: 'attack', ships: [2], target: 1001, module: 5 };
    expect(parseCommand(order)).toEqual(order);
    for (const module of [null, undefined, '5', -1, 1.5, [5], {}])
      expect(parseCommand({ ...order, module })).toBeNull();
    expect(parseCommand({ type: 'attack', ships: [2], target: 1001 })).toBeNull();
  });

  it('needs the rival in sight, whatever the player remembers', () => {
    const t = meeting();
    t.run(2);
    const target = Number(t.seen()![0]);
    const module = t.tile('cabin');
    // Too far to see, but still marked on the map where it was last seen.
    Object.assign(t.hunter, { x: -90 * CELL });
    t.run(4);
    expect(t.view(0).contacts[target]).toBeDefined();
    expect(targetsOn(t.view(0), target)).toEqual([]);
    const refusals = [target, 1009].map((n) => [
      aimProblem(t.view(0), n, module),
      t.refuse(0, { type: 'attack', ships: [2], target: n, module }),
    ]);
    // A ship it has never met gets the same answer, so a guess gives nothing away.
    expect(refusals).toEqual([
      ['noTarget', 'noTarget'],
      ['noTarget', 'noTarget'],
    ]);
    expect(t.hunter.route).toEqual([]);
  });

  it('cannot pick a plan, a building site or an empty cell', () => {
    const t = meeting();
    const plan = moduleId(6, 2);
    t.give(1, { steel: 3 }, t.prey);
    t.order(1, { type: 'build', ship: 2, modules: [put('smallHold', 6, 2)] });
    const answer = () => {
      const target = Number(t.seen()![0]);
      return [
        aimProblem(t.view(0), target, plan),
        t.refuse(0, { type: 'attack', ships: [2], target, module: plan }),
      ];
    };
    t.run(4);
    // Nobody can see a plan, so it looks like an empty cell.
    expect(t.seen()![1].modules[plan]).toBeUndefined();
    expect(answer()).toEqual(['noModule', 'noModule']);
    t.until(() => t.seen()![1].modules[plan], ticks(60));
    expect(t.seen()![1].modules[plan]).toMatchObject({ built: false, health: 0 });
    expect(answer()).toEqual(['noModule', 'noModule']);
    t.until(() => partOf(t.prey, plan)!.phase === 'built', ticks(60));
    t.run(4);
    expect(answer()).toEqual([null, 'accepted']);
  });

  it('keeps to the protected zones and the truce, and the screen can tell beforehand', () => {
    const t = meeting();
    const zone = t.state.world.zones[1];
    const { depot } = t.state.world;
    const out = headingTo(zone.x, zone.y);
    const at = (from: { x: number; y: number }, far: number) => ({
      x: Math.round(from.x + cosine(out) * far),
      y: Math.round(from.y + sine(out) * far),
    });
    const spots: [string, { x: number; y: number }, string][] = [
      ['open space', at(zone, zone.radius + 40 * CELL), 'accepted'],
      ['just inside a home zone', at(zone, zone.radius - CELL), 'protected'],
      ['just outside it', at(zone, zone.radius + 2 * CELL), 'accepted'],
      ['beside the depot', at(depot, depot.safe - CELL), 'protected'],
      ['just outside its zone', at(depot, depot.safe + 2 * CELL), 'accepted'],
    ];
    for (const [where, spot, expected] of spots) {
      Object.assign(t.prey, spot, { route: [], vx: 0, vy: 0 });
      Object.assign(t.hunter, { x: spot.x, y: spot.y + 24 * CELL, route: [], vx: 0, vy: 0 });
      t.run(4);
      const target = Number(t.seen()![0]);
      const module = t.tile('cabin');
      expect([where, aimProblem(t.view(0), target, module) ?? 'accepted']).toEqual([where, expected]);
      expect([where, t.refuse(0, { type: 'attack', ships: [2], target, module })]).toEqual([where, expected]);
      // A refusal leaves no order behind.
      expect(t.hunter.route.length).toBe(expected === 'accepted' ? 1 : 0);
    }
    Object.assign(t.prey, spots[0][1]);
    Object.assign(t.hunter, { x: t.prey.x, y: t.prey.y + 24 * CELL, route: [] });
    t.state.corps[1].truce = t.state.tick + ticks(30);
    t.run(2);
    const target = Number(t.seen()![0]);
    const module = t.tile('cabin');
    expect(aimProblem(t.view(0), target, module)).toBe('truce');
    expect(t.refuse(0, { type: 'attack', ships: [2], target, module })).toBe('truce');
  });

  it('is something else than letting the guns choose for themselves', () => {
    const t = meeting();
    t.order(0, { type: 'setStance', ships: [2], stance: 'attack' });
    t.until(() => {
      t.note();
      return t.aims.size;
    }, ticks(10));
    // No order, no module, and the nearest one is hit first.
    expect(t.hunter.target).toEqual({ hull: t.prey.id, part: null });
    expect(t.ship(0, 2).route).toEqual([]);
    const module = t.tile('cabin');
    expect(t.aims.has(module)).toBe(false);

    t.order(0, { type: 'attack', ships: [2], target: Number(t.seen()![0]), module });
    t.run(6);
    t.aims.clear();
    t.state.shots = [];
    t.until(() => {
      t.note();
      return partOf(t.prey, module)?.phase !== 'built';
    }, ticks(120));
    expect([...t.aims]).toEqual([module]);
    // The order is done and the stance is what it was, so they choose for themselves again.
    t.run(6);
    expect(t.hunter.stance).toBe('attack');
    expect(t.hunter.target).toEqual({ hull: t.prey.id, part: null });
  });
});

it('works from the other phone with the numbers on its own screen', async () => {
  const phones = openTable();
  await phones.start({ rivals: 0, seed: 7 });
  const { state } = (phones.host as unknown as { authority: Authority }).authority;
  // The guest is the hunter this time.
  const t = table({ state });
  const hunter: Hull = t.spawn(1, HUNTER, -15 * CELL, SPACE, 0);
  t.spawn(0, STARTER, 15 * CELL, SPACE, TURN / 2);
  await phones.advance(5);
  const { guest } = phones;
  const [[key, rival]] = Object.entries(guest.view!.ships).filter(([, s]) => !s.own);
  const target = Number(key);
  const module = Number(
    Object.entries((rival as RivalShipView).modules).find(([, m]) => m.type === 'reactor')![0],
  );
  expect(target).toBeGreaterThan(1000);

  const send = async (command: Command) => {
    const answer = guest.send(command);
    await phones.advance(3);
    return answer;
  };
  const before = hunter.route.length;
  const whole = { type: 'attack', ships: [2], target, module: null } as unknown as Command;
  expect(await send(whole)).toMatchObject({ ok: false, code: 'malformed' });
  expect(hunter.route).toHaveLength(before);
  expect(guest.pending).toEqual([]);

  expect(aimProblem(guest.view!, target, module)).toBeNull();
  expect(await send({ type: 'attack', ships: [2], target, module })).toMatchObject({ ok: true });
  expect((guest.view!.ships[2] as OwnShipView).route[0]).toMatchObject({ kind: 'attack', target, module });
  // The victim sees shots and damage, never the order.
  await phones.advance(60);
  const attacker = Object.values(phones.host.view!.ships).find((s) => !s.own)!;
  expect(attacker).not.toHaveProperty('route');
  expect(JSON.stringify(attacker)).not.toContain('"attack"');
  expect(hashOf(state)).toBe(hashOf(structuredClone(state)));
});
