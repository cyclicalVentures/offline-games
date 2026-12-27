import { describe, expect, it, vi } from 'vitest';
import {
  CELL,
  type Command,
  type OwnShipView,
  type PoseFrame,
  type Receipt,
  type View,
} from '../../src/games/belt-foundry/shared';
import { indexOf } from '../../src/games/belt-foundry/core/bag';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { cancelOrder, ordersOf, placeOrder } from '../../src/games/belt-foundry/core/market';
import { OLDER } from '../../src/games/belt-foundry/core/match';
import { streamSeed } from '../../src/games/belt-foundry/core/random';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { put } from '../../src/games/belt-foundry/core/store';
import { savesIn } from '../../src/games/belt-foundry/net';
import { RULES, type Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { decode, encode, type GuestMessage, type HostMessage } from '../../src/games/belt-foundry/net/wire';
import { anyCommand } from './monkey';

// These scenes play minutes of a match, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

type Table = ReturnType<typeof openTable>;
/** The real match inside the host, which only tests may look at. */
const matchOf = (table: Table) => (table.host as unknown as { authority: Authority }).authority.state;
/** The first ship of whoever looks. */
const first = (view: View | null) => Number(Object.keys(view!.ships).find((id) => view!.ships[+id].own));
/** Watches a promise without waiting for it. */
function follow<T>(promise: Promise<T>) {
  const seen: { value: T | null; error: string } = { value: null, error: '' };
  promise.then(
    (value) => (seen.value = value),
    (error: Error) => (seen.error = error.message),
  );
  return seen;
}
/** Asks for a break so the last changes can arrive, then compares both ends. */
async function settled(table: Table) {
  if (!table.host.pause) table.host.askPause();
  await table.advance(5);
  const state = matchOf(table);
  expect(problems(state)).toEqual([]);
  const real = JSON.parse(JSON.stringify(viewFor(state, 1))) as View;
  // Whatever still moved has a pose of up to a second ago in the view. The fast lane has the newest.
  for (const key of ['ships', 'rocks'] as const)
    for (const [id, body] of Object.entries(real[key])) {
      const { at, x, y, heading } = table.guest.view![key][Number(id)];
      expect(body.at - at).toBeLessThan(10);
      if (body.at === at) continue;
      const drawn = table.guest.poses.at(Number(id), table.clock.now())!;
      expect(Math.hypot(drawn.x - body.x, drawn.y - body.y)).toBeLessThan(CELL);
      Object.assign(body, { at, x, y, heading });
    }
  expect(table.guest.view).toEqual(real);
}

describe('two phones at one table', () => {
  it('pairs, readies up, starts, and plays in turn without ever sharing a seat', async () => {
    const table = openTable();
    const { host, guest } = table;
    expect([host.link.state, guest.link.state]).toEqual(['unpaired', 'unpaired']);
    expect(host.lobby).toMatchObject({
      canStart: false,
      seats: [
        { name: 'Kenneth', you: true },
        { name: 'Open seat', connected: false },
      ],
    });
    await expect(host.start()).rejects.toThrow('ready');
    await table.pair();
    expect([host.link.state, guest.link.state]).toEqual(['connected', 'connected']);
    expect(host.lobby.seats[1]).toMatchObject({ name: 'Fenix', connected: true, ready: false });

    host.configure({ seed: 7, rivals: 2 });
    guest.setReady(true);
    host.setReady(true);
    await table.advance(3);
    expect(host.lobby.canStart).toBe(true);
    expect(guest.lobby).toMatchObject({
      options: { rivals: 2 },
      canStart: false,
      seats: [
        { name: 'Kenneth', you: false, host: true, ready: true },
        { name: 'Fenix', you: true, host: false, ready: true },
      ],
    });
    await host.start();
    await table.advance(3);
    expect([host.phase, guest.phase, host.seat, guest.seat]).toEqual(['playing', 'playing', 0, 1]);
    expect([host.link.fastPoses, guest.link.fastPoses]).toEqual([true, true]);
    expect(Object.values(guest.view!.corps).map((c) => [c.name, c.human])).toEqual([
      ['Kenneth', true],
      ['Fenix', true],
      ['Solar Forge', false],
      ['Deepfield', false],
    ]);

    const move = (view: View): Command => {
      const ship = first(view);
      const { x, y } = view.ships[ship];
      return { type: 'move', ship, x: Math.round(x + 5000), y: Math.round(y), heading: null, queue: false };
    };
    const theirs = follow(guest.send(move(guest.view!)));
    expect(guest.pending).toHaveLength(1);
    const mine = follow(host.send(move(host.view!)));
    await table.advance(3);
    expect(theirs.value).toMatchObject({ ok: true, seq: 1 });
    expect(mine.value).toMatchObject({ ok: true, seq: 1 });
    expect(guest.pending).toEqual([]);
    // It may have to turn round for five cells, since it only pushes away from its nozzles.
    await table.advance(300);
    for (const { view } of [host, guest]) {
      const ship = view!.ships[first(view)] as OwnShipView;
      expect(ship.owner).toBe(view!.seat);
      expect(ship.route).toEqual([]);
    }
    await settled(table);
  });

  it('shows the result of an order before the answer arrives', async () => {
    const table = openTable();
    await table.start();
    let atAnswer: string | undefined;
    void table.guest.send({ type: 'rename', ship: first(table.guest.view), name: 'Plover' })
      .then(() => (atAnswer = table.guest.view!.ships[first(table.guest.view)].name));
    let atOwn: string | undefined;
    void table.host.send({ type: 'rename', ship: first(table.host.view), name: 'Wren' })
      .then(() => (atOwn = table.host.view!.ships[first(table.host.view)].name));
    await table.advance(3);
    expect([atAnswer, atOwn]).toEqual(['Plover', 'Wren']);
  });

  it('keeps the guest exactly in step through a busy match, whatever is ordered', async () => {
    const table = openTable();
    await table.start({ rivals: 1, seed: 11 });
    const streams = { a: streamSeed(1, 'a'), b: streamSeed(1, 'b') };
    let revisions = 0;
    table.guest.subscribe((change) => change === 'view' && revisions++);
    for (let i = 0; i < 160; i++) {
      void table.guest
        .send(anyCommand(table.guest.view!, { monkey: (streams.a = (streams.a * 69069 + 1) >>> 0) }))
        .catch(() => {});
      if (i % 2)
        void table.host.send(
          anyCommand(table.host.view!, { monkey: (streams.b = (streams.b * 69069 + 1) >>> 0) }),
        );
      await table.advance(7);
    }
    expect(table.guest.pending).toEqual([]);
    expect(revisions).toBeGreaterThan(500);
    await settled(table);
  }, 30_000);
});

/** The guest has ten credits, and two trusses are for sale at three credits each. */
function shop(state: State) {
  const truss = indexOf.truss;
  state.accounts.forEach((_, owner) =>
    [...ordersOf(state, owner)].forEach((o) => cancelOrder(state, owner, o.id)),
  );
  // Nobody else trades while this scene plays.
  state.accounts.forEach((a, owner) => {
    if (owner < 2) return;
    state.ledger.cashStart -= a.cash;
    a.cash = 0;
  });
  state.ledger.cashStart -= state.accounts[1].cash - 1000;
  state.accounts[1].cash = 1000;
  state.accounts[0].stock[0][truss] = 2;
  state.ledger.start[truss] += 2;
  state.ledger.stations[0].start[truss] += 2;
  placeOrder(state, 0, {
    kind: 'limit',
    side: 'sell',
    good: truss,
    station: 0,
    qty: 2,
    limit: 300,
    stop: null,
    maxSpend: null,
  });
}
const buy: Command = {
  type: 'placeOrder',
  kind: 'market',
  side: 'buy',
  good: 'truss',
  station: 0, qty: 2,
  limit: null,
  stop: null,
  maxSpend: null,
};
const bought = (table: Table) => {
  const { accounts, books } = matchOf(table);
  const truss = indexOf.truss;
  return { cash: accounts[1].cash, trusses: accounts[1].stock[0][truss], volume: books[truss].volume };
};
const ONCE = { cash: 400, trusses: 2, volume: 2 };
const NEVER = { cash: 1000, trusses: 0, volume: 0 };
const FILLED = { ok: true, seq: 1, made: { type: 'order', order: null, filled: 2, cash: 600, open: 0, cut: 0, why: null } };

describe('a trade that is cut off', () => {
  const open = async () => {
    const table = openTable();
    await table.start({ rivals: 0 }, shop);
    expect(bought(table)).toEqual(NEVER);
    return table;
  };
  const receiptOnWire = (message: Uint8Array) => {
    const inside = decode(message);
    return 'value' in inside && (inside.value as { t: string }).t === 'receipt';
  };

  it('retries the same stored trade if both the first request and its first receipt vanish', async () => {
    const table = await open();
    const { road, guest } = table;
    let receipts = 0;
    const commands: string[] = [];
    road.watch = (from, bytes, fast) => {
      if (fast) return true;
      if (from === 'host') return !receiptOnWire(bytes) || ++receipts > 1;
      const packet = decode(bytes);
      if ('value' in packet) {
        const m = packet.value as GuestMessage;
        if (m.t === 'command') {
          commands.push(JSON.stringify(m.envelope));
          return commands.length > 1;
        }
      }
      return true;
    };
    const a = follow(guest.send(buy));
    const b = follow(guest.send({ type: 'rename', ship: first(guest.view), name: 'After' }));
    await table.advance(15);
    expect(bought(table)).toEqual(NEVER);
    expect(commands).toHaveLength(1);
    expect((await table.phones.guest.store.load('table'))?.guest?.pending).toEqual(guest.pending);
    await table.advance(15);
    expect(bought(table)).toEqual(ONCE);
    expect(a.value).toBeNull();
    expect(b.value).toBeNull();
    await table.advance(36);
    expect(commands).toHaveLength(4);
    expect(new Set(commands.slice(0, 3)).size).toBe(1);
    expect(a.value).toMatchObject(FILLED);
    expect(b.value).toMatchObject({ ok: true, seq: 2 });
    expect(bought(table)).toEqual(ONCE);
    expect(guest.pending).toEqual([]);
    expect(table.host.pause).toBeNull();
    await settled(table);
  });

  it('before the order reaches the host: it waits on the guest and buys once', async () => {
    const table = await open();
    const answer = follow(table.guest.send(buy));
    table.road.cut();
    await table.advance(30);
    expect(bought(table)).toEqual(NEVER);
    expect(table.guest.pending).toHaveLength(1);
    expect(table.host.pause).toBeNull();
    expect(table.guest.pause).toMatchObject({ reason: 'disconnected', waitingFor: [0] });
    table.road.mend();
    await table.advance(3);
    expect(answer.value).toMatchObject(FILLED);
    expect(bought(table)).toEqual(ONCE);
    expect(table.guest.view!.me.depot.stations[0].stock.truss).toBe(2);
    await settled(table);
  });

  it('after the commit, before the receipt: the retry gets the first answer', async () => {
    const table = await open();
    let lost = 0;
    table.road.watch = (from, message, fast) => {
      if (from !== 'host' || fast || !receiptOnWire(message)) return true;
      lost++;
      table.road.cut();
      return false;
    };
    const answer = follow(table.guest.send(buy));
    await table.advance(5);
    expect(lost).toBe(1);
    expect(answer.value).toBeNull();
    expect(bought(table)).toEqual(ONCE);
    table.road.watch = () => true;
    table.road.mend();
    await table.advance(3);
    expect(answer.value).toMatchObject(FILLED);
    expect(bought(table)).toEqual(ONCE);
    await settled(table);
  });

  it('while the guest reloads: the order is still pending and buys once', async () => {
    const table = await open();
    table.road.watch = (from, message, fast) => from !== 'host' || fast || !receiptOnWire(message);
    void table.guest.send(buy).catch(() => {});
    await table.advance(3);
    expect(bought(table)).toEqual(ONCE);
    const [asked] = table.guest.pending;
    await table.guest.close();
    await table.advance(3);
    expect(table.host.link).toMatchObject({ state: 'lost', problem: expect.stringContaining('Fenix left') });

    table.road.watch = () => true;
    await table.reopenGuest();
    expect(table.guest.pending).toEqual([asked]);
    expect(table.guest.lobby.seats[0].name).toBe('Kenneth');
    const receipts: Receipt[] = [];
    table.guest.subscribe((change) => change === 'receipt' && receipts.push({} as Receipt));
    await table.pair();
    await table.advance(40);
    expect(table.guest.pending).toEqual([]);
    expect(receipts).toHaveLength(1);
    expect(bought(table)).toEqual(ONCE);
    expect(table.guest.view!.me.fills).toMatchObject(
      Object.fromEntries(Object.keys(table.guest.view!.me.fills).map((k) => [k, { qty: 2, price: 300 }])),
    );
    expect(Object.keys(table.guest.view!.me.fills)).toHaveLength(1);
    // The next order takes the next number.
    const next = follow(table.guest.send({ type: 'rename', ship: first(table.guest.view), name: 'Plover' }));
    await table.advance(3);
    expect(next.value).toMatchObject({ ok: true, seq: 2 });
    await settled(table);
  });

  it.each(['before', 'after'] as const)(
    'when the host dies right %s storing it: one purchase after both come back',
    async (when) => {
      const table = await open();
      const { store } = table.phones.host;
      // The page is gone from here on, so this write either never happens or is never heard of.
      let dead = false;
      store[when] = (_, write) => {
        if (!write.journal?.some((e) => e.action)) return;
        dead = true;
        return new Promise(() => {});
      };
      const answer = follow(table.guest.send(buy));
      await table.advance(5);
      expect(dead).toBe(true);
      expect(answer.value).toBeNull();
      // Nobody saw a trade that is not safe yet.
      expect(table.guest.view!.me.cash).toBe(1000);
      expect(table.host.view!.market.truss.volume).toBe(0);

      table.road.lose();
      store[when] = null;
      const old = table.host as unknown as { stops: (() => void)[] };
      old.stops.forEach((stop) => stop());
      await table.advance(3);
      await table.reopenHost();
      expect(bought(table)).toEqual(when === 'after' ? ONCE : NEVER);
      expect(table.host.pause).toMatchObject({ reason: 'disconnected', waitingFor: [1] });
      await table.pair();
      await table.advance(3);
      expect(table.host.pause).toMatchObject({ reason: 'restored', waitingFor: [0, 1] });
      // A durable receipt is available during the hold. A new purchase waits for both players.
      if (when === 'after') expect(answer.value).toMatchObject(FILLED);
      else expect(answer.value).toBeNull();
      expect(bought(table)).toEqual(when === 'after' ? ONCE : NEVER);
      table.host.resume();
      table.guest.resume();
      await table.advance(35);
      expect(answer.value).toMatchObject(FILLED);
      expect(bought(table)).toEqual(ONCE);
      expect(table.host.pause).toBeNull();
      await settled(table);
    },
  );
});

describe('time stands still for everyone', () => {
  it('while a phone is gone, then counts down', async () => {
    const table = openTable();
    await table.start();
    const { host, guest, road } = table;
    const before = host.view!.tick;
    road.cut();
    await table.advance(51);
    const { tick } = matchOf(table);
    expect(tick - before).toBeGreaterThanOrEqual(45);
    expect(tick - before).toBeLessThanOrEqual(51);
    await table.advance(300);
    expect(matchOf(table).tick).toBe(tick);
    // The exact moment is stored, not the last whole second.
    expect(host.savedTick).toBe(tick);
    expect(await guest.send({ type: 'expandDepot', station: 0 })).toMatchObject({ ok: false, code: 'paused' });
    expect(await host.send({ type: 'expandDepot', station: 0 })).toMatchObject({ ok: false, code: 'paused' });
    road.mend();
    await table.advance(2);
    expect(host.pause).toEqual({ reason: 'disconnected', waitingFor: [], resumesIn: 3000 });
    expect(guest.pause).toEqual(host.pause);
    await table.advance(20);
    expect(guest.pause).toMatchObject({ resumesIn: 1000 });
    expect(matchOf(table).tick).toBe(tick);
    await table.advance(12);
    expect([host.pause, guest.pause]).toEqual([null, null]);
    expect(matchOf(table).tick).toBeGreaterThan(tick);
    expect(matchOf(table).tick - tick).toBeLessThan(8);
  });

  it('after ten missed beats when a phone goes silent without saying so', async () => {
    const table = openTable();
    await table.start();
    const { tick } = matchOf(table);
    table.road.watch = (from) => from === 'host';
    await table.advance(43);
    expect(table.host.pause).toBeNull();
    await table.advance(10);
    expect(table.host.pause).toMatchObject({ reason: 'disconnected', waitingFor: [1] });
    expect(matchOf(table).tick - tick).toBeLessThanOrEqual(50);
    // The same road works again. Nobody has to pair.
    table.road.watch = () => true;
    await table.advance(40);
    expect(table.host.pause).toBeNull();
    await settled(table);
  });

  it('while a page is hidden, on either phone', async () => {
    const table = openTable();
    await table.start();
    const { host, guest, road, phones } = table;
    phones.guest.page.hide(true);
    road.hide('guest');
    await table.advance(3);
    const { tick } = matchOf(table);
    expect(host.pause).toMatchObject({ reason: 'away', waitingFor: [1] });
    await table.advance(100);
    phones.guest.page.hide(false);
    road.mend();
    await table.advance(35);
    expect([host.pause, guest.pause]).toEqual([null, null]);

    phones.host.page.hide(true);
    road.hide('host');
    await table.advance(3);
    expect(host.pause).toMatchObject({ reason: 'away', waitingFor: [0] });
    expect(guest.pause).toMatchObject({ reason: 'away', waitingFor: [0] });
    expect(host.savedTick).toBe(matchOf(table).tick);
    expect(matchOf(table).tick - tick).toBeLessThan(12);
  });

  it('when someone asks, until both agree', async () => {
    const table = openTable();
    await table.start();
    const { host, guest } = table;
    guest.askPause();
    await table.advance(2);
    expect(host.pause).toEqual({ reason: 'asked', waitingFor: [0, 1], resumesIn: null });
    host.resume();
    await table.advance(50);
    expect(guest.pause).toEqual({ reason: 'asked', waitingFor: [1], resumesIn: null });
    // Losing and finding each other again does not count as agreeing.
    table.road.cut();
    await table.advance(30);
    table.road.mend();
    await table.advance(50);
    expect(guest.pause).toMatchObject({ reason: 'asked', waitingFor: [1] });
    guest.resume();
    await table.advance(35);
    expect([host.pause, guest.pause]).toEqual([null, null]);
  });

  it('while the host phone cannot save', async () => {
    const table = openTable();
    await table.start();
    const { store } = table.phones.host;
    store.before = () => {
      throw Error('No space left');
    };
    const answer = follow(table.guest.send({ type: 'rename', ship: first(table.guest.view), name: 'Plover' }));
    await table.advance(5);
    expect(table.host.pause).toMatchObject({ reason: 'saveFailed' });
    expect(table.guest.pause).toMatchObject({ reason: 'saveFailed' });
    expect(answer.value).toBeNull();
    expect(table.guest.view!.ships[first(table.guest.view)].name).not.toBe('Plover');
    store.before = null;
    await table.advance(40);
    expect(answer.value).toMatchObject({ ok: true });
    expect(table.host.pause).toBeNull();
    expect(table.guest.view!.ships[first(table.guest.view)].name).toBe('Plover');
  });
});

describe('seats', () => {
  it('belong to the phone that started the match', async () => {
    const table = openTable();
    await table.start();
    await table.guest.close();
    await table.advance(2);
    table.join('stranger', 'Mallory');
    await expect(table.pair()).rejects.toThrow('That match belongs to other phones.');
    await table.host.close();
    await table.reopenHost();
    expect(table.host.lobby.seats[1].name).toBe('Fenix');
    await expect(table.pair()).rejects.toThrow('That match belongs to other phones.');
    table.join('guest', 'Fenix');
    await table.pair();
    await table.advance(3);
    expect(table.guest.view).toMatchObject({ seat: 1, corps: { 1: { name: 'Fenix' } } });
  });

  it('go to whoever comes next while the match has not started', async () => {
    const table = openTable();
    await table.pair();
    await table.guest.close();
    await table.advance(2);
    expect(table.host.lobby.seats[1]).toMatchObject({ name: 'Open seat', connected: false, ready: false });
    table.join('stranger', 'Kenneth');
    await table.pair();
    expect(table.host.lobby.seats[1]).toMatchObject({ name: 'Kenneth 2', connected: true });
  });

  it('are found again through Join as well as through the saved matches', async () => {
    const table = openTable();
    await table.start({ rivals: 0 }, shop);
    table.road.watch = (from) => from === 'guest';
    void table.guest.send(buy).catch(() => {});
    await table.advance(3);
    await table.guest.close();
    await table.advance(1);
    table.road.watch = () => true;
    table.join('guest');
    expect(table.guest.match).toBe('');
    await table.pair();
    await table.advance(5);
    expect(table.guest.pending).toEqual([]);
    expect(bought(table)).toEqual(ONCE);
  });

  describe('need the same rules on both phones', () => {
    /** Makes the guest introduce itself as another build, and notes all the host tells it. */
    const outdated = (table: Table, old: (version: string[]) => string[]) => {
      const { heard } = tap(table);
      const { watch } = table.road;
      table.road.watch = (from, message, fast) => {
        const inside = decode(message);
        if (!('value' in inside) || (inside.value as GuestMessage).t !== 'hello')
          return watch(from, message, fast);
        const hello = inside.value as GuestMessage & { t: 'hello' };
        return encode({ ...hello, version: old(hello.version.split('.')).join('.') });
      };
      return heard;
    };
    const UPDATE = { state: 'lost', problem: expect.stringMatching(/different versions.*Update both/) };

    it.each([
      ['contract', ([, ...rest]: string[]) => ['0', ...rest]],
      ['rules', ([contract, , , catalog]: string[]) => [contract, '1', '1', catalog]],
      ['catalogue', (version: string[]) => [...version.slice(0, -1), 'other']],
    ])('and tell both players when the %s differs', async (_, old) => {
      const table = openTable();
      const heard = outdated(table, old);
      await table.pair();
      await table.advance(30);
      expect(table.host.link).toMatchObject(UPDATE);
      expect(table.guest.link).toMatchObject(UPDATE);
      expect(table.host.lobby).toMatchObject({ canStart: false, seats: [{}, { connected: false }] });
      // Nothing about the match leaves the host, and nothing is saved.
      expect([...new Set(heard.map((m) => m.t))].sort()).toEqual(['again', 'refused']);
      for (const { store } of [table.phones.host, table.phones.guest]) expect(await store.list()).toEqual([]);
    });

    it('also in a saved match, which goes on once both are updated', async () => {
      const table = openTable();
      await table.start({ rivals: 0 }, shop);
      const cash = table.guest.view!.me.cash;
      const { watch } = table.road;
      table.road.lose();
      await table.advance(2);
      outdated(table, (version) => [...version.slice(0, -1), 'other']);
      await table.pair();
      await table.advance(30);
      expect(table.host.link).toMatchObject(UPDATE);
      expect(table.guest.link).toMatchObject(UPDATE);
      expect(table.host.pause).toMatchObject({ reason: 'disconnected', waitingFor: [1] });
      table.road.watch = watch;
      await table.pair();
      await table.advance(40);
      expect([table.host.link, table.guest.link]).toMatchObject([
        { state: 'connected', problem: '' },
        { state: 'connected', problem: '' },
      ]);
      expect(table.host.pause).toBeNull();
      expect(table.guest.view!.me.cash).toBe(cash);
    });
  });

  it('say why they cannot be opened when the rules have changed', async () => {
    const table = openTable();
    await table.start();
    await table.advance(20);
    await table.host.close();
    const { store } = table.phones.host;
    const saved = (await store.load('table'))!;
    const [schema, rules] = RULES.split('.').map(Number);
    /** Puts the match back as another version would have left it. */
    const leave = async (rules: string, journal = saved.journal) => {
      await store.remove('table');
      await store.commit('table', {
        slot: { ...saved.slot, rules },
        checkpoint: { ...saved.checkpoint!, rules },
        journal,
      });
      return (await savesIn(store))[0];
    };
    const order = { n: saved.checkpoint!.after + 1, tick: saved.checkpoint!.tick + 1, action: null };
    const problem = 'That match was saved by another version of the game.';
    expect(await leave(RULES, [order])).toMatchObject({ match: 'table', problem: '' });
    // Another shape of match does not open, unless it can be brought into the shape of today. A complete copy from other
    // rules does.
    for (const other of [OLDER[0] - 1, schema + 1]) {
      expect(await leave(other + '.' + rules)).toMatchObject({ match: 'table', problem, note: '' });
      await expect(table.reopenHost()).rejects.toThrow(problem);
    }
    for (const older of OLDER) expect(await leave(older + '.' + rules)).toMatchObject({ match: 'table', problem: '', note: '' });
    expect(await leave(schema + '.0', [order])).toMatchObject({ problem: '', note: expect.stringMatching(/^Goes back 1 s,/) });
    expect(await leave(schema + '.0', [])).toMatchObject({ match: 'table', problem: '', note: '' });
    await table.reopenHost();
    expect(table.host.phase).toBe('playing');
  });

  it('go back to the last full copy when the app was ended in the middle of play and then updated', async () => {
    const table = openTable();
    await table.start();
    const { store } = table.phones.host;
    const name = async (who: 'host' | 'guest', name: string) => {
      const phone = table[who];
      const answer = follow(phone.send({ type: 'rename', ship: first(phone.view), name }));
      await table.advance(5);
      expect(answer.value).toMatchObject({ ok: true });
    };
    const names = () => Object.values(matchOf(table).hulls).map((h) => h.name).slice(0, 2);
    /** The page is gone without a word, as when somebody swipes the app away. */
    const die = async () => {
      const row = (await store.load('table'))!;
      (table.host as unknown as { stops: (() => void)[] }).stops.forEach((stop) => stop());
      table.road.lose();
      await table.advance(3);
      // A page that is gone does not write a full copy because of the lost connection.
      await store.remove('table');
      await store.commit('table', { slot: row.slot, checkpoint: row.checkpoint!, journal: row.journal });
    };
    const back = async () => {
      await table.reopenHost();
      await table.pair();
      await table.advance(3);
      table.host.resume();
      table.guest.resume();
      await table.advance(60);
      expect([table.host.pause, table.guest.pause]).toEqual([null, null]);
    };
    await name('guest', 'Before');
    // Full copies come every 15 seconds.
    const copied = async () => (await store.load('table'))!.checkpoint!;
    const old = await copied();
    while ((await copied()).tick === old.tick) await table.advance(10);
    await table.advance(70);
    await name('guest', 'After');
    await name('host', 'Later');
    await die();
    const row = (await store.load('table'))!;
    const { tick } = row.checkpoint!;
    const lost = row.journal.at(-1)!.tick - tick;
    expect(row.journal.filter((e) => e.action)).toHaveLength(2);
    expect(lost).toBeGreaterThan(60);
    expect(lost).toBeLessThanOrEqual(150);
    const rules = RULES.split('.')[0] + '.0';
    await store.commit('table', { slot: { ...row.slot, rules }, checkpoint: { ...row.checkpoint!, rules } });
    const [slot] = await savesIn(store);
    expect(slot).toMatchObject({ problem: '', note: `Goes back ${Math.ceil(lost / 10)} s, to the last full save before the update` });

    await table.reopenHost();
    expect(matchOf(table).tick).toBe(tick);
    // What came after the copy never happened, for everybody.
    expect(names()[1]).toBe('Before');
    await table.pair();
    await table.advance(3);
    expect(table.guest.view!.ships[first(table.guest.view)].name).toBe('Before');
    expect(table.guest.pending).toEqual([]);
    // Nothing of the old orders is left over: a second end of the app loses nothing any more.
    table.host.resume();
    table.guest.resume();
    await table.advance(60);
    await name('guest', 'Once more');
    await name('host', 'Me too');
    const now = JSON.stringify(matchOf(table).hulls.map((h) => [h.id, h.name]));
    await die();
    expect((await savesIn(store))[0]).toMatchObject({ problem: '', note: '' });
    await back();
    expect(JSON.stringify(matchOf(table).hulls.map((h) => [h.id, h.name]))).toBe(now);
    await name('guest', 'And on');
    await settled(table);
  });

  it('open in one window at a time', async () => {
    const table = openTable();
    await table.start();
    await expect(table.reopenHost()).rejects.toThrow('already open');
    await expect(table.reopenGuest()).rejects.toThrow('already open');
    await table.host.close();
    await table.reopenHost();
    expect(table.host.phase).toBe('playing');
  });

  it('hear why the host is gone', async () => {
    const table = openTable();
    await table.start();
    await table.host.close();
    await table.advance(2);
    expect(table.guest.link).toMatchObject({
      state: 'lost',
      problem: expect.stringContaining('Kenneth closed the match'),
    });
    expect(table.guest.pause).toMatchObject({ reason: 'disconnected' });
    await expect(table.host.send({ type: 'concede' })).rejects.toThrow('No match');
  });
});

/** Everything the host says to the guest, decoded. */
function tap(table: Table) {
  const heard: HostMessage[] = [];
  const poses: PoseFrame[] = [];
  const { watch } = table.road;
  table.road.watch = (from, message, fast) => {
    if (from === 'host') {
      const inside = decode(message);
      if ('poses' in inside) poses.push(inside.poses);
      else heard.push(inside.value as HostMessage);
    }
    return watch(from, message, fast);
  };
  return { heard, poses };
}

describe('the road', () => {
  it('asks for a complete view when a change goes missing', async () => {
    const table = openTable();
    await table.start();
    let dropped = 0;
    const { heard } = tap(table);
    const { watch } = table.road;
    table.road.watch = (from, message, fast) => {
      const keep = watch(from, message, fast);
      const last = heard.at(-1);
      if (from !== 'host' || fast || last?.t !== 'view' || last.rev !== 12) return keep;
      dropped++;
      return false;
    };
    await table.advance(60);
    expect(dropped).toBeGreaterThan(0);
    // One complete view per loss, not one per change that was already on its way.
    expect(heard.filter((m) => m.t === 'view' && m.rev === 1)).toHaveLength(dropped);
    table.road.watch = () => true;
    await table.advance(10);
    await settled(table);
  });

  it('survives damaged messages in both directions', async () => {
    const table = openTable();
    await table.start();
    let n = 0;
    table.road.watch = (_, message) => {
      if (++n % 9) return true;
      const broken = message.slice();
      broken[n % broken.length] ^= 0x55;
      return broken;
    };
    for (let i = 0; i < 40; i++) {
      void table.guest.send({ type: 'setCollect', ship: first(table.guest.view), on: i % 2 > 0 });
      await table.advance(5);
    }
    table.road.watch = () => true;
    // A new route clears up whatever was lost.
    table.road.cut();
    table.road.mend();
    await table.advance(45);
    expect(table.guest.pending).toEqual([]);
    await settled(table);
  });

  it('never queues up more views than a slow guest can take', async () => {
    const table = openTable();
    await table.start();
    const { heard } = tap(table);
    const { watch } = table.road;
    // The guest is alive but has not finished drawing anything.
    table.road.watch = (from, message, fast) => {
      const inside = from === 'guest' ? decode(message) : null;
      if (!inside || !('value' in inside) || (inside.value as GuestMessage).t !== 'seen')
        return watch(from, message, fast);
      return encode({ ...(inside.value as GuestMessage & { t: 'seen' }), rev: 0 });
    };
    await table.advance(15);
    expect(heard.filter((m) => m.t === 'view').length).toBeLessThanOrEqual(4);
    // An answer still comes at once, together with what it did.
    const answer = follow(table.guest.send({ type: 'rename', ship: first(table.guest.view), name: 'Plover' }));
    await table.advance(2);
    expect(answer.value).toMatchObject({ ok: true });
    expect(table.guest.view!.ships[first(table.guest.view)].name).toBe('Plover');
    table.road.watch = () => true;
    await table.advance(10);
    await settled(table);
  });

  it('carries positions on the reliable lane when the fast one is closed or dead', async () => {
    for (const how of ['closed', 'dead'] as const) {
      const table = openTable();
      table.road.fast = how !== 'closed';
      const lanes = { fast: 0, reliable: 0 };
      table.road.watch = (from, message, fast) => {
        if (from !== 'host' || !('poses' in decode(message))) return true;
        lanes[fast ? 'fast' : 'reliable']++;
        return !fast;
      };
      await table.start();
      expect(table.guest.link.fastPoses).toBe(how !== 'closed');
      const { x, y } = table.host.view!.ships[first(table.host.view)];
      const id = first(table.guest.view);
    const ship = table.guest.view!.ships[id];
      void table.guest.send({
        type: 'move',
        ship: id,
        x: Math.round(ship.x + 30_000),
        y: Math.round(ship.y),
        heading: null,
        queue: false,
      });
      expect({ x, y }).not.toEqual({ x: ship.x, y: ship.y });
      await table.advance(120);
      const now = table.clock.now();
      const drawn = table.guest.poses.at(id, now)!;
      const real = matchOf(table).hulls.find((h) => h.owner === 1)!;
      expect(Math.abs(drawn.x - real.x)).toBeLessThan(2500);
      expect(drawn.x - ship.x).toBeGreaterThan(4000);
      expect(lanes.reliable).toBeGreaterThan(30);
      expect(lanes.fast > 0).toBe(how === 'dead');
    }
  });

  it('never lets positions from an earlier connection move a ship', async () => {
    const table = openTable();
    await table.start();
    const old: Uint8Array[] = [];
    table.road.watch = (from, message, fast) => {
      if (from === 'host' && fast) old.push(message.slice());
      return true;
    };
    const id = first(table.guest.view);
    const ship = table.guest.view!.ships[id];
    void table.guest.send({
      type: 'move',
      ship: id,
      x: Math.round(ship.x + 20_000),
      y: Math.round(ship.y),
      heading: null,
      queue: false,
    });
    await table.advance(40);
    const stale = old.splice(0);
    expect(stale.length).toBeGreaterThan(30);
    table.road.cut();
    table.road.mend();
    await table.advance(45);
    const line = (table.guest as unknown as { line: { receive(message: Uint8Array, fast: boolean): void } })
      .line;
    const before = table.guest.poses.at(id, table.clock.now());
    for (const frame of stale) line.receive(frame, true);
    for (const frame of stale) line.receive(frame, false);
    expect(table.guest.poses.at(id, table.clock.now())).toEqual(before);
    // The newest one does count, so the test above means something.
    const [last] = old.slice(-1);
    line.receive(last, true);
    expect(table.guest.poses.at(id, table.clock.now())).not.toEqual(before);
  });
});

it('sends the guest exactly the same bytes whatever the host hides', async () => {
  const listen = async (secret: (state: State) => void) => {
    const table = openTable();
    const { heard, poses } = tap(table);
    await table.start({ rivals: 1, seed: 21 }, secret);
    void table.guest.send({
      type: 'mine',
      ship: first(table.guest.view),
      rock: Number(Object.keys(table.guest.view!.rocks)[0]),
      queue: false,
    });
    await table.advance(400);
    // Names of connections and orders are drawn afresh every time.
    const names = new Map<unknown, string>();
    const plain = (_: string, value: unknown) =>
      typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value)
        ? (names.get(value) ?? (names.set(value, 'id' + names.size), names.get(value)))
        : value;
    return JSON.stringify([heard, poses], (key, value) => (key === 'epoch' ? 0 : plain(key, value)));
  };
  const plain = await listen(() => {});
  const secret = await listen((state) => {
    const [host] = state.accounts;
    host.cash += 77_777;
    state.ledger.cashStart += 77_777;
    host.stock[0][indexOf.stellium] += 31;
    state.ledger.start[indexOf.stellium] += 31;
    state.ledger.stations[0].start[indexOf.stellium] += 31;
    const hull = state.hulls.find((h) => h.owner === 0)!;
    hull.name = 'Nightjar';
    put(hull.parts.find((p) => p.store)!, indexOf.polymer, 3);
    state.ledger.start[indexOf.polymer] += 3;
    state.corps[0].notices.push({ id: 999, tick: 0, code: 'arrived', urgent: true, ship: 1 });
  });
  expect(plain.length).toBeGreaterThan(50_000);
  expect(secret).toBe(plain);
  for (const word of ['Nightjar', '77777', '"seed":21', '"streams"', '"accounts"', '"ledger"'])
    expect(secret.includes(word)).toBe(false);
});
