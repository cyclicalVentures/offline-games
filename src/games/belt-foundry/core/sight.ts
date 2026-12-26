import { BARE_SIGHT, distance } from '../shared';
import { defOf, planOf } from './hull';
import { notify } from './notices';
import { rockShape } from './physics';
import { oresIn } from './rocks';
import { FOG_TILE } from './rules';
import { operating } from './staff';
import type { Corp, Find, Hull, Rock, State } from './state';

/** A rival that has been out of sight this long is worth a new notice. */
const FORGET = 600;

export const sightOf = (state: State, hull: Hull) => {
  let best = hull.parts.length ? BARE_SIGHT : 0;
  for (const part of planOf(hull).powered) {
    const { sight } = defOf(part);
    if (sight && sight > best && operating(state, part)) best = sight;
  }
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
  const { depot } = state.world;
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
        (distance(hull.x, hull.y, depot.x, depot.y) <= depot.safe || sees(hull.x, hull.y, radius)) &&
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
        if (find?.live) lose(find, rock);
      }
    }
    corp.finds = corp.finds.filter((find) => {
      if (state.rocks.some((r) => r.id === find.rock)) return true;
      // The rock is gone, but this player may not have looked yet.
      return !find.live && !sees(find.x, find.y, 0);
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
  return find;
}
/** The last look at a rock, before it goes out of sight. */
function lose(find: Find, rock: Rock) {
  find.live = false;
  find.ores = oresIn(rock);
  find.shape = masked(rock.rows);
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
