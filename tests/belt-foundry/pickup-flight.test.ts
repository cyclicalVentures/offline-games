import { describe, expect, it } from 'vitest';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { parseCommand, payloadHash, type Command, type GameMode, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { orders } from '../../src/games/belt-foundry/ui/exchange';
import { tradeBanner } from '../../src/games/belt-foundry/ui/order-feedback';
import { pickupFlight } from '../../src/games/belt-foundry/ui/pickup-flight';
import { endow, quiet } from './settled';

const request = (destination: number | null, qty = 2) => ({
  type: 'placeOrder', kind: 'market', side: 'buy', good: 'wire', qty, station: 2, destination,
  limit: null, stop: null, maxSpend: 100000,
} as const);

function solo(mode: GameMode) {
  const state = newMatch({ mode, seed: 7, match: 'paid', players: [{ human: true, name: 'Buyer' }] });
  const [miner, courier] = state.hulls.filter(h => h.owner === 0);
  for (let i = 0; i < 24; i++) step(state);
  return { state, miner, courier };
}

describe.each(['warp', 'colony'] as const)('%s receipt flight', mode => {
  it('pays once, launches only after a separate order and replays both receipts without changing the route', async () => {
    const { state, miner } = solo(mode);
    const store = new MemoryStore();
    const a = new Authority(state, [{ last: 0, receipts: [] }], {
      match: state.match, title: '', mode: 'solo', devices: [null], names: ['Buyer'], tick: state.tick, updated: 0, phase: 'playing',
    }, store);
    await a.flush(true);
    const send = (seq: number, command: Command) => ({
      seq, command, hash: payloadHash(command), match: state.match, seat: 0, id: 'action-' + seq,
    });
    const command = request(miner.id);
    const first = send(1, command);
    const paid = a.submit(0, first);
    await a.flush();
    const receipt = await paid;
    if (!receipt.ok) throw Error(receipt.code);
    expect(receipt.made).toMatchObject({ purchase: 1, filled: 2, cash: 1300 });
    const v = viewFor(state, 0);
    expect(v.me.cash).toBe(98700);
    expect(miner.route).toEqual([]);
    const flight = pickupFlight(v, 1)!;
    const html = tradeBanner(v, { command, made: receipt.made });
    expect(html).toContain('Fly Prospector to Depot 3');
    expect(html).toContain('Next freight in 0:40');
    expect(html).toContain('Direct flight ≈');
    expect(html).toContain('Wait');
    expect(html).not.toContain('data-do="submit"');
    expect(flight.command).toMatchObject({ type: 'visitDepot', ship: miner.id, station: 2, queue: false });
    expect(parseCommand(flight.command)).toEqual(flight.command);
    const second = send(2, flight.command!);
    const flying = a.submit(0, second);
    await a.flush();
    const visit = await flying;
    expect(visit.ok).toBe(true);
    expect(miner.route).toHaveLength(1);
    expect(pickupFlight(viewFor(state, 0), 1)?.command).toBeUndefined();
    const back = await Authority.restore(store, state.match);
    expect(await back.submit(0, first)).toEqual(receipt);
    expect(await back.submit(0, second)).toEqual(visit);
    expect(hashOf(back.state)).toBe(hashOf(state));
    expect(back.state.accounts[0].cash).toBe(98700);
    expect([...problems(back.state), ...tallyProblems(back.state)]).toEqual([]);
  });

  it('keeps an open remainder separate, binds the tap to the current paid pickup and respects other work', () => {
    const { state, miner, courier } = solo(mode);
    const command = { ...request(miner.id, 5), kind: 'limit', limit: 650, maxSpend: null } as const;
    const r = perform(state, 0, command);
    if (!r.ok) throw Error(r.code);
    const v = viewFor(state, 0);
    const banner = tradeBanner(v, { command, made: r.made });
    expect(banner).toContain('Partial 2/5');
    expect(banner).toContain('3 open');
    const held = v.me.cashHeld;
    expect(held).toBe(1950);
    const old = pickupFlight(v, 1)!;
    expect(old.command?.ship).toBe(miner.id);
    expect(perform(state, 0, { type: 'routePurchase', order: 1, ship: courier.id }).ok).toBe(true);
    const fresh = viewFor(state, 0);
    expect(fresh.me.cashHeld).toBe(held);
    expect(orders(fresh, true)).toContain('Fly Courier to Depot 3');
    expect(pickupFlight(fresh, 1)?.action).not.toBe(old.action);
    expect(courier.route).toEqual([]);
    expect(miner.route).toEqual([]);
    const s = fresh.ships[courier.id] as OwnShipView;
    const fly = () => pickupFlight(fresh, 1)?.command;
    s.near.station = 2;
    expect(fly()).toBeUndefined();
    s.near.station = null;
    s.automation = { used: 0, slots: 1, cores: 0, powered: 0, jobs: [{
      id: 1, plan: { kind: 'mine', ore: 'iron', region: 1 }, status: 'queued', paused: false, active: false, progress: 0, modules: [],
    }] };
    expect(fly()).toBeUndefined();
    s.automation.jobs[0].paused = true;
    expect(fly()?.ship).toBe(courier.id);
    const bots = s.crew.bots;
    s.crew.bots = 0;
    expect(fly()).toBeUndefined();
    s.crew.bots = bots;
    for (const m of Object.values(s.modules)) if (m.storage) m.storage.allow = ['iron'];
    expect(fly()).toBeUndefined();
    delete fresh.ships[courier.id];
    expect(fly()).toBeUndefined();
    expect(perform(state, 0, { type: 'routePurchase', order: 1, ship: null }).ok).toBe(true);
    expect(pickupFlight(viewFor(state, 0), 1)?.command).toBeUndefined();
    expect(tradeBanner(v, { command, made: null })).not.toContain('flyPurchase');
  });

  it('rejects a stale guest tap on the host without clearing a newer course or pausing automation', () => {
    const { state, miner, courier } = solo(mode);
    const send = (command: Command) => {
      expect(perform(state, 0, command)).toMatchObject({ ok: true });
    };
    send(request(miner.id));
    const tap = pickupFlight(viewFor(state, 0), 1)!.command!;
    expect(tap.purchase).toBe(1);
    const unchanged = (command = tap) => {
      const before = hashOf(state);
      expect(perform(state, 0, command).ok).toBe(false);
      expect(hashOf(state)).toBe(before);
    };
    unchanged({ ...tap, station: 0 });
    unchanged({ ...tap, purchase: 2 });
    send({ type: 'routePurchase', order: 1, ship: courier.id });
    unchanged();
    send({ type: 'routePurchase', order: 1, ship: miner.id });
    send({ type: 'move', ship: miner.id, queue: false, x: 500, y: 90, heading: null });
    unchanged();
    expect(miner.route[0].kind).toBe('move');
    send({ type: 'stop', ship: miner.id });
    send({ type: 'automate', ship: miner.id, plan: { kind: 'freight', from: { station: 0 },
      to: { station: 1 }, good: 'steel', minCargo: 1, minStock: 0 } });
    unchanged();
    const job = miner.automation!.jobs[0];
    expect(job.paused).toBeUndefined();
    const s = viewFor(state, 0).ships[miner.id] as OwnShipView;
    expect(s.automation!.jobs[0].paused).toBe(false);
    send({ type: 'automationJob', ship: miner.id, job: job.id, action: 'pause' });
    const bins = miner.parts.filter(p => p.store);
    expect(bins.length).toBeGreaterThan(0);
    for (const bin of bins) send({ type: 'setStorage', ship: miner.id, module: bin.id, allow: ['iron'] });
    unchanged();
    for (const bin of bins) send({ type: 'setStorage', ship: miner.id, module: bin.id, allow: null });
    send(tap);
    unchanged();
    expect(miner.route).toHaveLength(1);
    expect(state.accounts[0].cash).toBe(98700);
  });

  it('allows the original depot orders, but binds a pickup to an explicit immediate visit', () => {
    const direct = { type: 'visitDepot', station: 2, ship: 12, queue: false } as const;
    expect(parseCommand({ ...direct, station: null, queue: true })).toBeTruthy();
    const guarded = { ...direct, purchase: 1 };
    expect(parseCommand(guarded)).toEqual(guarded);
    for (const bad of [{ queue: true }, { station: null }, { purchase: 0 }, { purchase: '1' }, { extra: 1 }])
      expect(parseCommand({ ...guarded, ...bad })).toBeNull();

    const { state, miner } = solo(mode);
    const empty = { ...request(miner.id), kind: 'limit', maxSpend: null, limit: 1 } as const;
    const r = perform(state, 0, empty);
    if (!r.ok) throw Error(r.code);
    const v = viewFor(state, 0);
    expect(tradeBanner(v, { command: empty, made: r.made })).not.toContain('flyPurchase');
    expect(perform(state, 0, { ...guarded, ship: miner.id }).ok).toBe(false);
    expect(miner.route).toEqual([]);
  });

  it('uses the guest\'s own receipt and never the host ship or the ship currently selected', async () => {
    const table = openTable();
    let ship = -1;
    await table.start({ mode, rivals: 0 }, state => {
      quiet(state);
      ship = state.hulls.find(h => h.owner === 1 && h.courier)!.id;
      endow(state, 0, 'wire', 2, 2);
      expect(perform(state, 0, { type: 'placeOrder', side: 'sell', kind: 'limit', good: 'wire', station: 2,
        qty: 2, limit: 650, stop: null, maxSpend: null }).ok).toBe(true);
    });
    try {
      const send = async (c: Command) => {
        const pending = table.guest.send(c);
        await table.advance(7);
        expect(await pending).toMatchObject({ ok: true });
      };
      await send(request(ship));
      const v = table.guest.view!;
      const plan = pickupFlight(v, 1);
      expect(plan?.command?.ship).toBe(ship);
      expect(pickupFlight(table.host.view!, 1)).toBeUndefined();
      expect((v.ships[ship] as OwnShipView).route).toHaveLength(0);
      await send(plan!.command!);
      const after = table.guest.view!;
      expect(after.me.cash).toBe(v.me.cash);
      expect((after.ships[ship] as OwnShipView).route).toHaveLength(1);
      expect(pickupFlight(after, 1)?.command).toBeUndefined();
    } finally {
      await table.guest.close();
      await table.host.close();
    }
  });
});
