/** The market page with three stations: one list of offers for all, where to fetch the goods, what lies where, and what to make or buy. */
import { describe, expect, it } from 'vitest';
import { CREDIT, MADE, RECIPES, goodsIn, type Level, type View } from '../src/games/belt-foundry/shared';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { viewFor } from '../src/games/belt-foundry/core/seat';
import { perform } from '../src/games/belt-foundry/core/orders';
import type { MapPlan } from '../src/games/belt-foundry/core/rules';
import { step } from '../src/games/belt-foundry/core/step';
import { ONE_STATION } from './belt-foundry/scene';
import { fmt } from '../src/games/belt-foundry/ui/icons';
import { Exchange, orders } from '../src/games/belt-foundry/ui/exchange';
import { Haul } from '../src/games/belt-foundry/ui/controls';
import { inventory, makeOrBuy } from '../src/games/belt-foundry/ui/goods';
import { instruments, oneBook } from '../src/games/belt-foundry/ui/presentation';
import { stationNear, stops } from '../src/games/belt-foundry/ui/station';

/** Four companies have three stations between them. Somebody bought at one of them, so the offers there are not the same as at the other. */
function match(plan?: MapPlan): View {
  const state = newMatch({ match: 'm', seed: 5, practice: false, players: Array.from({ length: 4 }, (_, i) => ({ name: 'P' + i, human: true })) }, plan);
  for (let i = 0; i < 60; i++) step(state);
  for (const good of ['iron', 'copper', 'carbon', 'silica', 'steel', 'wire', 'wafer', 'polymer'] as const)
    for (const [seat, side] of [[1, 'buy'], [2, 'buy']] as const)
      perform(state, seat, { type: 'placeOrder', kind: 'market', side, good, station: 0, qty: 12, limit: null, stop: null, maxSpend: 6000 });
  step(state);
  return viewFor(state, 0);
}
const v = match();
const one = match(ONE_STATION);
const ship = +Object.entries(v.ships).find(([, s]) => s.own)![0];
const near = stationNear(v, ship),
  far = (near + 1) % 3;
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const page = (view: View, set: (m: Exchange) => void = () => {}) => {
  const m = new Exchange();
  set(m);
  return m.html(instruments(view), 600, 100, orders(view), false, stops(view, ship));
};
/** An order that is being written. */
const ticket = (view: View, buy: boolean) => {
  const m = new Exchange(),
    item = instruments(view).find((i) => i.id === 'steel')!,
    all = stops(view, ship);
  m.open(item, 'ticket', buy, 2, 600);
  return { m, item, all, html: () => m.html(instruments(view), 600, 100, '', false, all), station: () => (m.command(item, all) as { station: number }).station };
};
const pressed = (html: string) => [...html.matchAll(/data-do="fetch:(\d)"[^>]*aria-pressed="true"/g)].map((m) => +m[1]);
const holding = (a: object, b: object): View => {
  const own = structuredClone(v);
  own.me.depot.stations[near] = { stock: a, held: {} };
  own.me.depot.stations[far] = { stock: b, held: {} };
  return own;
};

describe('one market for three stations', () => {
  it('shows every offer from all depots in one list, and nothing to choose a station by', () => {
    expect(v.map.stations).toHaveLength(3);
    for (const good of goodsIn('warp')) {
      const book = v.market[good],
        all = oneBook(book);
      for (const side of ['bids', 'asks'] as const) {
        const units = (rows: typeof book.asks) => rows.reduce((n, row) => n + row[1], 0);
        expect(units(all[side])).toBe(units(book[side]));
        const prices = all[side].map(([p]) => p);
        expect(prices, 'one row for a price, best first').toEqual([...new Set(prices)].sort((a, b) => (side === 'asks' ? a - b : b - a)));
        expect(all.depth[side][0]).toBe(book.depth[side].reduce((a, b) => a + b, 0));
      }
      const html = page(v, (m) => ((m.selected = good), (m.focus = true)));
      const shown = (row?: Level) => (row ? fmt(row[0] / CREDIT) : '—');
      expect(html).toContain(`Buy · ${shown(all.asks[0])}`);
      expect(html).toContain(`Sell · ${shown(all.bids[0])}`);
      expect(html).not.toMatch(/station:|fetch:|Depot \d/);
    }
  });
  it('a buyer fetches at the nearest station, or with one tap at the other', () => {
    const { m, html, station } = ticket(v, true);
    expect(pressed(html())).toEqual([near]);
    expect(station()).toBe(near);
    for (const { name, far } of stops(v, ship)) {
      expect(far).toMatch(/^[\d,.]+ cells$/);
      expect(text(html())).toContain(`${name} ${far}`);
    }
    m.at = far;
    expect(pressed(html())).toEqual([far]);
    expect(station()).toBe(far);
    expect(text(html())).toContain(`Your bots fetch them at Depot ${far + 1}.`);
    m.review = true;
    expect(text(html())).toContain(`Fetch at Depot ${far + 1} · `);
  });
  it('says before the order what a freighter has to bring, and how long that takes', () => {
    const own = structuredClone(v);
    own.market.steel.asks = [[1000, 3, near], [1100, 50, far]];
    own.market.steel.depth.asks = [0, 1, 2].map(i => i === near ? 3 : i === far ? 50 : 0);
    delete own.freighters;
    const { m, html } = ticket(own, true);
    const [here, there] = [near, far].map((i) => `Depot ${i + 1}`);
    expect(text(html())).toContain(`Your bots fetch them at ${here}.`);
    m.qty = 5;
    expect(text(html())).toContain(`3 are there. A freighter brings the other 2 to ${here} in about 0:40.`);
    // One freighter takes 40.
    m.qty = 50;
    expect(text(html())).toContain(`3 are there. A freighter brings the other 47 to ${here} in about 0:50.`);
    m.at = far;
    m.qty = 3;
    expect(text(html())).toContain(`A freighter brings all 3 to ${there} in about 0:40.`);
    m.review = true;
    expect(text(html())).toContain(`A freighter brings all 3 to ${there}`);
    // One that is loading takes nothing more after it left, so the next one comes later.
    own.freighters = { 4: { from: near, to: far, left: own.tick + 80, due: own.tick + 380 } };
    expect(text(ticket(own, true).html())).not.toContain('A freighter');
    const later = ticket(own, true);
    later.m.at = far;
    later.m.qty = 1;
    expect(text(later.html())).toContain(`A freighter brings it to ${there} in about 0:48.`);
    // Nobody knows yet where the goods come from that an order waits for.
    m.review = false;
    m.kind = 'limit';
    m.price = 1;
    expect(text(html())).toContain('Freighters bring stock from other depots.');
    // Sold goods are none of the seller's business any more.
    expect(text(ticket(holding({ steel: 5 }, {}), false).html())).not.toMatch(/freighter/i);
  });
  it('one station needs no choice', () => {
    expect(one.map.stations).toHaveLength(1);
    const { html, station } = ticket(one, true);
    expect(html()).not.toContain('fetch:');
    expect(text(html())).toContain('Your bots fetch them at the depot.');
    expect(station()).toBe(0);
  });
  it('sells from where the goods lie, and asks only if they lie at both', () => {
    const there = ticket(holding({}, { steel: 5 }), false);
    expect(there.html()).not.toContain('fetch:');
    expect(there.station()).toBe(far);
    expect(text(there.html())).toContain('5 to sell');
    expect(text(there.html())).toContain(`Sold from Depot ${far + 1}.`);
    const both = ticket(holding({ steel: 3 }, { steel: 5 }), false);
    expect(pressed(both.html())).toEqual([near]);
    expect(both.station()).toBe(near);
    expect(text(both.html())).toContain('3 to sell');
    both.m.at = far;
    expect(both.station()).toBe(far);
    expect(text(both.html())).toContain('5 to sell');
    expect(text(page(holding({ steel: 3 }, { steel: 5 })))).toContain('Steel 8 · 0');
  });
  it('says for every order, every trade and everything to fetch where it is', () => {
    const mine = holding({ steel: 2 }, { wire: 7 });
    mine.me.orders = { 1: { kind: 'limit', side: 'sell', good: 'steel', station: far, qty: 5, filled: 1, limit: 300, stop: null, cash: 300, placed: 10, state: 'open', why: null } as View['me']['orders'][number] };
    mine.me.fills = { 1: { tick: 20, order: 1, side: 'sell', good: 'steel', station: far, qty: 1, price: 300 } };
    expect(text(orders(mine)).match(new RegExp(`Depot ${far + 1}`, 'g'))).toHaveLength(2);
    expect(orders(mine)).not.toContain('pickup:');
    const all = orders(mine, true);
    expect(all).toContain(`pickup:wire:${far}`);
    expect(all).toContain(`pickup:steel:${near}`);
    expect(text(all)).toContain(`Fetch 7 wire from Depot ${far + 1}`);
  });
  it('keeps an explicitly chosen depot when a different one comes into reach', () => {
    const own = holding({ steel: 9 }, { steel: 2 });
    const s = own.ships[ship];
    if (!s.own) throw Error('own ship');
    const haul = new Haul();
    haul.station = far;
    expect(text(haul.foot(own, ship, s))).toContain(`Fly to Depot ${far + 1}`);
    s.near.station = near;
    haul.receive = true;
    expect(haul.maximum(own, ship)).toBe(2);
    expect(text(haul.html(own, ship, s))).toContain('Ready for pickup');
    expect(haul.foot(own, ship, s)).toMatch(/data-do="sendTransfer"[^>]*disabled/);
    haul.station = undefined;
    expect(haul.maximum(own, ship)).toBe(9);
  });
  it('shows depot and ship holds separately and never substitutes another ship on departure', () => {
    const own = holding({ steel: 5 }, { steel: 8 });
    const first = own.ships[ship];
    if (!first.own) throw Error('own ship');
    own.me.depot.stations[near].held = { steel: 2 };
    first.near.station = near;
    first.cargo.held = { steel: 9 };
    const second = structuredClone(first);
    second.name = 'Second';
    own.ships[255] = second;
    const { m, item, all } = ticket(own, false);
    m.source(item, all, ship, near);
    m.qty = 10;
    expect(m.command(item, all)).toEqual({ type: 'sellCargo', station: near, ship, good: 'steel', qty: 10, aboard: 7, limit: null, stop: null });
    const html = text(m.ticket(item, 0, 7, all));
    expect(html).toContain('3 ready + 7 from ' + first.name);
    expect(html).toContain('2 at depot · 18 aboard');
    expect(m.preview(item, 0, 6, all).problem).toContain('Depot full');
    first.near.station = null;
    const changed = m.item(instruments(own));
    expect(m.preview(changed, 0, 7, all).problem).toContain('Choose a ship');
    m.ship = 255;
    expect(m.command(changed, all)).toMatchObject({ ship: 255, aboard: 7 });
    m.qty = 3;
    expect(m.command(changed, all)).toMatchObject({ type: 'placeOrder', side: 'sell', qty: 3 });
  });
});

describe('make or buy', () => {
  it('compares one batch at the prices of right now: ready, as ingredients, and sold', () => {
    let known = 0;
    for (const good of MADE) {
      const recipe = RECIPES[good];
      const { buy, make, sell } = makeOrBuy(v, recipe);
      const said = text(inventory(v, good, { craft: 1, opened: true, map: true })).split('Make or buy')[1].split('Used to make')[0];
      expect(said).not.toMatch(/Depot \d/);
      if (buy !== null) expect(said).toContain(`Buy ${recipe.output} `);
      if (buy !== null && make !== null) {
        known++;
        const by = fmt(Math.abs(buy - make) / CREDIT) + ' cr';
        expect(said).toContain(buy > make ? `Making them saves ${by}.` : buy < make ? `Making them costs ${by} more.` : 'costs as much');
      } else expect(said).not.toMatch(/Making them/);
      if (sell !== null && make !== null && sell !== make)
        expect(said).toContain(`Sold, they bring ${fmt(Math.abs(sell - make) / CREDIT)} cr ${sell > make ? 'more' : 'less'} than the ingredients cost.`);
      if (sell === null) expect(said).toContain('not enough wanted');
    }
    expect(known).toBeGreaterThan(3);
  });
});
