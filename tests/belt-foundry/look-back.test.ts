import { expect, it, vi } from 'vitest';
import { savesIn } from '../../src/games/belt-foundry/net';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { CONTRACT } from '../../src/games/belt-foundry/shared';

vi.setConfig({ testTimeout: 30_000 });

/** A guest and its host, a while into a match that both give up. */
async function over() {
  const table = openTable();
  await table.start();
  await table.advance(100);
  expect(table.guest.view!.report).toBeUndefined();
  for (const phone of [table.host, table.guest]) void phone.send({ type: 'concede' });
  await table.advance(20);
  expect([table.host.phase, table.guest.phase]).toEqual(['over', 'over']);
  return table;
}

it('shows a finished match on the phone of a guest without the host', async () => {
  const table = await over();
  const { view } = table.guest;
  expect(Object.keys(view!.report!.companies)).toHaveLength(3);
  expect(view!.report).toEqual(table.host.view!.report);
  await table.guest.close();
  await table.host.close();
  await table.reopenGuest();
  expect(table.guest.phase).toBe('over');
  expect(table.guest.pause).toBeNull();
  expect(table.guest.view).toEqual(view);
  expect(table.guest.seat).toBe(1);
  expect(await savesIn(table.phones.guest.device.store)).toMatchObject([{ mode: 'guest', phase: 'over', problem: '' }]);
  await table.guest.close();
});

it('can still open a 0.22.17 guest report without the optional returned materials', async () => {
  const table = await over();
  await table.guest.close();
  await table.host.close();
  const store = table.phones.guest.device.store;
  const { guest } = (await store.load('table'))!;
  const ended = guest!.ended!;
  ended.contract = 25;
  for (const company of Object.values(ended.report!.companies))
    if (company.tally) delete company.tally.returned;
  await store.commit('table', { guest: guest! });
  await table.reopenGuest();
  expect(table.guest.phase).toBe('over');
  expect(table.guest.view!.report).toEqual(ended.report);
  await table.guest.close();
});

it.each([37, 39])('opens a completed contract %i report offline and leaves the saved copy intact', async contract => {
  const table = await over();
  await table.guest.close();
  await table.host.close();
  const store = table.phones.guest.device.store;
  const { guest } = (await store.load('table'))!;
  guest!.ended!.contract = contract;
  await store.commit('table', { guest: guest! });
  await table.reopenGuest();
  expect(table.guest.phase).toBe('over');
  expect(table.guest.view!.contract).toBe(CONTRACT);
  expect(table.guest.view!.report).toEqual(guest!.ended!.report);
  expect((await store.load('table'))!.guest!.ended!.contract).toBe(contract);
  await table.guest.close();
});

it('does not wait for a host that leaves after the end', async () => {
  const table = await over();
  await table.host.close();
  await table.advance(100);
  expect(table.guest.phase).toBe('over');
  expect(table.guest.pause).toBeNull();
  expect(table.guest.view!.report).toBeDefined();
});

it('goes on with the host when both open the finished match again', async () => {
  const table = await over();
  const { report } = table.guest.view!;
  await table.guest.close();
  await table.host.close();
  await table.reopenHost();
  await table.reopenGuest();
  await table.pair();
  await table.advance(20);
  expect(table.guest.link.state).toBe('connected');
  expect(table.guest.view!.report).toEqual(report);
  expect(table.host.view!.report).toEqual(report);
});

it('keeps nothing of a match that still runs but its place and its orders', async () => {
  const table = openTable();
  await table.start();
  await table.advance(100);
  await table.guest.close();
  const row = (await table.phones.guest.device.store.load('table'))!;
  expect(row.checkpoint).toBeNull();
  expect(row.guest?.ended).toBeUndefined();
  await table.reopenGuest();
  expect(table.guest.phase).toBe('lobby');
  expect(table.guest.view).toBeNull();
});
