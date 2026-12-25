import { describe, expect, it } from 'vitest';
import { MODULES, PoseBuffer, type PoseFrame, type ShipView } from '../../src/games/belt-foundry/shared';
import { below, streamSeed } from '../../src/games/belt-foundry/core/random';
import { Holds } from '../../src/games/belt-foundry/net/holds';
import { applyPatch, diff, share, type Patch } from '../../src/games/belt-foundry/net/patch';
import {
  Joiner,
  chunks,
  decode,
  decodePoses,
  encode,
  encodePoses,
  fingerprint,
  readGuest,
  readHost,
  type HostMessage,
} from '../../src/games/belt-foundry/net/wire';

const dice = (seed: number) => {
  const streams = { d: streamSeed(seed, 'd') };
  return (max: number) => below(streams, 'd', max);
};
type Json = null | number | string | boolean | Json[] | { [key: string]: Json };
function anything(n: (max: number) => number, depth = 0): Json {
  const kind = n(depth > 3 ? 4 : 7);
  if (kind === 0) return n(50);
  if (kind === 1) return ['iron', '', '7', 'päron'][n(4)];
  if (kind === 2) return !n(2);
  if (kind === 3) return null;
  if (kind < 5) return Array.from({ length: n(5) }, () => anything(n, depth + 1));
  return Object.fromEntries(Array.from({ length: n(6) }, () => [String(n(9)), anything(n, depth + 1)]));
}
/** The same thing with a few things different, like the next view. */
function nudge(value: Json, n: (max: number) => number): Json {
  if (!n(6)) return anything(n, 2);
  if (Array.isArray(value)) return value.map((v) => (n(3) ? v : nudge(v, n)));
  if (typeof value !== 'object' || value === null) return value;
  const next = Object.fromEntries(
    Object.entries(value)
      .filter(() => n(8))
      .map(([k, v]) => [k, n(3) ? v : nudge(v, n)]),
  );
  if (!n(4)) next[String(n(12))] = anything(n, 2);
  return next;
}

describe('changes between views', () => {
  it('rebuild every next view exactly, and leave the old one alone', () => {
    const n = dice(5);
    let changes = 0;
    for (let i = 0; i < 4000; i++) {
      const before = anything(n);
      const after = nudge(before, n);
      const copy = JSON.stringify(before);
      const patch = diff(before, after);
      if (patch) changes++;
      // Through text, as it travels.
      const arrived = patch && (JSON.parse(JSON.stringify(patch)) as Patch);
      expect(arrived ? applyPatch(before, arrived) : before).toEqual(after);
      expect(JSON.stringify(before)).toBe(copy);
      if (JSON.stringify(before) === JSON.stringify(after)) expect(patch).toBeNull();
      const shared = share(before, after);
      expect(shared).toEqual(after);
      if (!patch) expect(shared).toBe(before);
    }
    expect(changes).toBeGreaterThan(1000);
  });

  it('are small, keep what did not change, and refuse the wrong view', () => {
    const before = {
      ships: { 1: { x: 1, cargo: { iron: 4 } }, 2: { x: 9, cargo: {} } },
      tick: 5,
      list: [1, 2, 3, 4],
    };
    const after = { ships: { 1: { x: 2, cargo: { iron: 4 } } }, tick: 6, list: [1, 2, 7, 4] };
    const patch = diff(before, after)!;
    expect(patch).toEqual([
      1,
      { ships: [1, { 1: [1, { x: [0, 2] }] }, ['2']], tick: [0, 6], list: [2, { 2: [0, 7] }] },
    ]);
    const next = applyPatch(before, patch) as typeof before;
    expect(next).toEqual(after);
    expect(next.ships[1].cargo).toBe(before.ships[1].cargo);
    expect(() => applyPatch({ ships: {}, tick: 1, list: [1, 2, 3, 4] }, patch)).toThrow('does not fit');
    expect(() => applyPatch(null, patch)).toThrow('does not fit');
  });
});

describe('messages', () => {
  const view = (size: number): HostMessage => ({
    t: 'view',
    epoch: 3,
    rev: 2,
    saved: 1,
    patch: [0, 'é'.repeat(size)],
  });

  it('survive packing and any chunk size, one after another', () => {
    const joiner = new Joiner();
    const noise = dice(9);
    for (const size of [0, 1, 200, 300, 6000, 12_287, 12_288, 12_289, 40_000]) {
      // Random text, so that packing cannot hide the size.
      const message: HostMessage = {
        t: 'view',
        epoch: 3,
        rev: 2,
        saved: 1,
        patch: [0, Array.from({ length: size }, () => String.fromCharCode(33 + noise(90))).join('')],
      };
      const packed = encode(message);
      const parts = [...chunks(packed)];
      expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(12 * 1024 + 2);
      parts.slice(0, -1).forEach((part) => expect(joiner.add(part)).toBeNull());
      expect(decode(joiner.add(parts.at(-1)!)!)).toEqual({ value: message });
    }
    expect(encode(view(50_000)).length).toBeLessThan(1000);
  });

  it('refuse damage and anything too big instead of guessing', () => {
    const packed = encode(view(5000));
    expect(() => decode(packed.slice(0, packed.length - 20))).toThrow();
    expect(() => decode(Uint8Array.of(9, 1, 2))).toThrow();
    expect(() => decode(new Uint8Array(0))).toThrow();
    const huge = packed.slice();
    new DataView(huge.buffer).setUint32(1, 0xffffffff);
    expect(() => decode(huge)).toThrow('Oversized');
    const joiner = new Joiner();
    expect(() => joiner.add(Uint8Array.of(0xbf, 2, 0))).toThrow();
    expect(() => joiner.add(Uint8Array.of(0, 1, 0))).toThrow();
    const piece = new Uint8Array(12 * 1024 + 2);
    piece[0] = 0xbf;
    expect(() => {
      for (let i = 0; i < 1000; i++) joiner.add(piece);
    }).toThrow('Oversized');
  });

  it('are only read when complete', () => {
    expect(readGuest({ t: 'seen', epoch: 1, rev: 2, pose: -1 })).toBeTruthy();
    for (const bad of [
      null,
      7,
      [],
      {},
      { t: 'constructor' },
      { t: 'welcome' },
      { t: 'seen', epoch: 1, rev: -2, pose: 0 },
      { t: 'ready', epoch: 1, on: 1 },
      { t: 'command', epoch: 1 },
      { t: 'hello', token: 'x'.repeat(65), version: '', name: '' },
    ])
      expect(readGuest(bad)).toBeNull();
    expect(readHost({ t: 'beat', epoch: 4 })).toBeTruthy();
    for (const bad of [
      { t: 'beat' },
      { t: 'table', epoch: 1, table: {} },
      { t: 'view', epoch: 1, rev: 1, saved: 0, patch: 3 },
      { t: 'hello' },
    ])
      expect(readHost(bad)).toBeNull();
  });
});

describe('positions', () => {
  const ship = (sighting: number, x: number, at: number) =>
    ({ sighting, x, y: 0, heading: 0, at }) as unknown as ShipView;
  const frame = (epoch: number, tick: number, ...poses: PoseFrame['poses']): PoseFrame => ({
    epoch,
    tick,
    poses,
  });

  it('pack into 18 bytes a ship', () => {
    const sample = frame(0xfffffff0, 90_000, [1, 1, -320_000, 319_999, 65_535], [1007, 12, 5, -5, 0]);
    const bytes = encodePoses(sample);
    expect(bytes.length).toBe(9 + 2 * 18);
    expect(decode(bytes)).toEqual({ poses: sample });
    expect(() => decodePoses(bytes.slice(0, -1))).toThrow('Damaged');
  });

  it('only count for a ship in sight, on this sighting, on this connection, in order', () => {
    const buffer = new PoseBuffer();
    const at = (now: number) => buffer.at(1001, now)?.x;
    buffer.reset(7);
    buffer.sync({ tick: 10, ships: { 1001: ship(1, 100, 10) } }, 1000);
    expect(buffer.accept(frame(7, 12, [1001, 1, 120, 0, 0]), 1200)).toBe(true);
    expect(at(1350)).toBe(120);
    // Overtaken, and from another connection.
    expect(buffer.accept(frame(7, 11, [1001, 1, 990, 0, 0]), 1210)).toBe(false);
    expect(buffer.accept(frame(6, 14, [1001, 1, 990, 0, 0]), 1220)).toBe(false);
    expect(at(1400)).toBe(120);

    // The ship leaves sight. A late position must not bring it back.
    buffer.sync({ tick: 14, ships: {} }, 1400);
    expect(buffer.accept(frame(7, 15, [1001, 1, 150, 0, 0]), 1500)).toBe(true);
    expect(buffer.at(1001, 1600)).toBeNull();

    // It returns somewhere else. Positions from the first time do not drag it across the map.
    buffer.sync({ tick: 20, ships: { 1001: ship(2, 5000, 20) } }, 2000);
    expect(buffer.accept(frame(7, 21, [1001, 1, 160, 0, 0]), 2100)).toBe(true);
    expect(at(2300)).toBe(5000);
    expect(buffer.accept(frame(7, 22, [1001, 2, 5020, 0, 0]), 2200)).toBe(true);
    expect(at(2400)).toBe(5020);

    // A new connection starts from its own first view.
    buffer.reset(8);
    expect(buffer.at(1001, 2500)).toBeNull();
    expect(buffer.accept(frame(7, 30, [1001, 2, 7000, 0, 0]), 2500)).toBe(false);
    buffer.sync({ tick: 24, ships: { 1001: ship(2, 5040, 24) } }, 2400);
    expect(at(2600)).toBe(5040);
  });

  it('move smoothly between samples', () => {
    const buffer = new PoseBuffer();
    buffer.reset(1);
    buffer.sync({ tick: 0, ships: { 1001: ship(1, 0, 0) } }, 0);
    let last = 0;
    for (let now = 16; now < 3000; now += 16) {
      if (Math.floor(now / 100) > Math.floor((now - 16) / 100)) {
        const tick = Math.floor(now / 100);
        buffer.accept(frame(1, tick, [1001, 1, tick * 100, 0, 0]), now);
      }
      const { x } = buffer.at(1001, now)!;
      expect(x).toBeGreaterThanOrEqual(last);
      expect(x - last).toBeLessThan(40);
      last = x;
    }
    expect(last).toBeGreaterThan(2600);
  });
});

describe('the version both phones compare', () => {
  it('stays the same under another name, and changes with anything that decides a match', () => {
    const before = fingerprint(MODULES);
    const change = (fields: object) =>
      fingerprint({ ...MODULES, smallHold: { ...MODULES.smallHold, ...fields } });
    expect(change({ name: 'Cargo bay', about: 'Keeps things.' })).toBe(before);
    for (const fields of [{ hold: 33 }, { bom: { steel: 4 } }, { mass: 6 }, { w: 1 }, { walk: true }])
      expect(change(fields)).not.toBe(before);
  });

  it('knows storage rooms by the ids and parts they always had', () => {
    expect(MODULES.smallHold).toMatchObject({ name: 'Storage room', bom: { steel: 3 }, hold: 32 });
    expect(MODULES.largeHold).toMatchObject({
      name: 'Large storage room',
      bom: { steel: 5, truss: 2 },
      hold: 120,
    });
  });
});

it('keeps every reason to pause until it is gone', () => {
  const holds = new Holds([0, 1], 3000);
  expect(holds.check(0)).toBeNull();
  holds.ask('asked');
  holds.miss(1, 'disconnected');
  holds.miss(0, 'away');
  holds.fail(true);
  expect(holds.check(10)).toEqual({ reason: 'saveFailed', waitingFor: [], resumesIn: null });
  holds.fail(false);
  expect(holds.check(20)).toEqual({ reason: 'disconnected', waitingFor: [1], resumesIn: null });
  holds.miss(1, null);
  expect(holds.check(30)).toEqual({ reason: 'away', waitingFor: [0], resumesIn: null });
  holds.miss(0, null);
  holds.agree(1);
  expect(holds.check(40)).toEqual({ reason: 'asked', waitingFor: [0], resumesIn: null });
  holds.agree(0);
  expect(holds.check(50)).toEqual({ reason: 'asked', waitingFor: [], resumesIn: 3000 });
  expect(holds.check(2100)).toMatchObject({ resumesIn: 1000 });
  // Someone drops out during the countdown. It starts over.
  holds.miss(1, 'disconnected');
  expect(holds.check(3000)).toMatchObject({ resumesIn: null });
  holds.miss(1, null);
  expect(holds.check(3100)).toMatchObject({ resumesIn: 3000 });
  expect(holds.check(6100)).toBeNull();
  // The next pause needs both to agree again.
  holds.ask('asked');
  expect(holds.check(7000)).toMatchObject({ waitingFor: [0, 1] });
});
