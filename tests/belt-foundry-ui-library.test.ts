import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MODULES, parseCommand, type Placed } from '../src/games/belt-foundry/shared';
import { keepBlueprint } from '../src/games/belt-foundry/ui/attack';
import { cardAction } from '../src/games/belt-foundry/ui/shelf';
import { begun, cleanName, designs, DRAFT, dropDesign, freeName, readDesign, writeDesign } from '../src/games/belt-foundry/ui/designs';
import { Plan, changes, installed, layOver, placed, renew, suggested, validate, type Piece } from '../src/games/belt-foundry/ui/plan';
import { Scene, UNARMED } from './belt-foundry/scene';

let saved: Record<string, string>;
let full = false;
beforeEach(() => {
  saved = {};
  full = false;
  // As in a browser: the entries are the keys of the object.
  const store = Object.create(
    {
      getItem: (k: string) => saved[k] ?? null,
      setItem: (k: string, v: string) => {
        if (full) throw Error('QuotaExceededError');
        saved[k] = v;
      },
      removeItem: (k: string) => delete saved[k],
    },
    {},
  );
  vi.stubGlobal(
    'localStorage',
    new Proxy(store, { ownKeys: () => Object.keys(saved), getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const rooms = renew(UNARMED.modules);
const shifted = (list: Placed[], x: number, y: number) => list.map((m) => ({ ...placed(m), x: m.x + x, y: m.y + y }));

describe('designs kept on this phone', () => {
  it('come back exactly as they were, finished or not, the last saved first', () => {
    writeDesign({ id: 'a', name: 'Courier', pieces: rooms }, 1);
    const half = rooms.filter((m) => m.type !== 'reactor');
    expect(validate(half, 'design').problem).toMatch(/reactor/);
    writeDesign({ id: 'b', name: 'Half a ship', pieces: half }, 2);
    expect(designs()).toEqual([
      { id: 'b', name: 'Half a ship', pieces: half, updated: 2 },
      { id: 'a', name: 'Courier', pieces: rooms, updated: 1 },
    ]);
  });
  it('requires a bot bay on new saves and replacements while retaining older blueprints and drafts', () => {
    const pieces = rooms.filter(m => m.type !== 'quarters');
    const legacy = { id: 'early', name: 'Early tug', pieces };
    const bytes = JSON.stringify({ name: legacy.name, pieces, updated: 1 });
    saved['belt-foundry.design.1.early'] = bytes;
    writeDesign({ id: 'valid', name: 'Courier', pieces: rooms });
    const before = { ...saved };
    expect(readDesign(legacy.id)?.pieces).toEqual(pieces);
    expect(() => cardAction('copyDesign', legacy.id, () => {})).toThrow(/bot bay.*Quarters/);
    for (const id of ['fresh', 'valid', legacy.id]) {
      expect(() => writeDesign({ ...legacy, id })).toThrow(/bot bay.*Quarters/);
    }
    expect(saved).toEqual(before);
    const plan = new Plan(DRAFT + legacy.id, -1, 'design', pieces);
    plan.edit([...pieces, { type: 'corridor', x: 10, y: 10, rot: 0 }]);
    const again = new Plan(plan.key, -1, 'design', pieces);
    expect(again.pieces.map(placed)).toEqual(plan.pieces.map(placed));
    expect(readDesign(legacy.id)?.pieces).toEqual(pieces);
    expect(writeDesign({ ...legacy, pieces: rooms }).pieces).toEqual(rooms);
  });

  it('recovers a lost ship without a bay as one editable workshop draft', () => {
    const plan = new Plan({ match: 'lost', seat: 1 }, 7, 'refit', rooms.map((p, id) => ({ ...p, id })));
    plan.name = 'Unfinished';
    plan.edit(plan.pieces.filter(p => p.type !== 'quarters'));
    const original = saved[plan.key];
    keepBlueprint(plan);
    keepBlueprint(plan);
    expect(saved[plan.key]).toBe(original);
    expect(designs()).toEqual([]);
    expect(begun()).toHaveLength(1);
    const [draft] = begun();
    const open = new Plan(DRAFT + draft.id, -1, 'design', []);
    expect(open.name).toBe(plan.name);
    expect(open.pieces.map(placed)).toEqual(plan.pieces.map(placed));
    expect(validate(open.pieces, 'design').problem).toMatch(/bot bay/);
  });

  it('do not depend on each other: a broken entry hides only itself and is not thrown away', () => {
    writeDesign({ id: 'a', name: 'Courier', pieces: rooms }, 1);
    saved['belt-foundry.design.1.b'] = '{"name":"Lost","pieces":[{"type":"castle"}]}';
    expect(designs().map((d) => d.id)).toEqual(['a']);
    expect(saved['belt-foundry.design.1.b']).toBeDefined();
  });
  it('say so when the phone is full, and leave the older version alone', () => {
    writeDesign({ id: 'a', name: 'Courier', pieces: rooms }, 1);
    full = true;
    expect(() => writeDesign({ id: 'a', name: 'Courier', pieces: rooms.slice(1) }, 2)).toThrow(/no room/);
    expect(readDesign('a')!.pieces).toEqual(rooms);
  });
  it('get names that the host takes, and no name twice', () => {
    expect(cleanName('  <b>Hauler\n of the very long name ')).toBe('bHauler of the very long'.slice(0, 24));
    expect(freeName('Courier', ['Courier', 'Courier 2'])).toBe('Courier 3');
    expect(freeName('Courier 2', ['Courier', 'Courier 2'])).toBe('Courier 3');
    expect(freeName('ABCDEFGHIJKLMNOPQRSTUVWX', ['ABCDEFGHIJKLMNOPQRSTUVWX'])).toBe('ABCDEFGHIJKLMNOPQRSTUV 2');
    for (const name of [cleanName(' <x> '), freeName('', []), freeName('Courier', ['Courier'])])
      expect(
        parseCommand({ type: 'buildShip', near: 1, x: 0, y: 0, heading: 0, blueprint: { name, modules: rooms } }),
      ).toBeTruthy();
  });
  it('are kept apart from unsaved work, and both go only when the player deletes them', () => {
    const work = () => new Plan(DRAFT + 'a', -1, 'design', rooms);
    const plan = work();
    plan.name = 'Hauler';
    plan.edit(rooms.slice(2));
    expect(begun()).toMatchObject([{ id: 'a', name: 'Hauler' }]);
    writeDesign({ id: 'a', name: 'Hauler', pieces: rooms }, 1);
    expect(begun()).toEqual([]);
    expect(work().pieces.map(placed)).toEqual(rooms.slice(2));
    expect(readDesign('a')!.pieces).toEqual(rooms);
    dropDesign('a');
    expect(Object.keys(saved)).toEqual([]);
  });
});

describe('a saved design on a ship that already stands', () => {
  const base: Piece[] = rooms.map((m, i) => ({ ...m, id: i + 10 }));
  it('changes nothing when it is the same ship, also when it was drawn elsewhere on the grid', () => {
    for (const design of [rooms, shifted(rooms, 5, -7), shifted(rooms, -4, 3).reverse()]) {
      const next = layOver(base, design);
      expect(changes(base, next)).toEqual({ move: [], remove: [], add: [] });
      expect(new Set(next.map((m) => m.id)).size).toBe(base.length);
    }
  });
  it('moves a room of the same kind instead of buying a new one', () => {
    const i = rooms.findIndex((m) => MODULES[m.type].storage);
    const next = layOver(base, rooms.map((m, n) => (n === i ? { ...m, x: m.x + 9 } : m)));
    const diff = changes(base, next);
    expect(diff.move.map((m) => m.id)).toEqual([base[i].id]);
    expect(diff.add).toEqual([]);
    expect(diff.remove).toEqual([]);
  });
  it('undoes the layout and saved design together without writing copies to the library', () => {
    const a = writeDesign({ id: 'a', name: 'Courser', pieces: rooms });
    const b = writeDesign({ id: 'b', name: 'Shipper', pieces: shifted(rooms, 3, 2) });
    const original = designs();
    const plan = new Plan({ match: 'two', seat: 1 }, 8, 'ship', rooms);
    plan.name = 'Courier';
    plan.edit(a.pieces, { name: a.name, design: a.id });
    const unfinished = a.pieces.filter(m => m.type !== 'quarters');
    plan.edit(unfinished);
    plan.edit(b.pieces, { name: b.name, design: b.id });
    plan.history(true);
    expect(plan).toMatchObject({ design: 'a', name: a.name, pieces: unfinished });
    const reopened = new Plan(plan.key, 8, 'ship', rooms);
    expect(reopened.design).toBe('a');
    expect(reopened.pieces.map(placed)).toEqual(unfinished);
    plan.history(false);
    expect(plan).toMatchObject({ design: 'b', name: b.name, pieces: b.pieces });
    for (let i = 0; i < 3; i++) plan.history(true);
    expect(plan.design).toBeUndefined();
    expect(plan.name).toBe('Courier');
    expect(designs()).toEqual(original);
  });

  it('only adds and removes what is really different', () => {
    const next = layOver(base, [...rooms.filter((m) => m.type !== 'thruster'), { type: 'beam', x: 20, y: 20, rot: 0 }]);
    const diff = changes(base, next);
    expect(diff.add.map((m) => m.type)).toEqual(['beam']);
    expect(diff.remove).toHaveLength(rooms.filter((m) => m.type === 'thruster').length);
  });
  it('stays on the grid even if the best fit would leave it', () => {
    const wide: Placed[] = [
      { type: 'corridor', x: -32, y: 0, rot: 0 },
      { type: 'plating', x: 31, y: 0, rot: 0 },
    ];
    expect(layOver([{ id: 1, type: 'corridor', x: 3, y: 0, rot: 0 }], wide).map(placed)).toEqual(wide);
  });
  it('is paid for and checked by the host like any other order', () => {
    const c = new Scene(),
      h = c.hull();
    const own = c.own(h);
    const refit = (pieces: Piece[]) =>
      c.do({ type: 'refit', ship: h.id, modules: pieces.map((m) => ({ ...placed(m), id: m.id ?? null })) });
    const parts = installed(own);
    // Not finished: refused.
    expect(refit(layOver(parts, parts.filter((m) => m.type !== 'command').map(placed))).ok).toBe(false);
    expect(h.parts).toHaveLength(parts.length);
    // One more gun: planned, and it waits for the bots to bring real parts.
    const spot = placed(suggested('beam', parts));
    expect(refit(layOver(parts, [...parts.map(placed), spot])).ok).toBe(true);
    const ghost = Object.values(c.own(h).ghosts)[0];
    expect(ghost).toMatchObject({ type: 'beam', delivered: {} });
    expect(Object.keys(ghost.wanting).length).toBeGreaterThan(0);
    c.check();
  });
});
