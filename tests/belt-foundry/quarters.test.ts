import { describe, expect, it } from 'vitest';
import { GOOD_INFO, MODULES, bomOf, inspect, reasonFor, type Command, type Good, type Stock } from '../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { bag, toStock } from '../../src/games/belt-foundry/core/bag';
import { lacks, strengthOf } from '../../src/games/belt-foundry/core/claims';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import { newMatch, upgrade } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { billOf } from '../../src/games/belt-foundry/core/rivals/colony/design';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { initial } from '../../src/games/belt-foundry/ui/editor';
import { intended, validate } from '../../src/games/belt-foundry/ui/plan';
import { examplesFor } from '../../src/games/belt-foundry/ui/examples';
import { review, purchase, type Checkout } from '../../src/games/belt-foundry/ui/procurement';
import { park } from './colony/people-ships';

const old = { steel: 16, polymer: 12, wire: 6 };
const current = { steel: 24, polymer: 6, wire: 6, motor: 4, control: 6 };
const value = (bill: Stock) => Object.entries(bill).reduce((v, [g, n]) => v + GOOD_INFO[g as Good].reference * n!, 0);

describe.each(['warp', 'colony'] as const)('%s Quarters', (mode) => {
  const begin = () => newMatch({ mode, match: 'quarters', seed: 7, players: ['A', 'B', 'C'].map(name => ({ name, human: true })) });
  it('charges for each new crew, including example ships, while retaining the starting crew', () => {
    const s = begin();
    expect(s.corps[0].bots.filter(b => b.home === s.hulls[0].id)).toHaveLength(10);
    expect(s.corps[0].bots).toHaveLength(14);
    expect(s.accounts[0].cash).toBe(100_000);
    expect(bomOf('quarters', s.project)).toEqual(current);
    expect(value(old)).toBe(32000);
    expect(value(MODULES.quarters.bom)).toBe(63200);
    const legacy = { ...s.project, prices: mode === 'colony' ? 3 : 2 };
    for (const d of examplesFor(mode)) {
      const now = inspect(d.pieces, s.project);
      const before = inspect(d.pieces, legacy);
      expect(now.issues).toEqual([]);
      expect(now.bots).toBe(before.bots);
      expect(value(now.bom) - value(before.bom)).toBe((now.bots / 10) * 31200);
    }
  });

  it('keeps old saves fully repaired at the previous bill, including old Colony lattice requirements', () => {
    const s = begin();
    s.project.prices = mode === 'colony' ? 3 : 2;
    const room = s.hulls[0].parts.find(p => p.type === 'quarters')!;
    room.made = bag(old);
    upgrade(s);
    expect(toStock(lacks(s, room))).toEqual({});
    expect(strengthOf(s, room)).toBe(room.hp);
    expect(billOf([room], s.project)).toEqual(old);
    expect(bomOf('bigReactor', s.project).lattice ?? 0).toBe(mode === 'colony' ? 6 : 0);
    for (const prices of [1, undefined]) expect(bomOf('quarters', { ...s.project, prices })).toEqual(old);
  });

  it('builds a second bay only after actual market purchases and delivery, across a save', async () => {
    let s = begin();
    const ship = s.hulls[0];
    park(s, ship, 0);
    for (let i = 0; i < 60; i++) step(s);
    const more = [{ type: 'quarters', x: -4, y: -4, rot: 0 }] as const;
    const modules = [
      ...ship.parts.map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot })),
      ...more.map(p => ({ ...p, id: null })),
    ];
    expect(perform(s, 0, { type: 'refit', ship: ship.id, modules }).ok).toBe(true);
    const view = () => viewFor(s, 0);
    const cart: Checkout = review(view(), ship.id, undefined, 0);
    expect(cart.short).toBe(0);
    expect(Object.fromEntries(cart.rows.map(r => [r.good, r.need]))).toEqual({ motor: 4, control: 6 });
    let seq = 0;
    await purchase(cart, view, async command => ({ ...perform(s, 0, command), id: 'order' + ++seq, tick: s.tick, seq }));
    expect(cart.stopped).toBeUndefined();
    expect(s.accounts[0].cash).toBe(100_000 - cart.total);
    expect(toStock(s.corps[0].tally!.bought)).toEqual({ motor: 4, control: 6 });
    expect(s.corps[0].bots.filter(b => b.home === s.hulls[0].id)).toHaveLength(10);
    expect(s.corps[0].bots).toHaveLength(14);
    s = JSON.parse(JSON.stringify(s));
    upgrade(s);
    for (let i = 0; i < 1800 && s.corps[0].bots.length < 24; i++) step(s);
    expect(s.corps[0].bots).toHaveLength(24);
    expect(s.corps[0].bots.filter(b => b.home === ship.id)).toHaveLength(20);
    expect(s.hulls[0].parts.filter(p => p.type === 'quarters').map(p => toStock(p.made))).toEqual([current, current]);
    expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
  }, 90000);

  it('blocks bot-free layouts sent directly by either peer, leaving the actual ship intact', async () => {
    const table = openTable();
    await table.start({ mode, rivals: 0 });
    await table.advance(10);
    for (const client of [table.host, table.guest]) {
      const [id, live] = Object.entries(client.view!.ships).find(([, ship]) => ship.own)!;
      if (!live.own) throw Error('Expected the player’s starter');
      const existing = intended(live);
      const modules = existing.filter(p => p.type !== 'quarters').map(p => ({ ...p, id: p.id! }));
      const orders: Command[] = [{ type: 'refit', ship: +id, modules }];
      for (const kind of ['ship', 'station'] as const) {
        const parts = initial(kind, undefined, mode).filter(p => p.type !== 'quarters');
        expect(inspect(parts).issues).toContainEqual({ code: 'noQuarters', fatal: true });
        expect(validate(parts, kind).problem).toMatch(/bot bay/);
        orders.push({ type: 'buildShip', near: +id, x: live.x, y: live.y, heading: 0, blueprint: { name: 'Missing', modules: parts } });
      }
      for (const command of orders) {
        const sending = client.send(command);
        await table.advance(5);
        const receipt = await sending;
        expect(receipt).toMatchObject({ ok: false, code: 'badLayout', layout: 'noQuarters' });
        expect(reasonFor(receipt)).toMatch(/bot bay.*Quarters/);
      }
      const own = Object.values(client.view!.ships).filter(ship => ship.own);
      expect(own).toHaveLength(2);
      expect(own[1].courier).toBe(true);
      expect(intended(own[0])).toEqual(existing);
      expect(client.view!.me.cash).toBe(100_000);
    }
  });

  it('accepts a replacement bay plan after combat has left the ship without live bots', () => {
    const state = begin();
    const hull = state.hulls[0];
    const bay = hull.parts.find(p => p.type === 'quarters')!;
    hurt(state, hull, bay, 999, partCentre(hull, bay));
    expect(state.corps[0].bots.filter(b => b.home === hull.id)).toHaveLength(0);
    expect(state.corps[0].bots).toHaveLength(4);
    expect(hull.ghosts).toContainEqual(expect.objectContaining({ id: bay.id, lost: true }));
    const live = viewFor(state, 0).ships[hull.id];
    if (!live.own) throw Error('Ship lost');
    const plan = intended(live);
    expect(validate(plan, 'refit', plan).problem).toBe('');
    const modules = plan.map(p => ({ ...p, id: p.id! }));
    expect(perform(state, 0, { type: 'refit', ship: hull.id, modules: [...modules, { type: 'corridor', id: null, x: -5, y: 4, rot: 0 }] }).ok).toBe(true);
    expect(hull.ghosts.some(p => p.id === bay.id)).toBe(true);
    expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  });

  it('restores ten working bots on relief after the last bay is destroyed', () => {
    const s = begin();
    const h = s.hulls[0];
    const room = h.parts.find(p => p.type === 'quarters')!;
    hurt(s, h, room, 999, partCentre(h, room));
    expect(s.corps[0].bots).toHaveLength(4);
    for (let i = 0; i < 10; i++) step(s);
    expect(s.corps[0].relief).toBeNull();
    const courier = s.hulls.find(h => h.owner === 0 && h.courier)!;
    const small = courier.parts.find(p => p.type === 'smallBotBay')!;
    hurt(s, courier, small, 999, partCentre(courier, small));
    expect(s.corps[0].bots).toHaveLength(0);
    for (let i = 0; i < 800 && !s.corps[0].reliefs; i++) step(s);
    expect(s.corps[0].reliefs).toBe(1);
    expect(s.corps[0].bots).toHaveLength(10);
    expect(s.accounts[0].cash).toBe(100_000);
    expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
  }, 90000);
});
