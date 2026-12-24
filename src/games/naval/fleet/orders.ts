import type { Player, SessionGame } from '../../contract';
import { sameBytes, turnHeader } from '../../../play/turn-batch';
import { FleetGame } from './game';
import {
  CRANE,
  HULLS,
  FLEET_RULES,
  LENGTHS,
  ownVessels,
  PATHS,
  SYSTEMS,
  type Build,
  type Length,
  type Options,
  type Order,
  type Vessel,
  type VesselOrder,
} from './model';
import { samePath } from './planning';
export { FLEET_RULES };
// Advertise a new table ID so a capped phone cannot join an uncapped game.
export const FLEET_GAME_ID = 52;
// Only used to recognize a result already recorded in a rules-18 checkpoint.
export const formerLastRound: Record<Length, number> = { short: 16, standard: 20, long: 24 };
const builds: Build[] = ['bot', 'landing', 'patrol', 'sub'];
const SCRAP = 255;
const DEPLOY = 128;
const lengths = Object.keys(LENGTHS) as Length[];
export function encodeConfig(options: Options = {}, n = 4) {
  const seed = options.seed ?? Math.floor(Math.random() * 4294967296);
  const b = new Uint8Array(7);
  b[0] = FLEET_RULES;
  b[1] = lengths.indexOf(options.length ?? 'standard') | (Number(!!options.campaign) << 2);
  new DataView(b.buffer).setUint32(2, seed, true);
  for (let i = 0; i < n; i++) b[6] |= HULLS.indexOf(options.hulls?.[i] ?? 'gunboat') << (2 * i);
  return b;
}
export function decodeConfig(b: Uint8Array, n: number): Options {
  if (b.length !== 7 || b[0] !== FLEET_RULES || b[1] > 6 || (b[1] & 3) === 3 || b[6] >> (2 * n))
    throw new Error('This table uses different game rules.');
  return {
    length: lengths[b[1] & 3],
    campaign: !!(b[1] & 4),
    seed: new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(2, true),
    hulls: Array.from({ length: n }, (_, i) => HULLS[(b[6] >> (2 * i)) & 3]),
  };
}
const orderBytes = (g: FleetGame) =>
  7 + Math.max(0, ...g.ships.map((sh) => ownVessels(g.state, sh.slot).length));
export const inputBytes = (g: FleetGame) => orderBytes(g) + turnHeader(g.turn).length - 1;
function transferCode(t: VesselOrder['transfer']) {
  if (!t) return 0;
  return 1 + Number(t.with === 'flagship') * 4 + [1, 2, -1, -2].indexOf(t.count);
}
function moveCode(g: FleetGame, v: Vessel, o: VesselOrder) {
  if (o.scrap) return SCRAP;
  const route = g.routes(v.slot, v.id).findIndex((p) => samePath(p, o.path));
  if (route < 0) throw new Error('Unknown vessel course.');
  return v.kind === 'landing'
    ? (2 * route + Number(o.capture)) * 9 + transferCode(o.transfer) + (o.mine ? DEPLOY : 0)
    : 2 * route + Number(o.weapons);
}
export function encodeOrder(g: FleetGame, slot: number, o: Order) {
  if (!g.preview(slot, o).legal) throw new Error('Cannot send illegal fleet orders.');
  const bytes = new Uint8Array(inputBytes(g));
  const header = turnHeader(o.turn);
  bytes.set(header);
  const data = bytes.subarray(header.length - 1);
  data[1] = g.routes(slot).findIndex((p) => samePath(p, o.path));
  data[2] =
    o.fire === null
      ? 63
      : 'vessel' in o.fire
        ? 16 + o.fire.vessel
        : o.fire.slot * 4 + SYSTEMS.indexOf(o.fire.system);
  data[3] = o.crew + 128;
  data[4] =
    ((o.upgrade ? 1 + PATHS.indexOf(o.upgrade) : 0) << 4) |
    o.fixSystems.reduce((n, key) => n | (1 << SYSTEMS.indexOf(key)), 0);
  data[5] = (CRANE.indexOf(o.crane) << 6) | o.fixVessels.reduce((n, id) => n | (1 << (id % 6)), 0);
  data[6] = o.builds.reduce((n, b, i) => n | ((1 + builds.indexOf(b)) << (3 * i)), o.mine ? DEPLOY : 0);
  ownVessels(g.state, slot).forEach((v, i) => (data[7 + i] = moveCode(g, v, o.vessels[i])));
  return bytes;
}
export function decodeOrder(g: FleetGame, slot: number, b: Uint8Array): Order | null {
  const header = turnHeader(g.turn);
  if (!g.ships[slot] || b.length !== inputBytes(g) || !sameBytes(header, b.subarray(0, header.length)))
    return null;
  b = b.subarray(header.length - 1);
  if (b[4] > 127 || b[6] & 64) return null;
  const path = g.routes(slot)[b[1]],
    fleet = ownVessels(g.state, slot);
  const repairMask = fleet.reduce((mask, v) => mask | (1 << (v.id % 6)), 0);
  if (!path || b[5] & 63 & ~repairMask || b.slice(7 + fleet.length).some(Boolean)) return null;
  const o = g.idle(slot);
  o.path = path;
  o.crew = b[3] - 128;
  o.crane = CRANE[b[5] >> 6];
  const target = b[2];
  if (target < 16) o.fire = { slot: target >> 2, system: SYSTEMS[target & 3] };
  else if (target < 40) o.fire = { vessel: target - 16 };
  else if (target !== 63) return null;
  o.upgrade = PATHS[((b[4] >> 4) & 7) - 1] ?? null;
  o.fixSystems = SYSTEMS.filter((_, i) => b[4] & (1 << i));
  o.fixVessels = fleet.filter((v) => b[5] & (1 << (v.id % 6))).map((v) => v.id);
  const first = b[6] & 7,
    second = (b[6] >> 3) & 7;
  if (b[6] & DEPLOY) o.mine = true;
  if (first > builds.length || second > builds.length || (second && !first)) return null;
  o.builds = [first, second].filter(Boolean).map((id) => builds[id - 1]);
  for (const [i, v] of fleet.entries()) {
    const value = b[7 + i];
    if (value === SCRAP) {
      o.vessels[i].scrap = true;
      continue;
    }
    const byte = value & ~DEPLOY,
      landing = v.kind === 'landing',
      code = landing ? Math.floor(byte / 9) : byte,
      routes = g.routes(slot, v.id);
    const path = routes[code >> 1];
    if (!path || (!landing && value & DEPLOY)) return null;
    const t = landing ? byte % 9 : 0;
    o.vessels[i] = {
      path,
      ...(value & DEPLOY ? { mine: true } : {}),
      capture: landing && !!(code & 1),
      weapons: !landing && !!(code & 1),
      transfer: t ? { with: t <= 4 ? 'place' : 'flagship', count: [1, 2, -1, -2][(t - 1) % 4] } : null,
    };
  }
  return o;
}
export class FleetAdapter implements SessionGame {
  readonly minPlayers = 2;
  readonly maxPlayers = 4;
  readonly simultaneous;
  private legacy = false;
  constructor(readonly game: FleetGame) {
    const resolve = (data: Uint8Array[], archived = false) => {
      const orders = data.map((b, i) => decodeOrder(game, i, b));
      if (orders.some((o) => !o) || !game.reveal(orders as Order[], archived))
        throw new Error('Invalid fleet reveal.');
    };
    this.simultaneous = {
      get inputBytes() {
        return inputBytes(game);
      },
      get turn() {
        return game.done ? 0 : game.turn;
      },
      reveal: (data: Uint8Array[]) => resolve(data),
      restoreResult: (data: Uint8Array[]) => {
        if (!this.legacy || game.state.round !== formerLastRound[game.state.length])
          throw Error('Unexpected historic voyage.');
        resolve(data, true);
      },
    };
  }
  start(players: Player[], config: Uint8Array) {
    // Keep the original START and its fingerprint for a returning crew.
    this.legacy = config[0] === 18;
    if (this.legacy) config = Uint8Array.of(FLEET_RULES, ...config.subarray(1));
    this.game.start(players, decodeConfig(config, players.length));
  }
  reset() {
    this.game.reset();
  }
  renamePlayer(slot: number, name: string) {
    this.game.renamePlayer(slot, name);
  }
  validate(slot: number, data: Uint8Array) {
    const o = decodeOrder(this.game, slot, data);
    return o && this.game.preview(slot, o).legal ? 0 : 1;
  }
  hash() {
    return this.game.hash();
  }
  checkpoint() {
    return this.game.checkpoint();
  }
}
