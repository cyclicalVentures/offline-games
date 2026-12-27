import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { CELL, GOODS, MODULES, bomOf, buildableIn, type Good, type ModuleType, type Stock } from '../src/games/belt-foundry/shared';
import { cargoOf } from '../src/games/belt-foundry/core/hull';
import { put } from '../src/games/belt-foundry/core/store';
import { budget, fundsOf, lacking } from '../src/games/belt-foundry/ui/parts';
import { Plan, installed, intended, placed, suggested, type Kind, type Piece } from '../src/games/belt-foundry/ui/plan';
import { folders, tree } from '../src/games/belt-foundry/ui/tree';
import { Scene, g } from './belt-foundry/scene';

beforeEach(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} }));
afterEach(() => vi.unstubAllGlobals());

const BUILDABLE = buildableIn('warp');
const everything = new Set(folders.flatMap((f) => [f.key, ...f.folders.map((k) => k.key)]));
function bench() {
  const c = new Scene({ players: 2 });
  const h = c.hull();
  c.run(1);
  const plan = (kind: Kind = 'refit') => new Plan(c.view(), h.id, kind, kind === 'refit' ? intended(c.own(h)) : []);
  /** What the card of a part lacks right now. */
  const card = (p: Plan, t: ModuleType) => lacking(bomOf(t, c.state.project), budget(c.view(), h.id, p).spare);
  return { c, h, plan, card };
}
const add = (p: Plan, ...types: ModuleType[]) =>
  p.edit([...p.pieces, ...types.map((type, i): Piece => ({ type, x: 20 + p.pieces.length, y: 20 + i, rot: 0 }))]);

describe('what a part still lacks', () => {
  it('is counted against free goods in reach, one card at a time', () => {
    const { h, c, plan, card } = bench();
    // The start: 80 steel, 20 wire, 10 polymer, 8 wafer.
    expect(fundsOf(c.view(), h.id).near).toEqual({ steel: 80, wire: 20, polymer: 10, wafer: 8 });
    const p = plan();
    expect(card(p, 'fab1')).toEqual({ missing: [], bring: [] });
    expect(card(p, 'cannon')).toEqual({ missing: [['motor', 4]], bring: [] });
    expect(card(p, 'heavyCannon')).toEqual({ missing: [['truss', 4], ['motor', 6], ['radar', 4], ['powerAssembly', 2]], bring: [] });
  });
  it('counts what is already on the grid only once, and gives it back when that goes again', () => {
    const { plan, card } = bench();
    const p = plan();
    add(p, 'fab1', 'fab1');
    // Two take 32 of the 80 steel and 16 of the 20 wire.
    expect(card(p, 'fab1')).toEqual({ missing: [['wire', 4]], bring: [] });
    add(p, 'fab1');
    // The third is short already. The next one lacks its own 8, not the debt of the others too.
    expect(card(p, 'fab1')).toEqual({ missing: [['wire', 8]], bring: [] });
    p.history(true);
    p.history(true);
    expect(card(p, 'fab1')).toEqual({ missing: [], bring: [] });
  });
  it('counts the parts of a room that is taken out', () => {
    const { c, h, plan, card } = bench();
    const p = plan();
    add(p, 'fab1', 'fab1');
    const { id } = installed(c.own(h)).find((m) => m.type === 'reactor')!;
    p.edit(p.pieces.filter((m) => m.id !== id));
    const { bom } = MODULES.reactor;
    expect(bom).toEqual({ steel: 16, wire: 8, coolant: 6 });
    expect(card(p, 'fab1')).toEqual({ missing: [], bring: [] });
  });
  it('tells what is elsewhere from what nobody has', () => {
    const { c, h, plan, card } = bench();
    c.state.accounts[0].stock[0][g('motor')] += 3;
    c.state.ledger.start[g('motor')] += 3;
    c.state.ledger.stations[0].start[g('motor')] += 3;
    Object.assign(h, { x: 500 * CELL });
    const p = plan();
    expect(c.own(h).near.station).toBeNull();
    expect(card(p, 'cannon')).toEqual({ missing: [['motor', 1]], bring: [['motor', 3]] });
    c.check();
  });
  it('follows the stock, and never what somebody else has', () => {
    const { c, h, plan, card } = bench();
    const give = (seat: number, good: Good, n: number) => {
      const room = c.hull(seat).parts.find((p) => p.store)!;
      put(room, g(good), n);
      c.state.ledger.start[g(good)] += n;
    };
    const p = plan();
    give(1, 'motor', 20);
    expect(card(p, 'cannon').missing).toEqual([['motor', 4]]);
    give(0, 'motor', 3);
    c.run(1);
    expect(cargoOf(h)[g('motor')]).toBe(3);
    expect(card(p, 'cannon').missing).toEqual([['motor', 1]]);
    give(0, 'motor', 1);
    c.run(1);
    expect(card(p, 'cannon')).toEqual({ missing: [], bring: [] });
  });
  it('lets rooms that already wait on this ship go first when it builds a second one', () => {
    const { c, h, plan, card } = bench();
    const now = intended(c.own(h));
    const modules = [...now, suggested('cannon', now)].map((m) => ({ ...placed(m), id: m.id ?? null }));
    c.ok({ type: 'refit', ship: h.id, modules });
    const waiting = Object.values(c.own(h).ghosts)[0].wanting;
    const { near } = budget(c.view(), h.id, plan('ship')).funds;
    for (const good of GOODS) expect(near[good] ?? 0).toBe((fundsOf(c.view(), h.id).near[good] ?? 0) - (waiting[good] ?? 0));
    expect(card(plan('ship'), 'cannon').missing.length).toBeGreaterThan(0);
  });
});

describe('the parts list', () => {
  const { c, h, plan } = bench();
  const v = c.view();
  const cards = (html: string) =>
    Object.fromEntries(
      [...html.matchAll(/<div class="partrow( short)?"><button type="button" data-part="(\w+)"[^>]*aria-label="([^"]*)"/g)].map((m) => [m[2], { short: !!m[1], label: m[3] }]),
    );
  it('greys out exactly the parts that lack something, says what, and leaves every one of them to be taken', () => {
    const { spare } = budget(v, h.id, plan());
    const html = tree(v, everything, undefined, spare);
    const all = cards(html);
    expect(Object.keys(all)).toHaveLength(BUILDABLE.length);
    for (const t of BUILDABLE) {
      const need: Stock = bomOf(t, v.project);
      const lack = GOODS.filter((x) => (need[x] ?? 0) > (spare.near[x] ?? 0));
      expect([t, all[t].short]).toEqual([t, lack.length > 0]);
      if (!lack.length) expect(all[t].label).toBe(MODULES[t].name);
    }
    expect(all.cannon.label).toBe('Light cannon. Missing 4 Motor');
    expect(html).not.toContain('disabled');
  });
  it('greys out nothing outside of a match, where nobody owns anything', () => {
    for (const { short } of Object.values(cards(tree(v, everything)))) expect(short).toBe(false);
  });
});
