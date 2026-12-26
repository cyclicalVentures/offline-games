/** The market page with two stations: one list of offers for both, where to fetch the goods, what lies where, and what to make or buy. */
import { describe, expect, it } from 'vitest';
import { CREDIT, GOODS, MADE, RECIPES, type View } from '../src/games/belt-foundry/shared';
import { indexOf } from '../src/games/belt-foundry/core/bag';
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

/** Four companies have two stations between them. Somebody bought at one of them, so the offers there are not the same as at the other. */
function begin(plan?: MapPlan) {
  const state = newMatch({ match: 'm', seed: 5, practice: false, players: Array.from({ length: 4 }, (_, i) => ({ name: 'P' + i, human: true })) }, plan);
  for (let i = 0; i < 60; i++) step(state);
  for (const good of ['iron', 'copper', 'carbon', 'silica', 'steel', 'wire', 'wafer', 'polymer'] as const)
    for (const [seat, side] of [[1, 'buy'], [2, 'buy']] as const)
      perform(state, seat, { type: 'placeOrder', kind: 'market', side, good, station: 0, qty: 12, limit: null, stop: null, maxSpend: 6000 });
  step(state);
  return state;
}
const v = viewFor(begin(), 0);
const one = viewFor(begin(ONE_STATION), 0);
const ship = +Object.entries(v.ships).find(([, s]) => s.own)![0];
const near = stationNear(v, ship),
  far = 1 - near;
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

describe('one market for two stations', () => {
  it('compares prices of both in the list, and shows the offers of one station in the book', () => {
    expect(v.map.stations).toHaveLength(2);
    for (const good of GOODS) {
      const book = v.market[good],
        all = oneBook(book);
      for (const side of ['bids', 'asks'] as const) {
        const units = (rows: typeof book.asks) => rows.reduce((n, row) => n + row[1], 0);
        expect(units(all[side])).toBe(units(book[side]));
        const prices = all[side].map(([p]) => p);
        expect(prices, 'one row for a price, best first').toEqual([...new Set(prices)].sort((a, b) => (side === 'asks' ? a - b : b - a)));
        expect(all.depth[side][0]).toBe(book.depth[side].reduce((a, b) => a + b, 0));
      }
      const best = (rows: typeof book.asks) => (rows[0] ? fmt(rows[0][0] / CREDIT) : '—');
      const list = (html: string) => text(html.split('<section class="detail"')[0]);
      for (const at of [undefined, near, far]) {
        const html = page(v, (m) => Object.assign(m, { selected: good, focus: true, at }));
        const row = (rows: typeof book.asks) => rows.filter(([, , station]) => station === (at ?? near));
        expect(html).toContain(`Buy · ${best(row(book.asks))}`);
        expect(html).toContain(`Sell · ${best(row(book.bids))}`);
        expect(text(html)).toContain(`Asks ${book.depth.asks[at ?? near]} units`);
        expect(text(html)).toContain(`Bids ${book.depth.bids[at ?? near]} units`);
        expect(pressed(html)).toEqual([at ?? near]);
        expect(list(html)).toContain(best(all.asks));
      }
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
  // An order trades only at the station you choose. What the ticket says before the tap is what the match then does.
  for (const buy of [true, false])
    for (const kind of ['market', 'limit'] as const)
      for (const at of [near, far])
        it(`keeps its promise: ${kind} order to ${buy ? 'buy' : 'sell'} at the ${at === near ? 'nearest' : 'other'} station`, () => {
          for (const more of [false, true]) {
            const state = begin();
            const [account] = state.accounts;
            account.cash += 1e7;
            account.capacity = 1000;
            account.stock[at][indexOf.steel] += 400;
            const view = viewFor(state, 0),
              item = instruments(view).find((i) => i.id === 'steel')!,
              all = stops(view, ship),
              side = buy ? 'asks' : 'bids',
              rows = view.market.steel[side].filter(([, , station]) => station === at);
            const there = view.market.steel.depth[side][at];
            const m = new Exchange();
            m.at = at;
            m.open(item, 'ticket', buy, more ? there + 25 : 9, 9000, all);
            m.kind = kind;
            // For a limit order the third price that somebody offers there.
            expect(m.price).toBe(rows[0][0] / CREDIT);
            if (kind === 'limit') m.price = rows[2][0] / CREDIT;
            const { p, summary, problem } = m.preview(item, 9000, 400, all);
            expect(problem).toBe('');
            expect(perform(state, 0, m.command(item, all))).toMatchObject({ ok: true });
            const { orders, fills } = viewFor(state, 0).me;
            const order = Object.values(orders).at(-1)!;
            expect(order.station).toBe(at);
            expect({ units: order.filled, cash: order.cash }).toEqual({ units: p.size, cash: Math.round(p.cost * CREDIT) });
            expect(Object.values(fills).at(-1)!.price).toBe(Math.round(p.worst * CREDIT));
            expect(summary).toContain(`${p.size}/${m.qty} · ${fmt(order.cash / CREDIT)} cr`);
            if (!more) expect(p.size).toBe(kind === 'market' ? 9 : p.size);
            else {
              expect(p.size).toBe(kind === 'market' ? there : rows.slice(0, 3).reduce((n, row) => n + row[1], 0));
              expect(p.size, 'the other station has more').toBeLessThan(item.book.depth[side][0]);
            }
          }
        });
  it('says in a few words that the other station has a better price', () => {
    const price = (station: number, side: 'asks' | 'bids') => v.market.steel[side].find((row) => row[2] === station)![0];
    // Somebody bought and sold at station 0.
    expect(price(0, 'asks')).not.toBe(price(1, 'asks'));
    const [good, bad] = price(near, 'asks') < price(far, 'asks') ? [near, far] : [far, near];
    const { m, html } = ticket(v, true);
    m.at = bad;
    expect(text(html())).toContain(`Your bots fetch them at Depot ${bad + 1}. Depot ${good + 1} sells from ${fmt(price(good, 'asks') / CREDIT)} cr.`);
    m.at = good;
    expect(text(html())).not.toContain('sells from');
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
  it('a transfer names the station that is meant, and the one the ship is at counts more', () => {
    const own = holding({ steel: 9 }, { steel: 2 });
    const s = own.ships[ship];
    if (!s.own) throw Error('own ship');
    const haul = new Haul();
    haul.station = far;
    expect(text(haul.foot(own, ship, s))).toContain(`Fly to Depot ${far + 1}`);
    s.near.station = near;
    haul.receive = true;
    expect(haul.maximum(own, ship)).toBe(9);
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
