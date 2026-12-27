import { describe, expect, it } from 'vitest';
import { CELL, MODULES, PACKET, TURN, explain, type OwnModuleView } from '../../src/games/belt-foundry/shared';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { crewOf } from '../../src/games/belt-foundry/core/staff';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { hopeOf, signsOf } from '../../src/games/belt-foundry/ui/signs';
import { Scene, at, overlooked } from './scene';
import { FIRST_UNARMED } from './unarmed';

/**
 * One light cannon against one light shield. The cannon, the reactor, the crew
 * and the ship are the same every time. Only the way from the reactor to the
 * shield differs, because corridors were shot away before the fight.
 */
const SHORT = { x: 3, y: 0 },
  AROUND = { x: 5, y: 0 };
type Lost = readonly { x: number; y: number }[];
const WAYS: Record<'short' | 'detour' | 'cut off', Lost> = { short: [], detour: [SHORT], 'cut off': [SHORT, AROUND] };

function fight(lost: Lost) {
  const scene = new Scene({ players: 2 });
  const { state } = scene;
  for (const hull of state.hulls) hull.stance = 'hold';
  const place = (hull: Hull, x: number, heading: number) =>
    Object.assign(hull, { x: x * CELL, y: 330 * CELL, heading, stance: 'hold' });
  const guns = [at('corridor', 2, 0), at('corridor', 2, -1), at('cannon', 3, 0)];
  // Keep the original cannon platform. A different pivot changes when the
  // shots reach the shield relative to the bots delivering their packets.
  const a = scene.ship([...FIRST_UNARMED.modules.filter((m) => m.type !== 'drill'), ...guns], { cargo: { steel: 60 } });
  place(a, 0, 0);
  const halls = [[2, 0], [2, 1], [2, 2], [2, 3], [3, 2], [4, 2], [5, 2], [5, 1], [3, 0], [5, 0]];
  const b = scene.ship(
    [
      at('reactor', 0, 0),
      at('command', 0, 2),
      at('quarters', 0, 4),
      ...halls.map(([x, y]) => at('corridor', x, y)),
      at('shield', 4, 0),
      at('plating', 4, 1),
      at('plating', 6, 0),
      at('plating', 6, 1),
    ],
    { seat: 1 },
  );
  place(b, 26, TURN / 2);
  const shield = scene.part(b, 'shield'),
    reactor = scene.part(b, 'reactor');
  const nose = b.parts.find((p) => p.type === 'plating' && p.x === 6 && p.y === 0)!;
  // Everything is full and everybody at their posts before the damage is done.
  scene.until(() => {
    b.provoked = { hull: a.id, tick: state.tick };
    return scene.module(b, shield).staff!.have === 1 && reactor.energy === MODULES.reactor.reactor!.store;
  }, 900);
  expect(shield.energy).toBe(MODULES.shield.energy!.store);
  for (const { x, y } of lost)
    hurt(state, b, b.parts.find((p) => p.x === x && p.y === y)!, 999, { x: b.x, y: b.y + 60 * CELL });
  expect(crewOf(state, b)).toHaveLength(10);
  scene.ok({ type: 'attack', ship: a.id, target: b.id, module: nose.id });
  return { scene, state, a, b, shield, reactor, nose };
}

/** Runs until the first shot gets through to the hull, or for a minute. */
function measure(lost: Lost) {
  const { scene, state, b, shield, reactor } = fight(lost);
  const landed = new Set<number>();
  const bringing = new Set<number>();
  let first = 0,
    packets = 0,
    missed = 0,
    again = 0,
    leak: OwnModuleView | undefined;
  while (!leak) {
    step(state);
    missed += overlooked(state, b);
    for (const { id, job, packet } of crewOf(state, b)) {
      if (packet && job?.task === 'energy' && 'part' in job.to && job.to.part === shield.id) bringing.add(id);
      else if (bringing.delete(id)) {
        packets++;
        if (job?.task === 'energy') again++;
      }
    }
    for (const shot of state.shots) {
      if (shot.weapon !== 'cannon' || shot.result === 'flying' || landed.has(shot.id)) continue;
      landed.add(shot.id);
      first ||= state.tick;
      if (shot.result === 'hit') leak = scene.module(b, shield);
    }
    if (first && state.tick - first > 600) break;
  }
  scene.check();
  const seconds = (state.tick - first) / 10;
  return { seconds, soaked: landed.size - (leak ? 1 : 0), packets, again, missed, leak, reactor: reactor.energy };
}

describe('the way from the reactor to the shield', () => {
  const short = measure(WAYS.short),
    detour = measure(WAYS.detour),
    cut = measure(WAYS['cut off']);

  it('decides when the same cannon first gets through to the hull', () => {
    if (process.env.MEASURE) console.log(JSON.stringify({ short, detour, cut }, (k, v) => (k === 'leak' ? v?.status : v)));
    // What the shield holds soaks up three shots of 40 and a part of the fourth.
    const { store } = MODULES.shield.energy!;
    const perShot = MODULES.cannon.weapon!.damage * MODULES.shield.shield!.energyPerDamage;
    expect(cut).toMatchObject({ soaked: Math.floor(store / perShot), packets: 0 });
    // Measured: 6, 14 and 52 seconds. A change of balance may move them, but not turn them round.
    expect(detour.seconds).toBeGreaterThan(cut.seconds * 1.5);
    expect(short.seconds).toBeGreaterThan(detour.seconds * 2);
    expect(detour.packets).toBeGreaterThan(0);
    expect(short.packets / short.seconds).toBeGreaterThan(detour.packets / detour.seconds);
  });

  it('never waits for a bot that is free, and some go again in the tick they delivered', () => {
    for (const { missed, again } of [short, detour]) {
      expect(missed).toBeLessThanOrEqual(2);
      expect(again).toBeGreaterThan(0);
    }
  });

  it('is what the sign on the shield tells about when a shot gets through', () => {
    // Longer way: energy is coming, it just takes too long.
    expect(detour.leak!.status).toMatchObject({ state: 'blocked', blockers: [{ code: 'noEnergy', supply: 'coming' }] });
    expect(signsOf(detour.leak!).map((s) => s.mark)).toEqual(['energy']);
    expect(explain(detour.leak!.status.blockers[0]).detail).toContain('A bot is bringing a packet.');
    // Cut off: a full reactor does not help.
    const [way, energy] = cut.leak!.status.blockers;
    expect(way).toEqual({ code: 'unreachable' });
    expect(energy).toMatchObject({ code: 'noEnergy', supply: 'noRoute' });
    expect(cut.reactor).toBeGreaterThan(1000);
    expect(signsOf(cut.leak!).map((s) => s.mark)).toEqual(['path', 'energy']);
    expect(explain(energy).detail).toContain('no way to bring it here');
    // The two do not look the same.
    expect(signsOf(detour.leak!)[0].color).not.toBe(signsOf(cut.leak!)[1].color);
  });

  it('is told apart from no free bot and from an empty reactor', () => {
    const { state, b, shield, reactor } = fight(WAYS.detour);
    while (shield.energy >= MODULES.shield.shield!.energyPerDamage) step(state);
    const look = (change: (state: State, hull: Hull) => void) => {
      const twin = structuredClone(state);
      const hull = twin.hulls.find((h) => h.id === b.id)!;
      for (const bot of crewOf(twin, hull)) if (bot.job?.task === 'energy') bot.job = null;
      change(twin, hull);
      const ship = viewFor(twin, 1).ships[b.id];
      if (!ship.own) throw Error('not its own ship');
      const [reason] = ship.modules[shield.id].status.blockers;
      return { reason, hope: hopeOf(reason) };
    };
    expect(reactor.energy).toBeGreaterThan(PACKET);
    expect(look(() => {})).toMatchObject({ reason: { code: 'noEnergy', supply: 'waiting' }, hope: 'waiting' });
    expect(look((_, hull) => (hull.parts.find((p) => p.type === 'reactor')!.energy = 0))).toMatchObject({
      reason: { code: 'noEnergy', supply: 'none' },
      hope: 'none',
    });
  });

  it('never leaves an empty shield without a reason, or puts one on a shield that can still soak something up', () => {
    const { scene, state, b, shield } = fight(WAYS.detour);
    let empty = 0;
    for (let i = 0; i < 300; i++) {
      step(state);
      const { blockers } = scene.module(b, shield).status;
      const none = shield.energy < MODULES.shield.shield!.energyPerDamage;
      if (none) empty++;
      expect(blockers.some((x) => x.code === 'noEnergy')).toBe(none);
    }
    expect(empty).toBeGreaterThan(10);
  });
});
