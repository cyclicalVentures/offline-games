/** The market page where there is more than one station: what lies where, what it costs there, and what to make or buy. */
import { describe, expect, it } from 'vitest';
import { CREDIT, GOODS, MADE, RECIPES, quoteStock, type Good, type View } from '../src/games/belt-foundry/shared';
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
import { instruments } from '../src/games/belt-foundry/ui/presentation';
import { stationNear, stops } from '../src/games/belt-foundry/ui/station';

/** Four companies have two stations between them. Somebody bought at one of them, so prices are no longer the same. */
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
  far = 1 - near;
const page = (view: View, station: number, set: (m: Exchange) => void = () => {}) => {
  const m = new Exchange();
  set(m);
  return m.html(instruments(view, station), 600, 100, orders(view, station), false, stops(view, ship));
};
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
/** Best price at a station, in cents. */
const best = (view: View, g: Good, side: 'bids' | 'asks', station: number) => view.market[g][side].find(([, , at]) => at === station)?.[0];

describe('the market with two stations', () => {
  it('offers both with their distance, the nearest first in front, and one station needs no choice', () => {
    expect(v.map.stations).toHaveLength(2);
    const html = page(v, near);
    expect(html.match(/data-do="station:\d"[^>]*aria-pressed="true"/g)).toEqual([expect.stringContaining(`station:${near}`)]);
    for (const { name, far } of stops(v, ship)) {
      expect(text(html)).toContain(name);
      expect(far).toMatch(/^[\d,.]+ cells$/);
      expect(text(html)).toContain(far);
    }
    expect(one.map.stations).toHaveLength(1);
    const single = page(one, 0);
    expect(single).not.toContain('station:');
    expect(text(single)).toContain('At the depot');
    expect(text(single)).not.toMatch(/Depot 1|other depot/);
  });
  it('shows prices and stock of the chosen one only, and what the same good costs at the other', () => {
    let different = 0;
    for (const at of [near, far])
      for (const good of GOODS) {
        const html = page(v, at, (m) => ((m.selected = good), (m.focus = true)));
        const [bid, ask] = (['bids', 'asks'] as const).map((side) => best(v, good, side, at));
        const [otherBid, otherAsk] = (['bids', 'asks'] as const).map((side) => best(v, good, side, 1 - at));
        const shown = (cents?: number) => (cents === undefined ? '—' : fmt(cents / CREDIT));
        expect(html).toContain(`Buy · ${shown(ask)}`);
        expect(html).toContain(`Sell · ${shown(bid)}`);
        const row = html.match(/<button type="button" class="elsewhere".*?<\/button>/s)![0];
        expect(row).toContain(`data-do="station:${1 - at}"`);
        expect(text(row)).toContain(`Bid ${shown(otherBid)} Ask ${shown(otherAsk)}`);
        if (ask !== otherAsk || bid !== otherBid) different++;
        // The order goes to the station that is shown.
        const m = new Exchange();
        m.open(instruments(v, at).find((i) => i.id === good)!, 'ticket', true, 1, 600);
        expect(m.command(m.item(instruments(v, at)))).toMatchObject({ type: 'placeOrder', station: at, good });
        expect(text(m.html(instruments(v, at), 600, 100, '', false, stops(v, ship)))).toContain(`Arrives at Depot ${at + 1} (`);
      }
    expect(different, 'the two really differ').toBeGreaterThan(5);
  });
  it('says for every order and every trade where', () => {
    const mine: View = structuredClone(v);
    mine.me.orders = { 1: { kind: 'limit', side: 'sell', good: 'steel', station: far, qty: 5, filled: 1, limit: 300, stop: null, cash: 300, placed: 10, state: 'open', why: null } as View['me']['orders'][number] };
    mine.me.fills = { 1: { tick: 20, order: 1, side: 'sell', good: 'steel', station: far, qty: 1, price: 300 } };
    expect(text(orders(mine, near)).match(new RegExp(`Depot ${far + 1}`, 'g'))).toHaveLength(2);
    // What can be fetched is only what lies here.
    mine.me.depot.stations[far].stock = { wire: 7 };
    expect(orders(mine, far, true)).toContain('pickup:wire');
    expect(orders(mine, near, true)).not.toContain('pickup:wire');
  });
  it('a transfer names the station that is meant, and the one the ship is at counts more', () => {
    const own: View = structuredClone(v);
    const s = own.ships[ship];
    if (!s.own) throw Error('own ship');
    const haul = new Haul();
    haul.station = far;
    expect(text(haul.foot(own, ship, s))).toContain(`Fly to Depot ${far + 1}`);
    s.near.station = near;
    own.me.depot.stations[near].stock = { steel: 9 };
    own.me.depot.stations[far].stock = { steel: 2 };
    haul.receive = true;
    expect(haul.maximum(own, ship)).toBe(9);
  });
});

describe('make or buy', () => {
  it('compares one batch at one station: ready, as ingredients, and sold', () => {
    let known = 0;
    for (const good of MADE)
      for (const at of [near, far]) {
        const recipe = RECIPES[good];
        const { buy, make, sell, missing } = makeOrBuy(v, recipe, at);
        const parts = quoteStock(v, at, recipe.inputs);
        expect(missing).toEqual(parts.missing);
        expect(make).toBe(Object.keys(parts.missing).length ? null : parts.cash);
        const said = text(inventory(v, good, { craft: 1, opened: true, map: true, station: at })).split('Make or buy')[1].split('Used to make')[0];
        expect(said).toContain(`At Depot ${at + 1} now`);
        if (buy !== null) expect(said).toContain(`Buy ${recipe.output} `);
        if (buy !== null && make !== null) {
          known++;
          const by = fmt(Math.abs(buy - make) / CREDIT) + ' cr';
          expect(said).toContain(buy > make ? `Making them saves ${by}.` : buy < make ? `Making them costs ${by} more.` : 'costs as much');
        } else expect(said).not.toMatch(/Making them/);
        if (sell !== null && make !== null && sell !== make)
          expect(said).toContain(`Sold here, they bring ${fmt(Math.abs(sell - make) / CREDIT)} cr ${sell > make ? 'more' : 'less'} than the ingredients cost.`);
        if (sell === null) expect(said).toContain('not enough wanted');
      }
    expect(known).toBeGreaterThan(3);
  });
});
