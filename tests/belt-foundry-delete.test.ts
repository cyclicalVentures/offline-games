import { beforeEach, expect, it, vi } from 'vitest';
import { Editor, initial } from '../src/games/belt-foundry/ui/editor';
import { Plan, validate, type Piece } from '../src/games/belt-foundry/ui/plan';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return () => vi.unstubAllGlobals();
});
/** The builder without a screen: the buttons do what they do, and nothing is drawn. */
function open() {
  const ship: Piece[] = initial('ship').map((p, i) => ({ ...p, id: i + 1 }));
  const plan = new Plan({ match: 'x', seat: 0 }, 1, 'refit', ship);
  const editor: Editor = Object.assign(Object.create(Editor.prototype), {
    plan,
    kind: 'refit',
    select: false,
    group: new Set<Piece>(),
    show() {},
    refresh() {},
  });
  return { editor, plan, ship };
}
const problem = (plan: Plan) => validate(plan.pieces, 'refit', plan.original).problem;

it('deletes a group in one step of Undo, with corridors that other rooms need', () => {
  const { editor, plan, ship } = open();
  expect(problem(plan)).toBe('');
  editor.act('select', '');
  const gone = ship.filter((p) => ['corridor', 'reactor'].includes(p.type));
  gone.forEach((p) => editor.toggle(p));
  editor.act('erase', '');
  const rest = ship.filter((p) => !gone.includes(p));
  expect(plan.pieces).toEqual(rest);
  expect(plan.change).toMatchObject({ add: [], move: [], remove: gone.map((p) => p.id) });
  expect(plan.undo).toHaveLength(1);
  // What is left cannot be built, and still nothing is lost.
  expect(problem(plan)).not.toBe('');
  expect([editor.select, editor.group.size]).toEqual([true, 0]);
  editor.act('erase', '');
  expect(plan.pieces).toEqual(rest);
  expect(plan.undo).toHaveLength(1);

  editor.act('undo', '');
  expect(plan.pieces).toEqual(ship);
  expect(problem(plan)).toBe('');
  expect([plan.undo.length, plan.redo.length]).toEqual([0, 1]);
  editor.act('redo', '');
  expect(plan.pieces).toEqual(rest);
  // The numbers of the rooms came back with them, so that nothing is built anew.
  editor.act('undo', '');
  expect(plan.change).toEqual({ add: [], move: [], remove: [] });
});

it('deletes the one room that was tapped, and nothing when none is chosen', () => {
  const { editor, plan, ship } = open();
  editor.act('erase', '');
  expect(plan.pieces).toBe(ship);
  editor.choose(ship[4]);
  editor.act('erase', '');
  expect(plan.pieces).toEqual(ship.filter((p) => p !== ship[4]));
  editor.act('erase', '');
  expect(plan.undo).toHaveLength(1);
  editor.act('undo', '');
  expect(plan.pieces).toEqual(ship);
});

it('keeps a room that was tapped as the first of the group', () => {
  const { editor, plan, ship } = open();
  editor.choose(ship[3]);
  editor.act('select', '');
  editor.toggle(ship[4]);
  editor.act('erase', '');
  expect(plan.pieces).toEqual(ship.filter((p) => p !== ship[3] && p !== ship[4]));
  expect(plan.undo).toHaveLength(1);
});
