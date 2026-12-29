import { describe, expect, it } from 'vitest';
import { BOT_RANGE, CELL, payloadHash, type GameMode } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { bag, indexOf as g } from '../../src/games/belt-foundry/core/bag';
import { claimsFor } from '../../src/games/belt-foundry/core/claims';
import { runCrew } from '../../src/games/belt-foundry/core/crew';
import { abandon, hurt } from '../../src/games/belt-foundry/core/damage';
import { cargoOf, hullsOf, planOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { adrift } from '../../src/games/belt-foundry/core/moves';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { put, roomFor, take } from '../../src/games/belt-foundry/core/store';
import { countGift } from '../../src/games/belt-foundry/core/tally';
import { withTransferCrews52 } from '../../src/games/belt-foundry/core/transfer-history';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { along, park, shipAt } from './colony/people-ships';
import { Haul } from '../../src/games/belt-foundry/ui/controls';

const clean = (s: State) => expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
const advance = (s: State, n: number) => { for (let i = 0; i < n; i++) step(s); };
function until(s: State, done: () => boolean, n = 500) {
  while (n-- && !done()) step(s);
  expect(done(), 'timed out at ' + s.tick).toBe(true);
}
function setup(mode: GameMode, seat = 0) {
  const s = newMatch({ match: 'crews', seed: 7, mode,
    players: ['Host', 'Guest'].slice(0, seat + 1).map(name => ({ name, human: true })) });
  const [a, b] = hullsOf(s, seat), c = s.corps[seat];
  function order(qty: number, reverse = false) {
    const v = viewFor(s, seat), haul = new Haul();
    haul.peer = b.id;
    haul.receive = reverse;
    haul.select('steel', a.id);
    haul.sync(a.id, haul.options(v, a.id));
    haul.edit(qty, v, a.id);
    expect(haul.readyToSend(v, a.id)).toBe(true);
    return haul.command(a.id, v);
  }
  const send = (qty: number, reverse = false) => {
    const receipt = perform(s, seat, order(qty, reverse));
    if (!receipt.ok || receipt.made?.type !== 'transfer') throw Error(JSON.stringify(receipt));
    return receipt.made.transfer;
  };
  const hands = () => c.bots.reduce((n, bot) => n + (bot.good === g.steel ? bot.n : 0), 0);
  const steel = () => [cargoOf(a)[g.steel], cargoOf(b)[g.steel], hands()];
  return { s, a, b, c, order, send, steel, hands };
}

describe.each(['warp', 'colony'] as const)('%s ship-to-ship crews', mode => {
  it('uses one manifest and two crews, keeps the posts staffed and walks home', () => {
    const { s, a, b, c, send, steel, hands } = setup(mode);
    const id = send(50), flew = new Set<number>(), carried = new Set<number>();
    let peak = 0;
    until(s, () => {
      const t = c.transfers[0];
      if (!t) return true;
      const claims = claimsFor(s, c);
      const fetching = claims.fetching.get(id)?.[g.steel] ?? 0;
      const loaded = claims.carried.get(id)?.[g.steel] ?? 0;
      expect(fetching).toBeLessThanOrEqual(t.left[g.steel]);
      expect(t.left[g.steel] + loaded + t.moved).toBe(50);
      expect(loaded).toBe(hands());
      expect(steel().reduce((n, x) => n + x, 0)).toBe(80);
      const inbound = planOf(b).stores.reduce((n, p) => n + (claims.into.get(p.id)?.[g.steel] ?? 0), 0);
      expect(inbound).toBe(fetching + loaded);
      peak = Math.max(peak, inbound);
      for (const bot of c.bots) if (bot.job?.transfer === id) {
        if (bot.at.on === 'space') flew.add(bot.home);
        if (bot.n) carried.add(bot.home);
      }
      if (s.tick === 40) for (const h of [a, b]) {
        const posts = c.bots.filter(bot => bot.home === h.id && bot.job?.task === 'operate');
        expect(posts.length).toBeGreaterThanOrEqual(2);
      }
      return false;
    });
    expect(peak).toBe(50);
    expect(flew).toEqual(new Set([a.id, b.id]));
    expect(carried).toEqual(flew);
    expect(steel()).toEqual([18, 62, 0]);
    expect(c.completedTransfers).toMatchObject([{ id, goods: { steel: 50 } }]);
    until(s, () => c.bots.every(bot => bot.at.on === 'hull' && bot.at.hull === bot.home));
    clean(s);
  });

  it('prefers local pickup in reverse, then uses the larger receiving crew for the overflow', () => {
    const { s, a, b, c, send, steel } = setup(mode);
    advance(s, 40);
    expect(steel()).toEqual([68, 12, 0]);
    const id = send(12, true);
    step(s);
    expect(new Set(c.bots.filter(bot => bot.job?.transfer === id).map(bot => bot.home))).toEqual(new Set([a.id, b.id]));
    until(s, () => !c.transfers.length);
    expect(steel()).toEqual([80, 0, 0]);
    clean(s);
  });

  it('does not reserve the same goods twice across concurrent orders or touch the wrong seat', () => {
    const { s, a, b, c, send, steel } = setup(mode, 1);
    const first = send(50);
    const request = (n: number) => ({ type: 'transfer', from: a.id, to: b.id, goods: { steel: n } } as const);
    expect(perform(s, 0, request(1))).toMatchObject({ ok: false, code: 'noShip' });
    expect(perform(s, 1, request(19))).toMatchObject({ ok: false, code: 'noCargo' });
    expect(perform(s, 1, request(18)).ok).toBe(true);
    advance(s, 40);
    expect(perform(s, 1, request(1))).toMatchObject({ ok: false, code: 'noCargo' });
    expect(viewFor(s, 0).me.transfers).toEqual({});
    until(s, () => !c.transfers.length);
    expect(steel()).toEqual([0, 80, 0]);
    expect(c.completedTransfers?.map(t => t.id).sort()).toEqual([first, first + 1]);
    clean(s);
  });

  it('cancels both pickup crews but keeps exactly the loads physically in hand', () => {
    const { s, b, c, send, steel, hands } = setup(mode);
    const transfer = send(68);
    until(s, () => c.bots.some(bot => bot.home === b.id && bot.job?.transfer === transfer && bot.n > 0));
    const due = c.transfers[0].moved + hands();
    expect(due).toBeGreaterThan(0);
    expect(due).toBeLessThan(68);
    expect(perform(s, 0, { type: 'cancelTransfer', transfer }).ok).toBe(true);
    expect(c.bots.some(bot => bot.job?.transfer === transfer)).toBe(false);
    advance(s, 220);
    expect(steel()).toEqual([68 - due, 12 + due, 0]);
    expect(c.completedTransfers).toBeUndefined();
    expect(c.bots.every(bot => bot.at.on === 'hull' && bot.at.hull === bot.home)).toBe(true);
    clean(s);
  });

  it('waits when full, honors a partial stack, resumes on space and never overbooks it', () => {
    const { s, a, b, c, send } = setup(mode);
    const id = send(50);
    const stores = planOf(b).stores;
    const extra = stores.reduce((n, p) => n + put(p, g.steel, roomFor(p, g.steel)), 0);
    s.ledger.start[g.steel] += extra;
    countGift(c, bag({ steel: extra }));
    advance(s, 25);
    expect(viewFor(s, 0).me.transfers[id].state).toBe('noRoom');
    expect(cargoOf(a)[g.steel]).toBe(68);
    const free = (n: number) => {
      let left = n;
      for (const p of stores) left -= take(p, g.steel, left);
      expect(left).toBe(0);
      s.ledger.consumed[g.steel] += n;
    };
    free(7);
    advance(s, 180);
    expect(c.transfers[0].moved).toBe(7);
    expect(cargoOf(a)[g.steel]).toBe(61);
    free(43);
    until(s, () => !c.transfers.length);
    expect(cargoOf(a)[g.steel]).toBe(18);
    clean(s);
  });

  it('checks real doors and relative motion at pickup and resumes after separation', () => {
    const { s, a, b, c, send, steel } = setup(mode);
    const id = send(50), x = b.x;
    const waiting = () => {
      advance(s, 18);
      expect(c.bots.some(bot => bot.job?.transfer === id)).toBe(false);
      expect(steel()).toEqual([68, 12, 0]);
      return viewFor(s, 0).me.transfers[id].state;
    };
    step(s);
    b.x += 3 * BOT_RANGE;
    expect(waiting()).toBe('outOfRange');
    b.x = x;
    a.vx = -2 * CELL;
    b.vx = 2 * CELL;
    expect(waiting()).toBe('outOfRange');
    a.vx = b.vx = 0;
    const doors = [...planOf(b).airlocks, ...planOf(b).commands];
    doors.forEach(p => p.leaving = true);
    // Inspect the crew phase of the refit before deconstruction refunds its materials.
    for (let i = 0; i < 12; i++) {
      s.tick++;
      runCrew(s);
    }
    expect(viewFor(s, 0).me.transfers[id].state).toBe('noAirlock');
    expect(c.bots.some(bot => bot.job?.transfer === id)).toBe(false);
    expect(steel()).toEqual([68, 12, 0]);
    doors.forEach(p => p.leaving = false);
    until(s, () => !c.transfers.length);
    expect(steel()).toEqual([18, 62, 0]);
    clean(s);
  });

  it('releases a destroyed carrier’s claim, preserving the real load as salvage', () => {
    const { s, a, c, send } = setup(mode);
    const id = send(60);
    until(s, () => c.bots.some(bot => bot.home === a.id && bot.job?.transfer === id && bot.n > 0));
    const bay = planOf(a).quarters[0];
    hurt(s, a, bay, bay.hp, a);
    const t = c.transfers[0];
    expect(t.left[g.steel] + (claimsFor(s, c).carried.get(id)?.[g.steel] ?? 0) + t.moved).toBe(60);
    expect(c.completedTransfers).toBeUndefined();
    clean(s);
  });

  it('drops the shipment when the receiving hull is lost, without a false completion', () => {
    const { s, b, c, send, hands } = setup(mode);
    send(60);
    until(s, () => hands() > 0);
    abandon(s, b);
    advance(s, 90);
    expect(c.transfers).toEqual([]);
    expect(c.completedTransfers).toBeUndefined();
    expect(c.bots.some(bot => bot.job?.transfer)).toBe(false);
    clean(s);
  });

  it('sends helpers to a full donor with every post occupied, even with collection off', () => {
    const { s, c } = setup(mode);
    const source = shipAt(s, 0, along(['command', 'smallBotBay', 'reactor', 'reactor', 'reactor', 'smallStorage']), { steel: 160 });
    const recipient = shipAt(s, 0, along(['command', 'quarters', 'reactor', 'smallStorage']));
    recipient.y += 24 * CELL;
    source.collect = recipient.collect = false;
    expect(perform(s, 0, { type: 'transfer', from: source.id, to: recipient.id, goods: { steel: 30 } }).ok).toBe(true);
    withTransferCrews52(() => advance(s, 110));
    expect(cargoOf(recipient)[g.steel]).toBe(0);
    expect(c.bots.filter(bot => bot.home === source.id && bot.job?.task === 'operate')).toHaveLength(4);
    until(s, () => c.bots.some(bot => !!bot.job?.transfer));
    expect(c.bots.filter(bot => bot.job?.transfer).every(bot => bot.home === recipient.id)).toBe(true);
    until(s, () => !c.transfers.length);
    expect([cargoOf(source)[g.steel], cargoOf(recipient)[g.steel]]).toEqual([130, 30]);
    clean(s);
  });

  it('returns an interrupted load to the sender and retries only the uncredited quantity', () => {
    const { s, b, c, send, steel } = setup(mode);
    const id = send(50), x = b.x;
    until(s, () => c.bots.some(bot => bot.job?.transfer === id && bot.n && bot.at.on === 'space'));
    b.x += 3 * BOT_RANGE;
    advance(s, 140);
    expect(steel()).toEqual([68, 12, 0]);
    expect(c.transfers[0].left[g.steel]).toBe(50);
    expect(c.transfers[0].moved).toBe(0);
    expect(viewFor(s, 0).me.transfers[id].state).toBe('outOfRange');
    b.x = x;
    until(s, () => !c.transfers.length);
    expect(steel()).toEqual([18, 62, 0]);
    expect(c.completedTransfers).toHaveLength(1);
    clean(s);
  });

  it('credits the same load exactly once after changing the destination bin', () => {
    const { s, a, c, send, steel } = setup(mode);
    const id = send(5, true);
    until(s, () => c.bots.some(bot => bot.job?.transfer === id && bot.n && bot.at.on === 'hull' && bot.at.hull === a.id));
    const goal = c.bots.find(bot => bot.job?.transfer === id)!.job!.to;
    if (!('part' in goal)) throw Error('Expected a storage room');
    expect(perform(s, 0, { type: 'setStorage', ship: a.id, module: goal.part, allow: ['wire'] }).ok).toBe(true);
    // The same filter also sends local sorters to move the old stock.
    until(s, () => !c.transfers.length && steel()[2] === 0);
    expect(steel()).toEqual([73, 7, 0]);
    expect(c.completedTransfers).toHaveLength(1);
    clean(s);
  });

  it('does not finish a handoff from space when the carrier is displaced during put-down', () => {
    const { s, a, c, send, steel } = setup(mode);
    const id = send(5);
    until(s, () => c.bots.some(bot => bot.job?.transfer === id && bot.job.step === 'working'));
    const bot = c.bots.find(bot => bot.job?.transfer === id)!;
    // A breakup/refit can leave the walker outside, still holding its load.
    adrift(s, bot, a);
    step(s);
    expect(c.transfers[0]?.moved).toBe(0);
    expect(steel()).toEqual([63, 12, 5]);
    until(s, () => !c.transfers.length);
    expect(steel()).toEqual([63, 17, 0]);
    clean(s);
  });

  it('shares a Core freight leg alongside a manual order and leaves the source reserve intact', () => {
    const { s, a, c } = setup(mode);
    const carrier = shipAt(s, 0, along(['command', 'quarters', 'reactor', 'automationCore', 'largeStorage']));
    park(s, a, 0);
    a.y += 24 * CELL;
    const cash = s.accounts[0].cash;
    expect(perform(s, 0, { type: 'automate', ship: carrier.id, plan: { kind: 'freight', from: { ship: a.id },
      to: { station: 0 }, good: 'steel', minStock: 18, minCargo: 50 } }).ok).toBe(true);
    until(s, () => c.transfers.length > 0);
    const id = c.transfers[0].id;
    expect(perform(s, 0, { type: 'transfer', from: a.id, to: carrier.id, goods: { wire: 4 } }).ok).toBe(true);
    const helping = new Set<number>();
    until(s, () => {
      for (const bot of c.bots) if (bot.job?.transfer === id && bot.n) helping.add(bot.home);
      return !c.transfers.length && s.accounts[0].stock[0][g.steel] === 50;
    }, 900);
    expect(helping).toEqual(new Set([a.id, carrier.id]));
    expect(cargoOf(a)[g.steel]).toBe(18);
    expect(cargoOf(carrier)[g.wire]).toBe(4);
    expect(c.completedTransfers).toMatchObject([{ goods: { wire: 4 } }]);
    expect(s.accounts[0].cash).toBe(cash);
    clean(s);
  });

  it('replays a single-crew 28.52 guest journal then upgrades in flight and deduplicates on reopen', async () => {
    const { s, c, b, order } = setup(mode, 1), store = new MemoryStore();
    const command = order(60);
    const host = new Authority(s, [0, 1].map(() => ({ last: 0, receipts: [] })),
      { match: s.match, title: '', names: [], mode: 'host', phase: 'playing', updated: 0, tick: 0, devices: [] }, store);
    const req = { match: s.match, seat: 1, seq: 1, id: 'crew-load', hash: payloadHash(command), command };
    await host.flush(true);
    const pending = host.submit(1, req);
    withTransferCrews52(() => { while (s.tick < 40) host.tick(); });
    await host.flush();
    const receipt = await pending;
    const row = (await store.load(s.match))!;
    row.checkpoint!.rules = '28.52';
    expect(goesBack(row)).toBe(0);
    expect(c.bots.some(bot => bot.home === b.id && bot.job?.transfer)).toBe(false);
    await store.commit(s.match, { checkpoint: row.checkpoint! });
    const back = await Authority.restore(store, s.match);
    expect(hashOf(back.state)).toBe(hashOf(s));
    expect(await back.submit(1, req)).toEqual(receipt);
    await back.flush(true);
    expect((await store.load(s.match))!.checkpoint?.rules).toBe(RULES);
    while (back.state.tick < 90) back.tick();
    await back.flush();
    const again = await Authority.restore(store, s.match);
    expect(hashOf(again.state)).toBe(hashOf(back.state));
    expect(await again.submit(1, req)).toEqual(receipt);
    until(again.state, () => !again.state.corps[1].transfers.length);
    expect(again.state.corps[1].completedTransfers).toMatchObject([{ goods: { steel: 60 } }]);
    clean(again.state);
  });
});
