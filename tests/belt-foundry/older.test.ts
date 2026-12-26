import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it, vi } from 'vitest';
import { GOODS } from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { KINDS } from '../../src/games/belt-foundry/core/bag';
import { upgrade } from '../../src/games/belt-foundry/core/match';
import type { State } from '../../src/games/belt-foundry/core/state';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore, type Checkpoint, type Slot } from '../../src/games/belt-foundry/net/store';

vi.setConfig({ testTimeout: 60_000 });

/** Matches as earlier versions wrote them. */
const saved = (name: string) =>
  JSON.parse(gunzipSync(readFileSync(new URL(`./saves/${name}.json.gz`, import.meta.url))).toString()) as { slot: Slot; checkpoint: Checkpoint };
async function open(name: string) {
  const { slot, checkpoint } = saved(name);
  const store = new MemoryStore();
  await store.commit(slot.match, { slot, checkpoint });
  return { was: JSON.parse(checkpoint.state) as State, store, authority: await Authority.restore(store, slot.match) };
}
/** Takes the last entries off every list that has one for each good, wherever it is, and tells what they were. */
function shorten(value: unknown, kinds: number, path = '', cut: Record<string, unknown[]> = {}) {
  if (Array.isArray(value) && value.length === KINDS && (path === '.books' || value.every((n) => typeof n === 'number')))
    cut[path] = value.splice(kinds);
  if (typeof value === 'object' && value !== null) for (const [key, inner] of Object.entries(value)) shorten(inner, kinds, path + '.' + key, cut);
  return cut;
}

it('gives a match from before a good existed a place for it, with nothing in it, and changes nothing else', async () => {
  const { was, authority, store } = await open('0.15.3');
  const { state } = authority;
  const kinds = was.books.length;
  expect(GOODS.slice(kinds)).toEqual(['powerAssembly']);
  const copy = JSON.parse(JSON.stringify(state).replaceAll('"oldFab3"', '"fab3"')) as State;
  const cut = shorten(copy, kinds);
  // It has stations now in place of the depot, see older-save.test.ts.
  upgrade(was);
  shorten(was, kinds);
  expect(hashOf(copy)).toBe(hashOf(was));
  // Traders have a price in mind, nobody has or owes a unit of it.
  for (const [path, list] of Object.entries(cut))
    if (path === '.books') expect(list).toEqual([{ bids: [], asks: [], stops: [], last: null, volume: 0, trades: [], candles: [] }]);
    else if (/anchor|fair/.test(path)) expect(list[0]).toBeGreaterThan(0);
    else expect(list, path).toEqual([0]);
  expect(problems(state)).toEqual([]);
  for (let i = 0; i < 1500; i++) authority.tick();
  expect(problems(state)).toEqual([]);
  // Nobody has made any, so there is still none and nobody offers it.
  const later = shorten(JSON.parse(JSON.stringify(state)), kinds);
  for (const [path, list] of Object.entries(later)) if (!/books|anchor|fair|seen/.test(path)) expect(list, path).toEqual([0]);
  expect(state.books[kinds]).toMatchObject({ bids: [], asks: [], trades: [] });
  await authority.flush(true);
  expect(hashOf((await Authority.restore(store, state.match)).state)).toBe(hashOf(authority.state));
});
