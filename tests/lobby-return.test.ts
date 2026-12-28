import { afterEach, expect, it, vi } from 'vitest';
import { LobbyRestart, readHandoff, type Handoff } from '../src/lobby/restart';
import { allows, hostGame, lobbyHint, onRole, setLobby, titleOf } from '../src/lobby/role';
import { Updates } from '../src/lobby/updates';
import { digest, sharing } from '../src/peer-update/release';
import { updateWorker } from '../src/peer-update/transfer';

const phone = { id: 'b'.repeat(64), name: 'Ben', host: false };
const device = 'a'.repeat(64);
const ticket: Handoff = {
  device,
  members: [phone],
  at: 10,
  from: '0.22.5-b0',
  version: '0.23.0-b1',
  scope: 'https://games.test/',
  hash: 'c'.repeat(64),
  player: 12,
  open: true,
  scroll: 5,
  focus: 'open-belt-foundry',
};
vi.mock('../src/transport/wifi/identity', () => ({
  deviceKey: async () => ({ id: device }),
  phones: () => [phone],
}));
vi.mock('../src/peer-update/release', async (original) => ({
  ...(await original<typeof import('../src/peer-update/release')>()),
  sharing: vi.fn(),
}));
vi.mock('../src/peer-update/transfer', () => ({ updateWorker: vi.fn() }));
afterEach(() => {
  setLobby();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('binds a return to one profile, player, scope, installed version and limited time', () => {
  const read = (changes: Partial<Handoff>) =>
    readHandoff(JSON.stringify({ ...ticket, ...changes }), ticket.version, ticket.scope, device, 12, 100);
  expect(read({})).toEqual(ticket);
  for (const changes of [
    { player: 1 },
    { device: 'd'.repeat(64) },
    { scope: 'https://other.test/' },
    { at: -350000 },
    { at: 200 },
    { hash: 'bad' },
    { focus: 'https://example.com/' },
    { from: ticket.version },
    { from: '0.24.0' },
    { version: '0.24.1' },
    { members: [] },
    { members: [phone, phone] },
    { members: [phone, { ...phone, host: true, id: 'd'.repeat(64) }] },
    { members: [{ ...phone, id: device }] },
  ])
    expect(read(changes)).toBeUndefined();
});
it('presents the actual host title only on the guest, clears it on leave and never treats a title as a URL', () => {
  const life = new AbortController(),
    draw = vi.fn();
  onRole(life.signal, draw);
  expect(allows(true)).toBe(true);
  setLobby('restoring');
  expect(allows(true) || allows(false)).toBe(false);
  setLobby('guest', 'Ben', 'four');
  expect(hostGame()).toBe('four');
  expect(lobbyHint()).toContain('Ben');
  expect(allows(true)).toBe(false);
  expect(allows(false, 'four')).toBe(true);
  expect(allows(false, 'belt-foundry')).toBe(false);
  expect(titleOf('__proto__')).toBeUndefined();
  setLobby('guest', 'Ben', 'four');
  expect(draw).toHaveBeenCalledTimes(3);
  life.abort();
  setLobby('host');
  expect(hostGame()).toBeUndefined();
  expect(allows(false)).toBe(false);
  expect(draw).toHaveBeenCalledTimes(3);
});

async function setup(broken = false) {
  const records = new Map<string, string>();
  const reload = vi.fn(),
    depart = vi.fn();
  const screen = { open: true };
  vi.stubGlobal('document', {
    hidden: false,
    querySelector: (q: string) =>
      q.includes('meta') ? { content: ticket.from } : q.includes('lib-lobby') ? screen : null,
  });
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('window', { setTimeout, scrollY: 12 });
  vi.stubGlobal('location', { reload });
  vi.stubGlobal('sessionStorage', {
    setItem: (key: string, val: string) => records.set(key, val),
    getItem: (key: string) => records.get(key),
    removeItem: (key: string) => records.delete(key),
  });
  const envelope = new Uint8Array([1, 2, 3]),
    hash = await digest(envelope);
  const release = {
    format: 1,
    built: 5,
    version: ticket.version,
    files: [{ path: 'index.html', hash, size: 3 }],
  } as const;
  const match = vi.fn(async () => new Response(broken ? new Uint8Array([4, 5, 6]) : envelope));
  vi.mocked(sharing).mockResolvedValue({ release, envelope, cache: { match } } as unknown as Awaited<
    ReturnType<typeof sharing>
  >);
  vi.mocked(updateWorker).mockResolvedValue({ version: ticket.version });
  const config = {
    scope: ticket.scope,
    target: { version: release.version, hash },
    sharingBusy: true,
    retry: vi.fn(),
  };
  let playing = true;
  const restart = new LobbyRestart(
    config as unknown as Updates,
    () => [phone],
    () => playing,
    depart,
    () => {},
  );
  return {
    restart,
    config,
    records,
    reload,
    depart,
    match,
    home: () => {
      playing = false;
    },
  };
}
it('waits for both match and transfer and never loops on a stale browser', async () => {
  const f = await setup();
  const restart = () => f.restart['tryRestart'](f.config.target);
  await restart();
  f.home();
  await restart();
  expect(f.reload).not.toHaveBeenCalled();
  f.config.sharingBusy = false;
  await restart();
  expect(f.depart).toHaveBeenCalledWith([phone]);
  expect(f.reload).toHaveBeenCalledOnce();
  const text = f.records.get('offline-games.lobby.return.1')!;
  expect(JSON.parse(text)).toMatchObject({ members: [phone], hash: f.config.target.hash, open: true });
  const stale = new LobbyRestart(
    f.config as unknown as Updates,
    () => [phone],
    () => false,
    f.depart,
    () => {},
  );
  await stale['tryRestart'](f.config.target);
  expect(stale.status).toContain('previous build');
  expect(f.reload).toHaveBeenCalledOnce();
});
it('keeps the existing lobby if even one installed file differs from its signed digest', async () => {
  const f = await setup(true);
  f.home();
  f.config.sharingBusy = false;
  await f.restart['tryRestart'](f.config.target);
  expect(f.restart.status).toContain('damaged');
  expect(f.depart).not.toHaveBeenCalled();
  expect(f.records.size).toBe(0);
});
