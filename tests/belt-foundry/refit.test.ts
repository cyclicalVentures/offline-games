import { describe, expect, it } from 'vitest';
import { inventory } from '../../src/games/belt-foundry/core/audit';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import type { Hull } from '../../src/games/belt-foundry/core/state';
import { CELL, MODULES } from '../../src/games/belt-foundry/shared';
import { renew } from '../../src/games/belt-foundry/ui/plan';
import { Scene, at, g, UNARMED } from './scene';

const floating = (scene: Scene, good: Parameters<typeof g>[0]) =>
  scene.state.piles.filter((p) => p.good === g(good)).reduce((n, p) => n + p.n, 0);
/** Damage from outside, at the middle of the part. */
const hit = (scene: Scene, hull: Hull, type: Parameters<Scene['part']>[1], damage: number) => {
  const part = scene.part(hull, type);
  hurt(scene.state, hull, part, damage, { x: hull.x, y: hull.y + 20 * CELL });
  scene.check();
  return part;
};

describe('changing a ship', () => {
  it('builds what it has materials for at once and the rest when they come', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.strip(hull);
    scene.give(hull, { steel: 12 });
    const answer = scene.add(hull, at('corridor', -5, 3), at('corridor', -5, 4), at('smallStorage', -4, 3));
    // Twelve steel are both corridors and the storage room.
    expect(answer).toMatchObject({ ok: true, made: { ghosts: [] } });
    expect(scene.stock(hull, 'steel')).toBe(0);
    const more = scene.add(hull, at('smallStorage', -4, 5), at('corridor', -5, 5), at('corridor', -5, 6));
    expect(more).toMatchObject({ ok: true });
    expect(hull.ghosts).toHaveLength(3);
    const ghosts = Object.values(scene.own(hull).ghosts);
    expect(ghosts.map((v) => v.wanting)).toEqual([{ steel: 8 }, { steel: 2 }, { steel: 2 }]);
    expect(scene.own(hull).shortfall).toEqual({ steel: 12 });
    scene.give(hull, { steel: 5 });
    scene.until(() => hull.ghosts.length === 1, 300);
    scene.give(hull, { steel: 7 });
    scene.until(() => !hull.ghosts.length, 300);
    expect(scene.stock(hull, 'steel')).toBe(0);
  });

  it('refits in flight without losing the destination', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.ok({ type: 'move', ship: hull.id, x: hull.x + 100 * CELL, y: hull.y, heading: null, queue: false });
    scene.run(40);
    const { x, y, heading } = hull.route[0];
    expect(scene.own(hull).still).toBe(false);
    expect(scene.add(hull, at('corridor', -5, 3))).toMatchObject({ ok: true });
    expect(hull.route[0]).toMatchObject({ x, y, heading });
    // Also far from any depot, and in a fight.
    scene.until(() => !hull.route.length, 900);
    hull.provoked = { hull: -1, tick: 1_000_000 };
    expect(scene.add(hull, at('corridor', -5, 4))).toMatchObject({ ok: true });
  });

  it('moves a room for free and keeps everything in it', () => {
    const scene = new Scene();
    const hull = scene.hull();
    const store = scene.part(hull, 'smallStorage');
    scene.ok({ type: 'setStorage', ship: hull.id, module: store.id, allow: ['steel', 'wire', 'polymer', 'wafer'] });
    scene.ok({ type: 'setPriority', ship: hull.id, module: store.id, priority: 'high' });
    const [before, all] = [structuredClone(store), inventory(scene.state)];
    const answer = scene.refit(hull, (d) => [
      ...d.map((m) => (m.id === store.id ? { ...m, x: -5, y: 3 } : m)),
    ]);
    expect(answer).toMatchObject({ ok: true, made: { built: [], ghosts: [] } });
    expect(store).toMatchObject({ x: -5, y: 3, store: before.store, allow: before.allow, priority: 'high' });
    expect(inventory(scene.state)).toEqual(all);
    expect(scene.state.piles).toEqual([]);
  });

  it('gives back materials and contents of what is taken out, and drops what does not fit', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.strip(hull);
    const [store, other] = [scene.part(hull, 'smallStorage'), scene.part(hull, 'smallStorage', 1)];
    other.allow = [];
    scene.give(hull, { iron: 140, steel: 4 });
    // The full room goes. Nothing else can hold any of it, because the second room takes nothing.
    const { steel } = { steel: inventory(scene.state)[g('steel')] };
    expect(scene.refit(hull, (d) => d.filter((m) => m.id !== store.id))).toMatchObject({ ok: true });
    expect(floating(scene, 'iron')).toBe(140);
    // Its own eight steel and the four inside.
    expect(floating(scene, 'steel')).toBe(12);
    expect(inventory(scene.state)[g('steel')]).toBe(steel);
    scene.check();
  });

  it('does not let damaged modules move or turn until they are whole again', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.strip(hull);
    const store = hit(scene, hull, 'smallStorage', 30);
    const shift = () => scene.refit(hull, (d) => d.map((m) => (m.id === store.id ? { ...m, x: -5, y: 3 } : m)));
    expect(shift()).toMatchObject({ ok: false, code: 'damagedMove', module: store.id });
    // Leaving it where it is while something else changes is fine.
    scene.give(hull, { steel: 2 });
    expect(scene.add(hull, at('corridor', -5, 3))).toMatchObject({ ok: true });
    scene.ok({ type: 'setCollect', ship: hull.id, on: false });
    scene.give(hull, { steel: 10 });
    scene.until(() => store.hp === MODULES.smallStorage.integrity, 900);
    const back = scene.refit(hull, (d) => d.map((m) => (m.id === store.id ? { ...m, x: -5, y: 4 } : m)));
    expect(back).toMatchObject({ ok: true });
  });

  it('gives back only what is left of a damaged module, and never pays twice', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.strip(hull);
    scene.ok({ type: 'setCollect', ship: hull.id, on: false });
    const total = inventory(scene.state)[g('steel')];
    const drill = scene.part(hull, 'drill');
    const bill = drill.made[g('steel')] + drill.made[g('wire')];
    for (let i = 0; i < 12; i++) hit(scene, hull, 'drill', 11);
    const dropped = floating(scene, 'steel') + floating(scene, 'wire');
    expect(dropped).toBeGreaterThan(0);
    expect(drill.made[g('steel')] + drill.made[g('wire')]).toBe(bill - dropped);
    expect(scene.refit(hull, (d) => d.filter((m) => m.id !== drill.id))).toMatchObject({ ok: true });
    expect(scene.stock(hull, 'steel') + scene.stock(hull, 'wire')).toBe(bill - dropped);
    expect(floating(scene, 'steel') + floating(scene, 'wire')).toBe(dropped);
    expect(inventory(scene.state)[g('steel')]).toBe(total);
  });

  it('puts a connecting module and its replacement in place in one go', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.strip(hull);
    scene.give(hull, { steel: 20 });
    expect(scene.add(hull, at('corridor', -5, 3), at('plating', -5, 4))).toMatchObject({ ok: true });
    const answer = scene.refit(hull, (d) =>
      d.map((m) => (m.x === -5 && m.y === 3 ? { ...at('plating', -5, 3), id: null } : m)),
    );
    expect(answer).toMatchObject({ ok: true, made: { ghosts: [] } });
    // Six for the first two, two back and four for the new one.
    expect(scene.stock(hull, 'steel')).toBe(20 - 6 + 2 - 4);
  });

  it('refuses designs that overlap, fall apart or have no command module', () => {
    const scene = new Scene();
    const hull = scene.hull();
    const code = (answer: unknown) => (answer as { layout?: string }).layout;
    expect(code(scene.add(hull, at('corridor', -4, -2)))).toBe('overlap');
    expect(code(scene.add(hull, at('plating', 8, 8)))).toBe('detached');
    expect(code(scene.refit(hull, (d) => d.filter((m) => m.type !== 'command')))).toBe('noCommand');
    const fake = scene.refit(hull, (d) => [...d, { ...at('plating', -5, 3), id: 9999 }]);
    expect(fake).toMatchObject({ ok: false, code: 'noModule' });
  });

  it('gives bots back their floor when rooms move under them', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.run(150);
    const quarters = scene.part(hull, 'quarters');
    const store = scene.part(hull, 'smallStorage');
    // Quarters and storage swap places while bots walk about.
    const answer = scene.refit(hull, (d) =>
      d.map((m) =>
        m.id === quarters.id ? { ...m, x: -5, y: 3 } : m.id === store.id ? { ...m, x: -4, y: -2 } : m,
      ),
    );
    expect(answer).toMatchObject({ ok: true });
    scene.run(600);
    expect(scene.state.corps[0].bots).toHaveLength(10);
    expect(scene.state.corps[0].bots.every((b) => b.at.on === 'hull')).toBe(true);
  });
});

describe('repairs', () => {
  it('happen by themselves with materials from storage', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.strip(hull);
    scene.ok({ type: 'setCollect', ship: hull.id, on: false });
    const drill = hit(scene, hull, 'drill', 160);
    expect(scene.module(hull, drill).status.blockers[0]).toMatchObject({ code: 'damaged' });
    const lack = 18 - drill.made[g('steel')] - drill.made[g('wire')];
    expect(lack).toBeGreaterThan(3);
    // Without materials nothing happens.
    const { hp } = drill;
    scene.run(200);
    expect(drill.hp).toBeLessThan(200);
    expect(drill.hp - hp).toBeLessThanOrEqual(20);
    scene.give(hull, { steel: 12, wire: 6 });
    scene.until(() => drill.hp === 200, 1200);
    expect(scene.stock(hull, 'steel') + scene.stock(hull, 'wire')).toBe(18 - lack);
  });

  it('bring back a module that was shot away, with its settings', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.strip(hull);
    scene.ok({ type: 'setCollect', ship: hull.id, on: false });
    const drill = scene.part(hull, 'drill');
    scene.ok({ type: 'setPriority', ship: hull.id, module: drill.id, priority: 'high' });
    hit(scene, hull, 'drill', 9999);
    expect(scene.part(hull, 'drill')).toBeUndefined();
    expect(hull.ghosts).toMatchObject([{ id: drill.id, lost: true, type: 'drill' }]);
    scene.give(hull, { steel: 12, wire: 6 });
    scene.until(() => scene.part(hull, 'drill'), 900);
    expect(scene.part(hull, 'drill')).toMatchObject({ id: drill.id, priority: 'high', hp: 50 });
    scene.until(() => scene.part(hull, 'drill').hp === 200, 600);
  });

  it('salvage from damage is enough to repair it again', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.strip(hull);
    hit(scene, hull, 'drill', 9999);
    scene.until(() => scene.part(hull, 'drill')?.hp === 200, 2400);
    expect(scene.state.piles).toEqual([]);
  });
});

describe('losing quarters', () => {
  it('costs the bots that live there, but nothing they carried', () => {
    const scene = new Scene();
    const hull = scene.hull();
    const row = Array.from({ length: 3 }, (_, i) => at('corridor', -5, 3 + i));
    scene.give(hull, { polymer: 20, wire: 20, motor: 4, control: 6 });
    expect(scene.add(hull, ...row, at('quarters', -4, 3))).toMatchObject({ ok: true, made: { ghosts: [] } });
    const [first, second] = hull.parts.filter((p) => p.type === 'quarters');
    expect(scene.state.corps[0].bots).toHaveLength(20);
    // Everybody has something in hand.
    const before = inventory(scene.state)[g('radar')];
    const goods = scene.state.corps[0].bots.filter((b) => b.bed === first.id).slice(0, 4);
    for (const bot of goods) {
      if (bot.packet) {
        scene.state.ledger.energyLost += bot.packet;
        bot.packet = 0;
      }
      bot.good = g('radar');
      bot.n = 3;
      scene.state.ledger.start[g('radar')] += 3;
    }
    hurt(scene.state, hull, first, 9999, partCentre(hull, first));
    scene.check();
    expect(scene.state.corps[0].bots).toHaveLength(10);
    expect(scene.state.corps[0].bots.every((b) => b.bed === second.id)).toBe(true);
    expect(inventory(scene.state)[g('radar')]).toBe(before + 12);
    expect(floating(scene, 'radar')).toBe(12);
    // Rebuilding it brings ten new ones.
    scene.give(hull, { steel: 16, polymer: 12, wire: 6 });
    scene.until(() => scene.state.corps[0].bots.length === 20, 1200);
  });
});

describe('another ship', () => {
  it('is laid out beside one that has bots, who carry over everything it needs', () => {
    const scene = new Scene();
    const hull = scene.hull();
    // A storage room big enough for a whole ship.
    scene.give(hull, { steel: 30 });
    scene.add(hull, ...[3, 4, 5].map((y) => at('corridor', -5, y)), at('largeStorage', -4, 3));
    scene.strip(hull);
    scene.give(hull, { steel: 190, wire: 60, polymer: 20, wafer: 8, coolant: 10, motor: 4, control: 6 });
    const made = scene.ok({
      type: 'buildShip',
      near: hull.id,
      x: hull.x,
      y: hull.y + 24 * CELL,
      heading: 0,
      blueprint: { name: 'Second', modules: renew(UNARMED.modules) },
    });
    const id = (made as { ship: number }).ship;
    const second = scene.state.hulls.find((h) => h.id === id)!;
    expect(scene.own(second)).toMatchObject({ name: 'Second' });
    expect(second.parts).toHaveLength(0);
    const ticks = scene.until(() => !second.ghosts.length, 6000);
    console.log('second ship took', ticks / 10, 's');
    expect(second.parts).toHaveLength(renew(UNARMED.modules).length);
    expect(scene.state.corps[0].bots).toHaveLength(20);
    // It starts on its own: the reactor charges from nothing and the ship flies.
    scene.ok({ type: 'move', ship: id, x: second.x + 60 * CELL, y: second.y, heading: null, queue: false });
    scene.until(() => !second.route.length, 1500);
  });
});
