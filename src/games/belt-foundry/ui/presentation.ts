/** Translate the permitted seat projection into drawing coordinates and display units.
 * The session owns all mutable game objects. No client deductions about rivals. */
import {
  CELL,
  CREDIT,
  TICK_RATE,
  GOODS,
  GOOD_INFO,
  MODULES,
  MODULE_TYPES,
  PROJECT,
  RECIPES,
  bomOf,
  boxOf,
  fromRadians,
  toRadians,
  quote,
  units,
  isModuleType,
  moduleId,
  type BookView,
  type View,
  type OwnShipView,
  type ModuleType,
  type Placed,
  type Rot,
  type Stock,
  type WorkerView,
  type Command,
  type Good,
  type ProjectSpec,
  type BeltSession,
  type Cell,
} from '../shared';
import { type Placement } from './draft';
import { clock, fmt } from './icons';
import type { Print } from './chart';
import type { Target } from './flight';
import { clamp } from './gestures';
// Display wording for shared catalog descriptions and refusal messages.
export const botText = (text: string) =>
  text.replace(/\bRobot(s?)\b/g, 'Bot$1').replace(/\brobot(s?)\b/g, 'bot$1');
export const words = (s: string) =>
  s === 'holdFull'
    ? 'Storage full'
    : s === 'robotStranded'
      ? 'Bot stranded'
      : s === 'noRobot'
        ? 'No bot'
        : s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (x) => x.toUpperCase());
const glyphs: Record<ModuleType, string> = {
  corridor: 'walkway',
  door: 'walkway',
  armor: 'armor',
  wedge: 'armor',
  airlock: 'lock',
  cabin: 'cabin',
  bridge: 'cabin',
  smallQuarters: 'bay',
  quarters: 'bay',
  largeQuarters: 'bay',
  reactor: 'reactor',
  advancedReactor: 'reactor',
  capacitor: 'capacitor',
  smallThruster: 'engine',
  thruster: 'engine',
  heavyThruster: 'engine',
  miner: 'drill',
  smallHold: 'hold',
  largeHold: 'hold',
  manipulator: 'gear',
  metalworks: 'factory',
  chemical: 'chemical',
  electronics: 'circuits',
  mechanical: 'gear',
  advancedElectronics: 'circuits',
  systems: 'factory',
  largeMetalworks: 'factory',
  largeChemical: 'chemical',
  largeElectronics: 'circuits',
  largeMechanical: 'gear',
  largeAdvancedElectronics: 'circuits',
  largeSystems: 'factory',
  smallRadar: 'radar',
  advancedRadar: 'radar',
  lightCannon: 'cannon',
  heavyCannon: 'cannon',
  lightBeam: 'beam',
  heavyBeam: 'beam',
  interceptor: 'cannon',
  lightShield: 'shield',
  heavyShield: 'shield',
  warpCore: 'core',
  manifold: 'manifold',
  warpGnc: 'gnc',
};
export function catalogue(project: ProjectSpec) {
  return MODULE_TYPES.map((id) => ({
    id,
    label: MODULES[id].name,
    group: words(MODULES[id].group),
    glyph: glyphs[id],
    w: MODULES[id].w,
    h: MODULES[id].h,
    bill: bomOf(id, project),
  }));
}
export type Palette = ReturnType<typeof catalogue>;
export const batches = Object.fromEntries(
  Object.entries(RECIPES).map(([k, r]) => [k, [r.sector, r.output, r.seconds, r.inputs]]),
) as Record<string, [string, number, number, Stock]>;
export function piece(p: Placed): Placement {
  return { ...boxOf(p), part: p.type, glyph: glyphs[p.type], turn: p.rot * 90 };
}
export const idOf = (p: Placement) => moduleId(p.x, p.y);
export function placement(m: Placement): Placed {
  if (!isModuleType(m.part)) throw Error('Unknown module');
  return { type: m.part, x: m.x, y: m.y, rot: (m.turn / 90) as Rot };
}
export const cents = (price: number) => Math.round(price * CREDIT);
export const displayTime = (tick: number) => clock(tick / TICK_RATE);
export const contents = (s?: Stock) =>
  GOODS.filter((k) => s?.[k])
    .map((k) => s![k] + ' ' + GOOD_INFO[k].ticker)
    .join(' · ') || 'None';
export function movement(destinations: { key: string; point: Target }[], queue: boolean): Command {
  return {
    type: 'move',
    moves: destinations.map(({ key, point: p }) => ({
      ship: Number(key),
      x: Math.round(p.x),
      y: Math.round(p.y),
      heading: p.angle === undefined ? null : fromRadians(p.angle),
    })),
    queue,
  };
}
export function preview(book: BookView, buy: boolean, n: number, price?: number) {
  const q = quote(book, buy ? 'buy' : 'sell', n, price === undefined ? undefined : cents(price));
  const cost = q.cash / CREDIT;
  return {
    cost,
    size: q.filled,
    worst: (q.worst ?? 0) / CREDIT,
    avg: q.filled ? cost / q.filled : undefined,
  };
}
export function position(w: Exclude<WorkerView['at'], { depot: true }>, tick: number): Cell {
  const k = clamp((tick - w.start) / Math.max(1, w.end - w.start), 0, 1);
  return { x: w.from.x + k * (w.to.x - w.from.x), y: w.from.y + k * (w.to.y - w.from.y) };
}
export function board(ship: OwnShipView, tick: number) {
  const crew = Object.entries(ship.workers).flatMap(([id, w]) => {
    if (!('ship' in w.at)) return [];
    const p = position(w.at, tick);
    return [
      {
        id: Number(id),
        x: p.x / CELL,
        y: p.y / CELL,
        target: { x: w.at.to.x / CELL, y: w.at.to.y / CELL },
        charge: w.carrying && 'energy' in w.carrying,
        carrying: !!w.carrying,
        task:
          (w.task ? words(w.task) : 'Idle') +
          ' · ' +
          (w.carrying
            ? 'energy' in w.carrying
              ? w.carrying.energy + ' charge'
              : w.carrying.n + ' ' + w.carrying.good
            : w.step
              ? words(w.step)
              : 'Empty'),
      },
    ];
  });
  return {
    generated: ship.energy.output,
    delivered: ship.energy.delivered,
    demand: ship.energy.used,
    crew,
    buffers: new Map(
      Object.values(ship.modules)
        .filter((m) => m.energy)
        .map((m) => [
          moduleId(m.x, m.y),
          [m.energy!.stored, m.energy!.capacity, m.energy!.incoming, MODULES[m.type].energy?.use ?? 0],
        ]),
    ),
  };
}
function instrument(id: Good, view: View, icon: number) {
  const book = view.market[id],
    depot = view.me.depot;
  const levels = (rows: BookView['asks']) => rows.map(([p, n]): [number, number] => [p / CREDIT, n]);
  return {
    id,
    label: GOOD_INFO[id].name,
    icon,
    book,
    stock: depot.stock[id] ?? 0,
    locked: depot.held[id] ?? 0,
    bids: levels(book.bids),
    asks: levels(book.asks),
    history: book.candles.map(([time, open, high, low, close, volume]) => ({
      index: (time - book.candles[0][0]) / (60 * TICK_RATE),
      open: open / CREDIT,
      high: high / CREDIT,
      low: low / CREDIT,
      close: close / CREDIT,
      volume,
    })),
    tape: book.trades.map(([t, p, n]): Print => [t / TICK_RATE, p / CREDIT, n]),
  };
}
export function present(view: View) {
  const me = view.me,
    depot = me.depot;
  const companies = [
    view.seat,
    ...Object.keys(view.corps)
      .map(Number)
      .filter((s) => s !== view.seat),
  ].map((s) => view.corps[s]);
  const ships = Object.entries(view.ships).flatMap(([key, s]) =>
    s.own
      ? [
          {
            key,
            name: s.name,
            x: s.x,
            y: s.y,
            angle: toRadians(s.heading),
            own: s,
            blocks: Object.values(s.modules).map(piece),
            hold: s.cargo.stock as Record<string, number>,
            cap: s.cargo.capacity,
          },
        ]
      : [],
  );
  const sites = Object.entries(view.deposits).map(([id, a]) => {
    const good = GOODS.find((k) => a.stock[k]) ?? 'iron';
    return {
      x: a.x,
      y: a.y,
      index: Math.min(GOODS.indexOf(good), 5),
      key: 'a' + id,
      label: a.kind !== 'asteroid' ? words(a.kind) : GOOD_INFO[good].name.replace(' ore', ''),
      qty: units(a.stock),
      deposit: a,
    };
  });
  return {
    ships,
    sites,
    station: view.map.depot,
    parts: catalogue(view.project),
    instruments: GOODS.map((id, i) => instrument(id, view, i)),
    cash: (me.cash - me.cashHeld) / CREDIT,
    escrow: me.cashHeld / CREDIT,
    cap: depot.capacity,
    incoming: depot.incoming,
    companies: companies.map((c) => c.name),
    stages: companies.map((c) => PROJECT.filter((k) => c.project[k].online).length),
    orders: Object.entries(me.orders)
      .reverse()
      .map(([id, o]) => ({
        id,
        state: o.state,
        description: `${words(o.side)} · ${o.filled}/${o.qty} ${GOOD_INFO[o.good].name} · ${words(o.kind)} at ${fmt(o.limit / CREDIT)}${o.stop ? ' · Trigger ' + fmt(o.stop / CREDIT) : ''} · ${words(o.state)}${o.filled ? ' · ' + fmt(o.cash / CREDIT) + ' cr · Avg ' + fmt(o.cash / o.filled / CREDIT) : ''}`,
      })),
    news: Object.values(view.news).map(
      (c) =>
        `${words(c.state)} · ${c.qty - c.filled} ${GOOD_INFO[c.good].name} at ${fmt(c.price / CREDIT)} cr · closes ${displayTime(c.closes)}`,
    ),
  };
}
export type Display = ReturnType<typeof present>;
export type Fleet = Display['ships'];
export type Instrument = Display['instruments'][number];
export function poses(data: Display, session: BeltSession, now: number) {
  const tick = session.pause ? session.view!.tick : session.poses.time(now);
  for (const site of data.sites) {
    const a = site.deposit;
    if (!a.live) continue;
    const dt = Math.max(0, tick - a.at) / TICK_RATE;
    site.x = a.x + a.vx * dt;
    site.y = a.y + a.vy * dt;
  }
  for (const s of data.ships) {
    const p = session.poses.at(Number(s.key), now);
    if (p) {
      s.x = p.x;
      s.y = p.y;
      s.angle = toRadians(p.heading);
    }
  }
}
export const cellCount = (n: number) => fmt(n / CELL);
