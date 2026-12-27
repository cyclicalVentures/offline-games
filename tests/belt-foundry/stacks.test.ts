import { describe, expect, it, vi } from 'vitest';
import {
  CARRY,
  GOODS,
  MODULES,
  SLOT_SPOTS,
    botAt,
  boxOf,
  spotIn,
  type Good,
  type OwnModuleView,
  type OwnShipView,
  type Rot,
} from '../../src/games/belt-foundry/shared';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/first/growth';
import { stackOf } from '../../src/games/belt-foundry/core/store';
import { step } from '../../src/games/belt-foundry/core/step';
import { crewPose } from '../../src/games/belt-foundry/ui/crew-art';
import { BAYS, heapsOf } from '../../src/games/belt-foundry/ui/stacks';
import { Scene, at, g, UNARMED } from './scene';
import { FIRST_UNARMED } from './unarmed';

vi.setConfig({ testTimeout: 60_000 });
const { slots, size } = MODULES.storage.storage!;

describe('stacks of goods on the floor of a storage room', () => {
  it('have a bay each, around the spot bots reach for, and fill the room', () => {
    expect(BAYS).toHaveLength(slots);
    let area = 0;
    BAYS.forEach((a, i) => {
      const spot = SLOT_SPOTS[i];
      expect(spot.x > a.x && spot.x < a.x + a.w && spot.y > a.y && spot.y < a.y + a.h).toBe(true);
      expect(a.x > 0.1 && a.y > 0.1 && a.x + a.w < 2.9 && a.y + a.h < 1.9).toBe(true);
      for (const b of BAYS.slice(i + 1))
        expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      area += a.w * a.h;
    });
    // More than two thirds of the room, and no aisle wider than a hand.
    expect(area / 6).toBeGreaterThan(0.68);
  });
  it('are the slots of the view, one piece for every load', () => {
    const stacks: NonNullable<OwnModuleView['storage']>['stacks'] = [['iron', 20], ['iron', 1], null, ['steel', 5], ['steel', 6], null, ['radar', 15], null, null, null, null, ['ice', 19]];
    const heaps = heapsOf({ stacks, size, allow: null, incoming: {}, held: {} });
    expect(heaps.map((p) => [p.slot, p.good, p.n, p.pieces.length, p.full])).toEqual([
      [0, 'iron', 20, 4, true],
      [1, 'iron', 1, 1, false],
      [3, 'steel', 5, 1, false],
      [4, 'steel', 6, 2, false],
      [6, 'radar', 15, 3, false],
      [11, 'ice', 19, 4, false],
    ]);
    for (const { slot, pieces, x, y, w, h } of heaps)
      for (const p of pieces) {
        expect(p.x > x && p.x < x + w && p.y > y && p.y < y + h).toBe(true);
        expect(Math.abs(p.x - SLOT_SPOTS[slot].x)).toBeLessThan(0.06);
      }
    expect(heapsOf({ stacks: Array(slots).fill(null), size, allow: null, incoming: {}, held: {} })).toEqual([]);
  });

  it('agree with a ship at work, and bots stand at the very slot they take from or put into', () => {
    const scene = new Scene();
    const cargo = { iron: 80, copper: 60, silica: 40, ice: 20, carbon: 60 };
    // One more room that is turned, so that spots have to turn with it.
    const extra = [at('corridor', -5, -4), at('corridor', -5, -5), at('storage', -7, -6, 1)];
    const hull = scene.ship([...FIRST_UNARMED.modules, ...GROWTH.slice(0, 5).flatMap((s) => s.modules), ...extra], { dy: 120, cargo });
    const recipes: Good[] = ['steel', 'wire', 'polymer'];
    hull.parts.filter((p) => p.fab).forEach((p, i) => (p.fab!.good = GOODS.indexOf(recipes[i])));
    // What the fabricators make goes to the turned room.
    for (const p of hull.parts) if (p.store && !p.rot) p.allow = Object.keys(cargo).map((good) => g(good as Good));
    const reached = new Set<string>();
    const turned = new Set<Rot>();
    let visits = 0,
      inside = 0;
    for (let i = 0; i < 2500; i++) {
      step(scene.state);
      if (i % 2) continue;
      const view = scene.view();
      const ship = view.ships[hull.id] as OwnShipView;
      for (const m of Object.values(ship.modules)) {
        if (!m.storage) continue;
        const heaps = heapsOf(m.storage);
        expect(heaps.map((p) => [p.slot, p.good, p.n])).toEqual(m.storage.stacks.flatMap((p, slot) => (p ? [[slot, ...p]] : [])));
        for (const p of heaps) expect(p.pieces.length).toBe(Math.ceil(p.n / CARRY));
      }
      for (const [id, bot] of Object.entries(view.bots)) {
        const { act, place, step: doing } = bot;
        if (!act || doing !== 'working' || act.at === 'depot' || !('ship' in act.at) || act.at.ship !== hull.id) continue;
        const m = ship.modules[act.at.module];
        if (!m?.storage || (act.do !== 'pickUp' && act.do !== 'putDown') || view.tick < act.start) continue;
        const key = id + ' ' + act.start;
        if (reached.has(key)) continue;
        reached.add(key);
        // The picture puts it where the simulation has it.
        const real = scene.state.corps[0].bots.find((b) => b.id === +id)!;
        if (real.at.on !== 'hull') throw Error('Not aboard');
        const spot = botAt(place, view.tick)!;
        const [x, y] = real.at.path.at(-1)!;
        expect(Math.hypot(spot.x - x, spot.y - y)).toBeLessThan(1e-9);
        const pose = crewPose(view, bot, view.tick, +id)!;
        expect(Math.hypot(pose.b.x - x, pose.b.y - y)).toBeLessThan(1e-9);
        const b = boxOf(m);
        expect(x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h).toBe(true);
        visits++;
        turned.add(m.rot);
        const at = SLOT_SPOTS.findIndex((s) => {
          const p = spotIn(m, s);
          return Math.hypot(p.x - x, p.y - y) < 0.011;
        });
        if (at < 0) {
          // It was in this room already, at its bay for the job before or coming through a door.
          inside++;
          continue;
        }
        const part = hull.parts.find((p) => p.id === (act.at as { module: number }).module)!;
        const heap = heapsOf(m.storage).find((p) => p.slot === at);
        if (act.do === 'pickUp' && view.tick === act.start && heap?.good === act.good) expect(at).toBe(stackOf(part, g(act.good!), true));
      }
    }
    expect(visits).toBeGreaterThan(80);
    expect(inside / visits).toBeLessThan(0.2);
    expect(turned.size).toBeGreaterThan(1);
  });
});
