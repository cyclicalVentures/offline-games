import { expect, it } from 'vitest';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { newColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony';
import { FIRST, OPTIONS, shipOf } from '../../../src/games/belt-foundry/core/rivals/colony/design';
import { apply, model, plan, root } from '../../../src/games/belt-foundry/core/rivals/colony/plan';
import { colonySurvey } from '../../../src/games/belt-foundry/core/rivals/colony/survey';
import { sales } from '../../../src/games/belt-foundry/core/rivals/colony/desk';
import { program } from '../../../src/games/belt-foundry/core/rivals/colony/program';
import { invest, isReady, shop } from '../../../src/games/belt-foundry/core/rivals/colony/yard';
import { colonyMatch } from './fixture';
import { CARE, COLONY, facts } from './rivals-facts';

it('keeps the airlock in place while expanding past it with parts from the depot', () => {
  const locks = (mods: ReturnType<typeof shipOf>) => mods.filter((m) => m.type === 'airlock');
  const names: string[] = [];
  for (const { name } of OPTIONS) {
    names.push(name);
    expect(locks(shipOf(names))).toEqual(locks(FIRST.modules));
  }
});

it('buys the last two polymer within budget and returns for them even with no other rooms planned', () => {
  const view = viewFor(colonyMatch(), 0);
  const mind = newColonyMind();
  const { ship } = colonySurvey(view, mind)!;
  ship.cargo.stock.polymer = 0;
  ship.shortfall = { polymer: 2 };
  view.me.cash = 1800;
  view.market.polymer.asks = [[900, 2, 0]];
  const s = colonySurvey(view, mind)!;
  expect(s.steps.map(({ step }) => step.name)).toEqual(['repairs']);
  expect(shop(s)).toMatchObject([{ good: 'polymer', qty: 2, maxSpend: 1800 }]);
  expect(isReady(s)).toBe(false);
  view.me.depot.stations[1].stock.polymer = 2;
  expect(isReady(s)).toBe(false);
  mind.colony.site = 1;
  expect(isReady(s)).toBe(true);
  expect(shop(s)).toEqual([]);
});

it('counts supplies at the departure exchange only and rechecks the current fare and deadline', () => {
  const base = facts();
  const f = facts({
    ship: { ...base.ship, care: CARE },
    cash: 0,
    colony: COLONY,
    lodes: [],
    asks: { ...base.asks, food: [], water: [] },
    stations: base.stations.map((s, i) => ({ ...s, waiting: 4, lying: i ? { water: 20, food: 20 } : {} })),
  });
  const m = model(f);
  const board = (station: number) => apply(m, root(m), { do: 'board', station, people: 4 });
  expect(board(0)).toBeNull();
  expect(board(1)?.party.n).toBe(4);
  expect(plan(m, 0)?.acts[0]).toEqual({ do: 'board', station: 1, people: 4 });
  expect(plan(model({ ...f, left: 60 }), 0)).toBeNull();
  expect(plan(model({ ...f, colony: { ...COLONY, fares: [] } }), 0)?.acts[0].do).not.toBe('board');
});

it('releases ore for sale when a promised buyer would block the last depot space for parts', () => {
  const view = viewFor(colonyMatch(), 0);
  const s = colonySurvey(view, newColonyMind())!;
  view.news = { 1: { state: 'announced', good: 'iron', price: 1300, qty: 80, filled: 0, opens: 600, closes: 1200 } };
  view.market.iron.bids = [[600, 80]];
  view.me.depot.stations[0].stock = { iron: 80 };
  view.me.depot.capacity = 200;
  expect(sales(s, 600)).toEqual([]);
  view.me.depot.capacity = 80;
  expect(sales(s, 600)).toMatchObject([{ type: 'placeOrder', side: 'sell', good: 'iron', qty: 80 }]);
});

it('counts a sale filled after the decision on the same tick once, including after a save', () => {
  const view = viewFor(colonyMatch(), 0);
  const mind = newColonyMind();
  const f = facts({ left: 0 });
  const observe = () => invest(colonySurvey(view, mind)!, f, program(f));
  observe();
  view.me.fills[1] = { tick: view.tick, order: 10, side: 'sell', good: 'iron', station: 0, qty: 5, price: 600 };
  view.tick += 20;
  observe();
  Object.assign(mind, JSON.parse(JSON.stringify(mind)));
  view.tick += 20;
  observe();
  expect(mind.colony.sold?.minutes).toEqual([{ minute: 0, cash: 3000 }]);
});

it('can sell unfinished upgrade stock on the last trip and resume that plan after an extension', () => {
  const view = viewFor(colonyMatch(), 0);
  const mind = newColonyMind();
  colonySurvey(view, mind);
  mind.colony.chosen = ['first fabricator'];
  const reserved = () => colonySurvey(view, mind)!.keeps.steel ?? 0;
  const steel = reserved();
  expect(steel).toBeGreaterThan(0);
  view.tick = view.colony!.clock.ends - 1500;
  expect(reserved()).toBe(0);
  view.colony!.clock.ends += 20 * 600;
  expect(reserved()).toBe(steel);
});

it('sells even one valuable unit in the time left', () => {
  const f = facts({ lodes: [], aboard: { wafer: 1 }, left: 150 });
  expect(plan(model(f), 0)?.acts).toEqual([{ do: 'sell', station: 0 }]);
});
