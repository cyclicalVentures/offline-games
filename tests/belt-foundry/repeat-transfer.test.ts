import { describe, expect, it } from 'vitest';
import { payloadHash } from '../../src/games/belt-foundry/shared';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform, movementOrder } from '../../src/games/belt-foundry/core/orders';
import { step } from '../../src/games/belt-foundry/core/step';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { withTransfers49 } from '../../src/games/belt-foundry/core/transfer-history';
import { Haul } from '../../src/games/belt-foundry/ui/controls';
import { completed } from '../../src/games/belt-foundry/ui/repeat-transfer';
import { park } from './colony/people-ships';

function setup(mode: 'warp' | 'colony') {
  const s = newMatch({ match: 'repeat', mode, seed: 7, players: ['Host', 'Guest'].map(name => ({ name, human: true })) });
  const [miner, courier] = s.hulls.filter(h => h.owner === 1);
  const id = miner.id, peer = courier.id, corp = s.corps[1];
  const view = () => viewFor(s, 1);
  const haul = new Haul();
  haul.peer = peer;
  haul.select('steel', id);
  const refresh = () => haul.sync(id, haul.options(view(), id));
  refresh();
  function send(qty: number) {
    haul.edit(qty);
    const before = view();
    expect(haul.readyToSend(before, id)).toBe(true);
    const ack = haul.receipt(id);
    const answer = perform(s, 1, haul.command(id, before));
    if (!answer.ok || answer.made?.type !== 'transfer') throw Error(JSON.stringify(answer));
    const token = answer.made.transfer;
    ack(token, s.tick);
    expect(haul.readyToSend(before, id)).toBe(false); // accepted, host view hasn't caught up
    return token;
  }
  function finish() {
    for (let i = 0; i < 900 && corp.transfers.length; i++) step(s);
    expect(corp.transfers).toHaveLength(0);
  }
  return { s, id, peer, corp, view, haul, send, refresh, finish, miner };
}

describe.each(['warp', 'colony'] as const)('%s manual transfer receipts', mode => {
  it('requires a real complete handover, one review and a new Send, including from the other endpoint', () => {
    const { s, id, peer, view, haul, send, finish, corp } = setup(mode);
    const first = send(5);
    expect(view().me.transfers[first].manifest).toEqual({ steel: 5 });
    expect(completed(view(), id)).toBeUndefined();
    finish();
    expect(viewFor(s, 0).me.completedTransfers).toBeUndefined();
    const receipt = { id: first, goods: { steel: 5 }, from: { ship: id }, to: { ship: peer } };
    expect(view().me.completedTransfers).toEqual([receipt]);
    expect(haul.reviewAction(view(), id, true)).toContain('Repeat');
    expect(haul.readyToSend(view(), id)).toBe(false);
    const receive = new Haul();
    receive.repeat(view(), peer, first, 'steel');
    expect(receive).toMatchObject({ peer: id, receive: true, good: 'steel', n: 5 });
    const before = JSON.stringify(s);
    haul.repeat(view(), id, first, 'steel');
    haul.repeat(view(), id, first, 'steel');
    expect(haul).toMatchObject({ peer, receive: false, good: 'steel', n: 5 });
    expect(haul.reviewAction(view(), id, true)).toContain('63 free');
    expect(JSON.stringify(s)).toBe(before);
    const second = send(5);
    expect(completed(view(), id)).toBeUndefined();
    expect(haul.readyToSend(view(), id)).toBe(false);
    expect(corp.transfers).toHaveLength(1);
    finish();
    expect(view().me.completedTransfers).toEqual([receipt, { ...receipt, id: second }]);
    haul.edit(2, view(), id);
    expect(haul.reviewAction(view(), id, true)).toContain('Send 2 Steel');
    expect(haul.readyToSend(view(), id)).toBe(true);
    expect(corp.transfers).toHaveLength(0);
  });

  it('tracks the repeated load when the first view arrives after its receipt tick', () => {
    const { s, id, view, haul, send, finish, refresh } = setup(mode);
    const first = send(5);
    finish();
    haul.repeat(view(), id, first, 'steel');
    const second = send(5);
    step(s);
    step(s);
    refresh();
    expect(haul.maximum(view(), id)).toBeGreaterThan(0);
    expect(haul.active(view(), id)?.id).toBe(String(second));
    expect(haul.readyToSend(view(), id)).toBe(false);
    expect(haul.recent(view(), id)).toBe('');
    haul.edit(3, view(), id);
    expect(haul.readyToSend(view(), id)).toBe(true);
    const third = send(3);
    step(s);
    expect(haul.active(view(), id)?.id).toBe(String(third));
    haul.select('steel', id);
    expect(haul.readyToSend(view(), id)).toBe(true);
    expect(Object.keys(view().me.transfers)).toEqual([String(second), String(third)]);
  });

  it('does not clamp to available stock or expand to Max, even during a refresh', () => {
    const { id, view, haul, send, refresh, finish } = setup(mode);
    const first = send(40);
    finish();
    haul.repeat(view(), id, first, 'steel');
    refresh();
    expect(haul.n).toBe(40);
    expect(haul.maximum(view(), id)).toBe(28);
    expect(haul.readyToSend(view(), id)).toBe(false);
    expect(haul.reviewAction(view(), id, true)).toContain('disabled');
    haul.edit(3);
    refresh();
    expect(haul.n).toBe(3);
    expect(haul.readyToSend(view(), id)).toBe(true);
  });

  it('excludes cancelled loads even if their bots already left with cargo', () => {
    const { s, id, view, send, corp } = setup(mode);
    const transfer = send(20);
    const carried = () => corp.bots.some(b => b.n && b.job?.transfer === transfer);
    for (let i = 0; i < 300 && !carried(); i++) step(s);
    expect(carried()).toBe(true);
    expect(perform(s, 1, { type: 'cancelTransfer', transfer }).ok).toBe(true);
    for (let i = 0; i < 150; i++) step(s);
    expect(completed(view(), id)).toBeUndefined();
  });

  it('keeps depot 3 distinct from whichever depot the ship is now near', () => {
    const { s, id, miner, view, haul, send, refresh, finish } = setup(mode);
    park(s, miner, 2);
    haul.peer = 'depot';
    haul.station = 2;
    refresh();
    const first = send(3);
    finish();
    expect(completed(view(), id, first)?.t.to).toEqual({ station: 2 });
    haul.receive = true;
    refresh();
    const second = send(2);
    finish();
    park(s, miner, 0);
    haul.repeat(view(), id, second, 'steel');
    refresh();
    expect(haul).toMatchObject({ station: 2, peer: 'depot', receive: true, good: 'steel', n: 2 });
    expect(haul.readyToSend(view(), id)).toBe(false);
  });

  it('deduplicates a guest retry in transit and after delivery, including journal replay', async () => {
    const { s, id, view, haul, corp } = setup(mode);
    haul.edit(5);
    const command = haul.command(id, view());
    const envelope = { match: s.match, seat: 1, seq: 1, command, id: 'haul-one', hash: payloadHash(command) };
    const store = new MemoryStore();
    const host = new Authority(s, [0, 1].map(() => ({ last: 0, receipts: [] })),
      { match: s.match, title: '', names: [], mode: 'host', phase: 'playing', updated: 0, tick: 0, devices: [] }, store);
    await host.flush(true);
    const pending = host.submit(1, envelope);
    await host.flush();
    const result = await pending;
    expect(result.ok).toBe(true);
    for (let i = 0; i < 300 && !corp.bots.some(b => b.n && b.job?.transfer); i++) host.tick();
    expect(corp.bots.some(b => b.n && b.job?.transfer)).toBe(true);
    await host.flush(true);
    const back = await Authority.restore(store, s.match);
    expect(await back.submit(1, envelope)).toEqual(result);
    for (let i = 0; i < 300 && back.state.corps[1].transfers.length; i++) back.tick();
    while (back.state.tick % 10) back.tick();
    await back.flush();
    const again = await Authority.restore(store, s.match);
    expect(await again.submit(1, envelope)).toEqual(result);
    expect(again.state.corps[1].transfers).toHaveLength(0);
    expect(viewFor(again.state, 1).me.completedTransfers).toMatchObject([{ goods: { steel: 5 } }]);
  });

  it('does not create receipts on 26.49 replay or automated legs', () => {
    const { s, id, view, haul, send, finish } = setup(mode);
    const first = withTransfers49(() => send(5));
    expect(view().me.transfers[first].manifest).toBeUndefined();
    finish();
    const command = haul.command(id, view());
    if (command.type !== 'transfer') throw Error('Expected a ship transfer');
    expect(movementOrder(s, 1, command).ok).toBe(true);
    finish();
    expect(view().me.completedTransfers).toBeUndefined();
  });
});
