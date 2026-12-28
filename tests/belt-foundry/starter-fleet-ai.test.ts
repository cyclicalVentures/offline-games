import { describe, expect, it } from 'vitest';
import { indexOf, total } from '../../src/games/belt-foundry/core/bag';
import { put } from '../../src/games/belt-foundry/core/store';
import { startTallies } from '../../src/games/belt-foundry/core/tally';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { decide } from '../../src/games/belt-foundry/core/rivals';
import { decideColony } from '../../src/games/belt-foundry/core/rivals/colony';
import { ferry } from '../../src/games/belt-foundry/core/rivals/courier';
import { give, PACE } from '../../src/games/belt-foundry/core/rivals/purse';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { newColonyMind } from '../../src/games/belt-foundry/core/rivals/colony/mind';
import { colonySurvey } from '../../src/games/belt-foundry/core/rivals/colony/survey';
import { fleetOf, newMind, survey, type Mind } from '../../src/games/belt-foundry/core/rivals/survey';

function start(mode: 'warp' | 'colony') {
  const state = newMatch({ match: 'fleet', players: [{ name: 'Rival', human: false }], seed: 11, mode, minutes: 30 });
  const view = viewFor(state, 0);
  const fleet = fleetOf(view, newMind())!;
  const miner = fleet.id;
  const boat = fleet.courier!.id;
  return { state, view, miner, boat };
}

describe('issued fleet assignments', () => {
  it.each(['warp', 'colony'] as const)('keeps the miner in charge and the Courier out of combat in %s', mode => {
    const { view, miner, boat } = start(mode);
    const mind = newColonyMind();
    mind.ship = boat;
    const s = mode === 'warp' ? survey(view, mind)! : colonySurvey(view, mind)!;
    expect(s.id).toBe(miner);
    expect(s.guard).toBeNull();
    expect(s.courier?.id).toBe(boat);
    expect(s.courier?.ship.crew.bots).toBe(4);
    expect(s.ship.crew.bots).toBe(10);
    expect(s.ship.cargo.stock).toMatchObject({ steel: 68, wire: 14, polymer: 10, wafer: 8 });
    expect(s.courier?.ship.cargo.stock).toEqual({ steel: 12, wire: 6 });
    expect(view.me.cash).toBe(100000);
  });

  it('uses the private marker, preserving other escorts and a lone survivor', () => {
    const { view, miner, boat } = start('warp');
    const mind = newMind();
    const { ship } = fleetOf(view, mind)!.courier!;
    const escort = boat + 100;
    view.ships[escort] = { ...ship, courier: undefined };
    expect(fleetOf(view, mind)?.guard?.id).toBe(escort);
    delete view.ships[escort];
    delete view.ships[miner];
    expect(fleetOf(view, mind)).toMatchObject({ id: boat, guard: null, courier: null });
    view.ships[escort] = { ...ship, courier: undefined };
    delete ship.courier;
    mind.ship = escort;
    expect(fleetOf(view, mind)).toMatchObject({ id: escort, guard: { id: boat }, courier: null });
  });

  it('does not transfer steel to an unarmed Courier as Warden ammunition', () => {
    const { state, miner, boat } = start('warp');
    let peak = 0;
    for (let i = 0; i < 900; i++) {
      step(state);
      if (state.tick % 20) continue;
      const ship = viewFor(state, 0).ships[boat];
      if (!ship?.own) throw Error('lost Courier');
      peak = Math.max(peak, ship.cargo.stock.steel ?? 0);
    }
    expect(peak).toBeLessThanOrEqual(12);
    expect((state.corps[0].mind as Mind).ship).toBe(miner);
    expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  });
});

describe('one rival budget, two hulls', () => {
  it('counts the Courier as an ordinary command and respects held goods, bids, supplies and space', () => {
    const { state, boat, miner } = start('colony');
    for (let i = 0; i < 120; i++) step(state);
    const mind = newColonyMind();
    const s = colonySurvey(viewFor(state, 0), mind)!;
    const ship = s.courier!.ship;
    // Exercise the dispatch boundary independent of the distance to this seed's first mine.
    Object.assign(ship, { route: [], still: true });
    Object.assign(s.ship, { activity: 'mining' });
    ship.near.ships = [miner];
    s.ship.near.station = null;
    s.view.me.transfers = {};
    s.steps = [];
    s.ship.cargo.stock = { ice: 100, silica: 80 };
    s.ship.cargo.held = { silica: 20 };
    s.view.market.silica.bids = [[800, 9]];
    const order = () => give(mind, () => ferry(s, { silica: 45 }), 1);
    expect(order()).toEqual([]);
    s.view.market.silica.bids = [[800, 14], [100, 100]];
    const used = ship.cargo.used;
    ship.cargo.used = ship.cargo.slots;
    expect(order()).toEqual([]);
    ship.cargo.used = used;
    const cap = s.view.me.depot.capacity;
    s.view.me.depot.capacity = 0;
    expect(order()).toEqual([]);
    s.view.me.depot.capacity = cap;
    mind.purse.have = PACE.each;
    expect(order()).toEqual([]);
    mind.purse.have = 2 * PACE.each;
    expect(order()).toEqual([{ type: 'transfer', from: miner, to: boat, goods: { silica: 14 } }]);
    expect(mind.purse.have).toBe(PACE.each);
    mind.purse.have = 2 * PACE.each;
    expect(order()).toEqual([]);
  });

  it('moves the current build shortage to the mining ship with the normal Warp start', () => {
    const { state, boat, miner } = start('warp');
    let supplied = false;
    for (let i = 0; i < 500; i++) {
      step(state);
      if (state.tick % 20) continue;
      const v = viewFor(state, 0);
      const main = v.ships[miner];
      if (main.own && main.activity === 'mining' && Object.values(v.me.transfers).some(t => t.from === boat && t.to === miner)) supplied = true;
    }
    const ship = viewFor(state, 0).ships[boat];
    if (!ship.own) throw Error('lost Courier');
    expect(supplied).toBe(true);
    expect(ship.cargo.stock.wire ?? 0).toBeLessThan(6);
    expect(total(state.corps[0].tally!.gathered)).toBeGreaterThan(0);
    expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  });

  it.each(['warp', 'colony'] as const)('stages and sells actual cargo in %s while the Prospector keeps working', mode => {
    const { state, miner, boat } = start(mode);
    // Warp normally reserves its ore for the project. This fixture starts with one additional accounted stack.
    // The Colony uses unmodified opening inventory and has to mine, collect and transfer its own load.
    if (mode === 'warp') {
      const store = state.hulls.find(h => h.id === boat)!.parts.find(p => p.store)!;
      expect(put(store, indexOf.silica, 20)).toBe(20);
      state.ledger.start[indexOf.silica] += 20;
      startTallies(state);
    }
    const corp = state.corps[0];
    let parallel = false;
    let staged = 0;
    let resumed: typeof state | undefined;
    for (let i = 0; i < (mode === 'warp' ? 800 : 1600); i++) {
      step(state);
      if (resumed) step(resumed);
      if (state.tick % 20) continue;
      const v = viewFor(state, 0);
      const main = v.ships[miner];
      if (!main.own) throw Error('lost Prospector');
      for (const t of Object.values(v.me.transfers)) {
        if (t.from === boat && t.to === 'depot' && t.sale?.good === 'silica') {
          staged = t.sale.qty;
          if (!resumed) resumed = JSON.parse(JSON.stringify(state));
          if (mode === 'warp' && main.activity === 'mining') parallel = true;
        }
        if (mode === 'colony' && t.from === miner && t.to === boat && main.activity === 'mining') parallel = true;
      }
    }
    expect(parallel).toBe(true);
    expect(staged).toBeGreaterThan(0);
    expect(total(corp.tally!.gathered)).toBeGreaterThan(0);
    if (mode === 'colony') expect(corp.tally!.gathered[indexOf.silica]).toBeGreaterThanOrEqual(staged);
    const fills = Object.values(viewFor(state, 0).me.fills).filter(f => f.side === 'sell' && f.good === 'silica');
    const first = fills.filter(f => f.order === fills[0].order);
    expect(first.reduce((n, f) => n + f.qty, 0)).toBe(staged);
    expect(first.reduce((n, f) => n + f.qty * f.price, 0)).toBeGreaterThan(0);
    expect(hashOf(resumed!)).toBe(hashOf(state));
    expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  });
});

it.each(['warp', 'colony'] as const)('can mine with the remaining Courier kit in %s and never orders a drill it cannot pay for', mode => {
  // Take the primary out of the planner's view. Use a human seat so the host only runs the decisions under test.
  const state = newMatch({ match: 'lone', seed: 11, mode, players: [{ name: 'A', human: true }], minutes: 30 });
  const { id, courier } = fleetOf(viewFor(state, 0), newMind())!;
  const mind = newColonyMind();
  const plan = (v: ReturnType<typeof viewFor>) => {
    delete v.ships[id];
    return mode === 'warp' ? decide(v, mind) : decideColony(v, mind, 18000);
  };
  const empty = viewFor(state, 0);
  const h = empty.ships[courier!.id];
  if (!h.own) throw Error('lost Courier');
  h.cargo.held = { wire: 1 };
  expect(plan(empty).filter(c => c.type === 'mine' || c.type === 'refit')).toEqual([]);
  Object.assign(mind, newColonyMind());
  let builds = 0;
  for (let t = 1; t <= 830; t++) {
    step(state);
    if (t % 20) continue;
    for (const command of plan(viewFor(state, 0))) {
      if (command.type === 'refit') {
        builds++;
        expect(command.modules.filter(m => m.id === null).map(m => m.type)).toEqual(['drill']);
      }
      expect(perform(state, 0, command)).toMatchObject({ ok: true });
    }
  }
  expect(builds).toBe(1);
  expect(total(state.corps[0].tally!.gathered)).toBeGreaterThan(0);
  expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
});
