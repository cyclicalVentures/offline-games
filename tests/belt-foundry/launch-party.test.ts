import { expect, it, vi } from 'vitest';
import { PRICES, CELL, TURN, addStock, coreBill, coreOf, stockInReach, type BeltSession, type OwnShipView, type Stock, type View } from '../../src/games/belt-foundry/shared';
import { inventory, problems } from '../../src/games/belt-foundry/core/audit';
import { bag, pour } from '../../src/games/belt-foundry/core/bag';
import { assemble } from '../../src/games/belt-foundry/core/match';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/first/growth';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import type { Authority } from '../../src/games/belt-foundry/net/authority';
import { openParty } from '../../src/games/belt-foundry/net/fixture';
import { renew } from '../../src/games/belt-foundry/ui/plan';
import { UNARMED } from './scene';

vi.setConfig({ testTimeout: 60_000 });

type Party = ReturnType<typeof openParty>;
const matchOf = (party: Party) => (party.host as unknown as { authority: Authority }).authority.state;
const everyone = (party: Party): BeltSession[] => [party.host, ...party.guests.map((g) => g.session)];
const YARD = [...UNARMED.modules, ...GROWTH.find((s) => s.name === 'more storage')!.modules];
const NEW = renew(UNARMED.modules);
const core = coreBill(NEW, { bom: {} as never, prices: PRICES });
const units = (s: Stock) => Object.values(s).reduce((a, b) => a + b, 0);

/** Four people far apart, each with one ship that carries exactly the core of another one, and ten steel. */
async function four() {
  const party = openParty();
  const near: number[] = [];
  await party.start({ rivals: 0, seed: 7 }, (state: State) => {
    for (let seat = 0; seat < 4; seat++) {
      const cargo = addStock({ steel: 10 }, core);
      const hull = assemble(state, seat, 'Yard', YARD, cargo);
      for (const part of hull.parts) pour(state.ledger.start, part.made);
      pour(state.ledger.start, bag(cargo));
      const [sin, cos] = [Math.sin((seat * Math.PI) / 2), Math.cos((seat * Math.PI) / 2)];
      Object.assign(hull, { x: Math.round(300 * CELL * cos), y: Math.round(300 * CELL * sin), heading: 0, stance: 'hold', collect: false });
      near[seat] = hull.id;
    }
    // Nothing else floats or stands about where they build.
    const all = inventory(state);
    state.rocks = state.rocks.filter((r) => state.hulls.every((h) => Math.hypot(r.x - h.x, r.y - h.y) > 90 * CELL));
    const left = inventory(state);
    all.forEach((n, g) => (state.ledger.start[g] -= n - left[g]));
  });
  return { party, near };
}
const site = (view: View): OwnShipView | undefined => Object.values(view.ships).find((s): s is OwnShipView => s.own && s.name === 'New');
/** A round in which everyone is stopped, so that all phones show the same moment. */
async function same(party: Party) {
  party.host.askPause();
  await party.advance(12);
  const state = matchOf(party);
  expect(problems(state)).toEqual([]);
  for (const session of everyone(party)) {
    const real = JSON.parse(JSON.stringify(viewFor(state, session.seat!))) as View;
    const mine = (v: View) => Object.entries(v.ships).flatMap(([id, s]) => (s.own ? [[id, s.cargo, s.ghosts, Object.keys(s.modules)]] : []));
    expect(mine(session.view!)).toEqual(mine(real));
    expect(session.view!.me).toEqual(real.me);
  }
  party.host.resume();
  await party.advance(40);
}

it('four people build at once: each core is paid once, and a lost link, a reload and a new start of the host change nothing', async () => {
  const { party, near } = await four();
  const cash = matchOf(party).accounts.map((a) => a.cash);
  // Everybody orders two ships in the same moment. There are parts for one.
  const answers = await (async () => {
    const all = everyone(party).flatMap((session, seat) =>
      [-34, 34].map((far) => {
        const { x, y } = session.view!.ships[near[seat]];
        return session.send({ type: 'buildShip', near: near[seat], x: x + far * CELL, y, heading: TURN / 4, blueprint: { name: 'New', modules: NEW } });
      }),
    );
    await party.advance(6);
    return Promise.all(all);
  })();
  for (let seat = 0; seat < 4; seat++) {
    const mine = answers.slice(2 * seat, 2 * seat + 2);
    expect(mine.map((a) => a.ok)).toEqual([true, false]);
    expect(mine[1]).toMatchObject({ code: 'coreShort' });
  }
  const wanted = coreOf(NEW)!.length;
  for (const [seat, session] of everyone(party).entries()) {
    const view = session.view!;
    expect(Object.values(site(view)!.ghosts).filter((g) => g.core)).toHaveLength(wanted);
    expect(stockInReach(view, near[seat])).toEqual({ steel: 10 });
    // Nobody hears what somebody else has set aside.
    for (const s of Object.values(view.ships)) if (!s.own) expect(s).not.toHaveProperty('ghosts');
  }
  await same(party);

  // Bots are on the way with parts when the link of one phone breaks. The match waits.
  const carrying = () => matchOf(party).corps.every((c) => c.bots.some((b) => b.n && b.job?.task === 'build'));
  for (let i = 0; i < 300 && !carrying(); i++) await party.advance(1);
  expect(carrying()).toBe(true);
  party.guests[0].road.cut();
  await party.advance(51);
  expect(party.host.pause?.waitingFor).toEqual([1]);
  const still = JSON.stringify(matchOf(party));
  await party.advance(50);
  expect(JSON.stringify(matchOf(party))).toBe(still);
  party.guests[0].road.mend();
  for (let i = 0; i < 100 && party.host.pause; i++) await party.advance(1);
  await same(party);

  // One phone is closed and opened again.
  party.link(1, false);
  await party.guests[1].session.close();
  await party.advance(3);
  await party.reopenGuest(1);
  party.link(1);
  await party.advance(60);
  expect(party.host.pause).toBeNull();
  await same(party);

  // And then the host, in the middle of building.
  for (const h of matchOf(party).hulls.filter((h) => h.name === 'New')) expect(h.foundation).toBe(true);
  party.host.askPause();
  await party.advance(5);
  const left = JSON.stringify(matchOf(party).hulls.map((h) => [h.id, h.parts.length, h.ghosts.map((g) => [g.id, g.made])]));
  await party.host.close();
  await party.advance(3);
  await party.reopenHost();
  await party.advance(5);
  expect(JSON.stringify(matchOf(party).hulls.map((h) => [h.id, h.parts.length, h.ghosts.map((g) => [g.id, g.made])]))).toBe(left);
  for (const session of everyone(party)) session.resume();
  await party.advance(40);
  expect(party.host.pause).toBeNull();

  const ready = () => matchOf(party).hulls.filter((h) => h.name === 'New' && !h.foundation).length;
  for (let i = 0; i < 400 && ready() < 4; i++) await party.advance(10);
  expect(ready()).toBe(4);
  await same(party);
  for (const [seat, session] of everyone(party).entries()) {
    const fresh = site(session.view!)!;
    expect(Object.keys(fresh.modules).length).toBeGreaterThanOrEqual(wanted);
    expect(fresh.activity).not.toBe('foundation');
    // Exactly the parts of the core are gone, and no money.
    expect(matchOf(party).accounts[seat].cash).toBe(cash[seat]);
    const used = units(core) + 10 - units(session.view!.ships[near[seat]].own ? (session.view!.ships[near[seat]] as OwnShipView).cargo.stock : {});
    expect(used).toBeGreaterThanOrEqual(units(core));
  }
});
