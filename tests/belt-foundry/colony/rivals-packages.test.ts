import { describe, expect, it, vi } from 'vitest';
import { hashOf, problems } from '../../../src/games/belt-foundry/core/audit';
import { CHOICES, OPTIONS, bundle, optionBy, placesOf, planOf, shipOf } from '../../../src/games/belt-foundry/core/rivals/colony/design';
import type { ColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import { PACKAGES, find, foundBy, helped, isFound, isGuard } from '../../../src/games/belt-foundry/core/rivals/colony/packages';
import { program } from '../../../src/games/belt-foundry/core/rivals/colony/program';
import { read, strainOf } from '../../../src/games/belt-foundry/core/rivals/colony/read';
import { colonySurvey } from '../../../src/games/belt-foundry/core/rivals/colony/survey';
import { KEEPS, gainOf, invest } from '../../../src/games/belt-foundry/core/rivals/colony/yard';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import { COLONY_STARTER, GOOD_INFO, MODULES, inspect, type ModuleDef } from '../../../src/games/belt-foundry/shared';
import { colonyMatch, reopened } from './fixture';

vi.setConfig({ testTimeout: 60_000 });

/** Rooms that rivals of a colony find places for by themselves, beside the steps of their plan. */

const GROWN: readonly string[][] = [
  [],
  ['more bunks'],
  ['second drill'],
  ['second drill', 'more storage', 'an engine'],
  ['second drill', 'second fabricator', 'more storage', 'cabins'],
  ['a shield', 'big hold', 'more berths', 'second engine', 'third crew'],
  ['a liner', 'rec hall', 'second drill', 'second fabricator', 'fabricator II', 'big hold', 'a shield'],
];
const grown = (steps: readonly string[]) => bundle(steps, new Set());

describe('packages of rooms', () => {
  it('are ships that can be built and fly, one step after the other, whatever stands already', () => {
    let found = 0;
    for (const steps of GROWN) {
      const names = grown(steps);
      const kept = placesOf(new Set(names));
      for (const { rooms } of PACKAGES) {
        const more = find(shipOf(names), rooms, kept);
        if (!more) continue;
        found++;
        more.forEach((_, i) => {
          const layout = inspect(shipOf([...names, ...more.slice(0, i + 1)]));
          expect(layout.issues, `${steps} with ${more.slice(0, i + 1)}`).toEqual([]);
        });
        // It has everything that was asked for.
        const types = more.flatMap((n) => foundBy(n)!.modules.map((m) => m.type));
        for (const type of rooms) expect(types.filter((t) => t === type).length).toBeGreaterThanOrEqual(rooms.filter((t) => t === type).length);
      }
    }
    expect(found).toBeGreaterThan(PACKAGES.length * 5);
  });
  it('leave the places free that people and engines need later', () => {
    const names = grown(['second drill']);
    for (const { rooms } of PACKAGES) {
      const more = find(shipOf(names), rooms, placesOf(new Set(names)));
      if (!more) continue;
      const later = grown(['more cabins', 'an engine']).filter((n) => !names.includes(n));
      expect(inspect(shipOf([...names, ...more, ...later])).buildable, `${rooms}`).toBe(true);
    }
  });
  it('bring the reactors and bunks that they need', () => {
    for (const steps of GROWN)
      for (const { rooms } of PACKAGES) {
        const ship = shipOf(grown(steps));
        const before = strainOf(ship);
        const all = helped(ship, rooms);
        expect(all.length - rooms.length).toBeLessThanOrEqual(3);
        const after = strainOf([...ship, ...all.map((type) => ({ type, x: 0, y: 0, rot: (MODULES[type] as ModuleDef).thrust ? (2 as const) : (0 as const) }))]);
        if (all.length - rooms.length < 3) expect(after.power).toBeGreaterThanOrEqual(Math.min(0.95, before.power) - 1e-9);
      }
  });
  it('are found again by their name, and other names are no package', () => {
    const [name] = find(COLONY_STARTER.modules, ['drill'], [])!.slice(-1);
    expect(isFound(name)).toBe(true);
    expect(planOf([name]).at(-1)!.modules).toEqual(foundBy(name)!.modules);
    expect(foundBy('@nothing:1,2,0')).toBeNull();
    expect(foundBy('@drill:1,2')).toBeNull();
    expect(foundBy('second drill')).toBeNull();
    // A name that this version does not know is left out, as it always was.
    expect(planOf(['more bunks', 'gone', '@drill:1']).map((s) => s.name)).toEqual(['the first ship', 'more bunks']);
    expect(isGuard('a gun') && isGuard('@cannon:1,2,0') && !isGuard(name)).toBe(true);
  });
  it('do not change the plan of a ship without them', () => {
    for (const o of OPTIONS) {
      const names = grown([o.name]);
      expect(planOf(names).map((s) => s.name)).toEqual(['the first ship', ...names]);
      expect(inspect(shipOf(names)).buildable, o.name).toBe(true);
      expect(optionBy(o.name)).toBe(o);
    }
  });
});

describe('what rooms are worth', () => {
  // Bunks, power and a Drill II for 400 credits that earn 75 credits a minute more from the fifth minute on.
  const gain = (minutes: number) => gainOf((75 * 100) / 60, (minutes - 5) * 60, 400 * 100, 1) / 100;
  it('is counted to the end of the match, and not to the end of a look ahead', () => {
    expect(gain(10)).toBeCloseTo(-25);
    expect(gain(15)).toBeCloseTo(350);
    expect(gain(8)).toBeCloseTo(-175);
  });
});

describe('when a rival takes a package', () => {
  // A company that has built its second drill, with money from the colony, so that no cent appears from nowhere.
  const state = colonyMatch({ seed: 5, minutes: 30, humans: 0, seats: 1 });
  while (state.tick < 600) step(state);
  const { mind: owner } = state.corps[0] as { mind: ColonyMind };
  const two = grown(['second drill']);
  state.accounts[0].cash += 300_000;
  state.accounts[state.colony!.town.account].cash -= 300_000;
  owner.colony.chosen.push(...two.filter((n) => !owner.colony.chosen.includes(n)));
  owner.colony.since = state.tick;
  const stands = () => {
    const s = colonySurvey(viewFor(state, 0), structuredClone(owner));
    return s?.done.has('second drill') && !Object.keys(s.ship.ghosts).length;
  };
  while (state.tick < 4000 && !stands()) step(state);
  const has = [...owner.colony.chosen];
  const names = find(shipOf(has), ['bigDrill'], placesOf(new Set(has)))!;
  const liked = { names: names.join('+'), gain: 50_000 };
  const view = viewFor(state, 0);
  /** Lets a rival think until it has been through its plan and all packages, and says what it wants. Somebody buys any amount of ore for twice its usual price. */
  const decides = (left: number, colony: Partial<ColonyMind['colony']> = {}, deep = 4000) => {
    const mind = structuredClone(owner);
    Object.assign(mind.colony, { look: CHOICES.length, turn: PACKAGES.length, yard: {}, open: 0, ...colony });
    const s = colonySurvey(view, mind)!;
    const seen = read(view, mind, s.ship, s, left);
    const bids = { ...seen.bids, ...Object.fromEntries((['iron', 'copper', 'carbon', 'silica', 'ice'] as const).map((g) => [g, [[GOOD_INFO[g].reference * 2, deep]]])) } as typeof seen.bids;
    const facts = { ...seen, bids, cash: 500_000 };
    invest(s, facts, program(facts));
    return mind.colony;
  };
  it('it is still worth it when it looks again, with all of the time that is left', () => {
    expect(decides(1500, { liked }).chosen).toEqual([...has, ...names]);
    // A few minutes before the end the same rooms at the same prices bring nothing.
    const late = decides(300, { liked });
    expect(late.chosen).toEqual(has);
    expect(late.liked).toBeUndefined();
  });
  it('somebody buys what it digs', () => {
    expect(decides(1500, { liked }, 1).chosen).toEqual(has);
  });
  it('never at the first look', () => {
    const first = decides(1500, { turn: PACKAGES.findIndex(({ rooms }) => rooms.join() === 'bigDrill') });
    expect(first.chosen).toEqual(has);
    expect(first.liked!.names).toBe(liked.names);
  });
  it('its plan has nothing to offer, for that comes first and at once', () => {
    const plan = decides(1500, { liked, yard: { 'more storage': 30_000 } });
    expect(plan.chosen).toEqual([...has, 'more storage']);
    expect(plan.liked).toBeUndefined();
  });
  it('it does not think about more than a few of them at once', () => {
    const { look, turn } = decides(1500, { turn: 0 });
    expect(turn).toBeLessThanOrEqual(3);
    expect(look).toBeLessThanOrEqual(CHOICES.length + 1);
    expect(KEEPS.price).toBe(0);
  });
});

describe('a package in a match', () => {
  it('is bought at the exchange, carried and built like any other room, and a save in the middle changes nothing', () => {
    const state = colonyMatch({ seed: 5, minutes: 30, humans: 0, seats: 1 });
    while (state.tick < 600) step(state);
    const { colony, ship } = state.corps[0].mind as ColonyMind;
    // The money comes from the colony, so that no cent appears from nowhere.
    state.accounts[0].cash += 300_000;
    state.accounts[state.colony!.town.account].cash -= 300_000;
    const chosen = grown(['second drill']).filter((n) => !colony.chosen.includes(n));
    const all = [...colony.chosen, ...chosen];
    const more = find(shipOf(all), ['bigDrill'], placesOf(new Set(all)))!;
    colony.chosen.push(...chosen, ...more);
    colony.since = state.tick;
    const has = () => state.hulls.find((h) => h.id === ship)!.parts.some((p) => p.type === 'bigDrill');
    let twin: ReturnType<typeof reopened> | null = null;
    while (state.tick < 6000 && !has()) {
      step(state);
      if (state.tick === 1200) twin = reopened(state);
      else if (twin) step(twin);
      // No unit and no cent appears from nowhere.
      if (state.tick % 100 === 0) expect(problems(state)).toEqual([]);
    }
    expect(has()).toBe(true);
    expect(hashOf(twin!)).toBe(hashOf(state));
  });
});
