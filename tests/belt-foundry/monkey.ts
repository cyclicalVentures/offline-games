import {
  CELL,
  GOODS,
  MADE,
  MODULE_TYPES,
  STARTER,
  STANCES,
  TASKS,
  PRESETS,
  TURN,
  type Command,
  type Good,
  type OwnShipView,
  type Rot,
  type Stock,
  type View,
} from '../../src/games/belt-foundry/shared';
import { below, roll, type Streams } from '../../src/games/belt-foundry/core/random';

/** Picks a random order from what one seat can see. Many are allowed, some are nonsense. */
export function anyCommand(view: View, streams: Streams): Command {
  const n = (max: number) => below(streams, 'monkey', max);
  const one = <T>(list: readonly T[]): T => list[n(list.length)];
  const maybe = (chance: number) => roll(streams, 'monkey') < chance;
  const ships = Object.keys(view.ships).map(Number);
  const own = ships.filter((id) => view.ships[id].own);
  const ship = maybe(0.97) ? (one(own) ?? 1) : n(1100);
  const mine = view.ships[ship]?.own ? (view.ships[ship] as OwnShipView) : null;
  const modules = Object.keys(mine?.modules ?? {}).map(Number);
  const module = modules.length && maybe(0.97) ? one(modules) : n(4096);
  const good = one(GOODS);
  const queue = maybe(0.4);
  const spot = () => (n(600) - 300) * CELL;
  const near = () => ({
    x: view.map.depot.x + (n(80) - 40) * CELL,
    y: view.map.depot.y + (n(80) - 40) * CELL,
  });
  const some = (from: Stock): Stock => {
    const list = Object.entries(from) as [Good, number][];
    if (!list.length) return { [good]: 1 + n(4) };
    const [g, most] = one(list);
    return { [g]: 1 + n(most) };
  };
  switch (n(34)) {
    case 0:
      return {
        type: 'move',
        moves: [{ ship, x: spot(), y: spot(), heading: maybe(0.5) ? n(TURN) : null }],
        queue,
      };
    case 1:
      return { type: 'move', moves: own.map((id) => ({ ship: id, ...near(), heading: null })), queue };
    case 2:
    case 3:
    case 4: {
      const ids = Object.keys(view.deposits).map(Number);
      return { type: 'mine', ship, deposit: maybe(0.95) ? (one(ids) ?? 1) : n(200), queue };
    }
    case 5:
    case 6:
    case 7:
      return { type: 'visitDepot', ship, queue };
    case 8:
      return { type: 'dock', ship, target: one(own) ?? 1, queue };
    case 9:
      return { type: 'undock', ship };
    case 10:
      return maybe(0.5) ? { type: 'follow', ship, target: one(own) ?? 1 } : { type: 'undoWaypoint', ship };
    case 11:
      return maybe(0.3) ? { type: 'stop', ship } : { type: 'rename', ship, name: 'Ship ' + n(100) };
    case 12:
      return { type: 'setPriority', ship, module, priority: maybe(0.2) ? null : 1 + n(9) };
    case 13:
      return maybe(0.5)
        ? { type: 'setPreset', ship, preset: one(PRESETS) }
        : { type: 'setTaskPriority', ship, task: one(TASKS), priority: maybe(0.3) ? null : 1 + n(9) };
    case 14:
      return { type: 'setActive', ship, module, on: maybe(0.8) };
    case 15:
    case 16: {
      const works = modules.filter((id) => mine!.modules[id].factory);
      return {
        type: 'setRecipe',
        ship,
        module: one(works) ?? module,
        good: maybe(0.1) ? null : one(MADE),
        limit: maybe(0.3) ? 1 + n(20) : null,
      };
    }
    case 17: {
      const min = maybe(0.5) ? n(12) : null;
      return { type: 'setStockRule', ship, good, min, max: maybe(0.6) ? (min ?? 0) + n(12) : null };
    }
    case 18:
    case 19: {
      const other = mine?.docked.length && maybe(0.5) ? one(mine.docked) : ('depot' as const);
      const load = maybe(0.6) ? some(view.me.depot.stock) : {};
      return {
        type: 'transfer',
        ship,
        with: other,
        load,
        unload: maybe(0.6) || !Object.keys(load).length ? some(mine?.cargo.stock ?? {}) : {},
      };
    }
    case 20:
      return {
        type: 'cancelTransfer',
        ship,
        transfer: one(Object.keys(mine?.transfers ?? {}).map(Number)) ?? n(20),
      };
    case 21:
      return maybe(0.3)
        ? { type: 'jettison', ship, stock: some(mine?.cargo.stock ?? {}) }
        : { type: 'cancelOrder', order: n(60) };
    case 22:
    case 23: {
      const anchor = mine?.modules[module];
      const type = one(MODULE_TYPES);
      const x = (anchor?.x ?? 0) + n(7) - 3,
        y = (anchor?.y ?? 0) + n(7) - 3;
      return {
        type: 'build',
        ship,
        modules: [
          { type: 'corridor', x, y, rot: 0 },
          ...(maybe(0.7) ? [{ type, x: x + 1, y, rot: n(4) as Rot }] : []),
        ],
      };
    }
    case 24:
      return { type: 'remove', ship, modules: [module] };
    case 25: {
      const planned = modules.filter((id) => !mine!.modules[id].built);
      return { type: 'cancelBuild', ship, modules: [one(planned) ?? module] };
    }
    case 26: {
      const locks = modules.filter((id) => mine!.modules[id].type === 'airlock');
      const rot = maybe(0.5) ? 1 : 3;
      const connect = STARTER.modules.findIndex((m) => m.type === 'airlock' && m.rot === rot);
      return { type: 'buildShip', parent: ship, airlock: one(locks) ?? 0, blueprint: STARTER, connect };
    }
    case 27: {
      if (maybe(0.2)) return { type: 'expandDepot' };
      const target = one(ships.filter((id) => !view.ships[id].own));
      if (target === undefined || maybe(0.4))
        return { type: 'setStance', ships: own.length ? own : [1], stance: one(STANCES) };
      const parts = Object.keys(view.ships[target].modules).map(Number);
      return { type: 'attack', ships: [ship], target, module: maybe(0.4) ? (one(parts) ?? 0) : null };
    }
    default: {
      const kind = one(['market', 'limit', 'limit', 'stop', 'stopLimit'] as const);
      const side = one(['buy', 'sell'] as const);
      const owned = Object.keys(view.me.depot.stock) as Good[];
      const what = side === 'sell' && owned.length ? one(owned) : good;
      const book = view.market[what];
      const price = (side === 'buy' ? book.asks : book.bids)[0]?.[0] ?? 1000;
      return {
        type: 'placeOrder',
        kind,
        side,
        good: what,
        qty: 1 + n(8),
        limit: Math.max(1, Math.round(price * (0.8 + roll(streams, 'monkey') * 0.5))),
        stop: kind.startsWith('stop')
          ? Math.max(1, Math.round(price * (0.9 + roll(streams, 'monkey') * 0.2)))
          : null,
        maxSpend: null,
      };
    }
  }
}
