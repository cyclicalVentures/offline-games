/**
 * Movement, battle, path overlap, formation and masking adapted from
 * benletchford/stratego.io c4de75b84f3361102e3154fe47d8b39521f1b8b3
 * Copyright (c) 2015 Ben Letchford, MIT. See Ben-Letchford-MIT.txt and docs/stratego.md.
 */
export type Side = 0 | 1;
export type Seat = Side | 'watch';
export const SPY = 1, SCOUT = 2, MINER = 3, MARSHAL = 10, FLAG = 11, BOMB = 12, HIDDEN = 13;
export const counts = [0, 1, 8, 5, 4, 4, 4, 3, 2, 1, 1, 1, 6];
export const lakes = new Set([42, 43, 46, 47, 52, 53, 56, 57]);
export const other = (side: Side): Side => side === 0 ? 1 : 0;
export const owner = (piece: number): Side => piece < 0 ? 1 : 0; // occupied squares only
export const orient = (seat: Seat, cell: number) => seat === 1 ? 99 - cell : cell;
const inside = (cell: number) => Number.isInteger(cell) && cell >= 0 && cell < 100;
const distance = (a: number, b: number) =>
  Math.abs(a % 10 - b % 10) + Math.abs(Math.floor(a / 10) - Math.floor(b / 10));

export type Move = { from: number; to: number };
export type Outcome = 'equal' | 'flag' | 'won' | 'lost';
export type Battle = { attack: number; defence: number; outcome: Outcome };
export type LastMove = Move & { side: Side; battle?: Battle };
export type Order = { kind: 'arrange'; ranks: number[] } | { kind: 'ready' } | ({ kind: 'move' } & Move);
interface PublicState {
  ready: [boolean, boolean];
  ply: number;
  turn: Side;
  last?: LastMove;
  lost: [number[], number[]];
  result?: { winner: Side | null; reason: 'flag' | 'blocked' };
}

export interface Match extends PublicState {
  // Red positive, blue negative, zero empty. No hidden markers in the authority.
  board: number[];
  edits: [number, number];
  recent: [Move[], Move[]];
  // Identity is a square at deployment, never an index into a sorted army.
  origins: number[];
  positions: string[];
  fleeing: [number[], number[]];
}

export interface View extends PublicState {
  seat: Seat;
  board: number[];
  revision: number;
  legal: Move[];
}

export function shuffled(random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) {
  const ranks = counts.flatMap((count, rank) => Array<number>(count).fill(rank));
  for (let i = ranks.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ranks[i], ranks[j]] = [ranks[j], ranks[i]];
  }
  return ranks;
}

function validArmy(ranks: number[]) {
  if (!Array.isArray(ranks) || ranks.length !== 40) return false;
  const stock = counts.slice();
  for (const rank of ranks)
    if (!Number.isInteger(rank) || rank < 1 || rank > BOMB || --stock[rank] < 0) return false;
  return true;
}

function arrange(board: number[], side: Side, ranks: number[]) {
  ranks.forEach((rank, i) => { board[orient(side, 60 + i)] = side === 0 ? rank : -rank; });
}

const position = (origins: number[]) => String.fromCharCode(...origins);
export function start(red = shuffled(), blue = shuffled()): Match {
  if (!validArmy(red) || !validArmy(blue)) throw Error('Each side needs one full army.');
  const board = Array<number>(100).fill(0);
  arrange(board, 0, red);
  arrange(board, 1, blue);
  const origins = board.map((piece, i) => piece ? i + 1 : 0);
  return {
    board, origins, positions: [position(origins)], fleeing: [[], []], recent: [[], []],
    edits: [0, 0], lost: [[], []], ready: [false, false], turn: 0, ply: 0,
  };
}

// check_attack, with 10 high and the spy below all numbered officers.
export function fight(attack: number, defence: number): Outcome {
  if (attack === defence) return 'equal';
  if (defence === FLAG) return 'flag';
  if (defence === BOMB) return attack === MINER ? 'won' : 'lost';
  if (attack === SPY && defence === MARSHAL) return 'won';
  return attack > defence ? 'won' : 'lost';
}

// Called only for straight paths. Endpoints count, including on an attack.
function path({ from, to }: Move) {
  const step = from % 10 === to % 10 ? 10 : 1;
  return Array.from({ length: Math.abs(to - from) / step + 1 }, (_, i) => Math.min(from, to) + i * step);
}

export function fourth(recent: Move[], move: Move) {
  if (recent.length < 3) return false;
  const moves = [...recent.slice(-3), move];
  if (moves.some((m, i) => i > 0 && m.from !== moves[i - 1].to)) return false;
  const [first, ...rest] = moves.map(path);
  return first.filter((square) => rest.every((line) => line.includes(square))).length >= 2;
}

function chase(game: Match, side: Side, { from, to }: Move) {
  // A battle necessarily changes the material. Immediate reversals are exempt.
  const prev = game.recent[side].at(-1);
  if (game.board[to] || (prev?.to === from && prev.from === to)) return false;
  const evaders = game.fleeing[other(side)];
  if (!evaders.some((id) => distance(game.origins.indexOf(id), to) === 1)) return false;
  const next = game.origins.slice();
  next[to] = next[from];
  next[from] = 0;
  return game.positions.includes(position(next));
}

// check_move and is_piece_between share one traversal for highlighting,
// incoming orders and the mobility test. Neither an enemy nor a lake is transparent.
export function* moves(game: Match, side: Side): Generator<Move> {
  if (game.result || !game.ready.every(Boolean)) return;
  for (const [from, piece] of game.board.entries()) {
    if (!piece || owner(piece) !== side || Math.abs(piece) >= FLAG) continue;
    for (const step of [-10, 10, -1, 1]) {
      for (let to = from + step; inside(to) && distance(to - step, to) === 1; to += step) {
        const target = game.board[to];
        if (lakes.has(to) || (target && owner(target) === side)) break;
        const move = { from, to };
        if (!fourth(game.recent[side], move) && !chase(game, side, move)) yield move;
        if (target || Math.abs(piece) !== SCOUT) break;
      }
    }
  }
}

function checkMobility(game: Match) {
  const red = !moves(game, 0).next().done, blue = !moves(game, 1).next().done;
  if (!red || !blue) game.result = { winner: red ? 0 : blue ? 1 : null, reason: 'blocked' };
}

function advance(game: Match, side: Side, from: number, to: number) {
  const enemy = other(side);
  const piece = game.board[from], target = game.board[to];
  const attack = Math.abs(piece), defence = Math.abs(target);
  const outcome = target ? fight(attack, defence) : undefined;
  const wins = outcome !== 'lost' && outcome !== 'equal';
  const id = game.origins[from];
  const previous = game.last;
  // Only an immediate flight from the last threat keeps the pursuit alive.
  const fled = previous && distance(previous.to, from) === 1 && game.board[previous.to] &&
    owner(game.board[previous.to]) === enemy;
  const fleeing = fled ? new Set(game.fleeing[side]).add(id) : new Set<number>();
  game.board[from] = game.origins[from] = 0;
  game.last = { side, from, to };
  if (outcome) {
    game.last.battle = { attack, defence, outcome };
    if (!wins) game.lost[side].push(attack);
    if (outcome !== 'lost') game.lost[enemy].push(defence);
    if (outcome === 'flag') game.result = { winner: side, reason: 'flag' };
  }
  if (outcome !== 'lost') {
    game.board[to] = wins ? piece : 0;
    game.origins[to] = wins ? id : 0;
  }
  game.fleeing[side] = [...fleeing].filter((i) => game.origins.includes(i));
  if (target) {
    game.fleeing[enemy] = game.fleeing[enemy].filter((i) => game.origins.includes(i));
    game.positions = [];
  }
  game.positions.push(position(game.origins));
  game.recent[side] = [...game.recent[side].slice(-2), { from, to }];
  game.turn = enemy;
  game.ply++;
  if (!game.result) checkMobility(game);
}

/** The caller supplies the seat from the authenticated route. Reject extra
 * fields, including claimed slots. Never partially apply an invalid order. */
export function play(game: Match, side: Side, input: unknown): Match | undefined {
  if ((side !== 0 && side !== 1) || game.result || !input || typeof input !== 'object') return;
  const order = input as Order;
  const keys = Object.keys(order).length;
  if (!game.ready[side]) {
    if (order.kind === 'arrange' && keys === 2 && validArmy(order.ranks)) {
      const next = structuredClone(game);
      arrange(next.board, side, order.ranks);
      next.edits[side]++;
      return next;
    }
    if (order.kind !== 'ready' || keys !== 1) return;
    const next = structuredClone(game);
    next.ready[side] = true;
    next.edits[side]++;
    if (next.ready.every(Boolean)) checkMobility(next);
    return next;
  }
  if (order.kind !== 'move' || keys !== 3 || game.turn !== side) return;
  for (const { from, to } of moves(game, side)) {
    if (order.from !== from || order.to !== to) continue;
    const next = structuredClone(game);
    advance(next, side, from, to);
    return next;
  }
}

// No setup, seed, authority, opponent orders, origins, history, or whole-state
// digest crosses this boundary. Even the last quiet move is rank-free.
export function project(game: Match, seat: Seat): View {
  const { ready, ply, turn, last, lost, result } = game;
  return structuredClone({
    ready, ply, turn, last, lost, result, seat,
    revision: ply + (seat === 'watch' ? 0 : game.edits[seat]),
    board: game.board.map((p) => !p || owner(p) === seat ? p : Math.sign(p) * HIDDEN),
    legal: seat === turn ? [...moves(game, seat)] : [],
  });
}
