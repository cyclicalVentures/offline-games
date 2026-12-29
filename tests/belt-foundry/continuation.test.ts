import { afterEach, expect, it, vi } from 'vitest';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { savesIn } from '../../src/games/belt-foundry/net';
import type { SaveSlot } from '../../src/games/belt-foundry/shared';
import { rejoinCard, saveRow, trackSeat, interrupted } from '../../src/games/belt-foundry/ui/continuation';

afterEach(() => vi.unstubAllGlobals());

it('keeps seat and clock labels local to the saved match without leaking credentials', async () => {
  const t = openTable({ host: 'Dana', guest: 'Kai' });
  await t.start({ mode: 'colony', rivals: 0, minutes: 30 });
  await t.guest.save();
  const [host] = await savesIn(t.phones.host.device.store);
  const [guest] = await savesIn(t.phones.guest.device.store);
  expect(host).toMatchObject({ game: 'colony', mode: 'host', seat: 0, ends: t.host.view!.colony!.clock.ends });
  expect(guest).toMatchObject({ game: 'colony', mode: 'guest', seat: 1, ends: host.ends });
  expect(guest).not.toHaveProperty('devices');
  expect(rejoinCard(guest)).toContain('Rejoin Dana');
  expect(saveRow(guest)).toContain('Guest · Seat 2');
  expect(saveRow(host)).toContain('30:00 left');
  const storage = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  });
  trackSeat(t.guest);
  expect(interrupted()).toBe(guest.match);
  trackSeat({ ...t.guest, match: 'different' }, true);
  expect(interrupted()).toBe(guest.match);
  trackSeat(t.guest, true);
  expect(interrupted()).toBeNull();
  await t.guest.close();
  await t.host.close();
});

it('keeps older slots readable and does not invent a game or seat', () => {
  const s: SaveSlot = { match: 'test', mode: 'guest', tick: 10, title: 'Test <slot>', names: ['<host>', 'Guest'],
    updated: 1000, phase: 'over', note: '', problem: '' };
  const row = saveRow(s);
  expect(row).toContain('View result');
  expect(row).toContain('Test &lt;slot&gt;');
  expect(row).not.toMatch(/Seat \d|Warp|Colony|<host>/);
  expect(saveRow({ ...s, practice: true, game: 'warp', phase: 'playing' })).toContain('Warp practice');
});
