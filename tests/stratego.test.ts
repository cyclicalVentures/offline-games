import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  BOMB, FLAG, HIDDEN, MARSHAL, MINER, SCOUT, SPY, counts, fight, fourth, lakes,
  moves, play, project, shuffled, start, type Match, type Order, type Side,
} from '../src/games/stratego/rules';
import {
  accept, key, newHost, persist, receiveView, request, saves, seatFor, snapshot, type Guest,
} from '../src/games/stratego/table';

function seeded(seed: number) {
  return () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32);
}
const initial = () => start(shuffled(seeded(11)), shuffled(seeded(23)));
const ready = { kind: 'ready' } as const;
const move = (from: number, to: number) => ({ kind: 'move', from, to } as const);
function act(game: Match, order: Order, side: Side = game.turn) {
  const next = play(game, side, order);
  expect(next, JSON.stringify(order)).toBeDefined();
  return next!;
}
function scene(pieces: Record<number, number>) {
  const game = initial();
  game.board.fill(0);
  for (const [square, rank] of Object.entries(pieces)) game.board[Number(square)] = rank;
  game.origins = game.board.map((p, i) => p ? i + 1 : 0);
  game.positions = [String.fromCharCode(...game.origins)];
  game.ready = [true, true];
  return game;
}

it('retains the pinned upstream MIT notice byte for byte', () => {
  const notice = readFileSync('src/games/stratego/Ben-Letchford-MIT.txt');
  expect(createHash('sha256').update(notice).digest('hex'))
    .toBe('85724e7eed3bbe6df52459ff5562c1706a62ceac7afed79dd0c12a2ba52c376f');
});

it('deploys 40 pieces each on the four home rows, rotates blue, and locks each army independently', () => {
  let g = initial();
  expect(g.board).toHaveLength(100);
  expect(g.board.slice(40, 60)).toEqual(Array(20).fill(0));
  expect([...lakes]).toEqual([42, 43, 46, 47, 52, 53, 56, 57]);
  expect(counts).toEqual([0, 1, 8, 5, 4, 4, 4, 3, 2, 1, 1, 1, 6]);
  const army = shuffled(seeded(44));
  expect(army).toHaveLength(40);
  expect(() => start(army.slice(1), army)).toThrow();
  for (const ranks of [null, army.slice(1), [...army, 1], army.map(() => 2), [0, ...army.slice(1)],
    ['2', ...army.slice(1)], [1.5, ...army.slice(1)], [13, ...army.slice(1)]])
    expect(play(g, 1, { kind: 'arrange', ranks })).toBeUndefined();
  expect(play(g, 0, move(60, 50))).toBeUndefined();
  const red = project(g, 0);
  g = act(g, { kind: 'arrange', ranks: army }, 1);
  expect(g.board.slice(0, 40)).toEqual(army.map((r) => -r).reverse());
  expect(project(g, 0)).toEqual(red);
  g = act(g, ready, 1);
  expect(play(g, 1, { kind: 'arrange', ranks: army })).toBeUndefined();
  expect(play(g, 1, ready)).toBeUndefined();
  expect(play(g, 1, move(30, 40))).toBeUndefined();
  g = act(g, ready);
  expect(g.turn).toBe(0);
  expect(project(g, 0).legal.length).toBeGreaterThan(0);
  expect(project(g, 1).legal).toEqual([]);
});

it('rejects illegal origins, wrong seat, wrap, water, blockers, immovable pieces and diagonals', () => {
  const g = scene({ 0: -5, 11: -3, 30: 2, 32: 2, 39: 4, 61: 5, 71: 6, 88: FLAG, 89: BOMB });
  for (const [from, to] of [[80, 70], [0, 1], [30, 30], [11, 12], [32, 42], [32, 62], [30, 33],
    [39, 40], [61, 71], [61, 41], [61, 50], [88, 78], [89, 79], [30, -10], [30, 100], [30, 30.5]])
    expect(play(g, 0, move(from, to))).toBeUndefined();
  expect(play(g, 1, move(11, 12))).toBeUndefined();
  expect(play(scene({ 0: 2, 2: -5, 9: -3 }), 0, move(0, 9))).toBeUndefined();
  expect(act(g, move(30, 90)).board[90]).toBe(2);
  expect(act(g, move(61, 51)).board[51]).toBe(5);
});

it('resolves every attacker against every defender and handles direction-sensitive exceptions', () => {
  for (let a = 1; a <= 10; a++) for (let d = 1; d <= 12; d++) {
    const winner = d === FLAG || (d === BOMB ? a === MINER : a > d || a === SPY && d === MARSHAL);
    const outcome = a === d ? 'equal' : d === FLAG ? 'flag' : winner ? 'won' : 'lost';
    expect(fight(a, d)).toBe(outcome);
    const g = act(scene({ 60: a, 50: -d, 89: 4, 9: -7 }), move(60, 50));
    expect(g.board[60]).toBe(0);
    expect(g.board[50]).toBe(a === d ? 0 : winner ? a : -d);
    expect(g.lost).toEqual([winner ? [] : [a], winner || a === d ? [d] : []]);
    expect(g.last?.battle).toEqual({ attack: a, defence: d, outcome });
    expect(g.result?.winner).toBe(d === FLAG ? 0 : undefined);
  }
  const end = act(scene({ 90: SCOUT, 0: -FLAG, 9: -7 }), move(90, 0));
  expect(end.result).toEqual({ winner: 0, reason: 'flag' });
  expect(play(end, 1, move(9, 8))).toBeUndefined();
  expect(project(end, 0).board[9]).toBe(-HIDDEN);
});

it('checks legal mobility on ready and after battle, including a self-loss and mutual elimination', () => {
  const g = scene({ 90: 8, 91: BOMB, 80: FLAG, 9: -3 });
  g.ready[1] = false;
  expect(act(g, ready, 1).result).toEqual({ winner: 1, reason: 'blocked' });
  expect(act(scene({ 90: 3, 80: -5 }), move(90, 80)).result?.winner).toBe(1);
  expect(act(scene({ 90: 5, 80: -3 }), move(90, 80)).result?.winner).toBe(0);
  expect(act(scene({ 90: 5, 80: -5 }), move(90, 80)).result?.winner).toBe(null);
  const blocked = scene({ 10: -4, 99: 4, 89: BOMB });
  blocked.recent[0] = [move(98, 99), move(99, 98), move(98, 99)];
  blocked.turn = 1;
  expect(act(blocked, move(10, 11)).result?.winner).toBe(1);
});

it('counts own crossings, overlapping scout paths and attacks, and resets after changing piece', () => {
  let g = scene({ 90: 5, 65: 4, 9: -3, 70: -2 });
  for (const [a, b] of [[90, 80], [9, 8], [80, 90], [8, 7], [90, 80], [7, 6]])
    g = act(g, move(a, b));
  expect(play(g, 0, move(80, 90))).toBeUndefined();
  g.board[90] = -3;
  expect(play(g, 0, move(80, 90))).toBeUndefined();
  g = act(act(g, move(65, 66)), move(6, 5));
  expect(act(g, move(80, 90)).board[90]).toBe(5);
  const chain = [move(9, 1), move(1, 6), move(6, 3)];
  expect(fourth(chain, move(3, 7))).toBe(true);
  expect(fourth(chain, move(3, 0))).toBe(false);
  expect(fourth(chain, move(3, 13))).toBe(false);
});

it('breaks a continuous pursuit around a circuit but permits a reversal and a fresh chase', () => {
  let g = scene({ 0: 6, 2: -3, 80: -2 });
  const path = [0, 1, 2, 12, 22, 21, 20, 10];
  for (let i = 0; i < 8; i++) {
    g = act(g, move(path[i], path[(i + 1) % 8]));
    g = act(g, move(path[(i + 2) % 8], path[(i + 3) % 8]));
  }
  expect(play(g, 0, move(0, 1))).toBeUndefined();
  expect(play(g, 0, move(0, 10))).toBeDefined();
  const reversed = structuredClone(g);
  reversed.recent[0] = [move(1, 0)];
  expect(play(reversed, 0, move(0, 1))).toBeDefined();
  g = act(act(g, move(0, 10)), move(80, 81));
  expect(g.fleeing[1]).toEqual([]);
});

it('replays a seeded deployment and legal orders identically through JSON save boundaries', () => {
  const run = (reload: boolean) => {
    const random = seeded(51);
    let g = act(act(initial(), ready, 1), ready);
    for (let i = 0; i < 180 && !g.result; i++) {
      const options = [...moves(g, g.turn)];
      const m = options[Math.floor(random() * options.length)];
      g = act(g, move(m.from, m.to));
      if (reload) g = JSON.parse(JSON.stringify(g));
    }
    return g;
  };
  const g = run(true);
  expect(g.ply).toBeGreaterThan(20);
  expect(g).toEqual(run(false));
});

const blue = { name: 'Lake', id: 'b'.repeat(64), client: '125' };
const red = { name: 'Ridge', id: 'a'.repeat(64), client: '520' };
it('binds orders to the verified phone, match and private revision with no seat or field spoofing', () => {
  const t = newHost(red.name, blue);
  const packet = request(t.id, project(t.state, 1), ready);
  for (const other of [{ ...blue, id: red.id }, { ...blue, client: red.client }]) {
    expect(seatFor(t, other)).toBe('watch');
    expect(accept(t, other, packet)).toBeUndefined();
  }
  for (const bad of [null, {}, { ...packet, match: 'other' }, { ...packet, seat: 0 },
    { ...packet, order: { ...ready, side: 0 } }, { ...packet, revision: '0' }, { ...packet, type: 'view' }])
    expect(accept(t, blue, bad)).toBeUndefined();
  t.state = accept(t, blue, packet)!;
  expect(t.state.ready).toEqual([false, true]);
  expect(accept(t, blue, packet)).toBeUndefined();
  t.state = scene({ 0: 3, 9: -4 });
  expect(accept(t, blue, request(t.id, project(t.state, 1), move(0, 1)))).toBeUndefined();
});

it('projects and saves only the appropriate private view, with quiet movement and public combat', () => {
  const host = newHost(red.name, blue);
  const guest: Guest = { id: host.id, role: 'guest', name: blue.name, peer: red };
  const spy = { ...blue, id: 'c'.repeat(64) };
  const setup = snapshot(host, blue);
  expect(setup.view.board.slice(60)).toEqual(Array(40).fill(HIDDEN));
  expect(snapshot(host, spy).view.board.filter(Boolean).every((r) => Math.abs(r) === HIDDEN)).toBe(true);
  host.state = act(host.state, { kind: 'arrange', ranks: shuffled(seeded(832)) });
  expect(snapshot(host, blue)).toEqual(setup);
  const store = { setItem(k: string, v: string) { this[k] = v; }, getItem(k: string) { return this[k]; } } as Storage;
  const joined = receiveView(guest, setup)!;
  joined.pending = request(host.id, joined.view!, ready);
  persist(host, store);
  persist(joined, store);
  expect(saves(store)).toContainEqual(host);
  expect(saves(store)).toContainEqual(joined);
  expect(store.getItem(key(joined))).not.toMatch(/origins|positions|edits|recent|fleeing|"state"|seed/);
  expect(receiveView(joined, setup)?.pending).toEqual(joined.pending);
  host.state = accept(host, blue, joined.pending)!;
  expect(receiveView(joined, snapshot(host, blue))!.pending).toBeUndefined();
  host.state = act(scene({ 90: 9, 70: -8, 0: -2 }), move(90, 80));
  expect(snapshot(host, blue).view.last).toEqual({ from: 90, to: 80, side: 0 });
  expect(snapshot(host, blue).view.board[80]).toBe(HIDDEN);
  host.state = act(host.state, move(70, 80));
  expect(snapshot(host, spy).view.last?.battle).toEqual({ attack: 8, defence: 9, outcome: 'lost' });
  expect(snapshot(host, blue).view.board[80]).toBe(HIDDEN);
});
