import { describe, expect, it } from 'vitest';
import { COLONY_RECIPES, GOODS, MODULES, RECIPES, goodsIn, parseCommand, type GameMode } from '../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { indexOf as g } from '../../src/games/belt-foundry/core/bag';
import { runTown, townView } from '../../src/games/belt-foundry/core/colony/town';
import { runFreight } from '../../src/games/belt-foundry/core/freight';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { along, park, shipAt } from './colony/people-ships';

const game = (mode: GameMode = 'colony', seats = 1) => newMatch({
  seed: 11, match: 'supply', mode, recipes: 2, players: Array.from({ length: seats }, (_, i) => ({ name: 'P' + i, human: true })),
});
function clean(state: State) {
  expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
}
function commerce(s: State, until: number) {
  while (s.tick < until) {
    s.tick++;
    runFreight(s);
    runTown(s, s.colony!);
  }
}
const inputs = RECIPES.niu.inputs;
const machine = along(['command', 'reactor', 'quarters', 'largeStorage', 'fab3']);
const order = { type: 'produce', kind: 'make', good: 'niu', qty: 1 } as const;

describe('Neural Intelligence Units', () => {
  it('keeps the saved indices and separates a Warp recipe from a Colony delivery', () => {
    const s = game();
    expect(GOODS.slice(20)).toEqual(['water', 'food', 'cultures', 'lattice', 'niu']);
    expect(goodsIn('warp')).toContain('niu');
    expect(goodsIn('warp')).not.toContain('lattice');
    expect(MODULES.automationCore.bom).toEqual({ steel: 8, wire: 4, wafer: 2, control: 2, niu: 1 });
    expect(COLONY_RECIPES.niu).toEqual({ lattice: 1, control: 2, wafer: 4 });
    const h = shipAt(s, 0, machine, inputs);
    const ship = h.id;
    const module = h.parts.find(p => p.type === 'fab3')!.id;
    expect(perform(s, 0, { ...order, ship })).toMatchObject({ ok: false, code: 'notInMode' });
    expect(perform(s, 0, { type: 'setRecipe', ship, module, good: 'niu', limit: 1 })).toMatchObject({ ok: false, code: 'notInMode' });
    expect(cargoOf(h)[g.niu]).toBe(0);
    clean(s);
  });

  it('actually fabricates one non-circular Warp batch through the production command', () => {
    const s = game('warp');
    const h = shipAt(s, 0, machine, inputs);
    const command = parseCommand({ ...order, ship: h.id })!;
    expect(command).toEqual({ ...order, ship: h.id });
    expect(perform(s, 0, command)).toMatchObject({ ok: true });
    for (let i = 0; i < 1800 && !cargoOf(h)[g.niu]; i++) step(s);
    expect(cargoOf(h)[g.niu]).toBe(1);
    expect(s.corps[0].tally!.made[g.niu]).toBe(1);
    for (const k of Object.keys(inputs) as (keyof typeof inputs)[]) expect(cargoOf(h)[g[k]]).toBe(0);
    expect(perform(s, 0, { ...order, good: 'water', ship: h.id })).toMatchObject({ ok: false, code: 'notInMode' });
    clean(s);
  }, 30000);

  it('pays out of real maker cash, survives mid-transit restore, and quotes only landed inventory at cost plus margin', () => {
    const s = game('colony', 4);
    const { town, station } = s.colony!;
    const origin = s.accounts[town.account];
    const before = s.accounts.map(a => a.cash);
    expect(origin.stock[station][g.niu]).toBe(2);
    expect(origin.stock[station][g.lattice]).toBe(2);
    expect(s.ledger.start[g.niu]).toBe(2);
    commerce(s, 1);
    const due = Math.min(...s.freight.trips.map(t => t.due));
    const paid = 65084;
    expect(s.freight.trips).toHaveLength(2);
    for (const { owner } of town.electronics!.carriers) {
      expect(s.accounts[owner].cash).toBe(before[owner] - paid);
      expect(s.accounts[owner].incoming).toBe(1);
    }
    expect(origin.cash).toBe(before[town.account] + 2 * paid);
    expect(s.ledger.stations[station].taken[g.niu]).toBe(2);
    expect(s.books[g.niu].asks).toEqual([]);
    commerce(s, 900);
    const restored: State = JSON.parse(JSON.stringify(s));
    commerce(restored, due - 1);
    expect(restored.books[g.niu].asks).toEqual([]);
    commerce(restored, due + 10);
    commerce(s, due + 10);
    expect(restored.accounts).toEqual(s.accounts);
    const [ask] = restored.books[g.niu].asks;
    expect(ask.limit).toBe(72895);
    const cash = restored.accounts[0].cash;
    expect(perform(restored, 0, { type: 'placeOrder', station: ask.station, good: 'niu', qty: 2, kind: 'market', side: 'buy',
      limit: null, maxSpend: cash, stop: null })).toMatchObject({ ok: true, made: { filled: 1, cash: ask.limit } });
    expect(restored.accounts[0].cash).toBe(cash - ask.limit!);
    expect(restored.accounts[0].stock[ask.station][g.niu]).toBe(1);
    expect(restored.accounts[ask.owner].cash).toBe(before[ask.owner] + ask.limit! - paid);
    clean(restored);
  });

  it('protects life support, pauses work with no staff and never replaces missing electronic inputs', () => {
    const s = game();
    const { town, station } = s.colony!;
    const origin = s.accounts[town.account], stock = origin.stock[station];
    const census = s.ledger;
    commerce(s, 1);
    const paid = origin.cash;
    origin.cash = 0;
    commerce(s, 300);
    expect(town.electronics!.job).toBeNull();
    origin.cash = paid;
    town.people = 0;
    commerce(s, 600);
    expect(town.electronics!.job).toBeNull();
    town.people = 1;
    const water = stock[g.water];
    stock[g.water] = 1;
    commerce(s, 900);
    expect(town.electronics!.job).toBeNull();
    stock[g.water] += water - 1;
    commerce(s, 1200);
    expect(town.electronics!.job?.good).toBe(g.niu);
    const done = town.electronics!.job!.done;
    town.people = 0;
    commerce(s, 1250);
    expect(town.electronics!.job!.done).toBe(done);
    town.people = 1;
    commerce(s, 3000);
    expect(census.produced[g.niu]).toBe(1);
    expect(census.consumed[g.wafer]).toBe(4);
    expect(census.consumed[g.control]).toBe(2);
    expect(census.consumed[g.lattice]).toBe(1);
    expect(townView(s, s.colony!).quotes.asks.niu).toEqual([[65084, 1]]);
    expect(census.produced[g.lattice]).toBe(0);
    clean(s);
  });

  it('requires actual bots at the Colony and charges for a directly collected processor', () => {
    const s = game();
    const { town, station } = s.colony!;
    const ship = s.hulls[0];
    commerce(s, 1800);
    park(s, ship, station);
    const receipt = perform(s, 0, { type: 'deal', good: 'niu', ship: ship.id, side: 'buy', qty: 1, limit: 65084 });
    expect(receipt).toMatchObject({ ok: true });
    expect(cargoOf(ship)[g.niu]).toBe(0);
    for (let i = 0; i < 600 && !cargoOf(ship)[g.niu]; i++) step(s);
    expect(cargoOf(ship)[g.niu]).toBe(1);
    expect(town.dealings[0].paid).toBe(65084);
    expect(town.dealings[0].bought[g.niu]).toBe(1);
    clean(s);
  }, 30000);
});
