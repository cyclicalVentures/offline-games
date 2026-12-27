import { describe, expect, it } from 'vitest';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { viewFor } from '../src/games/belt-foundry/core/seat';
import { MODULES, TICK_RATE, bomOf, goodsIn, isBuildableIn, type GameMode, type OwnModuleView } from '../src/games/belt-foundry/shared';
import { facts, initial } from '../src/games/belt-foundry/ui/editor';
import { roomInfo } from '../src/games/belt-foundry/ui/inspection';
import { Lesson } from '../src/games/belt-foundry/ui/lesson';
import { changes, layOver, recoverable, type Piece } from '../src/games/belt-foundry/ui/plan';
import { drawStacks } from '../src/games/belt-foundry/ui/stacks';
import { tree } from '../src/games/belt-foundry/ui/tree';

const sizes = ['smallStorage', 'largeStorage', 'denseStorage'] as const;
function start(mode: GameMode) {
  const v = viewFor(newMatch({ mode, minutes: 40, seed: 7, match: 'stores', players: [{ name: 'A', human: true }] }), 0);
  const id = Number(Object.keys(v.ships).find((k) => v.ships[+k].own));
  const s = v.ships[id];
  if (!s.own) throw Error('No ship');
  const mid = Number(Object.keys(s.modules).find((k) => s.modules[+k].storage));
  return { v, s, id, mid, m: s.modules[mid] };
}

describe('storage in the builder and on board', () => {
  it('keeps the ordinary cost and capacity per cell, and uses industrial goods for the Warp lift', () => {
    const { v } = start('warp');
    for (const t of ['storage', 'smallStorage', 'largeStorage'] as const) {
      const { w, h, storage } = MODULES[t];
      expect(storage).toEqual({ slots: w * h * 2, size: 20 });
      expect(bomOf(t, v.project)).toEqual({ steel: storage!.slots });
    }
    const { w, h, storage } = MODULES.denseStorage;
    expect([w, h, storage!.slots, storage!.lift!.levels]).toEqual([4, 2, 40, 5]);
    const bill = bomOf('denseStorage', v.project);
    expect(bill.motor).toBeGreaterThan(0);
    expect(bill.control).toBeGreaterThan(0);
    expect(goodsIn('warp')).toEqual(expect.arrayContaining(Object.keys(bill)));
  });

  it.each(['warp', 'colony'] as const)('uses the %s construction catalogue and stack sizes', (mode) => {
    const { v } = start(mode);
    const list = tree(v, new Set(['category:Storage']));
    const parts = [...list.matchAll(/data-part="(\w+)"/g)].map((m) => m[1]);
    expect(parts).toEqual(isBuildableIn(mode, 'smallStorage') ? sizes : ['storage']);
    for (const t of sizes) {
      const card = facts(t, true, mode);
      expect(card).toContain(MODULES[t].storage!.slots + ' stacks');
      if (mode === 'warp') expect(card).not.toMatch(/food|water|passenger|berth/i);
      else expect(card).toContain('5 food or 5 water');
    }
  });

  it.each(['warp', 'colony'] as const)('has one Fill first control and one live lift line in %s', (mode) => {
    const { v, id, mid, m } = start(mode);
    const storage: NonNullable<OwnModuleView['storage']> = {
      ...m.storage!, stacks: Array(40).fill(null), lift: { until: v.tick + TICK_RATE + 1, waiting: 3 },
    };
    storage.stacks[1] = ['steel', 12];
    const show = () => roomInfo(v, id, mid, { ...m, type: 'denseStorage', storage });
    const active = show();
    expect(active.match(/data-do="first"/g)).toHaveLength(1);
    expect(active).toContain('data-do="first" aria-pressed="false"');
    expect(active).toContain('1/40 stacks');
    expect(active.match(/Lift · 2s left/g)).toHaveLength(1);
    expect(active).toContain('3 waiting');
    storage.first = true;
    delete storage.lift;
    expect(show()).toContain('Lift · Idle');
    expect(show()).toContain('0 waiting');
    expect(show()).toContain('data-do="first" aria-pressed="true"');
  });

  it('keeps forty distinct shelf positions when the host omits an idle lift', () => {
    const { m } = start('colony');
    const shelves = new Set<string>();
    const pen = {
      save() {}, restore() {}, rotate() {}, translate() {},
      strokeRect(x: number, y: number) { shelves.add(x + ',' + y); },
    } as unknown as CanvasRenderingContext2D;
    const storage = { ...m.storage!, stacks: Array(40).fill(null) };
    delete storage.lift;
    drawStacks(pen, { ...m, type: 'denseStorage', storage }, 12, 0, () => ({ color: '#fff', alpha: 1 }));
    expect(shelves.size).toBe(40);
  });

  it('keeps installed 3×2 storage by ID, and charges for a replacement of another size', () => {
    const { s, m, mid, v } = start('warp');
    m.type = 'storage';
    m.storage!.stacks = Array(12).fill(null);
    m.storage!.stacks[11] = ['steel', 19];
    const before = structuredClone(m);
    const base = initial('refit', s, 'warp');
    const original = base.find((p) => p.id === mid)!;
    expect(original.type).toBe('storage');
    expect(changes(base, layOver(base, base))).toEqual({ remove: [], move: [], add: [] });
    for (const type of sizes) {
      const design: Piece[] = base.map((p) => p === original ? { ...p, type } : p);
      const change = changes(base, layOver(base, design));
      expect(change.remove).toEqual([mid]);
      expect(change.add.map((p) => p.type)).toEqual([type]);
      expect(recoverable(s, v.project, change.remove)).toEqual({ steel: 12 });
    }
    expect(m).toEqual(before);
  });

  it.each(['storage', 'smallStorage', 'largeStorage'] as const)('points practice at the installed %s', (type) => {
    const { s, m, v } = start('warp');
    m.type = type;
    const lesson = new Lesson(v, s);
    lesson.phase = 'tour';
    lesson.index = 6;
    expect(lesson.focus).toBe(type);
    expect(lesson.html(v, s, false)).toContain(MODULES[type].name);
  });
});
