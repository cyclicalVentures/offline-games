import { CELL, GOODS, MODULES, NEEDS, RECRUITS, distance, exchanges, freeAt, handlingOf, isProtected, topSpeed, wantedBy, type Good, type Handling, type ModuleDef, type OwnShipView, type PersonView, type Placed, type Stock, type StrangerView, type Tier, type View } from '../../../shared';
import type { Care, ColonyFacts, Craft, Deal, Facts, Ladder, Lode, Party } from './facts';
import { believes } from '../../colony/economy/offers';
import { ESSENTIAL, SUPPLY } from '../../colony/economy/supply';
import { depthOf } from './depth';
import { needOf, type Need } from './forecast';
import { CARGO, type ColonyMind } from './mind';
import { offered } from './offers';
import { FRESH, NOBODY, joined } from './people';

/** The only place where a colony rival reads the view of its seat for its plans. */

/**
 * Units a second that drills bring in, with gaps between cuts and with the ship on its way along the rim. Rivals of today count every small one like the first
 * and a big one twice, see `measured`. Beside six
 * rocks whole ships brought in 1.3 with one small drill, 1.8 with two, 1.9 with three and 2.4 with four: a third one hardly ever reaches the rock while the
 * others are at work. A big one, which reaches half as far again, added 1.5.
 */
const DRILLS = { two: 0.85, more: 0.3, big: 1.6 };
/** Units a second for each bot that has nothing else to do, at a station and at a rock, where the ore floats in front of the ship. */
const HANDS = 0.26;
const GATHERS = 0.8;
/** Energy a second that one bot brings from the reactors to whatever uses it. */
const FETCH = 17;
/** Cells of a rock it cannot see hold about this much altogether for each solid cell. */
const GUESS = 1.8;
/** Ships that lie at a station are this far from its middle. */
const BESIDE = 40 * CELL;
const BOLTS = 0.25;
/** A strong stranger lately seen near a rock makes it worth this much. */
const RISKY = 0.5;
const WIDE = 110 * CELL;
/** People through the airlock in a second. */
const WALKS = 0.4;
/** How it thinks that people are who have been in a wreck, of whom it sees no more than that. */
const HURT = 60;
const SHAKEN = 30;
/** It does not reckon with more than this for each person that the colony wants more of, as a share of its best fare. */
const STEEP = 0.05;
/** People that it looks at to see how much less the colony offers for each of them. */
const FEW = 6;
/** Seconds after which it can tell from those who have come how many others bring. */
const TELLS = 300;
/** What it expects to be paid for people as long as the colony has not said anything yet: cents, and for how many. */
const GUESS_FARES: Ladder = [[11_000, 4], [9_500, 6], [8_000, 10]];

const defOf = (type: Placed['type']) => MODULES[type] as ModuleDef;
/** What the rooms of a ship offer and ask for, all of them together. */
function sumOf(modules: readonly Placed[]) {
  let bots = 0,
    posts = 0,
    watch = 0,
    small = 0,
    big = 0,
    size = 0,
    makes = 0,
    base = 0,
    digs = 0;
  // Engines that push one way never run together with those that push the other way.
  const pushes = [0, 0, 0, 0];
  const fabs: Tier[] = [];
  const care: Care = { beds: 0, air: 0, airWater: 0, seats: 0, stalls: 0, halls: 0 };
  let breath = 0;
  for (const { type, rot } of modules) {
    const def = defOf(type);
    care.beds += def.berths ?? 0;
    if (def.service) care[({ meal: 'seats', wash: 'stalls', play: 'halls' } as const)[def.service.kind]] += def.service.places.length;
    if (def.air) {
      // The best generators do the work first, but on average this is close enough.
      care.airWater = (care.airWater * care.air + def.air.water * def.air.people) / (care.air + def.air.people);
      care.air += def.air.people;
      breath += def.energy?.use ?? 0;
      continue;
    }
    bots += def.bots ?? 0;
    if (!def.weapon && !def.shield) posts += def.posts?.length ?? 0;
    // Somebody is at the helm and at every reactor on the way. The others carry.
    if (def.reactor || type === 'command') watch++;
    if (def.drill) def.drill.rock < 6 ? big++ : small++;
    size += def.storage?.slots ?? 0;
    makes += def.reactor?.output ?? 0;
    const use = def.energy?.use ?? 0;
    if (def.thrust) pushes[rot] += use;
    else if (def.drill) digs += use;
    else base += use;
    if (def.fab) fabs.push(def.fab.tier);
  }
  // Generators only use energy for people who are there.
  const thrust = Math.max(...pushes);
  breath *= care.air ? Math.min(1, care.beds / care.air) : 0;
  // Engines run on the way, and drills at the rock, never both.
  const uses = base + breath + (thrust + digs) / 2;
  const power = uses ? Math.min(1, makes / uses) : 1;
  // Energy has to be carried as well, a packet at a time.
  const hands = Math.max(1, bots - posts - uses / 40);
  const carries = Math.max(0.5, Math.min(MOST.hands, hands * HANDS));
  const gathers = Math.max(0.5, Math.min(MOST.gathers, hands * GATHERS));
  const drills = Math.min(2, small) * DRILLS.two + Math.max(0, small - 2) * DRILLS.more + big * DRILLS.big;
  // Engines get what is left after everything else, and of that as much as its bots bring them.
  const brings = Math.max(1, bots - watch) * FETCH;
  const flight = (air: number) => (thrust ? Math.max(WEAK, Math.min(1, (Math.min(makes, brings) - base - air) / thrust)) : 1);
  // This is how rivals of today count them.
  const counted = (small + 2 * big) * DRILLS.two;
  return { size, makes, brings, breath, power, carries, cuts: Math.min(drills * power, gathers), drills, counted, gathers, fabs, care, flight };
}
/** What holds up a ship with these rooms. */
export interface Strain {
  /** Units a second that its drills would cut with all of the energy that they need, and that its bots would bring in from a rock. */
  drills: number;
  gathers: number;
  /** Energy that its reactors make, and that its bots could bring. */
  makes: number;
  brings: number;
  /** The share of its energy that it has, and the share of their push that its engines get. */
  power: number;
  push: number;
}
export function strainOf(modules: readonly Placed[]): Strain {
  const { drills, gathers, makes, brings, power, flight } = sumOf(modules);
  return { drills, gathers, makes, brings, power, push: flight(0) };
}
/** What a list of rooms can do as a ship. For a ship as it stands, and for one that it thinks of building, which it has to work out how it flies. */
export function craftOf(modules: readonly Placed[], load: number, slots: number, at: { x: number; y: number }, handling: Handling = flies(modules, load), replay35 = false, measured = false): Craft {
  const { size, breath, power, carries, cuts, counted, fabs, care, flight } = sumOf(modules);
  const flying = (share: number) => (share < 1 ? throttled(handling, share) : handling);
  return {
    x: at.x,
    y: at.y,
    handling: flying(flight(replay35 ? breath : 0)),
    laden: flying(flight(breath)),
    load,
    slots,
    size,
    cuts: measured ? cuts : counted * power,
    carries,
    fabs: power < 1 ? fabs.slice(0, Math.max(1, Math.round(fabs.length * power))) : fabs,
    care: { ...care, ...(replay35 && { replay35 }), ...(measured && { measured }) },
  };
}
/** No ship is so short of energy that it does not get anywhere. */
const WEAK = 0.1;
const throttled = (h: Handling, share: number): Handling => ({ ...h, ahead: h.ahead * share, right: h.right * share, left: h.left * share, astern: h.astern * share, turn: h.turn * share, speed: topSpeed(h.ahead * share) });
/** The most units a second that get through the airlock at a station, and at a rock, where nobody has to go far, and how many ships it remembers. */
const MOST = { hands: 2.5, gathers: 5, ships: 60 };
/** How ships fly that it has thought about, by what they are made of. It thinks about the same few again and again. */
const FLIES = new Map<string, Handling>();
function flies(modules: readonly Placed[], load: number): Handling {
  let key = `${load}`;
  for (const { type, x, y, rot } of modules) key += `${type}${x},${y},${rot} `;
  let handling = FLIES.get(key);
  if (!handling) {
    handling = handlingOf(modules, load);
    if (FLIES.size >= MOST.ships) FLIES.clear();
    FLIES.set(key, handling);
  }
  return handling;
}
const standing = (ship: OwnShipView, off: boolean): Placed[] => Object.values(ship.modules).filter((m) => m.health >= 30 && (m.on || off));

export function read(view: View, mind: ColonyMind, ship: OwnShipView, { stock, keeps, lacks, replay35 }: Pick<Facts, 'keeps' | 'lacks'> & { stock: Stock; replay35?: boolean }, left: number): Facts {
  const { me, map, market, tick } = view;
  const load = GOODS.reduce((n, g) => n + (ship.cargo.stock[g] ?? 0), 0);
  // In a fight it switches its drills off for a while. One that plans until the end knows that they are still there.
  const searches = mind.colony.brain === 'search';
  // Not how it flies at this moment, for its engines may just be waiting for energy.
  const craft = craftOf(standing(ship, searches), load, ship.cargo.slots - ship.cargo.used, ship, undefined, replay35, searches);
  const book = (side: 'bids' | 'asks') => Object.fromEntries(GOODS.map((g) => [g, market[g][side].map(([price, qty]) => [price, qty] as const)])) as unknown as Record<Good, Ladder>;
  const racing = Object.values(view.corps).filter((c) => !c.conceded).length || 1;
  const deals = Object.values(view.news).flatMap((n): Deal[] =>
    n.state === 'announced' ? [{ good: n.good, qty: n.qty - n.filled, price: n.price, opens: (n.opens - tick) / 10, closes: (n.closes - tick) / 10 }] : [],
  );
  return {
    left,
    cash: me.cash - me.cashHeld,
    // A bed that nobody gets to is none.
    ship: { ...craft, care: ship.life ? { ...craft.care, beds: Math.min(craft.care.beds, ship.life.taken + ship.life.free) } : craft.care },
    aboard: stock,
    stations: map.stations.slice(0, exchanges(map)).map((s, i) => {
      // After nobody came aboard it does without them for a while.
      const open = view.colony && mind.colony.shy <= view.tick;
      const waiting = open ? view.colony!.waiting[i].count : 0;
      return { x: s.x, y: s.y, reach: BESIDE, lying: freeAt(view, i), waiting, comes: open && waiting < RECRUITS.most ? COMES / racing : 0 };
    }),
    lodes: lodes(view, mind, ship),
    bids: book('bids'),
    asks: book('asks'),
    ...(mind.colony.tape && { depth: depthOf(mind.colony.tape, offered(view)) }),
    promises: deals,
    colony: colonyOf(view, replay35, searches),
    buys: (mind.colony.later[CARGO] ?? 0) <= tick,
    party: partyOf(Object.values(view.colony?.people ?? {}).filter((p) => p.berth?.ship === mind.ship && (p.state === 'aboard' || p.state === 'boarding'))),
    lost: lostIn(view, mind, ship),
    keeps,
    lacks,
  };
}

/** People who come to one exchange in a second. */
const COMES = (RECRUITS.size[0] + RECRUITS.size[1]) / 2 / RECRUITS.every;
/** The first minute at which the colony wants anybody. */
const OPENS = Array.from({ length: 60 }, (_, minute) => minute).find((minute) => wantedBy((minute + 0.1) * 600) > 0)! * 600;

/** People that the colony wants more of in a second, from that minute on. */
const GROWS = (wantedBy(OPENS + 600) - wantedBy(OPENS)) / 60;

/** What the colony offers less for each person who comes. By as much it goes up for each one that it wants more of. */
function climb(fares: Ladder): number {
  if (!fares.length) return 0;
  const [[best]] = fares;
  let before = 0;
  for (const [price, qty] of fares) {
    if (before >= FEW) return Math.min(best * STEEP, (best - price) / before);
    before += qty;
  }
  return 0;
}
/** As much of these fares as there is money for. */
function affords(fares: Ladder, cash: number): Ladder {
  const list: [number, number][] = [];
  for (const [price, qty] of fares) {
    const n = Math.min(qty, Math.floor(cash / price));
    if (n > 0) list.push([price, n]);
    if (n < qty) break;
    cash -= n * price;
  }
  return list;
}
function colonyOf(view: View, replay35 = false, searches = false): ColonyFacts | null {
  if (!view.colony) return null;
  const { station, town } = view.colony;
  const { x, y } = view.map.stations[station];
  const { bids, asks, fares } = town.quotes;
  const opens = Math.max(0, (OPENS - view.tick) / 10);
  const guess = fares.length || !opens ? fares : GUESS_FARES;
  // Everybody sees what the colony has. It cannot pay more than that.
  const pays = searches ? affords(guess, town.cash) : guess;
  const others = Object.entries(town.brought).reduce((n, [seat, k]) => n + (Number(seat) === view.seat ? 0 : k), 0);
  const grows = Math.max(0, GROWS - others / Math.max(TELLS, (view.tick - OPENS) / 10));
  return { ...(replay35 && { replay35 }), x, y, reach: BESIDE, bids, asks, fares: pays, climbs: climb(pays), grows, opens, walks: WALKS, ...(SUPPLY.foresees && { needs: needsOf(view) }) };
}
/** Minutes until bots at the airlock have put down what they are to carry in. */
const CARRIED = 0.5;
/** Food and water as the board at the colony says it. What its own bots carry in is on its way. What others have aboard nobody sees. */
function needsOf({ colony, corps, seat, market, me }: View): Need[] {
  const { station, town } = colony!;
  const { population: people, healthy: workers, farms, stock, makes, cash, quotes } = town;
  const others = Object.entries(corps).filter(([key, c]) => Number(key) !== seat && !c.conceded).length;
  return ESSENTIAL.map((i) => {
    const good = GOODS[i];
    const n = Object.values(me.transfers).reduce((sum, t) => sum + (t.station === station && t.to === 'depot' ? (t.carried[good] ?? 0) : 0), 0);
    const seen = { people, workers, farms: farms.built, food: stock.food ?? 0, water: stock.water ?? 0, makes: !!makes.cultures, cash };
    return needOf(i, seen, believes(market[good].asks[0]?.[0] ?? market[good].last ?? undefined, i), quotes.bids[good] ?? [], n ? [{ at: CARRIED, n }] : [], others);
  });
}
/** Some people as one group. */
function partyOf(all: readonly PersonView[]): Party {
  const n = all.length;
  if (!n) return NOBODY;
  const mean = (of: (p: (typeof all)[number]) => number) => all.reduce((sum, p) => sum + of(p), 0) / n;
  return { n, health: mean((p) => p.health), happiness: mean((p) => p.happiness), needs: NEEDS.map((_, i) => mean((p) => p.needs[i])) };
}

/** People in wrecks: its own, of whom it knows how they are, and others that it sees there. */
function lostIn(view: View, mind: ColonyMind, ship: OwnShipView): Facts['lost'] {
  if (!view.colony || mind.colony.shy > view.tick) return [];
  const { people, strangers } = view.colony;
  const wrecks = new Map<number, Party>();
  const add = (rock: number, party: Party) => wrecks.set(rock, joined(wrecks.get(rock) ?? NOBODY, party));
  const inWreck = ({ place }: PersonView | StrangerView) => (typeof place === 'object' && 'rock' in place ? place.rock : null);
  for (const p of Object.values(people)) if (p.state === 'stranded' && inWreck(p) !== null) add(inWreck(p)!, partyOf([p]));
  for (const p of Object.values(strangers)) if (inWreck(p) !== null) add(inWreck(p)!, { n: 1, ...FRESH, health: HURT, happiness: SHAKEN });
  return [...wrecks]
    .sort(([a], [b]) => a - b)
    .flatMap(([id, party]) => {
      const at = view.rocks[id];
      return at && (mind.skip[id] ?? 0) <= view.tick ? [{ id, x: at.x, y: at.y, reach: at.radius + ship.radius + 6 * CELL, party }] : [];
    });
}

const EMPTY = '.'.charCodeAt(0);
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
    for (const row of rock.cells) for (let i = 0; i < row.length; i++) if (row.charCodeAt(i) !== EMPTY) solid++;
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
