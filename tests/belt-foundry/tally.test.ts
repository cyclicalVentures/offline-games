/** What everybody sees when a match is over: counted while it happens, true to the unit and the cent, and secret until then. */
import { describe, expect, it } from 'vitest';
import { CELL, MODULES, isRaw, type Good, type Stock } from '../../src/games/belt-foundry/shared';
import { BATCHES, indexOf } from '../../src/games/belt-foundry/core/bag';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { planOf } from '../../src/games/belt-foundry/core/hull';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { reportOf, takeStock } from '../../src/games/belt-foundry/core/tally';
import { Scene, UNARMED } from './scene';
import { credits, endow, limit, quiet, settledDeal } from './settled';

const over = (state: State) => {
  state.result = { tick: state.tick, winners: [0], reason: 'project' };
  return reportOf(state)!;
};
const reload = (s: Scene) => {
  const again = Object.create(Scene.prototype) as Scene;
  return Object.assign(again, { state: JSON.parse(JSON.stringify(s.state)) as State });
};
const sum = (s: Stock) => Object.values(s).reduce((a, b) => a + b, 0);

describe('trades', () => {
  it('80 steel bought at 10, 30 of them sold at 14: earned 420, profit 120, 500 still in goods, 380 less money', () => {
    const { s, change } = settledDeal((s) => {
      // The ship lies at the depot, fetches a part of it, and the match is saved and loaded on the way.
      const hull = s.hull();
      const [depot] = s.state.world.stations;
      Object.assign(hull, { x: depot.x + depot.radius + 12 * CELL, y: depot.y, vx: 0, vy: 0 });
      s.strip(hull);
      s.ok({ type: 'transfer', from: 'depot', to: hull.id, goods: { steel: 40 } });
      const moved = () => s.state.corps[0].transfers.reduce((n, t) => n + t.moved, 0);
      s.until(() => moved() > 0 && s.state.corps[0].bots.some((b) => b.n));
      expect(tallyProblems(s.state)).toEqual([]);
      const again = reload(s);
      again.until(() => !again.state.corps[0].transfers.length && !again.state.corps[0].bots.some((b) => b.n));
      return again;
    });
    expect(change).toBe(credits(-380));
    expect(tallyProblems(s.state)).toEqual([]);
    const { tally, goods, worth } = over(s.state).companies[0];
    expect(tally).toMatchObject({ bought: { steel: 80 }, paid: { steel: credits(800) }, sold: { steel: 30 }, earned: { steel: credits(420) } });
    expect(tally).toMatchObject({ resold: { steel: 30 }, basis: { steel: credits(300) }, proceeds: { steel: credits(420) } });
    expect(tally!.proceeds.steel! - tally!.basis.steel!).toBe(credits(120));
    expect(tally).toMatchObject({ open: { steel: 50 }, openCost: { steel: credits(500) }, used: {}, peers: { units: 110, cash: credits(1220) } });
    // Each unit once, wherever it lies. At the last price those 50 are worth 700.
    expect(goods.steel).toBe(50);
    expect(worth.goods).toBeGreaterThanOrEqual(credits(700));
  });
  it('goods that are carried to the other station and sold there keep what they had cost, also when the match is saved on the way', () => {
    const { s, change } = settledDeal((s) => {
      const [from, to] = s.state.world.stations;
      const at = (s: Scene, { x, y, radius }: typeof from) => Object.assign(s.hull(), { x: x + radius + 12 * CELL, y, vx: 0, vy: 0, route: [] });
      const carry = (s: Scene, order: object) => {
        const busy = () => s.state.corps[0].transfers.length || s.state.corps[0].bots.some((b) => b.n);
        s.ok({ type: 'transfer', ...order } as never);
        s.until(() => !busy());
      };
      // The steel of the beginning is used up already. Otherwise that would go first.
      s.strip(at(s, from));
      const [corp] = s.state.corps;
      takeStock(s.state, corp, corp.tally!);
      carry(s, { from: 'depot', to: s.hull().id, goods: { steel: 40 } });
      expect(tallyProblems(s.state)).toEqual([]);
      const again = reload(s);
      // As if it had flown there.
      at(again, to);
      carry(again, { from: again.hull().id, to: 'depot', goods: { steel: 40 } });
      const held = again.state.accounts[0].stock.map((here) => here[indexOf.steel]);
      expect(held).toEqual([40, 40]);
      return again;
    }, 1);
    expect(change).toBe(credits(-380));
    expect([...problems(s.state), ...tallyProblems(s.state)]).toEqual([]);
    const { tally, goods } = over(s.state).companies[0];
    expect(tally).toMatchObject({ resold: { steel: 30 }, basis: { steel: credits(300) }, proceeds: { steel: credits(420) }, open: { steel: 50 }, openCost: { steel: credits(500) }, used: {} });
    expect(goods.steel).toBe(50);
  });
  it('what a company made or mined itself has no price it was bought at, and is not called a profit', () => {
    const s = new Scene({ players: 2 });
    quiet(s.state);
    endow(s.state, 0, 'steel', 20);
    limit(s, 1, 'buy', 'steel', 20, 14);
    limit(s, 0, 'sell', 'steel', 20, 14);
    const { tally } = over(s.state).companies[0];
    expect(tally).toMatchObject({ sold: { steel: 20 }, earned: { steel: credits(280) }, resold: {}, basis: {}, proceeds: {} });
  });
  it('what lies at the depot is what is sold, also with older goods of the same kind aboard', () => {
    const { s, change } = settledDeal((s) => s.give(s.hull(), { steel: 12 }));
    expect(change).toBe(credits(-380));
    // Given by hand, so nobody counted those.
    expect(tallyProblems(s.state)).toEqual([]);
    const { tally } = over(s.state).companies[0];
    expect(tally).toMatchObject({ basis: { steel: credits(300) }, proceeds: { steel: credits(420) }, openCost: { steel: credits(500) } });
  });
  it('the units that came first go first, and bought units that were used up are neither sold nor still there', () => {
    const s = new Scene({ players: 2 });
    quiet(s.state);
    s.strip(s.hull());
    endow(s.state, 1, 'wire', 40);
    limit(s, 1, 'sell', 'wire', 20, 10);
    limit(s, 0, 'buy', 'wire', 20, 10);
    limit(s, 1, 'sell', 'wire', 20, 12);
    limit(s, 0, 'buy', 'wire', 20, 12);
    // Five are gone, as if bots had built them in.
    s.state.accounts[0].stock[0][indexOf.wire] -= 5;
    limit(s, 1, 'buy', 'wire', 20, 15);
    limit(s, 0, 'sell', 'wire', 20, 15);
    const { tally } = over(s.state).companies[0];
    expect(tally).toMatchObject({ used: { wire: credits(50) }, basis: { wire: credits(150 + 60) }, proceeds: { wire: credits(300) }, open: { wire: 15 }, openCost: { wire: credits(180) } });
  });
});

describe('fights', () => {
  it('counts strength and rooms for both sides, and keeps a picture of the ship that fell', () => {
    const s = new Scene({ players: 2 });
    const hull = s.hull(1);
    const rooms = hull.parts.filter((p) => MODULES[p.type].group !== 'structure').length;
    const strength = hull.parts.reduce((n, p) => n + p.hp, 0);
    const parts = hull.parts.length;
    for (let i = 0; i < 40 && s.state.hulls.includes(hull) && hull.parts.length; i++)
      for (const part of [...hull.parts]) if (hull.parts.includes(part)) hurt(s.state, hull, part, 90, hull, 0);
    const [a, b] = [0, 1].map((seat) => over(s.state).companies[seat].tally!);
    expect(a.dealt).toBe(b.taken);
    expect(b.taken).toBeLessThanOrEqual(strength);
    expect(b.lost).toBe(rooms);
    expect(a.destroyed).toBe(rooms);
    expect([a.taken, a.lost, b.dealt, b.destroyed]).toEqual([0, 0, 0, 0]);
    expect(b.ships).toHaveLength(1);
    expect(b.ships[0]).toMatchObject({ name: hull.name, by: 0 });
    expect(b.ships[0].parts.length).toBeLessThanOrEqual(parts);
    expect(b.ships[0].parts.length).toBeGreaterThan(parts / 2);
    expect(over(s.state).companies[1].fleet).toEqual([]);
  });
});

describe('the whole match', () => {
  it('adds up between rivals over 14 minutes, with ore, parts, trades and money', () => {
    const state = newMatch({ match: 'tally', seed: 11, players: [0, 1].map((i) => ({ name: 'R' + i, human: false })) });
    // Batches that the factories of nobody finished, in units.
    let others = 0;
    const machines = () => state.firms!.flatMap(({ hull }) => planOf(hull).fabs.map((p) => ({ ...p.fab! })));
    for (let i = 0; i < 8400; i++) {
      const before = machines();
      step(state);
      machines().forEach(({ left }, k) => {
        const { good, left: was } = before[k];
        if (was && (!left || left > was)) others += BATCHES[good!]!.output;
      });
      if (state.tick % 600 === 0) expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
    }
    const start = state.ledger.cashStart / state.accounts.length;
    expect(start).toBeGreaterThan(0);
    const { companies } = over(state);
    for (const corp of state.corps) {
      const { tally, worth, fleet } = companies[corp.seat];
      const { gathered, made, earned, paid } = tally!;
      expect(sum(Object.fromEntries(Object.entries(gathered).filter(([k]) => isRaw(k as Good))))).toBeGreaterThan(50);
      expect(sum(made)).toBeGreaterThan(20);
      expect(fleet.length).toBeGreaterThan(0);
      expect(worth.ships).toBeGreaterThan(0);
      // Money only comes and goes by trades.
      expect(state.accounts[corp.seat].cash).toBe(newMatch({ match: 'tally', seed: 11, players: [{ name: 'x', human: false }] }).accounts[0].cash + sum(earned) - sum(paid));
    }
    // What the companies and the factories of nobody made is what the match made.
    const { produced } = state.ledger;
    const all = Object.values(companies).reduce((n, c) => n + sum(c.tally!.made), 0);
    expect(others).toBeGreaterThan(50);
    expect(all + others).toBe(produced.reduce((a, b) => a + b, 0));
  }, 60_000);
  it('is nobody’s business before the end, and looking at it changes nothing', () => {
    const s = new Scene({ players: 2 });
    expect(viewFor(s.state, 0)).not.toHaveProperty('report');
    expect(JSON.stringify(viewFor(s.state, 0))).not.toMatch(/gathered|openCost|tally/);
    s.state.result = { tick: 0, winners: [1], reason: 'project' };
    const before = JSON.stringify(s.state);
    const [a, b] = [0, 1].map((seat) => viewFor(s.state, seat).report);
    expect(a).toEqual(b);
    expect(Object.keys(a!.companies)).toEqual(['0', '1']);
    expect(JSON.stringify(s.state)).toBe(before);
  });
  it('a match from before says that it does not know, instead of zero', () => {
    const s = new Scene({ players: 2 });
    for (const corp of s.state.corps) delete corp.tally;
    const again = reload(s);
    again.run(50);
    expect(tallyProblems(again.state)).toEqual([]);
    const { tally, fleet, worth } = over(again.state).companies[0];
    expect(tally).toBeNull();
    expect(fleet[0].parts).toHaveLength(again.hull().parts.length);
    expect(worth.cash).toBeGreaterThan(0);
  });
  it('a new ship after a loss brings its cargo along', () => {
    const s = new Scene({ players: 2 });
    const hull = s.hull();
    for (const part of [...hull.parts]) if (hull.parts.includes(part)) hurt(s.state, hull, part, 1e6, hull);
    s.until(() => s.state.corps[0].reliefs, 2000);
    expect(tallyProblems(s.state)).toEqual([]);
    expect(UNARMED.modules.length).toBeGreaterThan(0);
    const { relief, tally } = over(s.state).companies[0];
    expect([relief, tally!.ships.length, tally!.ships[0].by]).toEqual([1, 1, null]);
  });
});
