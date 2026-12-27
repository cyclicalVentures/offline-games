import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { GOODS, type Good } from '../../src/games/belt-foundry/shared';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { SCHEMA, upgrade } from '../../src/games/belt-foundry/core/match';
import { openOlder } from '../../src/games/belt-foundry/core/older';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { savesIn } from '../../src/games/belt-foundry/net';
import { RULES, type Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import type { Store } from '../../src/games/belt-foundry/net/store';

vi.setConfig({ testTimeout: 60_000 });

type Saved = NonNullable<Awaited<ReturnType<Store['load']>>>;
/**
 * A match as version 0.15.1 left it on a phone, written by its real code: two people and a rival, the first ship at the
 * depot, an order open there, and bots with goods on the way to it, on the way back and inside.
 */
const saved = () => JSON.parse(gunzipSync(readFileSync(new URL('saves/0.15.1.json.gz', import.meta.url))).toString()) as Saved;
const g = (good: Good) => GOODS.indexOf(good);
const copy = (value: unknown) => JSON.parse(JSON.stringify(value));
async function phoneWith(row: Saved, rules = row.checkpoint!.rules, journal: Saved['journal'] = []) {
  const table = openTable({ host: 'Ada', guest: 'Ben' });
  await table.start();
  await table.host.close();
  const { store } = table.phones.host;
  await store.remove('table');
  await store.commit('table', { slot: row.slot, checkpoint: { ...row.checkpoint!, rules }, journal });
  return { table, store };
}
const mark = async (store: Store) => (await store.load('table'))!.checkpoint!.rules;

describe('a match saved by version 0.15.1', () => {
  it('keeps its one depot, and everything that lay there or was on its way', () => {
    const old = JSON.parse(saved().checkpoint!.state);
    // A place for goods that are new comes first, see older.test.ts.
    openOlder(old, 21);
    const state = copy(old) as State;
    upgrade(state);
    expect([old.schema, state.schema]).toEqual([10, SCHEMA]);
    expect(state.world).toEqual({ radius: old.world.radius, stations: [old.world.depot], zones: old.world.zones });
    expect(state.accounts.map((a) => a.stock)).toEqual(old.accounts.map((a: { stock: number[] }) => [a.stock]));
    expect(problems(state)).toEqual([]);
    // Bots of the first player are at every stage of a load.
    const jobs = state.corps[0].bots.map(({ at, job, act }) => [at.on === 'depot', job?.from, job?.to, act?.at]);
    const here = { station: 0 };
    for (const i of [1, 2, 3]) expect(jobs.map((row) => row[i])).toContainEqual(here);
    expect(jobs.map(([inside]) => inside)).toContain(true);
    // Nothing else of the match is touched.
    expect(state.rocks).toEqual(old.rocks);
    expect(state.hulls).toEqual(old.hulls);
  });

  it('goes on: the goods arrive and the order still waits', () => {
    const state = JSON.parse(saved().checkpoint!.state) as State;
    openOlder(state, 21);
    upgrade(state);
    const hull = state.hulls.find((h) => h.owner === 0)!;
    for (let i = 0; i < 1500; i++) {
      step(state);
      if (i % 100 === 0) expect(problems(state)).toEqual([]);
    }
    expect(cargoOf(hull)[g('iron')]).toBe(50);
    // 0.15.1 itself gets to the same numbers.
    expect([g('iron'), g('steel')].map((k) => state.accounts[0].stock[0][k])).toEqual([4, 8]);
    expect(state.corps[0].transfers).toEqual([]);
    const { me } = viewFor(state, 0);
    expect(Object.values(me.orders).filter((o) => o.state === 'open')).toMatchObject([{ good: 'copper', station: 0, qty: 20 }]);
    expect(problems(state)).toEqual([]);
  });

  it('is only written in the new shape when it is saved again, which 0.15.1 then refuses', async () => {
    const row = saved();
    const { table, store } = await phoneWith(row);
    expect(await mark(store)).toBe('10b.20');
    expect(await savesIn(store)).toMatchObject([{ tick: row.slot.tick, problem: '', note: '' }]);
    expect(await mark(store)).toBe('10b.20');
    await table.reopenHost();
    const state = (table.host as unknown as { authority: Authority }).authority.state;
    expect([state.tick, problems(state)]).toEqual([row.slot.tick, []]);
    await table.host.close();
    // 0.15.1 opens a match whose mark begins with "10." or "10b." and tells people that others are from another version.
    expect(await mark(store)).toBe(RULES);
    expect(RULES).not.toMatch(/^10b?\./);
  });

  it.each(['10.20', '10.21', '10.22', '10.23', '10.24', '10b.21', '10b.24'])('opens with the mark %s too, with and without orders after the last full copy', async (rules) => {
    const row = saved();
    const { tick, after } = row.checkpoint!;
    const order = { n: after + 1, tick: tick + 40, action: null };
    for (const journal of [[], [order]]) {
      const { table, store } = await phoneWith(row, rules, journal);
      // Orders given under other rules would lead somewhere else, so it goes on from the full copy.
      expect(await savesIn(store)).toMatchObject([{ problem: '', note: journal.length ? expect.stringMatching(/^Goes back 4 s,/) : '' }]);
      await table.reopenHost();
      expect([table.host.phase, (table.host as unknown as { authority: Authority }).authority.state.tick]).toEqual(['playing', tick]);
      await table.host.close();
      expect(await mark(store)).toBe(RULES);
    }
  });
});
