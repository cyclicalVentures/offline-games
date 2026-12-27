import { expect, it, vi } from 'vitest';
import { inspect, type DesignPart, type ModuleType, type OwnShipView, type Placed } from '../../../src/games/belt-foundry/shared';
import { FRONTS } from '../../../src/games/belt-foundry/core/rivals/design';
import { fit, planFor, put, shipAfter, withStep } from '../../../src/games/belt-foundry/core/rivals/growth';
import { GUARD } from '../../../src/games/belt-foundry/core/rivals/guard';
import { GROWTH as FIRST_GROWTH } from '../../../src/games/belt-foundry/core/rivals/first/growth';
import { GUARD as FIRST_GUARD } from '../../../src/games/belt-foundry/core/rivals/first/guard';
import { newMind, survey } from '../../../src/games/belt-foundry/core/rivals/first/survey';
import { newMatch } from '../../../src/games/belt-foundry/core/match';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { FIRST_SHIP } from '../unarmed';

vi.setConfig({ testTimeout: 60_000 });

const OLD = { smallStorage: 'storage', largeStorage: 'storage' } as Partial<Record<ModuleType, ModuleType>>;
/** Where rivals had their long storage rooms up to 0.21.0. */
const LONG = [put('storage', -3, 1), put('storage', -7, -2), put('storage', -3, -4)];
const numbered = (modules: readonly Placed[]): DesignPart[] => modules.map((m, i) => ({ ...m, id: i + 1 }));

// The saved 0.19–0.21 Warden. Its shield stands where a new rival would put its brake.
const warden = [
  ...Array.from({ length: 7 }, (_, i) => put('corridor', -4, i - 3)),
  ...Array.from({ length: 5 }, (_, i) => put('corridor', i - 3, 0)),
  ...Array.from({ length: 5 }, (_, i) => put('corridor', 2, i - 2)),
  put('command', -3, -2), put('quarters', -1, -2), put('reactor', 0, 1), LONG[0],
  put('thruster', -6, -3, 2), put('thruster', -6, 3, 2),
  put('beam', 3, -1), put('airlock', 3, 0), put('drill', 3, 2), put('cannon', 3, -2),
  put('shield', 3, 1), put('wedge', 4, 1), put('wedge', 5, 1), put('wedge', 6, 1),
];

it('finishes Warp from a saved Prospector or Warden without replacing the long hold or moving the shield', () => {
  for (const start of [FIRST_SHIP.modules, warden]) {
    for (const { steps } of FRONTS) {
      const plan = planFor(steps, 8, 3);
      let ship = numbered(start);
      const storage = ship.find((m) => m.type === 'storage')!;
      const shield = ship.find((m) => m.type === 'shield');
      let next = 1000;
      for (let i = 0; i < plan.length; i++) {
        const [order] = fit(ship, plan).missing;
        if (!order) break;
        const design = withStep(ship, plan, order.modules, []);
        expect(inspect(design).issues).toEqual([]);
        expect(design.filter((m) => m.type === 'storage').map((m) => m.id)).toEqual([storage.id]);
        if (shield) expect(design).toContainEqual(shield);
        ship = design.map((m) => ({ ...m, id: m.id ?? next++ }));
      }
      expect(fit(ship, plan)).toMatchObject({ astray: false, missing: [] });
      expect(ship).toContainEqual(expect.objectContaining({ type: 'warpCore' }));
      expect(ship.filter((m) => m.type === 'thruster' && m.rot === 0)).toHaveLength(2);
    }
  }
});

it('goes on with a ship that has one, two or three of the long storage rooms, and keeps them', () => {
  for (const { steps } of FRONTS) {
    const plan = planFor(steps);
    const roomsAfter = (done: number) => shipAfter(plan.slice(0, done)).filter((m) => OLD[m.type]).length;
    for (const rooms of [1, 2, 3]) {
      const done = plan.findIndex((_, i) => roomsAfter(i + 1) >= rooms) + 1;
      const today = shipAfter(plan.slice(0, done));
      const before = [...today.filter((m) => !OLD[m.type]), ...LONG.slice(0, rooms)];
      let next = 1000;
      let ship = numbered(before);
      const kept = ship.filter((m) => m.type === 'storage').map((m) => m.id);
      for (let { missing, astray } = fit(ship, plan); ; { missing, astray } = fit(ship, plan)) {
        expect(astray).toBe(false);
        if (!missing.length) break;
        ship = withStep(ship, plan, missing[0].modules, []).map((m) => ({ ...m, id: m.id ?? next++ }));
        // Nobody can order one of those any more.
        expect(missing[0].modules.some((m) => m.type === 'storage')).toBe(false);
        expect(inspect(ship).issues.filter((i) => i.code !== 'oldRoom')).toEqual([]);
      }
      expect(new Set(ship.filter((m) => m.type === 'storage').map((m) => m.id))).toEqual(new Set(kept));
      expect(ship.length).toBe(shipAfter(plan).length);
    }
  }
});

it('orders only rooms that can be built', () => {
  const kinds = (list: readonly Placed[]) => list.map((m) => m.type);
  for (const { steps } of FRONTS) expect(kinds(shipAfter(planFor(steps)))).not.toContain('storage');
  for (const { modules } of [GUARD, FIRST_GUARD]) expect(inspect(modules)).toMatchObject({ buildable: true, operational: true, issues: [] });
});

it('lets the oldest rivals build a small room where they used to put a long one, and leaves a long one alone', () => {
  const until = FIRST_GROWTH.findIndex((s) => s.name === 'more storage');
  /** What it still wants to build with these rooms on top of its first ship. */
  const wants = (room: ModuleType | null) => {
    const state = newMatch({ match: 'storage', seed: 4, players: [{ name: 'A', human: false }, { name: 'B', human: false }] });
    const view = viewFor(state, 0);
    const ship = Object.values(view.ships).find((s): s is OwnShipView => s.own)!;
    const some = Object.values(ship.modules)[0];
    const more = [...FIRST_GROWTH.slice(0, until).flatMap((s) => s.modules), put('corridor', -5, -3), ...(room ? [put(room, -4, -4)] : [])];
    more.forEach((m, i) => (ship.modules[9000 + i] = { ...some, ...m, health: 100 }));
    const { steps } = survey(view, newMind())!;
    return { name: steps[0].step.name, modules: steps[0].step.modules.map((m) => m.type) };
  };
  expect(wants(null)).toMatchObject({ name: 'more storage', modules: ['smallStorage'] });
  for (const room of ['storage', 'smallStorage'] as const) expect(wants(room).name).toBe('fabricator II');
});

it('can finish the oldest rival plan on a modern relief ship including the optional second gun', () => {
  const state = newMatch({ match: 'relief', seed: 4, players: [{ name: 'A', human: false }, { name: 'B', human: false }] });
  const view = viewFor(state, 0);
  const ship = Object.values(view.ships).find((s): s is OwnShipView => s.own)!;
  const mind = newMind();
  mind.ship = -1;
  mind.feuds = { 1: view.tick };
  // Walk the actual survey one step at a time, preserving all of the starter rooms.
  const layout = (): Placed[] => Object.values(ship.modules).map(({ type, x, y, rot }) => ({ type, x, y, rot }));
  const sample = Object.values(ship.modules)[0];
  let key = 9000;
  for (let i = 0; i < FIRST_GROWTH.length + 1; i++) {
    const next = survey(view, mind)!.steps.find(({ step }) => step.modules.length);
    if (!next) break;
    for (const m of next.step.modules) ship.modules[key++] = { ...sample, ...m };
    expect([next.step.name, inspect(layout(), view.project).issues]).toEqual([next.step.name, []]);
  }
  expect(layout().filter((m) => m.type === 'cannon')).toHaveLength(2);
  expect(layout().map((m) => m.type)).toEqual(expect.arrayContaining(['shield', 'warpGnc', 'manifold', 'warpCore']));
});
