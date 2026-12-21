import type { Player, SessionGame } from '../contract';
import { NavalGame } from './game';
import { campaignCourse, openingChart } from './chart';
import {
  CAPTAINS,
  MIN_CAPTAINS,
  CHART_IDS,
  DEFAULT_CHART,
  HULLS,
  MODULE_IDS,
  ROOMS,
  SLOTS,
  type Build,
  type ChartId,
  type TenderOrder,
  type FireOrder,
  type MatchOptions,
  type Order,
} from './model';
import { MODULES } from './systems';

export const NAVAL_GAME_ID = 41;
export const NAVAL_RULES = 9;
// One byte per tender: three bits select an outgoing route (zero holds), one
// requests Lift and four describe a signed one- or two-bot cargo transfer.
export function packTender(action?: TenderOrder) {
  if (!action) return 0;
  const t = action.transfer;
  const cargo = t ? (t.with === 'flagship' ? 4 : 0) + (t.count < 0 ? 2 : 0) + Math.abs(t.count) : 0;
  return action.route | (Number(action.lift) << 3) | (cargo << 4);
}
export function unpackTender(byte: number): TenderOrder | null {
  const code = byte >>> 4;
  if (code > 8) return null;
  const part = (code - 1) % 4;
  return {
    route: byte & 7,
    lift: !!(byte & 8),
    transfer: code ? { with: code > 4 ? 'flagship' : 'berths', count: [1, 2, -1, -2][part] } : null,
  };
}
/** Turn plus 24 bits. Put the first leg and Lift together so unused rooms and berths are zero runs. */
export function encodeOrder(o: Order, chartId: ChartId = 'open'): Uint8Array {
  const fire =
    o.fire?.room === 'tender'
      ? 13 + o.fire.tender
      : o.fire
        ? 1 + 3 * o.fire.target + ROOMS.indexOf(o.fire.room)
        : 0;
  const build =
    o.build === 'none'
      ? 0
      : o.build === 'bot'
        ? 1
        : o.build === 'tender'
          ? 26
          : 2 + 8 * SLOTS.indexOf(o.build.slot) + MODULE_IDS.indexOf(o.build.module);
  const first = (o.path[0] ?? -1) + 1,
    second = (o.path[1] ?? -1) + 1,
    shore = o.shore === null ? 0 : o.shore + 1;
  const bits =
    (first & 31) |
    (Number(o.lift) << 5) |
    ((second & 31) << 6) |
    (fire << 11) |
    (shore << 16) |
    (build << 19);
  const compact = Uint8Array.of(o.turn, bits, bits >>> 8, bits >>> 16);
  return chartId === 'reaches'
    ? Uint8Array.of(
        ...compact,
        (first >>> 5) | ((second >>> 5) << 1),
        packTender(o.tenders?.[0]),
        packTender(o.tenders?.[1]),
      )
    : compact;
}
export function decodeOrder(bytes: Uint8Array): Order | null {
  if ((bytes.length !== 4 && bytes.length !== 7) || (bytes[4] ?? 0) > 3 || bytes[0] < 1 || bytes[0] > 26)
    return null;
  const x = bytes[1] | (bytes[2] << 8) | (bytes[3] << 16),
    a = (x & 31) | ((bytes[4] & 1) << 5),
    b = ((x >>> 6) & 31) | ((bytes[4] & 2) << 4),
    f = (x >>> 11) & 31,
    shore = (x >>> 16) & 7,
    code = x >>> 19;
  // Leg fields hold 1–31. The selected chart validates the decoded route.
  if ((!a && b) || f > (bytes.length === 7 ? 20 : 12) || shore > 4 || code > (bytes.length === 7 ? 26 : 25))
    return null;
  const build: Build =
    code === 0
      ? 'none'
      : code === 1
        ? 'bot'
        : code === 26
          ? 'tender'
          : { slot: SLOTS[Math.floor((code - 2) / 8)], module: MODULE_IDS[(code - 2) % 8] };
  if (typeof build === 'object' && !MODULES[build.module].fits.includes(build.slot)) return null;
  const tenders: TenderOrder[] = [];
  for (let i = 5; i < bytes.length; i++) {
    const action = unpackTender(bytes[i]);
    if (!action) return null;
    if (bytes[i] || (i === 5 && bytes[6])) tenders.push(action);
  }
  const fire: FireOrder | null =
    f > 12
      ? { target: Math.floor((f - 13) / 2), room: 'tender', tender: f - 13 }
      : f
        ? { target: Math.floor((f - 1) / 3), room: ROOMS[(f - 1) % 3] }
        : null;
  return {
    turn: bytes[0],
    path: [a, b].filter(Boolean).map((i) => i - 1),
    lift: !!(x & 32),
    fire,
    ...(tenders.length ? { tenders } : {}),
    shore: shore ? shore - 1 : null,
    build,
  };
}
export function encodeConfig(opts: MatchOptions, count = 4): Uint8Array {
  const seed = (opts.seed ?? Math.floor(Math.random() * 0x100000000)) >>> 0;
  const bonus = (opts.bonusSeats ?? []).reduce((m, s) => m | (1 << s), 0);
  const hulls = (opts.hulls ?? []).reduce((m, h, i) => m | (HULLS.indexOf(h) << (2 * i)), 0);
  const course = opts.campaign ? campaignCourse(seed, opts.course, count) : [];
  const charts = opts.campaign
    ? CHART_IDS.indexOf(course[0]) | (CHART_IDS.indexOf(course[1]) << 3)
    : CHART_IDS.indexOf(opts.chartId ?? openingChart(count));
  return Uint8Array.of(
    NAVAL_RULES,
    opts.campaign ? 3 : 1,
    bonus,
    seed,
    seed >>> 8,
    seed >>> 16,
    seed >>> 24,
    hulls,
    charts,
  );
}
export function decodeConfig(b: Uint8Array): MatchOptions {
  if (b.length !== 9 || b[0] !== NAVAL_RULES || ![1, 3].includes(b[1]) || b[2] > 15 || b[8] > 63)
    throw new Error('Unrecognized match configuration.');
  const seed = (b[3] | (b[4] << 8) | (b[5] << 16) | (b[6] << 24)) >>> 0,
    bits = b[7],
    campaign = b[1] === 3;
  const chartId = campaign ? DEFAULT_CHART : CHART_IDS[b[8]];
  const course = [CHART_IDS[b[8] & 7], CHART_IDS[b[8] >> 3]];
  if (!chartId || (campaign && (course.some((id) => !id || id === DEFAULT_CHART) || course[0] === course[1])))
    throw new Error('Invalid chart selection.');
  return {
    seed,
    campaign,
    chartId,
    ...(campaign ? { course } : {}),
    bonusSeats: [0, 1, 2, 3].filter((s) => b[2] & (1 << s)),
    hulls: Array.from({ length: 4 }, (_, i) => HULLS[(bits >> (2 * i)) & 3]),
  };
}
export class NavalAdapter implements SessionGame {
  readonly minPlayers = MIN_CAPTAINS;
  readonly maxPlayers = CAPTAINS.length;
  readonly simultaneous;
  constructor(readonly game: NavalGame) {
    this.simultaneous = {
      get turn() {
        return game.done ? 0 : game.turn;
      },
      get inputBytes() {
        return game.chartId === 'reaches' ? 7 : 4;
      },
      reveal(inputs: Uint8Array[]) {
        if (inputs.some((input) => input.length !== this.inputBytes))
          throw new Error('Incorrect order size.');
        const orders = inputs.map(decodeOrder);
        if (orders.some((o) => !o) || !game.reveal(orders as Order[]))
          throw new Error('Invalid orders in the reveal.');
      },
    };
  }
  start(players: Player[], config: Uint8Array) {
    this.game.start(players, decodeConfig(config));
  }
  renamePlayer(slot: number, name: string) {
    this.game.renamePlayer(slot, name);
  }
  reset() {
    this.game.reset();
  }
  checkpoint() {
    return this.game.checkpoint();
  }
  hash() {
    return this.game.hash();
  }
  validate(slot: number, data: Uint8Array) {
    if (data.length !== this.simultaneous.inputBytes) return 1;
    const o = decodeOrder(data);
    return o && this.game.preview(slot, o).legal ? 0 : 1;
  }
}
