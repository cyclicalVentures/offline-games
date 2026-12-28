import { describe, expect, it, vi } from 'vitest';
import {
  CELL,
  TURN,
  STARTER,
  TICK_RATE,
  inspect,
  strangersIn,
  type GameMode,
} from '../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { bag, pour } from '../../src/games/belt-foundry/core/bag';
import { peopleOn } from '../../src/games/belt-foundry/core/colony/folk';
import { hullsOf } from '../../src/games/belt-foundry/core/hull';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { streamSeed } from '../../src/games/belt-foundry/core/random';
import { makeAsteroid, oreIn } from '../../src/games/belt-foundry/core/rocks';
import { step } from '../../src/games/belt-foundry/core/step';
import { designs, readDesign, writeDesign } from '../../src/games/belt-foundry/ui/designs';
import { examplesFor, exampleDraft } from '../../src/games/belt-foundry/ui/examples';
import { validate } from '../../src/games/belt-foundry/ui/plan';
import { colonyMatch } from './colony/fixture';
import { shipAt } from './colony/people-ships';
import { Scene, UNARMED } from './scene';

const rooms = (key: string) =>
  examplesFor()
    .find((d) => d.key === key)!
    .pieces.map((m) => ({ ...m }));
const cases = (['warp', 'colony'] as GameMode[]).flatMap((mode) =>
  examplesFor(mode).map((d) => ({ ...d, mode })),
);

it('keeps originals separate from edited designs and enforces the Colony catalogue on open', () => {
  const memory: Record<string, string> = {};
  vi.stubGlobal(
    'localStorage',
    Object.assign(memory, {
      getItem: (k: string) => memory[k] ?? null,
      setItem: (k: string, v: string) => (memory[k] = v),
    }),
  );
  try {
    expect(examplesFor('warp').map((s) => s.key)).toEqual(['miner', 'freighter', 'factory', 'escort']);
    expect(examplesFor('colony')).toHaveLength(5);
    expect(exampleDraft('shuttle', 'warp')).toBeUndefined();
    const saved = writeDesign({ name: 'Miner', id: 'mine', pieces: STARTER.modules });
    const copy = exampleDraft('miner', 'warp')!;
    expect(copy.name).toBe('Miner 2');
    expect(designs()).toEqual([saved]);
    const original = rooms('miner');
    copy.pieces[0].x++;
    writeDesign(copy);
    expect(readDesign('mine')).toEqual(saved);
    expect(readDesign(copy.id)?.pieces).toEqual(copy.pieces);
    expect(rooms('miner')).toEqual(original);
  } finally {
    vi.unstubAllGlobals();
  }
});

describe('normal construction from a supplied yard', () => {
  it.each(cases)(
    '$mode builds $name and pays the displayed bill',
    ({ mode, name, pieces }) => {
      const { report, problem } = validate(pieces, 'ship');
      expect(problem).toBe('');
      expect(report.issues).toEqual([]);
      expect(report.handling.ahead).toBeGreaterThan(0);
      expect(report.handling.astern).toBeGreaterThan(0);
      expect(strangersIn(mode, pieces)).toEqual([]);
      const state = colonyMatch({ seats: 1, mode, seed: 11 });
      const yard = shipAt(state, 0, rooms('freighter'), report.bom);
      const result = perform(state, 0, {
        type: 'buildShip',
        near: yard.id,
        x: yard.x + 30 * CELL,
        y: yard.y,
        heading: 0,
        blueprint: { name, modules: pieces },
      });
      expect(result).toMatchObject({ ok: true });
      const hull = hullsOf(state, 0).at(-1)!;
      expect(hull.ghosts.length).toBeGreaterThan(0);
      for (let i = 0; i < 5000 && hull.ghosts.length; i++) step(state);
      expect(hull.ghosts).toHaveLength(0);
      expect(hull.foundation).toBe(false);
      expect(hull.parts).toHaveLength(pieces.length);
      const actual = hull.parts.reduce((sum, p) => {
        pour(sum, p.made);
        return sum;
      }, bag({}));
      expect(actual).toEqual(bag(report.bom));
      expect(inspect(hull.parts).operational).toBe(true);
      expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
    },
    60000,
  );
});

it('mines iron and brings it through the airlock', () => {
  const scene = new Scene();
  const hull = scene.ship(rooms('miner'));
  Object.assign(hull, { x: 0, y: 400 * CELL, heading: 0 });
  const { state } = scene;
  const rock = makeAsteroid(
    { rock: streamSeed(5, 'rock') },
    'rock',
    state.nextBody++,
    40 * CELL,
    hull.y,
    6,
    0.9,
    { iron: 1 },
  );
  state.rocks.push(rock);
  pour(state.ledger.start, oreIn(rock));
  scene.run(2);
  scene.ok({ type: 'mine', ship: hull.id, rock: rock.id, queue: false });
  scene.until(() => scene.stock(hull, 'iron') > 0, 1800);
  expect(hull.touched).toBeNull();
});

it('moves a loaded freighter and delivers its cargo to another ship', () => {
  const scene = new Scene();
  const hull = scene.ship(rooms('freighter'), { cargo: { steel: 100 } });
  const receiver = scene.ship(rooms('miner'));
  Object.assign(hull, { x: 0, y: 400 * CELL, heading: 0 });
  Object.assign(receiver, { x: 135 * CELL, y: hull.y, heading: 0 });
  scene.ok({ type: 'move', ship: hull.id, x: 110 * CELL, y: hull.y, heading: 0, queue: false });
  scene.until(() => !hull.route.length, 1800);
  expect(hull.x).toBeGreaterThan(109 * CELL);
  scene.ok({ type: 'transfer', from: hull.id, to: receiver.id, goods: { steel: 100 } });
  scene.until(() => scene.stock(receiver, 'steel') === 100);
  expect(scene.stock(hull, 'steel')).toBe(0);
});

it('fabricates a batch of steel from iron and carbon', () => {
  const scene = new Scene();
  const hull = scene.ship(rooms('factory'), { cargo: { iron: 6, carbon: 2 } });
  scene.ok({
    type: 'setRecipe',
    ship: hull.id,
    module: scene.part(hull, 'fab1').id,
    good: 'steel',
    limit: 6,
  });
  scene.until(() => scene.stock(hull, 'steel') === 6);
  expect(scene.stock(hull, 'iron') + scene.stock(hull, 'carbon')).toBe(0);
});

it('staffs the escort and hits an opposing ship with its beam', () => {
  const scene = new Scene({ players: 2 });
  const mine = scene.ship(rooms('escort'));
  const other = scene.ship(UNARMED.modules, { seat: 1 });
  Object.assign(mine, { x: 0, y: 300 * CELL, heading: 0 });
  Object.assign(other, { x: 26 * CELL, y: mine.y, heading: TURN / 2 });
  for (const h of scene.state.hulls) h.stance = 'hold';
  scene.run(80);
  scene.ok({ type: 'attack', ship: mine.id, target: other.id, module: scene.part(other, 'command').id });
  scene.until(() => scene.state.shots.some((s) => s.weapon === 'beam' && s.result === 'hit'), 400);
});

it('takes two paying passengers from exchange to Colony alive', () => {
  const state = colonyMatch({ seed: 11, seats: 1, minutes: 50 });
  const { people, station } = state.colony!;
  const score = people.tallies[0];
  const wait = (test: () => boolean, max: number) => {
    for (let i = 0; i < max && !test() && !state.result; i++) step(state);
    expect(test(), 'tick ' + state.tick).toBe(true);
  };
  // Use the same trading window as the other paid flight checks. The first
  // waiting pair on this seed reaches the colony when no fare is offered.
  wait(
    () =>
      state.tick >= 12 * 60 * TICK_RATE &&
      people.list.filter((p) => p.at.on === 'exchange' && p.at.station === 0).length >= 2,
    10000,
  );
  const hull = shipAt(state, 0, rooms('shuttle'), { food: 40, water: 100 });
  const ship = hull.id;
  for (let i = 0; i < 300; i++) step(state);
  expect(perform(state, 0, { type: 'board', ship, count: 2 })).toMatchObject({ ok: true });
  wait(
    () =>
      peopleOn(state, hull).length === 2 &&
      !people.list.some((p) => p.owner === 0 && p.errand?.do === 'board'),
    1800,
  );
  expect(perform(state, 0, { type: 'visitDepot', ship, station, queue: false })).toMatchObject({ ok: true });
  wait(() => !hull.route.length, 10000);
  expect(peopleOn(state, hull)).toHaveLength(2);
  expect(perform(state, 0, { type: 'disembark', ship, people: null, least: null })).toMatchObject({
    ok: true,
  });
  wait(() => score.delivered === 2, 1800);
  expect(score.fares).toBeGreaterThan(0);
  expect(score.dead).toBe(0);
  expect(peopleOn(state, hull)).toHaveLength(0);
  expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
}, 90000);
