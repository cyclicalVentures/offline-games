import { describe, expect, it } from 'vitest';
import {
  CELL, MINER, PRACTICE_STARTER, PROSPECTOR, STARTER, distance, inspect, type GameMode, type OwnShipView,
} from '../../src/games/belt-foundry/shared';
import { SHUTTLE } from '../../src/games/belt-foundry/shared/colony-practice';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { indexOf as g } from '../../src/games/belt-foundry/core/bag';
import { cargoOf, hullsOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch, openingOrder } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { oreIn, rockOf } from '../../src/games/belt-foundry/core/rocks';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { at } from './scene';

const match = (mode: GameMode, humans = 1, rivals = 0, practice = false) => newMatch({ mode, practice, seed: 7, match: 'opening',
  players: Array.from({ length: humans + rivals }, (_, i) => ({ name: 'P' + i, human: i < humans })) });
const clean = (s: State) => expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
const run = (s: State, n: number) => { for (let i = 0; i < n; i++) step(s); };
const ores = (s: State, id: number) => {
  const ore = oreIn(rockOf(s, id)!);
  return [ore[g.iron] > 0, ore[g.carbon] > 0];
};

it('gives a player one wheel that the reactor can feed and the crew can reach, and leaves the lesson ships alone', () => {
  expect(PRACTICE_STARTER.modules).toEqual(STARTER.modules.filter(m => m.type !== 'drill'));
  for (const { modules } of [MINER, SHUTTLE]) {
    expect(modules.filter(m => m.type === 'reactionWheel')).toHaveLength(1);
    const r = inspect(modules);
    expect(r.issues).toEqual([]);
    expect(r.demand).toBeLessThanOrEqual(r.output);
    expect(r.posts).toBeLessThanOrEqual(r.bots);
  }
});

it('keeps the wheel out of all four berths of the Prospector', () => {
  const berths = [at('fab1', -2, 1), at('largeStorage', -4, -4), at('fab2', -4, 3)];
  expect(inspect([...PROSPECTOR.modules, ...berths]).issues).toEqual([]);
  expect(inspect([...MINER.modules, ...berths]).issues).toEqual([]);
});

describe.each(['warp', 'colony'] as const)('%s opening order', mode => {
  it('sends each human miner to the nearest iron and carbon in sight, and nobody else', () => {
    const s = match(mode, 2, 2);
    for (const seat of [0, 1]) {
      const [miner, courier] = hullsOf(s, seat);
      expect(miner.route).toMatchObject([{ kind: 'mine', opening: true }]);
      const target = miner.route[0].target!;
      expect(ores(s, target)).toEqual([true, true]);
      const far = (id: number) => distance(miner.x, miner.y, rockOf(s, id)!.x, rockOf(s, id)!.y);
      const others = s.corps[seat].finds.filter(f => f.live && f.kind !== 'wreck' && ores(s, f.rock).every(Boolean));
      expect(others.some(f => f.rock === target)).toBe(true);
      for (const f of others) expect(far(target)).toBeLessThanOrEqual(far(f.rock));
      expect(courier.route).toEqual([]);
    }
    const wheels = (seat: number) => hullsOf(s, seat).flatMap(h => h.parts).filter(p => p.type === 'reactionWheel').length;
    for (const seat of [2, 3]) for (const h of hullsOf(s, seat)) expect(h.route).toEqual([]);
    expect([0, 1, 2, 3].map(wheels)).toEqual([1, 1, 0, 0]);
    expect(MINER.modules.slice(0, -1)).toEqual(PROSPECTOR.modules);
  });

  it('gets there on its own power, drills and brings both ores aboard', () => {
    const s = match(mode), [h] = s.hulls;
    const had = [...cargoOf(h)];
    for (let i = 0; i < 1500 && !(cargoOf(h)[g.iron] > had[g.iron] && cargoOf(h)[g.carbon] > had[g.carbon]); i++) step(s);
    expect(cargoOf(h)[g.iron]).toBeGreaterThan(had[g.iron]);
    expect(cargoOf(h)[g.carbon]).toBeGreaterThan(had[g.carbon]);
    expect(h.parts.find(p => p.type === 'reactionWheel')!.energy).toBeGreaterThan(0);
    clean(s);
  }, 30_000);

  it('gives way to any manual order and never comes back', () => {
    const s = match(mode), [h] = s.hulls;
    run(s, 20);
    expect(perform(s, 0, { type: 'move', ship: h.id, x: h.x + 40 * CELL, y: h.y, heading: null, queue: false })).toMatchObject({ ok: true });
    expect(h.route).toHaveLength(1);
    expect(h.route[0]).toMatchObject({ kind: 'move' });
    expect(h.route[0].opening).toBeUndefined();
    expect(perform(s, 0, { type: 'stop', ship: h.id })).toMatchObject({ ok: true });
    run(s, 200);
    expect(h.route).toEqual([]);
  });

  it('hands over to the first flight job, but a route the player extended still counts as manual', () => {
    const job = (ship: number) => ({ type: 'automate', ship, plan: { kind: 'mine', ore: 'iron', region: 0, to: null } } as const);
    const s = match(mode), [h] = s.hulls;
    run(s, 20);
    expect(perform(s, 0, job(h.id))).toMatchObject({ ok: true });
    run(s, 20);
    expect((viewFor(s, 0).ships[h.id] as OwnShipView).automation!.jobs).toMatchObject([{ active: true }]);
    const other = match(mode), [m] = other.hulls;
    expect(perform(other, 0, { type: 'move', ship: m.id, x: m.x, y: m.y + 60 * CELL, heading: null, queue: true })).toMatchObject({ ok: true });
    expect(perform(other, 0, job(m.id))).toMatchObject({ ok: true });
    expect(m.route.map(w => w.kind)).toEqual(['mine', 'move']);
    run(other, 20);
    expect((viewFor(other, 0).ships[m.id] as OwnShipView).automation!.jobs).toMatchObject([{ active: false, status: 'manualRoute' }]);
  });

  it('takes either ore when no rock has both, and stays put when there is neither', () => {
    const s = match(mode), [h] = s.hulls, [corp] = s.corps;
    corp.finds = corp.finds.filter(f => !ores(s, f.rock).every(Boolean));
    h.route = [];
    openingOrder(s, corp);
    const single = corp.finds.filter(f => f.live && ores(s, f.rock).some(Boolean));
    expect(h.route.map(w => single.some(f => f.rock === w.target))).toEqual(single.length ? [true] : []);
    corp.finds = corp.finds.filter(f => !ores(s, f.rock).some(Boolean));
    h.route = [];
    openingOrder(s, corp);
    expect(h.route).toEqual([]);
  });

  it('leaves the lesson to the player', () => {
    for (const h of match(mode, 1, 0, true).hulls) expect(h.route).toEqual([]);
  });
});

it('shows a guest their own opening order', async () => {
  const table = openTable();
  let s!: State;
  await table.start({ mode: 'colony', rivals: 0 }, state => { s = state; });
  const { id } = hullsOf(s, 1)[0];
  expect((table.guest.view!.ships[id] as OwnShipView).route).toMatchObject([{ kind: 'mine' }]);
});
