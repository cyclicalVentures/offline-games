import { describe, expect, it } from 'vitest';
import { payloadHash, type Command, type PauseView } from '../../src/games/belt-foundry/shared';
import type { Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { BEAT, GRACE } from '../../src/games/belt-foundry/net/remote';
import { decode, encode, type GuestMessage, type HostMessage } from '../../src/games/belt-foundry/net/wire';

type Table = ReturnType<typeof openTable>;
const own = ({ guest }: Table) => Number(Object.keys(guest.view!.ships).find((id) => guest.view!.ships[+id].own));
const authority = ({ host }: Table) => Reflect.get(host, 'authority') as Authority;
const message = (bytes: Uint8Array) => {
  const packet = decode(bytes);
  return 'value' in packet ? packet.value as GuestMessage | HostMessage : null;
};
function holds({ host }: Table) {
  const events: (PauseView | null)[] = [];
  host.subscribe((key) => {
    if (key === 'pause') events.push(host.pause);
  });
  return events;
}

describe.each(['warp', 'colony'] as const)('%s host grace period', (mode) => {
  it('handles repeated route changes without a stop, blocks offline orders and catches up', async () => {
    const table = openTable();
    const { guest, road, advance, host } = table;
    await table.start({ mode, rivals: 0 });
    const events = holds(table);
    for (const ticks of [4, 13, 44]) {
      const tick = authority(table).state.tick;
      const local = guest.view!.tick;
      road.cut();
      await advance(ticks);
      expect(guest.view!.tick).toBe(local);
      expect(authority(table).state.tick).toBe(tick + ticks);
      expect(await guest.send({ type: 'concede' })).toMatchObject({ ok: false, code: 'paused' });
      expect(guest.pending).toEqual([]);
      road.mend();
      await advance(4);
      expect(guest.link.state).toBe('connected');
      expect(guest.view!.tick).toBeGreaterThan(local);
      expect(Math.abs(guest.view!.tick - host.view!.tick)).toBeLessThanOrEqual(2);
    }
    expect(events).toEqual([]);
  });

  it('holds an explicit app switch until the current full view is acknowledged, without counting down', async () => {
    const table = openTable();
    await table.start({ mode, rivals: 0 });
    const { host, guest, advance, road } = table;
    const events = holds(table);
    road.hide('guest');
    const at = authority(table).state.tick;
    await advance(9);
    expect(host.pause).toMatchObject({ reason: 'away', waitingFor: [1] });
    road.watch = (from, bytes) => from !== 'guest' || message(bytes)?.t !== 'seen';
    road.mend();
    await advance(12);
    expect(host.pause).not.toBeNull();
    expect(authority(table).state.tick).toBe(at);
    expect(guest.view!.tick).toBe(at);
    road.watch = () => true;
    await advance(8);
    expect(events.some((p) => p?.resumesIn)).toBe(false);
    expect(host.pause).toBeNull();
    expect(guest.pause).toBeNull();
    expect(authority(table).state.tick).toBeGreaterThan(at);
  });

  it('does not confuse an open channel, repeated hellos or live poses with progress on the view', async () => {
    const table = openTable();
    await table.start({ mode, rivals: 0 });
    const { host, guest, advance, road } = table;
    const events = holds(table);
    const before = authority(table).state.tick;
    const local = guest.view!.tick;
    let poses = 0;
    const snapshots: number[] = [];
    road.watch = (from, bytes, fast) => {
      if (from !== 'host') return true;
      if (fast) poses++;
      const m = message(bytes);
      if (m?.t !== 'view') return true;
      if (m.rev === 1) snapshots.push(m.epoch);
      return false;
    };
    await advance(44);
    expect(host.pause).toBeNull();
    await advance(18);
    expect(host.pause).toMatchObject({ waitingFor: [1], resumesIn: null });
    const at = authority(table).state.tick;
    expect(at - before).toBeGreaterThanOrEqual(45);
    expect(at - before).toBeLessThanOrEqual(50);
    expect(poses).toBeGreaterThan(0);
    expect(guest.view!.tick).toBe(local);
    expect(snapshots.length).toBeGreaterThan(0);
    expect(snapshots.length).toBeLessThanOrEqual(6);
    road.watch = () => true;
    await advance(25);
    expect(guest.view!.tick).toBe(at);
    expect(host.pause?.resumesIn).toBeTruthy();
    await advance(34);
    expect(events.filter((p) => p?.resumesIn === 3000)).toHaveLength(1);
    expect(host.pause).toBeNull();
    expect(guest.pause).toBeNull();
  });
});

it('does not let repeated acknowledgements hide a backed-up channel that cannot send a snapshot', async () => {
  const table = openTable();
  await table.start({ rivals: 0 });
  const { host, guest, advance } = table;
  const line = Reflect.get(host, 'chairs')[0].remote.line;
  line.backlog = 256 * 1024;
  await advance(56);
  expect(host.pause).toMatchObject({ reason: 'disconnected', waitingFor: [1] });
  expect(guest.pause?.resumesIn).toBeNull();
  line.backlog = 0;
  await advance(8);
  expect(guest.view!.tick).toBe(authority(table).state.tick);
  expect(guest.pause?.resumesIn).toBeTruthy();
  await advance(32);
  expect(guest.pause).toBeNull();
});

it('recovers missing pause and resume messages even if heartbeats still arrive', async () => {
  const table = openTable();
  await table.start({ rivals: 0 });
  const { host, guest, road, advance } = table;
  let lost = 0;
  road.watch = (from, bytes) => {
    const m = from === 'host' ? message(bytes) : null;
    if (m?.t !== 'table' || (lost ? m.table.pause !== null : m.table.pause?.reason !== 'host')) return true;
    return ++lost > 2;
  };
  host.askPause();
  await advance(28);
  expect(guest.pause).toEqual(host.pause);
  expect(guest.pause?.reason).toBe('host');
  host.resume();
  await advance(38);
  expect(lost).toBeGreaterThanOrEqual(2);
  expect(host.pause).toBeNull();
  expect(guest.pause).toBeNull();
  expect(guest.link.state).toBe('connected');
});

it('preserves an in-flight guest order without changing a manually stopped match', async () => {
  const table = openTable();
  await table.start({ rivals: 0 });
  const { host, guest, advance } = table;
  const answer = guest.send({ type: 'rename', ship: own(table), name: 'Pending' });
  host.askPause();
  await advance(75);
  expect(authority(table).next(1)).toBe(1);
  expect(guest.pending).toHaveLength(1);
  host.resume();
  await advance(27);
  expect(authority(table).next(1)).toBe(1);
  await advance(8);
  expect(guest.pending).toHaveLength(0);
  expect(await answer).toMatchObject({ ok: true, seq: 1 });
  expect(guest.view!.ships[own(table)].name).toBe('Pending');
});

it('keeps the remaining time on the host countdown across a brief route change', async () => {
  const table = openTable();
  await table.start({ rivals: 0 });
  const { host, guest, road, advance } = table;
  const events = holds(table);
  host.askPause();
  await advance(5);
  host.resume();
  await advance(14);
  expect(guest.pause?.resumesIn).toBe(2000);
  road.cut();
  await advance(12);
  road.mend();
  await advance(2);
  expect(guest.pause?.resumesIn).toBe(2000);
  expect(guest.pause).toEqual(host.pause);
  await advance(17);
  expect(guest.pause).toBeNull();
  expect(events.filter((p) => p?.resumesIn === 3000)).toHaveLength(1);
});

it('keeps the grace deadline across unconfirmed route flaps and rejects old epochs', async () => {
  expect(GRACE).toBe(10 * BEAT);
  const table = openTable();
  await table.start({ rivals: 0 });
  const { road, guest, host, advance } = table;
  const epoch = Reflect.get(guest, 'epoch');
  const line = Reflect.get(host, 'chairs')[0].remote.line;
  const command: Command = { type: 'rename', ship: own(table), name: 'Stale' };
  const envelope = { id: crypto.randomUUID(), seat: 1, match: 'table', seq: 1, command, hash: payloadHash(command) };
  const stale = encode({ t: 'command', epoch, envelope });
  road.watch = (from, bytes) => from !== 'guest' || message(bytes)?.t === 'hello';
  for (let i = 0; i < 6; i++) {
    road.cut();
    line.receive(stale, false);
    await advance(6);
    road.mend();
    await advance(3);
    line.receive(stale, false);
    line.receive(encode({ t: 'seen', epoch, rev: 1, pose: 1 }), false);
  }
  expect(host.pause).toMatchObject({ reason: 'disconnected', waitingFor: [1] });
  expect(authority(table).next(1)).toBe(1);
  road.watch = () => true;
  await advance(42);
  expect(guest.pause).toBeNull();
  expect(guest.view!.ships[own(table)].name).not.toBe('Stale');
});

it('retries a lost welcome on the same route and cannot roll back to a repeated first view', async () => {
  const table = openTable();
  await table.start({ rivals: 0 });
  const { road, guest, advance } = table;
  let welcome = 0;
  let old: Uint8Array | null = null;
  road.watch = (from, bytes) => {
    if (from !== 'host') return true;
    const m = message(bytes);
    if (m?.t === 'welcome' && !welcome++) return false;
    if (m?.t === 'view' && m.rev === 1) old = bytes.slice();
    return true;
  };
  road.cut();
  road.mend();
  await advance(36);
  expect(welcome).toBeGreaterThanOrEqual(2);
  expect(old).not.toBeNull();
  expect(guest.link.state).toBe('connected');
  const tick = guest.view!.tick;
  Reflect.get(guest, 'line').receive(old, false);
  expect(guest.view!.tick).toBe(tick);
});
