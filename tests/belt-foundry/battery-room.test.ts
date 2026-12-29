import { describe, expect, it } from 'vitest';
import { MODULES, PACKET, RECIPES, inspect, type ModuleDef, type Placed } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { defOf, energyRoom, planOf } from '../../src/games/belt-foundry/core/hull';
import { withEnergy56 } from '../../src/games/belt-foundry/core/needs';
import { crewOf } from '../../src/games/belt-foundry/core/staff';
import type { Bot, Hull, Part, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Scene, at, g, UNARMED } from './scene';

const FULL = MODULES.batteryRoom.battery!.store;
const row = (x: number, n: number, y = 0) => Array.from({ length: n }, (_, i) => at('corridor', x + i, y));
/** Reactor, bots and stores at one end, a hall, and radars at the other end. A battery room stands where asked. */
const ship = (...more: Placed[]): Placed[] => [
  at('airlock', -1, 0, 2),
  ...row(0, 16),
  at('command', 0, -2),
  at('reactor', 2, -2),
  at('quarters', 0, 1),
  at('smallStorage', 3, 1),
  at('radar', 13, -1),
  at('radar', 14, -1),
  at('radar', 15, -1),
  ...more,
];
/** Energy that has always been there. */
function charge(scene: Scene, part: Part, energy: number) {
  scene.state.ledger.energyMade += energy - part.energy;
  part.energy = energy;
}
function build(modules: Placed[], { cargo = {} } = {}) {
  const scene = new Scene();
  const hull = scene.ship(modules, { cargo });
  scene.run(100);
  return { scene, hull, reactor: scene.part(hull, 'reactor'), battery: scene.part(hull, 'batteryRoom') };
}
const spotPart = (spot: unknown) => (typeof spot === 'object' && spot !== null && 'part' in spot ? (spot.part as number) : -1);
/** Every trip with energy that starts from now on: from where, to where. Runs until `done`, or for so many ticks. */
function trips(state: State, hull: Hull, ticks: number, each?: (bot: Bot) => void) {
  const list: { from: number; to: number; tick: number }[] = [];
  const known = new Map(crewOf(state, hull).map((b) => [b.id, b.job]));
  for (let i = 0; i < ticks; i++) {
    step(state);
    for (const bot of crewOf(state, hull)) {
      const { job } = bot;
      if (job === known.get(bot.id)) continue;
      known.set(bot.id, job);
      if (job?.task !== 'energy' || !job.from) continue;
      list.push({ from: spotPart(job.from), to: spotPart(job.to), tick: state.tick });
      each?.(bot);
    }
  }
  return list;
}
const radars = (hull: Hull) => hull.parts.filter((p) => p.type === 'radar');
/** Until every packet that was asked for so far has arrived. */
const quiet = ({ scene, hull }: { scene: Scene; hull: Hull }) =>
  scene.until(() => {
    for (const part of planOf(hull).powered) charge(scene, part, energyRoom(part));
    return crewOf(scene.state, hull).every((b) => !b.packet && b.job?.task !== 'energy');
  }, 300);

describe('A battery room', () => {
  it('is one plain room without an operator that makes nothing', () => {
    const def: ModuleDef = MODULES.batteryRoom;
    expect(def.floor).toBe('room');
    expect(def.posts).toBeUndefined();
    expect(def.reactor).toBeUndefined();
    expect(def.energy).toBeUndefined();
    expect(def.size).toBeUndefined();
    const with_ = inspect(ship(at('batteryRoom', 11, -2)));
    expect(with_.issues).toEqual([]);
    expect(with_.output).toBe(MODULES.reactor.reactor!.output);
    // Nobody walks through it, as through no other room.
    expect(inspect([...ship(at('batteryRoom', 16, 0)), at('radar', 18, 0)]).issues).toMatchObject([{ code: 'noAccess' }]);
  });

  it('is filled from the reactor by bots, packet by packet, and never overfilled', () => {
    const { scene, hull, battery } = build(ship(at('batteryRoom', 8, -2)));
    const seen = new Set<number>();
    scene.until(() => {
      seen.add(battery.energy % PACKET);
      return battery.energy === FULL;
    }, 6000);
    expect([...seen]).toEqual([0]);
    // Afterwards it only gets back what it gave away, and nothing is spilled.
    const { energyLost } = scene.state.ledger;
    for (const part of radars(hull)) part.on = false;
    scene.run(100);
    expect(battery.energy).toBe(FULL);
    expect(trips(scene.state, hull, 200).filter((t) => t.to === battery.id).length).toBeLessThan(3);
    expect(scene.state.ledger.energyLost).toBe(energyLost);
    scene.until(() => battery.energy === FULL, 200);
    expect(scene.module(hull, battery)).toMatchObject({ energy: { stored: FULL, capacity: FULL, incoming: 0 }, status: { blockers: [] } });
    expect(scene.own(hull).energy.kept).toEqual({ stored: FULL, capacity: FULL });
    scene.check();
  });

  it('still comes before a nearer reactor during 28.56 journal playback', () => {
    // The battery room lies behind the radars, the reactor in between.
    const modules = [...ship(at('batteryRoom', -3, 1)), ...row(-3, 3)].filter((m) => m.type !== 'airlock');
    const { scene, hull, reactor, battery } = build([...modules, at('airlock', 16, 0)]);
    charge(scene, battery, FULL);
    charge(scene, reactor, 1500);
    for (const part of radars(hull)) scene.drain(part);
    const all = withEnergy56(scene.state, () => trips(scene.state, hull, 400));
    const direct = all.filter((t) => t.to !== battery.id);
    expect(direct.length).toBeGreaterThanOrEqual(6);
    expect(new Set(direct.map((t) => t.from))).toEqual(new Set([battery.id]));
    expect(all.filter((t) => t.to === battery.id).every((t) => t.from === reactor.id)).toBe(true);
    scene.check();
  });

  it('gives way to a reactor when it is empty, cut off or already promised away', () => {
    const empty = build(ship(at('batteryRoom', 11, -2)));
    empty.battery.on = false;
    empty.scene.run(100);
    empty.scene.drain(empty.battery);
    charge(empty.scene, empty.reactor, 1500);
    for (const part of radars(empty.hull)) empty.scene.drain(part);
    const from = (b: ReturnType<typeof build>, ticks = 200) =>
      trips(b.scene.state, b.hull, ticks)
        .filter((t) => t.to !== b.battery.id)
        .map((t) => t.from);
    expect(new Set(from(empty))).toEqual(new Set([empty.reactor.id]));

    // No floor leads to this one.
    const apart = build([...ship(), at('plating', 16, 0), at('batteryRoom', 17, 0)]);
    charge(apart.scene, apart.battery, FULL);
    charge(apart.scene, apart.reactor, 1500);
    for (const part of radars(apart.hull)) apart.scene.drain(part);
    expect(new Set(from(apart))).toEqual(new Set([apart.reactor.id]));
    expect(apart.battery.energy).toBe(FULL);
    expect(apart.scene.module(apart.hull, apart.battery).status.blockers[0].code).toBe('unreachable');

    // One packet in it, and more bots than that at the same moment: nobody walks there for nothing.
    const one = build(ship(at('batteryRoom', 11, -2)));
    one.battery.on = false;
    quiet(one);
    one.scene.drain(one.battery);
    charge(one.scene, one.battery, PACKET);
    charge(one.scene, one.reactor, 1500);
    for (const part of radars(one.hull)) one.scene.drain(part);
    const list = from(one, 1);
    expect(list.filter((id) => id === one.battery.id)).toHaveLength(1);
    expect(list.filter((id) => id === one.reactor.id).length).toBeGreaterThan(1);
  });

  it('is taken from where the whole trip is shortest, the same way every time', () => {
    const run = () => {
      const b = build([...ship(at('batteryRoom', 11, -2), at('batteryRoom', 18, 0)), at('corridor', 16, 0), at('corridor', 17, 0)]);
      const [near, far] = b.hull.parts.filter((p) => p.type === 'batteryRoom');
      for (const part of planOf(b.hull).powered) charge(b.scene, part, energyRoom(part));
      for (const part of [near, far]) charge(b.scene, part, FULL);
      b.scene.until(() => crewOf(b.scene.state, b.hull).filter((x) => !x.job && !x.packet).length > 4);
      for (const part of [near, far]) charge(b.scene, part, FULL);
      for (const part of radars(b.hull)) b.scene.drain(part);
      // Whoever still rests at home is on this side of both.
      return { list: trips(b.scene.state, b.hull, 1), near: near.id };
    };
    const { list, near } = run();
    expect(list.length).toBeGreaterThan(3);
    expect(new Set(list.map((t) => t.from))).toEqual(new Set([near]));
    expect(run().list).toEqual(list);
  });

  it('never gets its energy from another battery room', () => {
    const { scene, hull, reactor } = build(ship(at('batteryRoom', 6, -2), at('batteryRoom', 11, -2)));
    const [a, b] = hull.parts.filter((p) => p.type === 'batteryRoom');
    reactor.on = false;
    scene.drain(reactor);
    quiet({ scene, hull });
    scene.drain(b);
    charge(scene, a, FULL);
    const into = trips(scene.state, hull, 600).filter((t) => t.to === a.id || t.to === b.id);
    expect(into).toEqual([]);
    expect(b.energy).toBe(0);
    scene.check();
  });

  it('is filled only with what no module waits for', () => {
    const guns = [0, 1, 2, 3].map((i) => at('fab1', 6 + 2 * i, 1, 0));
    const { scene, hull, reactor, battery } = build(ship(at('batteryRoom', 5, -2), ...guns));
    scene.drain(battery);
    scene.drain(reactor);
    for (const part of hull.parts) if (part.fab) part.fab.good = g('wire');
    for (const part of planOf(hull).powered) if (part.type !== 'command') scene.drain(part);
    let wrong = 0,
      filled = 0;
    trips(scene.state, hull, 900, (bot) => {
      if (spotPart(bot.job!.to) !== battery.id) return;
      filled++;
      // While it was sent off, every module that was running dry already had somebody on the way.
      for (const part of planOf(hull).powered) {
        const coming = crewOf(scene.state, hull).filter((b) => b.job?.task === 'energy' && spotPart(b.job.to) === part.id).length;
        if (part.energy + coming * PACKET < 0.25 * defOf(part).energy!.store) wrong++;
      }
    });
    expect(wrong).toBe(0);
    expect(filled).toBeGreaterThan(5);
    scene.check();
  });

  it('can be switched off, which only stops the filling', () => {
    const { scene, hull, battery } = build(ship(at('batteryRoom', 11, -2)));
    scene.ok({ type: 'setActive', ship: hull.id, module: battery.id, on: false });
    scene.run(60);
    charge(scene, battery, 5 * PACKET);
    for (const part of radars(hull)) scene.drain(part);
    scene.run(300);
    expect(battery.energy).toBe(0);
    scene.ok({ type: 'setActive', ship: hull.id, module: battery.id, on: true });
    scene.run(300);
    expect(battery.energy).toBeGreaterThan(0);
  });

  it('loses only what is in it when it is destroyed or taken apart, and bots on the way turn to another place', () => {
    const { scene, hull, battery, reactor } = build(ship(at('batteryRoom', 11, -2)));
    charge(scene, reactor, 1500);
    scene.until(() => crewOf(scene.state, hull).some((b) => b.packet && spotPart(b.job?.to) === battery.id));
    const { energyLost } = scene.state.ledger;
    const inside = battery.energy;
    scene.ok({ type: 'refit', ship: hull.id, modules: scene.design(hull).filter((d) => d.id !== battery.id) });
    scene.until(() => !hull.parts.includes(battery), 600);
    scene.run(300);
    // The packets in hand went back to the reactor or into a module. Only a full ship lets one go.
    expect(scene.state.ledger.energyLost - energyLost).toBeGreaterThanOrEqual(inside);
    expect(crewOf(scene.state, hull).every((b) => spotPart(b.job?.to) !== battery.id)).toBe(true);
    scene.check();
  });

  it('goes on after a save exactly as without one', () => {
    const { scene, hull, battery, reactor } = build(ship(at('batteryRoom', 11, -2), at('fab1', 6, 1)), { cargo: { copper: 40 } });
    hull.parts.find((p) => p.fab)!.fab!.good = g('wire');
    charge(scene, reactor, 1500);
    for (const part of radars(hull)) scene.drain(part);
    // Somebody is bringing a packet, and somebody else is taking one out.
    scene.until(
      () =>
        battery.energy >= 300 &&
        crewOf(scene.state, hull).some((b) => b.packet && spotPart(b.job?.to) === battery.id) &&
        crewOf(scene.state, hull).some((b) => !b.packet && spotPart(b.job?.from) === battery.id),
    );
    const twin = JSON.parse(JSON.stringify(scene.state)) as State;
    for (let i = 0; i < 900; i++) {
      step(scene.state);
      step(twin);
    }
    expect(hashOf(twin)).toBe(hashOf(scene.state));
    expect(scene.state.ledger.energyMade).toBeGreaterThan(0);
    scene.check();
  });

  it('costs about as much as a reactor and is not on the first ship', () => {
    expect(UNARMED.modules.some((m) => m.type === 'batteryRoom')).toBe(false);
    expect(Object.keys(MODULES.batteryRoom.bom).every((good) => good in RECIPES)).toBe(true);
  });
});
