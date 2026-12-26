import { BARE_SIGHT, distance, sightBy } from '../shared';
import { planOf, working } from './hull';
import { notify } from './notices';
import { driftOf, rockShape, sizeOf } from './physics';
import { oresIn, rockOf } from './rocks';
import { FOG_TILE } from './rules';
import { operating } from './staff';
import type { Corp, Find, Hull, Rock, State } from './state';

/** A rival that has been out of sight this long is worth a new notice. */
const FORGET = 600;

export const sightOf = (state: State, hull: Hull) => {
  let best = hull.parts.length ? BARE_SIGHT : 0;
  for (const part of planOf(hull).powered)
    if (sightBy(part.type, true, true) > best) best = Math.max(best, sightBy(part.type, operating(state, part), working(part)));
  return best;
};
/** Rows and columns of fog over a belt of this size. */
export const fogRows = (radius: number) => Math.ceil((2 * radius) / FOG_TILE);

export interface Eye {
  x: number;
  y: number;
  range: number;
}
/** Every hull of a corporation looks around itself. */
export const eyesOf = (state: State, corp: Corp): Eye[] =>
  state.hulls
    .filter((h) => h.owner === corp.seat && h.parts.length)
    .map((h) => ({ x: h.x, y: h.y, range: sightOf(state, h) }));

export function runSight(state: State, all = false) {
  if (state.tick % 2 && !all) return;
  const { stations } = state.world;
  for (const corp of state.corps) {
    const eyes = eyesOf(state, corp);
    const sees = (x: number, y: number, radius: number) =>
      eyes.some((e) => distance(e.x, e.y, x, y) <= e.range + radius);
    if (all || state.tick % 10 === 0) lift(corp, eyes, state.world.radius);

    for (const hull of state.hulls) {
      if (hull.owner === corp.seat) continue;
      // Nobody sees a mere plan. The exchange is public, so everyone sees who is there.
      const { radius } = planOf(hull);
      const visible =
        (stations.some((s) => distance(hull.x, hull.y, s.x, s.y) <= s.safe) || sees(hull.x, hull.y, radius)) &&
        hull.parts.length > 0;
      let contact = corp.contacts.find((c) => c.hull === hull.id);
      if (!visible) {
        if (contact) contact.live = false;
        continue;
      }
      if (!contact) {
        contact = {
          hull: hull.id,
          sighting: 0,
          live: false,
          marked: false,
          owner: hull.owner,
          name: '',
          x: 0,
          y: 0,
          heading: 0,
          radius: 0,
          seen: -FORGET,
        };
        corp.contacts.push(contact);
      }
      if (!contact.live) {
        contact.sighting++;
        if (state.tick - contact.seen >= FORGET && state.tick > 0)
          notify(state, corp.seat, {
            code: 'rivalSighted',
            urgent: false,
            ship: contact.hull,
            seat: hull.owner,
          });
      }
      Object.assign(contact, {
        live: true,
        marked: true,
        name: hull.name,
        x: hull.x,
        y: hull.y,
        heading: hull.heading,
        radius,
        seen: state.tick,
      });
    }
    for (const contact of corp.contacts) {
      if (contact.live && !state.hulls.some((h) => h.id === contact.hull))
        contact.live = contact.marked = false;
      if (!contact.live && contact.marked && sees(contact.x, contact.y, 0)) contact.marked = false;
    }

    for (const rock of state.rocks) {
      if (sees(rock.x, rock.y, rockShape(rock).radius)) discover(state, corp, rock, true);
      else {
        const find = corp.finds.find((f) => f.rock === rock.id);
        if (find?.live) lose(state, find, rock);
      }
    }
    corp.finds = corp.finds.filter((find) => {
      if (find.live) return state.rocks.some((r) => r.id === find.rock);
      // Whatever became of it, this player only learns that it is not there by looking, and not before it can be.
      if (!sees(find.x, find.y, 0) || state.tick < (find.due ?? 0)) return true;
      for (const hull of state.hulls)
        if (hull.owner === corp.seat && hull.route.some((w) => w.kind === 'mine' && w.target === find.rock))
          notify(state, corp.seat, { code: 'targetGone', urgent: false, ship: hull.id });
      return false;
    });
  }
}

/** Every solid cell looks the same once nobody watches, so nothing tells how much ore is where. */
export const masked = (rows: readonly string[]) => rows.map((row) => row.replace(/[^.]/g, '#'));

/** Records what a corporation knows about a rock right now. */
export function discover(state: State, corp: Corp, rock: Rock, live: boolean): Find {
  let find = corp.finds.find((f) => f.rock === rock.id);
  if (!find) {
    find = {
      rock: rock.id,
      kind: rock.kind,
      x: 0,
      y: 0,
      heading: 0,
      pivot: rock.pivot,
      radius: 0,
      shape: null,
      ores: [],
      sighting: 0,
      seen: 0,
      live: false,
    };
    corp.finds.push(find);
  }
  if (live && !find.live) {
    find.sighting++;
    find.ores = oresIn(rock);
  } else if (!live) find.ores = oresIn(rock);
  find.x = rock.x;
  find.y = rock.y;
  find.heading = rock.heading;
  find.radius = rockShape(rock).radius;
  find.seen = state.tick;
  find.live = live;
  find.shape = live ? null : masked(rock.rows);
  delete find.due;
  if (rock.vx || rock.vy) find.drift = [rock.vx, rock.vy];
  else delete find.drift;
  if (!live) expect(state, find, rock);
  return find;
}
/** The last look at a rock, before it goes out of sight. */
function lose(state: State, find: Find, rock: Rock) {
  find.live = false;
  find.ores = oresIn(rock);
  find.shape = masked(rock.rows);
  expect(state, find, rock);
}
/** From here on the mark stands where the rock should come to rest, going by the last look and nothing else. */
function expect(state: State, find: Find, rock: Rock) {
  if (!find.drift) return;
  const { x, y, ticks } = driftOf(state.world, find, ...find.drift, sizeOf(rock));
  delete find.drift;
  Object.assign(find, { x, y, due: find.seen + ticks });
}

/** A rock as this company knows it: the real one while it is in sight, and otherwise the last look at the marked place. */
export function knownRock(state: State, seat: number, id: number | null): Rock | undefined {
  const find = state.corps[seat].finds.find((f) => f.rock === id);
  if (!find || find.live) return find && rockOf(state, find.rock);
  const { rock, kind, x, y, heading, pivot, shape } = find;
  return { id: rock, kind, x, y, heading, vx: 0, vy: 0, spin: 0, moved: find.seen, pivot, rows: shape ?? [], odd: {}, revision: 0 };
}

/** Lifts the fog from tiles whose middle is in sight. */
function lift(corp: Corp, eyes: readonly Eye[], radius: number) {
  const size = fogRows(radius);
  const middle = (i: number) => i * FOG_TILE - radius + FOG_TILE / 2;
  for (let row = 0; row < size; row++) {
    const y = middle(row);
    const near = eyes.filter((e) => Math.abs(e.y - y) <= e.range);
    if (!near.length || !corp.fog[row].includes('0')) continue;
    let line = '';
    for (let column = 0; column < size; column++) {
      const x = middle(column);
      line +=
        corp.fog[row][column] === '1' || near.some((e) => distance(e.x, e.y, x, y) <= e.range) ? '1' : '0';
    }
    corp.fog[row] = line;
  }
}
