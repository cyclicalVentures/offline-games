import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it, vi } from 'vitest';
import { GOODS, RECIPES, type Good, type MadeGood } from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { KINDS, toStock } from '../../src/games/belt-foundry/core/bag';
import { cancelBatch, insideOf } from '../../src/games/belt-foundry/core/industry';
import { upgrade } from '../../src/games/belt-foundry/core/match';
import { FORMER_BATCHES } from '../../src/games/belt-foundry/core/older';
import { RULES_VERSION } from '../../src/games/belt-foundry/core/rules';
import type { Fab, Hull, Part, State } from '../../src/games/belt-foundry/core/state';
import { put } from '../../src/games/belt-foundry/core/store';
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

const g = (good: Good) => GOODS.indexOf(good);
it('goes on with a reactor core, a navigation array and a warp room that 0.15.5 began', async () => {
  // Written by that version itself. Both recipes make four at a time now and take more stellium, and a new project more cores.
  const { was, authority, store } = await open('0.15.5');
  const { state } = authority;
  expect(problems(state)).toEqual([]);
  expect(state.project).toEqual(was.project);
  expect(state.project.bom.warpCore.core).toBe(8);
  const [one, two, yard] = state.hulls.slice(1);
  const fab = (hull: Hull) => hull.parts.find((p) => p.type === 'oldFab3')!;
  const old = [one, two].map((h) => was.hulls.find((o) => o.id === h.id)!.parts.find((p) => p.id === fab(h).id)!.fab!.left);
  expect(old.every((n) => n > 0)).toBe(true);
  expect([one, two].map((h) => fab(h).fab!.left)).toEqual(old);
  // Nothing is asked for that is not needed: the batch holds two units of stellium, and gives two back.
  const held = insideOf(fab(two))[g('stellium')];
  const copy = structuredClone(fab(two));
  cancelBatch(copy);
  expect(insideOf(copy)[g('stellium')]).toBe(held);
  expect(FORMER_BATCHES.inputs.core!.stellium).toBe(2);
  const { produced, consumed } = structuredClone(state.ledger);
  for (let i = 0; i < 600 && [one, two].some((h) => fab(h).fab!.inside); i++) authority.tick();
  expect(state.ledger.produced[g('core')] - produced[g('core')]).toBe(2);
  expect(state.ledger.produced[g('nav')] - produced[g('nav')]).toBe(2);
  expect(state.ledger.consumed[g('stellium')] - consumed[g('stellium')]).toBe(4);
  // The next ones go by the new recipe, which takes more stellium than is aboard.
  for (const { parts } of [one, two]) {
    let left = 8;
    state.ledger.start[g('stellium')] += left;
    for (const part of parts) if (left && part.store) left -= put(part, g('stellium'), left);
    expect(left).toBe(0);
  }
  for (let i = 0; i < 1500 && ![one, two].every((h) => fab(h).fab!.left); i++) authority.tick();
  expect(insideOf({ ...fab(one), input: null, output: null, store: null } as Part)[g('stellium')]).toBe(8);
  expect([one, two].map((h) => fab(h).fab!.yields)).toEqual([undefined, undefined]);
  expect(problems(state)).toEqual([]);
  await authority.flush(true);
  expect(hashOf((await Authority.restore(store, state.match)).state)).toBe(hashOf(state));
  // The warp room keeps what it has and takes the rest of the former bill.
  const site = yard.ghosts.find((x) => x.type === 'warpCore')!;
  expect(site.made[g('core')]).toBe(5);
  for (const [good, n] of Object.entries(was.project.bom.warpCore) as [Good, number][]) {
    let left = n - site.made[g(good)];
    state.ledger.start[g(good)] += left;
    for (const part of yard.parts) if (left && part.store) left -= put(part, g(good), left);
    expect(left).toBe(0);
  }
  for (let i = 0; i < 1500 && yard.ghosts.length; i++) authority.tick();
  const built = yard.parts.find((p) => p.type === 'warpCore')!;
  expect(toStock(built.made)).toEqual(was.project.bom.warpCore);
  expect(problems(state)).toEqual([]);
});

it('takes a batch for a former one only in a match from before', () => {
  // As with the sizes of rooms: both numbers move together until the release fixes this one.
  expect(FORMER_BATCHES.until).toBe(RULES_VERSION - 1);
  for (const good of Object.keys(FORMER_BATCHES.inputs) as MadeGood[]) expect(FORMER_BATCHES.inputs[good]).not.toEqual(RECIPES[good].inputs);
});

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
  // Every fabricator counts as set up for the recipe it has.
  for (const { parts } of copy.hulls)
    for (const { fab } of parts)
      if (fab) {
        expect(fab.set).toBe(fab.good);
        delete (fab as Partial<Fab>).set;
      }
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
