import { describe, expect, it, vi } from 'vitest';
import {
  CELL,
  STARTER,
  TURN,
  cosine,
  payloadHash,
  sine,
  wrapHeading,
  type Command,
  type Envelope,
} from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { indexOf } from '../../src/games/belt-foundry/core/bag';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { cancelOrder, ordersOf, placeOrder } from '../../src/games/belt-foundry/core/market';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { streamSeed } from '../../src/games/belt-foundry/core/random';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore, type Slot } from '../../src/games/belt-foundry/net/store';
import { anyCommand } from './monkey';
import { Scene, at } from './scene';

// These scenes play minutes of a match, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

const fresh = (seed: number, seats = 3) =>
  newMatch({
    match: 'replay',
    seed,
    players: Array.from({ length: seats }, (_, i) => ({ name: 'S' + i, human: true })),
  });
/** Runs a list of commands at their ticks, optionally saving and loading along the way. */
function play(
  state: State,
  log: { tick: number; seat: number; command: Command }[],
  end: number,
  reload = 0,
) {
  let i = 0;
  while (state.tick < end) {
    while (log[i]?.tick === state.tick) perform(state, log[i].seat, log[i++].command);
    if (reload && state.tick % reload === reload - 1) state = JSON.parse(JSON.stringify(state)) as State;
    step(state);
  }
  return state;
}

it('gives the same match for the same orders over 10,000 ticks, however often it is saved', () => {
  const streams = { monkey: streamSeed(3, 'monkey') };
  const log: { tick: number; seat: number; command: Command }[] = [];
  let state = fresh(3);
  while (state.tick < 10_000) {
    if (state.tick % 12 === 0) {
      const seat = (state.tick / 12) % 3;
      const command = anyCommand(viewFor(state, seat), streams);
      log.push({ tick: state.tick, seat, command });
      perform(state, seat, command);
    }
    step(state);
  }
  const hash = hashOf(state);
  expect(problems(state)).toEqual([]);
  expect(hashOf(play(fresh(3), log, 10_000))).toBe(hash);
  expect(hashOf(play(fresh(3), log, 10_000, 331))).toBe(hash);
  expect(hashOf(play(fresh(4), log, 1000))).not.toBe(hashOf(play(fresh(3), log, 1000)));
}, 60_000);

/** Six armed ships within range of each other, far from every protected zone. */
function brawl() {
  const scene = new Scene({ seed: 21, players: 3 });
  const front = STARTER.modules.filter((m) => m.type !== 'drill');
  const middle = { x: 0, y: 300 * CELL };
  for (let i = 0; i < 6; i++) {
    const angle = (i * TURN) / 6;
    const hull = scene.ship(
      [
        ...front,
        at('corridor', 2, 0),
        at('corridor', 2, -1),
        at(i % 3 ? 'cannon' : 'beam', 3, 0),
        at(i % 2 ? 'shield' : 'interceptor', 3, -1),
      ],
      { seat: i % 3, cargo: { steel: 60, control: 8, wire: 20 } },
    );
    hull.x = Math.round(middle.x + cosine(angle) * 24 * CELL);
    hull.y = Math.round(middle.y + sine(angle) * 24 * CELL);
    hull.heading = wrapHeading(angle + TURN / 2);
    hull.stance = 'attack';
  }
  scene.check();
  return scene.state;
}

it('gives the same fight for the same orders, however often it is saved', () => {
  const streams = { monkey: streamSeed(8, 'monkey') };
  const log: { tick: number; seat: number; command: Command }[] = [];
  const state = brawl();
  let lost = 0;
  const seen = new Set<string>();
  while (state.tick < 1500) {
    if (state.tick % 10 === 0) {
      const seat = (state.tick / 10) % 3;
      const command = anyCommand(viewFor(state, seat), streams);
      // Everyone flying off would end it early.
      if (!['visitDepot', 'mine', 'move', 'buildShip'].includes(command.type)) {
        log.push({ tick: state.tick, seat, command });
        perform(state, seat, command);
      }
    }
    const before = new Set(state.hulls.flatMap((h) => h.parts.map((p) => p.id)));
    step(state);
    for (const hull of state.hulls) for (const part of hull.parts) before.delete(part.id);
    lost += before.size;
    for (const shot of state.shots) seen.add(shot.weapon + ' ' + shot.result);
    if (!(state.tick % 25)) expect(problems(state)).toEqual([]);
  }
  expect([...seen]).toEqual(
    expect.arrayContaining(['beam hit', 'beam shielded', 'cannon hit', 'cannon intercepted']),
  );
  expect(lost).toBeGreaterThan(10);
  const hash = hashOf(state);
  expect(hashOf(play(brawl(), log, 1500))).toBe(hash);
  expect(hashOf(play(brawl(), log, 1500, 47))).toBe(hash);
}, 60_000);

const slot = (match: string): Slot => ({
  match,
  title: '',
  mode: 'solo',
  names: [],
  updated: 0,
  tick: 0,
  phase: 'playing',
  devices: [],
});
/** One seat with ten credits facing two trusses at three credits each. */
async function shop() {
  const state = fresh(5, 2);
  const truss = indexOf.truss;
  state.accounts.forEach((_, owner) =>
    [...ordersOf(state, owner)].forEach((o) => cancelOrder(state, owner, o.id)),
  );
  state.ledger.cashStart -= state.accounts[0].cash - 1000;
  state.accounts[0].cash = 1000;
  state.accounts[1].stock[truss] = 2;
  state.ledger.start[truss] += 2;
  placeOrder(state, 1, {
    kind: 'limit',
    side: 'sell',
    good: truss,
    qty: 2,
    limit: 300,
    stop: null,
    maxSpend: null,
  });
  const store = new MemoryStore();
  const authority = new Authority(
    state,
    [0, 1].map(() => ({ last: 0, receipts: [] })),
    slot(state.match),
    store,
  );
  await authority.flush(true);
  return { store, authority };
}
const envelope = (seq: number, command: Command, id = 'order-' + seq): Envelope => ({
  match: 'replay',
  seat: 0,
  seq,
  id,
  hash: payloadHash(command),
  command,
});
const buy: Command = {
  type: 'placeOrder',
  kind: 'market',
  side: 'buy',
  good: 'truss',
  qty: 2,
  limit: null,
  stop: null,
  maxSpend: null,
};
const holdings = ({ state }: Authority) => ({
  cash: state.accounts[0].cash,
  trusses: state.accounts[0].stock[indexOf.truss],
  paid: state.accounts[1].cash,
  volume: state.books[indexOf.truss].volume,
});

describe('a phone that closes in the middle of a purchase', () => {
  const once = { cash: 400, trusses: 2, paid: 60_600, volume: 2 };

  it('after the commit but before the receipt: one fill and the same receipt on retry', async () => {
    const { store, authority } = await shop();
    let receipt: unknown = null;
    void authority.submit(0, envelope(1, buy)).then((r) => (receipt = r));
    // The write reaches storage, then the page dies before anyone hears of it.
    store.after = () => new Promise(() => {});
    void authority.flush();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(receipt).toBeNull();

    store.after = null;
    const back = await Authority.restore(store, 'replay');
    expect(holdings(back)).toEqual(once);
    const retry = await back.submit(0, envelope(1, buy));
    expect(retry).toMatchObject({
      ok: true,
      seq: 1,
      made: { type: 'order', order: null, filled: 2, cash: 600, open: 0 },
    });
    expect(await back.submit(0, envelope(1, buy))).toEqual(retry);
    expect(holdings(back)).toEqual(once);
    expect(problems(back.state)).toEqual([]);
  });

  it('before the commit: nothing happened, and the retry buys once', async () => {
    const { store, authority } = await shop();
    let receipt: unknown = null;
    void authority.submit(0, envelope(1, buy)).then((r) => (receipt = r));
    store.before = () => {
      throw Error('No space left');
    };
    await expect(authority.flush()).rejects.toThrow('No space left');
    expect(receipt).toBeNull();
    expect(authority.failure).toBe('No space left');
    // Play stands still until the phone can save again.
    const { tick } = authority.state;
    authority.tick();
    expect(authority.state.tick).toBe(tick);

    store.before = null;
    const back = await Authority.restore(store, 'replay');
    expect(holdings(back)).toEqual({ cash: 1000, trusses: 0, paid: 60_000, volume: 0 });
    const answer = back.submit(0, envelope(1, buy));
    await back.flush();
    expect(await answer).toMatchObject({ ok: true, made: { filled: 2, cash: 600 } });
    expect(holdings(back)).toEqual(once);

    // The first host can also carry on by itself once storage works.
    await authority.flush();
    expect(receipt).toMatchObject({ ok: true, made: { filled: 2, cash: 600 } });
    expect(holdings(authority)).toEqual(once);
  });
});

it('refuses mix-ups: another match, another seat, a reused id, old numbers and broken orders', async () => {
  const { authority } = await shop();
  const ask = async (value: unknown, seat = 0) => {
    const answer = authority.submit(seat, value);
    await authority.flush();
    const receipt = await answer;
    return receipt.ok ? 'ok' : receipt.code;
  };
  const ship = authority.state.hulls[0].id;
  expect(await ask(envelope(1, { type: 'rename', ship, name: 'Plover' }))).toBe('ok');
  expect(await ask({ ...envelope(2, buy), match: 'other' })).toBe('wrongMatch');
  expect(await ask(envelope(2, buy), 1)).toBe('wrongSeat');
  expect(await ask(envelope(1, buy, 'order-1'))).toBe('idReused');
  expect(await ask(envelope(1, buy, 'late'))).toBe('expired');
  expect(await ask({ ...envelope(2, buy), hash: '0' })).toBe('malformed');
  expect(await ask({ ...envelope(2, buy), command: { ...buy, qty: 1.5 } })).toBe('malformed');
  expect(await ask({ ...envelope(2, buy), command: { ...buy, extra: 1 } })).toBe('malformed');
  expect(await ask(null)).toBe('malformed');
  expect(authority.state.accounts[0].cash).toBe(1000);
  // A refused order keeps its number and its answer too.
  const poor: Command = { ...buy, kind: 'limit', limit: 300, qty: 50 } as Command;
  expect(await ask(envelope(2, poor))).toBe('noCash');
  expect(await ask(envelope(2, poor))).toBe('noCash');
  expect(await ask(envelope(3, buy))).toBe('ok');
});

it('replays a journal of ticks and orders to the very same match', async () => {
  const store = new MemoryStore();
  const authority = new Authority(
    fresh(9),
    [0, 1, 2].map(() => ({ last: 0, receipts: [] })),
    slot('replay'),
    store,
  );
  await authority.flush(true);
  const streams = { monkey: streamSeed(9, 'monkey') };
  let seq = 1;
  for (let i = 0; i < 97; i++) {
    if (i % 5 === 0) {
      void authority.submit(0, envelope(seq++, anyCommand(viewFor(authority.state, 0), streams)));
      await authority.flush();
    }
    authority.tick();
  }
  await authority.flush();
  const saved = authority.savedTick;
  expect(saved).toBeGreaterThanOrEqual(90);
  const back = await Authority.restore(store, 'replay');
  expect(back.state.tick).toBe(saved);
  while (back.state.tick < 97) back.tick();
  expect(hashOf(back.state)).toBe(hashOf(authority.state));
});
