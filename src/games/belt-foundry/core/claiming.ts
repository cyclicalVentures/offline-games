import { BOT_RANGE, CELL, TURN, cosine, distance, headingTo, pieces, pivotOf, sine, toWorld, wrapHeading, type Cell } from '../shared';
import { bag, pour } from './bag';
import { comeBack } from './colony/survivors';
import { abandon, toWreck } from './damage';
import { changed, hullsOf, cellNumbers, planOf } from './hull';
import { insideOf } from './industry';
import { hullsReach, lockGap, stand, worldOf } from './moves';
import { notify } from './notices';
import { newGhost, newHull } from './refit';
import { gather, locksOf } from './relics';
import { rockShape } from './physics';
import type { Traveller } from './ports';
import { rockOf, spill } from './rocks';
import { MAX_SHIPS, UNATTENDED } from './rules';
import { countIn } from './tally';
import type { Bot, Corp, Hull, Rock, State } from './state';

/** How far bots of a ship have to fly to get into a wreck. Infinite when there is no way out or in. */
export const claimGap = (hull: Hull, rock: Rock, who: Traveller = 'bot', state?: State) => Math.min(...locksOf(rock).map(({ at }) => lockGap(hull, at, state, who)), Infinity);
/** Whether a ship can send a bot to a wreck now. */
export const inReach = (hull: Hull, rock: Rock, who: Traveller = 'bot', state?: State) => claimGap(hull, rock, who, state) <= BOT_RANGE;
/** A place to stop beside a wreck from where bots reach its airlock: on the side the ship comes from if that will do. */
export function besideOf(state: State, hull: Hull, rock: Rock): Cell {
  const { radius } = planOf(hull);
  const doors = locksOf(rock).map(({ at }) => at);
  const gap = rockShape(rock).radius + radius + 3 * CELL;
  const others = [
    ...state.rocks.flatMap((r) => (r === rock ? [] : [{ x: r.x, y: r.y, r: rockShape(r).radius }])),
    ...state.hulls.flatMap((h) => (h === hull || !h.parts.length ? [] : [{ x: h.x, y: h.y, r: planOf(h).radius }])),
  ].filter((o) => distance(o.x, o.y, rock.x, rock.y) < gap + radius + o.r);
  const spots = [hull, ...doors].flatMap((side) => {
    const out = headingTo(side.x - rock.x, side.y - rock.y);
    return [0, 30, -30, 60, -60, 90, -90].map((turn) => {
      const heading = wrapHeading(out + Math.round((turn * TURN) / 360));
      return { x: Math.round(rock.x + cosine(heading) * gap), y: Math.round(rock.y + sine(heading) * gap) };
    });
  });
  const near = spots.filter((s) => doors.some((d) => distance(d.x, d.y, s.x, s.y) + radius <= BOT_RANGE));
  const free = near.find((s) => distance(0, 0, s.x, s.y) < state.world.radius && others.every((o) => distance(o.x, o.y, s.x, s.y) > o.r + radius));
  // Right in front of an airlock is as near as it gets.
  return free ?? near[0] ?? spots[7];
}
/** Whether a ship is on the way to the wreck that it was told to take over. */
const under = (hull: Hull) => hull.route.some((w) => w.kind === 'move' && w.target === hull.claim);
export const sent = (corp: Corp, rock: number) =>
  corp.bots.some(({ job }) => job?.task === 'claim' && 'rock' in job.to && job.to.rock === rock);

/**
 * A bot got in, so the wreck is a ship of its company from this moment on. Every room is as it was found, and nothing
 * runs: it is a new ship under construction, with some rooms in place, until it has a helm, a reactor and quarters.
 * The rooms it had lost are planned again, and bots build them from real materials like any others.
 */
export function takeOver(state: State, corp: Corp, bot: Bot, rock: Rock): boolean {
  const relic = rock.ship;
  const from = worldOf(state, bot);
  const [door] = locksOf(rock).sort((a, b) => distance(from.x, from.y, a.at.x, a.at.y) - distance(from.x, from.y, b.at.x, b.at.y));
  if (!relic || !door || hullsOf(state, corp.seat).length >= MAX_SHIPS) return false;
  for (const { at, stock } of gather(rock, relic)) spill(state, at, stock);
  const { parts, name, dx, dy } = relic;
  const hull = newHull(state, corp.seat, name, pivotOf(parts));
  const at = toWorld(rock, rock.pivot, { x: hull.pivot.x - dx * CELL, y: hull.pivot.y - dy * CELL });
  Object.assign(hull, { ...at, heading: rock.heading, vx: rock.vx, vy: rock.vy, spin: rock.spin, foundation: true, claimed: state.tick });
  hull.parts = parts;
  state.rocks = state.rocks.filter((r) => r !== rock);
  state.hulls.push(hull);
  comeBack(state, rock, relic, hull);
  // What no longer hangs together stays behind, as wrecks of its own.
  const groups = pieces(parts).map((group) => group.map((i) => parts[i]));
  for (const group of groups) {
    if (group.includes(door.part)) continue;
    hull.parts = hull.parts.filter((p) => !group.includes(p));
    toWreck(state, hull, group);
  }
  const taken = new Set(hull.parts.flatMap(cellNumbers));
  hull.ghosts = relic.plans.filter((p) => !cellNumbers(p).some((c) => taken.has(c))).map((p) => newGhost(state.nextModule++, p, true));
  changed(hull);
  const found = bag();
  for (const part of hull.parts) pour(found, insideOf(part));
  found.forEach((n, g) => n && countIn(corp, 'gathered', g, n));
  stand(state, bot, hull, cellNumbers(door.part)[0]);
  for (const own of state.hulls) if (own.owner === corp.seat && own.claim === rock.id) delete own.claim;
  notify(state, corp.seat, { code: 'claimed', urgent: false, ship: hull.id, rock: rock.id });
  return true;
}

/** Drops claims that came to nothing, and leaves a ship that nobody looks after to whoever comes next. */
export function runClaims(state: State) {
  if (state.tick % 10) return;
  for (const hull of [...state.hulls]) {
    const corp = state.corps[hull.owner];
    if (hull.claim !== undefined) {
      const rock = rockOf(state, hull.claim);
      const gone = !rock || !locksOf(rock).length;
      if (gone || (!inReach(hull, rock, 'bot', state) && !sent(corp, hull.claim) && !under(hull))) {
        // Whoever sends the ship somewhere else has called it off.
        if (gone || !hull.route.length) notify(state, corp.seat, { code: 'claimFailed', urgent: false, ship: hull.id, rock: hull.claim });
        delete hull.claim;
      }
    }
    if (hull.claimed === undefined || !hull.foundation) continue;
    if (corp.bots.some((b) => b.home === hull.id || state.hulls.some((h) => h.id === b.home && hullsReach(h, hull, state)))) hull.claimed = state.tick;
    else if (state.tick - hull.claimed >= UNATTENDED) abandon(state, hull);
  }
}
