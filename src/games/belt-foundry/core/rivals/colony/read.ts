import { CELL, GOODS, MODULES, distance, freeAt, handlingOf, isProtected, type Good, type ModuleDef, type OwnShipView, type Placed, type Stock, type Tier, type View } from '../../../shared';
import { NO_CARE, type Craft, type Deal, type Facts, type Ladder, type Lode } from './facts';
import type { ColonyMind } from './mind';

/** The only place where a colony rival reads the view of its seat for its plans. */

/** Units a second that one drill brings with bots at both its posts, and one that is three times as strong in bare rock. */
const DRILL = 1.5;
/** Units a second for each bot that has nothing else to do, and the most that get through the airlock. */
const HANDS = 0.42;
const MOST = 5;
/** Cells of a rock it cannot see hold about this much altogether for each solid cell. */
const GUESS = 1.8;
/** Ships that lie at a station are this far from its middle. */
const BESIDE = 40 * CELL;
const BOLTS = 0.25;
/** A strong stranger lately seen near a rock makes it worth this much. */
const RISKY = 0.5;
const WIDE = 110 * CELL;

const defOf = (type: Placed['type']) => MODULES[type] as ModuleDef;
/** What a list of rooms can do as a ship. For a ship as it stands, and for one that it thinks of building. */
export function craftOf(modules: readonly Placed[], load: number, slots: number, at: { x: number; y: number }): Craft {
  let bots = 0,
    posts = 0,
    drills = 0,
    size = 0,
    makes = 0,
    uses = 0;
  const fabs: Tier[] = [];
  for (const { type } of modules) {
    const def = defOf(type);
    bots += def.bots ?? 0;
    if (!def.weapon && !def.shield) posts += def.posts?.length ?? 0;
    if (def.drill) drills += def.drill.rock < 6 ? 2 : 1;
    size += def.storage?.slots ?? 0;
    makes += def.reactor?.output ?? 0;
    // Engines run on the way, and drills at the rock, never both.
    if (def.energy) uses += def.thrust || def.drill ? def.energy.use / 2 : def.energy.use;
    if (def.fab) fabs.push(def.fab.tier);
  }
  const power = uses ? Math.min(1, makes / uses) : 1;
  // Energy has to be carried as well, a packet at a time.
  const hands = Math.max(1, bots - posts - uses / 40);
  const carries = Math.max(0.5, Math.min(MOST, hands * HANDS));
  return {
    ...at,
    handling: handlingOf(modules, load),
    load,
    slots,
    size,
    cuts: drills * DRILL * power,
    carries,
    fabs: power < 1 ? fabs.slice(0, Math.max(1, Math.round(fabs.length * power))) : fabs,
    care: NO_CARE,
  };
}
const standing = (ship: OwnShipView): Placed[] => Object.values(ship.modules).filter((m) => m.health >= 30 && m.on);

export function read(view: View, mind: ColonyMind, ship: OwnShipView, stock: Stock, keeps: Stock, left: number): Facts {
  const { me, map, market, tick } = view;
  const load = GOODS.reduce((n, g) => n + (ship.cargo.stock[g] ?? 0), 0);
  const craft = craftOf(standing(ship), load, ship.cargo.slots - ship.cargo.used, ship);
  const book = (side: 'bids' | 'asks') => Object.fromEntries(GOODS.map((g) => [g, market[g][side].map(([price, qty]) => [price, qty] as const)])) as unknown as Record<Good, Ladder>;
  const deals = Object.values(view.news).flatMap((n): Deal[] =>
    n.state === 'announced' ? [{ good: n.good, qty: n.qty - n.filled, price: n.price, opens: (n.opens - tick) / 10, closes: (n.closes - tick) / 10 }] : [],
  );
  return {
    left,
    cash: me.cash - me.cashHeld,
    ship: { ...craft, handling: ship.handling.ahead ? ship.handling : craft.handling },
    aboard: stock,
    stations: map.stations.map((s, i) => ({ x: s.x, y: s.y, reach: BESIDE, lying: freeAt(view, i), waiting: 0 })),
    lodes: lodes(view, mind, ship),
    bids: book('bids'),
    asks: book('asks'),
    promises: deals,
    colony: null,
    party: { n: 0, health: 0, happiness: 0 },
    keeps,
  };
}

function lodes(view: View, mind: ColonyMind, ship: OwnShipView): Lode[] {
  const { quasar } = view.map;
  const threats = Object.entries(mind.sights).flatMap(([key, sight]) => {
    const at = view.ships[Number(key)] ?? view.contacts[Number(key)];
    return at && view.tick - sight.tick < 1200 && !isProtected(view.map, at) && (sight.need ?? 9) > 0 ? [at] : [];
  });
  return Object.entries(view.rocks).flatMap(([key, rock]): Lode[] => {
    const id = Number(key);
    if ((mind.skip[id] ?? 0) > view.tick || !rock.ores.length) return [];
    let solid = 0;
    for (const row of rock.cells) for (const c of row) if (c !== '.') solid++;
    const known = rock.stock ?? mind.left[id];
    const ores: Stock = {};
    let sum = 0;
    for (const g of rock.ores) {
      const n = known ? (known[g] ?? 0) : Math.round((solid * GUESS) / rock.ores.length);
      if (n > 0) (ores[g] = n), (sum += n);
    }
    if (!sum) return [];
    let calm = 1;
    if (quasar && distance(rock.x, rock.y, quasar.x, quasar.y) < quasar.reach + ship.radius) calm = BOLTS;
    if (!isProtected(view.map, rock) && threats.some((t) => distance(t.x, t.y, rock.x, rock.y) < WIDE)) calm *= RISKY;
    return [{ id, x: rock.x, y: rock.y, reach: rock.radius + ship.radius, ores, rich: Math.min(1, sum / 4 / Math.max(1, solid)), calm }];
  });
}
