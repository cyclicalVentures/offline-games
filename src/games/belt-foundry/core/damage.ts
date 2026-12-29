import { replayingEngines40, CELL, MAX_NAME, bomOf, cellsOf, cosine, headingTo, pieces, pivotOf, sine, toWorld, type Cell, type Placed } from '../shared';
import { bag, pour, total } from './bag';
import { settingOf } from './changeover';
import { blast, goAlong, putOut, strand, takeAir } from './colony/survivors';
import { letGo } from './crew';
import { observedHealth, record } from './events';
import {
  asPlaced,
  cellNumbers,
  changed,
  defOf,
  hullsOf,
  isCommand,
  partCentre,
  sound,
  steerable,
} from './hull';
import { insideOf } from './industry';
import { adrift, cellUnder, groundOf, regroup } from './moves';
import { notify } from './notices';
import { beside, moveOut, newGhost, newHull } from './refit';
import { lasts, lay, settle } from './relics';
import { makeWreck, spill, spread } from './rocks';
import { contents } from './store';
import { MAX_SHIPS } from './rules';
import { countHit, countRoom, countShip } from './tally';
import type { Hull, Part, Spot, State } from './state';

/** Units a part has shed at its present strength. Half of them are gone just before it breaks. */
function shed(all: number, part: Part): number {
  const { integrity } = defOf(part);
  return Math.floor((all * (integrity - part.hp)) / (2 * integrity));
}

/**
 * Takes strength from a part. The materials it sheds float away at `at` in
 * whole units, however many blows it takes. Without strength it breaks.
 */
export function hurt(state: State, hull: Hull, part: Part, damage: number, at: Cell, by?: number) {
  const worked = sound(part);
  countHit(state, hull.owner, by, Math.min(part.hp, damage));
  const oldHp = part.hp;
  part.hp = Math.max(0, part.hp - damage);
  if (!sound(part) && !replayingEngines40()) part.push = part.swing = 0;
  observedHealth(state,hull,part,oldHp,at,by);
  if (!part.hp) {
    shatter(state, hull, part, at, by);
    return;
  }
  const all = total(bag(bomOf(part.type, state.project)));
  const loose = bag();
  for (let n = total(part.made) - all + shed(all, part); n > 0; n--) {
    // Whatever it has most of goes first.
    const good = part.made.indexOf(Math.max(...part.made));
    part.made[good]--;
    loose[good]++;
  }
  spill(state, partCentre(hull, part), loose, at);
  if (worked && !sound(part)) changed(hull);
}

/** The part is gone. What is left of it and everything in it floats free. */
function release(state: State, hull: Hull, part: Part, to: Cell, made = true) {
  const loose = insideOf(part);
  if (made) pour(loose, part.made);
  spill(state, partCentre(hull, part), loose, to);
  state.ledger.energyLost += part.energy;
  if (!defOf(part).bots) return;
  const n = moveOut(state, hull, part);
  if (n) notify(state, hull.owner, { code: 'botsLost', urgent: true, ship: hull.id, n });
}

function shatter(state: State, hull: Hull, part: Part, at: Cell, by?: number) {
  const ground = groundOf(hull);
  record(state, 'destroyed', hull, part);
  blast(state, hull, part);
  release(state, hull, part, at);
  hull.parts = hull.parts.filter((p) => p !== part);
  if (!part.leaving) {
    // Its plan stays, so the bots put it back when the materials are aboard.
    const plan = newGhost(part.id, asPlaced(part), true);
    plan.priority = part.priority;
    if (part.fab) plan.fab = settingOf(part.fab);
    if (part.allow) plan.allow = [...part.allow];
    if (part.first) plan.first = true;
    hull.ghosts.unshift(plan);
  }
  changed(hull);
  if (defOf(part).group !== 'structure') {
    countRoom(state, hull.owner, by);
    notify(state, hull.owner, {
      code: 'moduleLost',
      urgent: true,
      ship: hull.id,
      module: part.id,
      type: part.type,
    });
  }
  breakUp(state, hull, by);
  regroup(state, hull, ground);
}

/** Parts that lost touch with the rest go their own way. */
function breakUp(state: State, hull: Hull, by?: number) {
  // A raider surrenders when its command room is actually destroyed.
  // Low health alone still leaves time for repairs.
  if (!hull.parts.length || (state.pirates && state.corps[hull.owner].raider && !hull.parts.some(isCommand))) {
    lose(state, hull, by);
    return;
  }
  const groups = pieces(hull.parts).map((group) => group.map((i) => hull.parts[i]));
  if (groups.length < 2) return;
  // The piece that can still fly keeps the name, the orders and the plans.
  const rank = (parts: Part[]) =>
    parts.length + (parts.some((p) => isCommand(p) && sound(p)) ? hull.parts.length : 0);
  groups.sort((a, b) => rank(b) - rank(a));
  for (const parts of groups.slice(1)) partWith(state, hull, parts, by);
}

/** A piece with a working command module is a ship of its own. Anything else becomes a wreck. */
function partWith(state: State, hull: Hull, parts: Part[], by?: number) {
  const corp = state.corps[hull.owner];
  const air = takeAir(hull, parts);
  hull.parts = hull.parts.filter((p) => !parts.includes(p));
  const modules = parts.filter((p) => defOf(p).group !== 'structure').length;
  if (modules) notify(state, hull.owner, { code: 'brokeOff', urgent: true, ship: hull.id, n: modules });
  const flies = parts.some((p) => isCommand(p) && sound(p)) && hullsOf(state, hull.owner).length < MAX_SHIPS;
  if (!flies) {
    for (let i = 0; i < modules; i++) countRoom(state, hull.owner, by);
    toWreck(state, hull, parts, [], air);
    changed(hull);
    return;
  }
  const piece = newHull(state, hull.owner, hull.name.slice(0, MAX_NAME - 6) + ' piece', pivotOf(parts));
  piece.parts = parts;
  const at = toWorld(hull, hull.pivot, piece.pivot);
  const away = headingTo(at.x - hull.x, at.y - hull.y);
  Object.assign(piece, {
    x: at.x,
    y: at.y,
    heading: hull.heading,
    vx: hull.vx + cosine(away) * CELL,
    vy: hull.vy + sine(away) * CELL,
    spin: hull.spin,
    moved: state.tick,
    stance: hull.stance,
    collect: hull.collect,
    ...(hull.privateStock && { privateStock: true as const }),
  });
  if (air) piece.air = air;
  state.hulls.push(piece);
  goAlong(state, hull, piece, parts);
  record(state, 'brokeOff', hull, parts[0], { n: parts.length });
  const cells = new Set(parts.flatMap(cellNumbers));
  const ids = new Set(parts.map((p) => p.id));
  for (const bot of corp.bots) {
    if (bot.at.on === 'hull' && bot.at.hull === hull.id && cells.has(cellUnder(bot.at))) bot.at.hull = piece.id;
    if (ids.has(bot.bed)) bot.home = piece.id;
    for (const spot of [bot.job?.from, bot.job?.to, bot.act?.at] as (Spot | null | undefined)[])
      if (spot && 'part' in spot && ids.has(spot.part)) spot.hull = piece.id;
  }
  changed(hull);
  changed(piece);
}
/**
 * Dead parts drift on as one solid piece that drills can cut up. With a working airlock its rooms stay whole, so that
 * somebody can take it over. Otherwise what was in them floats free.
 */
export function toWreck(state: State, hull: Hull, parts: Part[], plans: Placed[] = [], air = 0) {
  const whole = parts.some((p) => p.type === 'airlock' && sound(p)) && parts.flatMap(cellNumbers).length >= 5;
  const kept: Part[] = [];
  const cells = parts.flatMap((part) => {
    const found = spread(cellsOf(part), part.made);
    if (whole && lasts(part)) {
      // Vent only the actual remaining cargo. Claiming or drilling this
      // wreck later must never yield a second copy. Broken holds already
      // spilled through release() and are no longer on the hull.
      if (state.pirates && state.corps[hull.owner].raider && part.store) {
        spill(state, partCentre(hull, part), contents(part));
        part.store.fill(null);
      }
      lay(state, part, found.rest);
      kept.push(part);
      return found.cells;
    }
    if (whole) plans.push(asPlaced(part));
    const at = partCentre(hull, part);
    release(state, hull, part, beside(hull, at), false);
    spill(state, at, found.rest);
    return found.cells;
  });
  const inside = new Set(parts.flatMap(cellNumbers));
  for (const bot of state.corps[hull.owner].bots) {
    if (bot.at.on !== 'hull' || bot.at.hull !== hull.id || !inside.has(cellUnder(bot.at))) continue;
    const [x, y] = bot.at.path.at(-1)!;
    adrift(state, bot, toWorld(hull, hull.pivot, { x: x * CELL, y: y * CELL }));
  }
  const more = { n: parts.length };
  if (cells.length < 5) {
    record(state, 'brokeOff', hull, parts[0], more);
    for (const { x, y, stock } of cells)
      spill(state, toWorld(hull, hull.pivot, { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL }), stock);
    strand(state, hull, parts, null);
    return;
  }
  const ship = kept.length ? { name: hull.name, owner: hull.owner, parts: kept, plans, ...(air && { air }) } : undefined;
  const wreck = makeWreck(state.nextBody++, cells, hull, hull.pivot, ship);
  settle(state, wreck);
  state.rocks.push(wreck);
  strand(state, hull, parts, wreck);
  record(state, 'brokeOff', hull, parts[0], { ...more, rock: wreck.id });
}

/** Turns every hull that nobody can steer and nobody lives on into a wreck. */
export function forsake(state: State) {
  if (state.tick % 10) return;
  for (const hull of [...state.hulls]) {
    if (!hull.parts.length) {
      // A plan without anything built and without anybody near stays until its owner drops it.
      if (!hull.ghosts.length) remove(state, hull);
      continue;
    }
    if (steerable(hull) || hull.foundation) continue;
    if (state.corps[hull.owner].bots.some((b) => b.home === hull.id)) continue;
    lose(state, hull);
  }
}

/** The hull is no ship any more. */
function lose(state: State, hull: Hull, by?: number) {
  countShip(state, hull, by);
  dissolve(state, hull);
  notify(state, hull.owner, { code: 'shipLost', urgent: true, ship: hull.id });
}
/** Nobody looked after a wreck that was taken over, so it is one again. */
export function abandon(state: State, hull: Hull) {
  dissolve(state, hull);
  notify(state, hull.owner, { code: 'abandoned', urgent: false, ship: hull.id });
}
function dissolve(state: State, hull: Hull) {
  const parts = hull.parts;
  const plans = hull.ghosts.filter((g) => g.lost).map(asPlaced);
  for (const ghost of hull.ghosts) spill(state, partCentre(hull, ghost), ghost.made);
  hull.ghosts = [];
  if (parts.length) toWreck(state, hull, parts, plans, takeAir(hull, parts));
  hull.parts = [];
  remove(state, hull);
}
/** Takes a hull with nothing in it off the map. */
export function remove(state: State, hull: Hull) {
  state.hulls = state.hulls.filter((h) => h !== hull);
  putOut(state, hull);
  const corp = state.corps[hull.owner];
  for (const bot of corp.bots)
    if (bot.at.on === 'hull' && bot.at.hull === hull.id) adrift(state, bot, hull);
  for (const key of Object.keys(corp.waits)) if (key.startsWith(hull.id + ':')) delete corp.waits[key];
  // Bots whose quarters went with it are gone as well.
  const lost = corp.bots.filter((b) => b.home === hull.id);
  for (const bot of lost) letGo(state, bot);
  if (lost.length) corp.bots = corp.bots.filter((b) => b.home !== hull.id);
}
