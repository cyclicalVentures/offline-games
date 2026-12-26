import {
  CELL,
  GOODS,
  MADE,
  MODULE_TYPES,
  PRIORITIES,
  STANCES,
  STARTER,
  TURN,
  type Command,
  type DesignPart,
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
  const spot = () => (n(1600) - 800) * CELL;
  const some = (from: Stock): Stock => {
    const list = Object.entries(from) as [Good, number][];
    if (!list.length) return { [good]: 1 + n(4) };
    const [g, most] = one(list);
    return { [g]: 1 + n(most) };
  };
  const parts = (what: 'modules' | 'ghosts'): DesignPart[] =>
    Object.entries(mine?.[what] ?? {}).map(([id, { type, x, y, rot }]) => ({ id: Number(id), type, x, y, rot }));
  switch (n(34)) {
    case 0:
    case 1:
      return maybe(0.4)
        ? { type: 'move', ship, x: spot(), y: spot(), heading: maybe(0.5) ? n(TURN) : null, queue }
        : {
            type: 'move',
            ship,
            x: Math.round((mine?.x ?? 0) + (n(60) - 30) * CELL),
            y: Math.round((mine?.y ?? 0) + (n(60) - 30) * CELL),
            heading: null,
            queue,
          };
    case 2:
    case 3:
    case 4:
    case 5: {
      const ids = Object.keys(view.rocks).map(Number);
      return { type: 'mine', ship, rock: maybe(0.95) ? (one(ids) ?? 1) : n(200), queue };
    }
    case 6:
    case 7:
      return { type: 'visitDepot', ship, station: null, queue };
    case 8:
      return { type: 'undoWaypoint', ship };
    case 9:
    case 10:
      return maybe(0.8) ? { type: 'stop', ship } : { type: 'rename', ship, name: 'Ship ' + n(100) };
    case 11:
    case 12:
      return { type: 'setPriority', ship, module, priority: one(PRIORITIES) };
    case 13:
      return { type: 'setCollect', ship, on: maybe(0.8) };
    case 14:
      return { type: 'setActive', ship, module, on: maybe(0.8) };
    case 15:
    case 16: {
      const works = modules.filter((id) => mine!.modules[id].fab);
      return {
        type: 'setRecipe',
        ship,
        module: one(works) ?? module,
        good: maybe(0.1) ? null : one(MADE),
        limit: maybe(0.6) ? 1 + n(40) : null,
      };
    }
    case 17: {
      const rooms = modules.filter((id) => mine!.modules[id].storage);
      const allow = maybe(0.4) ? null : GOODS.filter(() => maybe(0.7));
      return { type: 'setStorage', ship, module: one(rooms) ?? module, allow: allow?.length ? allow : null };
    }
    case 18:
    case 19: {
      const near = [...(mine?.near.ships ?? []), 'depot' as const];
      const other = one(near);
      return maybe(0.5)
        ? { type: 'transfer', from: ship, to: other, goods: some(mine?.cargo.stock ?? {}) }
        : { type: 'transfer', from: other, to: ship, goods: some(view.me.depot.stations[0].stock) };
    }
    case 20:
      return { type: 'cancelTransfer', transfer: Number(one(Object.keys(view.me.transfers)) ?? n(20)) };
    case 21:
      return maybe(0.3)
        ? { type: 'jettison', ship, goods: some(mine?.cargo.stock ?? {}) }
        : { type: 'cancelOrder', order: n(60) };
    case 22:
    case 23:
    case 24: {
      // Something new beside something old.
      const anchor = mine?.modules[module];
      const x = (anchor?.x ?? 0) + n(7) - 3,
        y = (anchor?.y ?? 0) + n(7) - 3;
      return {
        type: 'refit',
        ship,
        modules: [
          ...parts('modules'),
          ...parts('ghosts'),
          { id: null, type: 'corridor', x, y, rot: 0 },
          ...(maybe(0.7) ? [{ id: null, type: one(MODULE_TYPES), x: x + 1, y, rot: n(4) as Rot }] : []),
        ],
      };
    }
    case 25: {
      // One thing out, or somewhere else.
      const all = [...parts('modules'), ...parts('ghosts')];
      const moved = one(all);
      return {
        type: 'refit',
        ship,
        modules: maybe(0.3)
          ? all.filter((m) => m !== moved)
          : all.map((m) => (m === moved ? { ...m, x: m.x + n(5) - 2, y: m.y + n(5) - 2, rot: n(4) as Rot } : m)),
      };
    }
    case 26: {
      if (maybe(0.4)) return { type: 'cancelRefit', ship };
      const { x, y } = mine ?? { x: 0, y: 0 };
      const aside = () => (maybe(0.5) ? 1 : -1) * (16 + n(12)) * CELL;
      return {
        type: 'buildShip',
        near: ship,
        x: Math.round(x + aside()),
        y: Math.round(y + aside()),
        heading: n(TURN),
        blueprint: STARTER,
      };
    }
    case 27: {
      if (maybe(0.2)) return { type: 'expandDepot', station: 0 };
      const target = one(ships.filter((id) => !view.ships[id].own));
      if (target === undefined || maybe(0.4)) return { type: 'setStance', ship, stance: one(STANCES) };
      const aims = Object.keys(view.ships[target].modules).map(Number);
      return { type: 'attack', ship, target, module: maybe(0.9) ? (one(aims) ?? 0) : 5 };
    }
    default: {
      const kind = one(['market', 'market', 'limit', 'limit', 'stop', 'stopLimit'] as const);
      const side = one(['buy', 'sell'] as const);
      const owned = Object.keys(view.me.depot.stations[0].stock) as Good[];
      const what = side === 'sell' && owned.length ? one(owned) : good;
      const book = view.market[what];
      const price = (side === 'buy' ? book.asks : book.bids)[0]?.[0] ?? 1000;
      const capped = kind === 'limit' || kind === 'stopLimit';
      return {
        type: 'placeOrder',
        kind,
        side,
        good: what,
        station: 0, qty: 1 + n(12),
        limit: capped ? Math.max(1, Math.round(price * (0.8 + roll(streams, 'monkey') * 0.5))) : null,
        stop: kind.startsWith('stop')
          ? Math.max(1, Math.round(price * (0.9 + roll(streams, 'monkey') * 0.2)))
          : null,
        maxSpend: !capped && side === 'buy' && maybe(0.7) ? Math.round(price * (1 + n(12))) : null,
      };
    }
  }
}
