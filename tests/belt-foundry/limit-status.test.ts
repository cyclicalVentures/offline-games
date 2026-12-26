import { describe, expect, it } from 'vitest';
import type { Hull, Part, State } from '../../src/games/belt-foundry/core/state';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { bag, pour } from '../../src/games/belt-foundry/core/bag';
import { assemble } from '../../src/games/belt-foundry/core/match';
import { CELL, explain, reasonsOf, type Blocker, type OwnModuleView, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { mint } from '../../src/games/belt-foundry/ui/atlas';
import { status, stuckRooms, systems } from '../../src/games/belt-foundry/ui/inspection';
import { signsOf } from '../../src/games/belt-foundry/ui/signs';
import { Scene, UNARMED, at, g } from './scene';

/** The starter with one small fabricator, and nothing in storage. */
function factory() {
  const scene = new Scene();
  const hull = scene.hull();
  scene.give(hull, { steel: 60, wire: 20, polymer: 20, wafer: 20 });
  const row = Array.from({ length: 9 }, (_, i) => at('corridor', -5 + i, 3));
  expect(scene.add(hull, ...row, at('fab1', -5, 4))).toMatchObject({ ok: true });
  scene.strip(hull);
  const fab = scene.part(hull, 'fab1');
  const recipe = (limit: number | null) => scene.ok({ type: 'setRecipe', ship: hull.id, module: fab.id, good: 'steel', limit });
  return { scene, hull, fab, recipe };
}
const marks = (m: OwnModuleView) => signsOf(m).map((s) => s.mark);
const codes = (m: OwnModuleView) => reasonsOf(m).map((b) => b.code);
/** Runs until the machine rests at its limit. */
const fill = (scene: Scene, hull: Hull, fab: Part) => scene.until(() => marks(scene.module(hull, fab)).includes('limit'), 2000);

describe('a fabricator that reached its limit', () => {
  it('says so on the room, in the panel and in the list, with what there is and the limit', () => {
    const { scene, hull, fab, recipe } = factory();
    recipe(12);
    scene.give(hull, { iron: 60, carbon: 20 });
    fill(scene, hull, fab);
    const m = scene.module(hull, fab);
    expect(signsOf(m)).toEqual([{ mark: 'limit', color: mint, note: '12/12' }]);
    const ship = scene.own(hull) as OwnShipView;
    const panel = status(m, ship);
    expect(panel).toContain('Production limit reached');
    expect(panel).toContain('This ship has 12 steel, and your limit is 12.');
    expect(panel).not.toMatch(/coral|gold/);
    expect(systems(ship)).toMatch(/Fabricator I<\/span><span class="mint">Production limit reached/);
    expect(stuckRooms(ship)).not.toContain(String(fab.id));
  });

  it('goes on by itself below the limit, then tells what is missing, and rests again at the limit', () => {
    const { scene, hull, fab, recipe } = factory();
    recipe(12);
    scene.give(hull, { iron: 24, carbon: 8 });
    fill(scene, hull, fab);
    scene.ok({ type: 'jettison', ship: hull.id, goods: { steel: 6 } });
    scene.until(() => fab.fab!.left > 0, 300);
    expect(marks(scene.module(hull, fab))).not.toContain('limit');
    scene.until(() => scene.stock(hull, 'steel') === 12 && !fab.fab!.left, 600);
    expect(marks(scene.module(hull, fab))).toEqual(['limit']);
    // With no ore left and steel used up, ore is what is missing, not the limit.
    scene.ok({ type: 'setCollect', ship: hull.id, on: false });
    for (let i = 0; i < 12 && !marks(scene.module(hull, fab)).some((x) => typeof x === 'object'); i++) {
      const steel = scene.stock(hull, 'steel');
      if (steel) scene.ok({ type: 'jettison', ship: hull.id, goods: { steel } });
      scene.run(100);
    }
    const m = scene.module(hull, fab);
    expect(codes(m)).not.toContain('stockTarget');
    expect(marks(m)).toContainEqual({ good: 'iron' });
  });

  it('is never said of one without a limit, and a higher limit takes it away at once', () => {
    const { scene, hull, fab, recipe } = factory();
    recipe(12);
    scene.give(hull, { iron: 60, carbon: 20 });
    fill(scene, hull, fab);
    recipe(60);
    expect(codes(scene.module(hull, fab))).not.toContain('stockTarget');
    recipe(null);
    for (let i = 0; i < 40; i++) {
      scene.run(50);
      expect(codes(scene.module(hull, fab))).not.toContain('stockTarget');
    }
    expect(scene.stock(hull, 'steel')).toBe(60);
  });

  it('is told apart from a switch, a full store, and energy, bots or ingredients it does not need now', () => {
    const limit: Blocker = { code: 'stockTarget', good: 'steel', have: 24, limit: 20 };
    const room = (...blockers: Blocker[]) => ({ type: 'fab1', status: { state: 'blocked', blockers } }) as OwnModuleView;
    const energy: Blocker = { code: 'noEnergy', stored: 0, need: 1, supply: 'none' };
    const bot: Blocker = { code: 'noOperator', have: 0, need: 1, bot: 'waiting' };
    const full: Blocker = { code: 'outputFull', good: 'steel', room: false };
    expect(marks(room(energy, bot, limit))).toEqual(['limit']);
    // Long numbers would cover the room. There the sign gives only what the ship has.
    const note = (have: number, most: number) => signsOf(room({ ...limit, have, limit: most }))[0].note;
    expect([note(999, 999), note(999, 1000), note(1200, 1200), note(1004, 900)]).toEqual(['999/999', '999', '1200', '1004']);
    expect(marks(room(energy))).toEqual(['energy']);
    expect(marks(room(full, limit))).toEqual(['limit', { good: 'steel', full: true }]);
    expect(marks(room(full))).toEqual([{ good: 'steel', full: true }]);
    expect(marks(room({ code: 'off' }, limit))).toEqual(['off']);
    expect(codes(room({ code: 'off' }, limit))).toEqual(['off', 'stockTarget']);
    expect(marks(room({ code: 'damaged', health: 20 }, limit))).toEqual(['broken', 'limit']);
    const labels = [limit, energy, bot, full, { code: 'off' } as const].map((b) => explain(b).label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('shows the same after a save and on the other phone, and a rival sees nothing of it', async () => {
    const table = openTable();
    let id = 0;
    await table.start({ rivals: 0 }, (state: State) => {
      // Close to the host's ship, so that both see it.
      const [near] = state.hulls.filter((h) => h.owner === 0);
      const cargo = { steel: 40 };
      const hull = assemble(state, 1, 'Works', [...UNARMED.modules, ...Array.from({ length: 9 }, (_, i) => at('corridor', -5 + i, 3)), at('fab1', -5, 4)], cargo);
      Object.assign(hull, { x: near.x, y: near.y + 40 * CELL });
      for (const part of hull.parts) pour(state.ledger.start, part.made);
      pour(state.ledger.start, bag(cargo));
      Object.assign(hull.parts.find((p) => p.fab)!.fab!, { good: g('steel'), limit: 40 });
      id = hull.id;
    });
    const look = () => Object.values((table.guest.view!.ships[id] as OwnShipView).modules).filter((m) => m.fab).map(signsOf);
    const before = look();
    expect(before).toEqual([[{ mark: 'limit', color: mint, note: '40/40' }]]);
    /** The host may see the ship, but not what its fabricator makes, how much, or that it stands still. */
    const seen = table.host.view!.ships[id];
    expect(seen?.own).toBe(false);
    for (const m of Object.values(seen.modules)) for (const key of ['fab', 'status', 'output', 'input']) expect(m).not.toHaveProperty(key);
    await table.guest.close();
    await table.host.close();
    await table.reopenHost();
    await table.reopenGuest();
    await table.pair();
    await table.advance(20);
    expect(look()).toEqual(before);
  });
});
