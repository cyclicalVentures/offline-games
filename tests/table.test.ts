import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SimAir } from '../src/net/sim';
import { encodeTableFrame, Signal, Table } from '../src/net/table';
import { rng } from './channel';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockImplementation(rng(14));
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

it.each([14, 232, 239])('five crew join together, exchange UTF-8 text and recheck (seed %i)', async seed => {
  vi.mocked(Math.random).mockImplementation(rng(seed));
  const air = new SimAir({ numChannels: 1, rand: rng(73), lossRate: 0.04 });
  const hostNotes: string[] = [];
  const crewNotes: string[] = [];
  const host = new Table(air.createLink(), 'host', 10, 'Skipper', (_, text) => text && hostNotes.push(text));
  const crew = Array.from({ length: 5 }, (_, i) => new Table(air.createLink(), 'crew', 20 + i, `Mate ${i}`, (_, text) => text && crewNotes.push(text)));
  const calls = crew.map(c => c.checkLink());
  await vi.advanceTimersByTimeAsync(120_000);
  await Promise.all(calls);
  expect([...host.peers.values()].sort()).toEqual(crew.map(c => c.name));
  expect(crew.every(c => c.hostId === 10 && c.check === 'confirmed')).toBe(true);
  air.lossRate = 0;
  const tx = host.sendText('Crew aboard 🚢');
  await vi.advanceTimersByTimeAsync(6000);
  expect(await tx).toBe(true);
  expect(crewNotes.filter(s => s.includes('Crew aboard 🚢'))).toHaveLength(5);
  const back = crew[2].sendText('Loud and clear');
  await vi.advanceTimersByTimeAsync(6000);
  expect(await back).toBe(true);
  expect(hostNotes).toContain('Mate 2 · Loud and clear');
  const poll = host.checkLink();
  expect(host.check).toBe('waiting');
  await vi.advanceTimersByTimeAsync(100_000);
  expect(await poll).toBe(true);
  expect(host.check).toBe('confirmed');
  expect(host.peers.size).toBe(5);
  for (const t of [host, ...crew]) t.close();
});

it('a one-way call, a stale receipt, or this station’s own echo cannot confirm a peer', async () => {
  const air = new SimAir({ numChannels: 1 });
  const link = air.createLink();
  const host = new Table(link, 'host', 10, 'Host', () => {});
  const inject = (type: Signal, from: number, to: number, token: number, body = '') => link.onFrame?.(encodeTableFrame({ type, from, to, token, body }), 0);
  inject(Signal.Join, 20, 0, 123, 'Crew');
  inject(Signal.Receipt, 20, 10, 124);
  inject(Signal.Receipt, 10, 10, 123);
  inject(Signal.Receipt, 20, 99, 123);
  await vi.advanceTimersByTimeAsync(6000);
  expect(host.peers.size).toBe(0);
  host.close();
  const count = air.sent;
  await vi.advanceTimersByTimeAsync(60000);
  expect(air.sent).toBe(count);
});

it('an unanswered call times out and text cannot be sent until a peer has replied', async () => {
  const air = new SimAir({ numChannels: 1 });
  const crew = new Table(air.createLink(), 'crew', 20, 'Mate', () => {});
  const call = crew.checkLink();
  expect(await crew.sendText('hello')).toBe(false);
  await vi.advanceTimersByTimeAsync(60000);
  expect(await call).toBe(true);
  expect(crew.check).toBe('timeout');
  expect(crew.peers.size).toBe(0);
  crew.close();
});
