import { distance } from '../shared';
import { total } from './bag';
import { defOf, planOf, working } from './hull';
import { notify } from './notices';
import { BARE_SIGHT, FOG_TILE, MAP_RADIUS } from './rules';
import type { Corp, Deposit, Hull, State } from './state';

const FIRST_CONTACT = 1001;
/** A rival that has been out of sight this long is worth a new notice. */
const FORGET = 600;

export const sightOf = (hull: Hull) => {
  let best = BARE_SIGHT;
  for (const part of hull.parts) {
    const { sight } = defOf(part);
    if (sight && sight > best && working(part) && part.energy > 0) best = sight;
  }
  return best;
};
export const fogRows = () => Math.ceil((2 * MAP_RADIUS) / FOG_TILE);

export function runSight(state: State, all = false) {
  if (state.tick % 2 && !all) return;
  const { depot } = state.world;
  for (const corp of state.corps) {
    const eyes = state.hulls
      .filter((h) => h.owner === corp.seat)
      .map((h) => ({ x: h.x, y: h.y, range: sightOf(h) }));
    const sees = (x: number, y: number, radius: number) =>
      eyes.some((e) => distance(e.x, e.y, x, y) <= e.range + radius);
    if (all || state.tick % 10 === 0) lift(corp, eyes);

    for (const hull of state.hulls) {
      if (hull.owner === corp.seat) continue;
      const radius = planOf(hull).shell;
      // The exchange is public, so everyone sees who is there. Nobody sees a mere plan.
      const visible =
        (distance(hull.x, hull.y, depot.x, depot.y) <= depot.safe || sees(hull.x, hull.y, radius)) &&
        hull.parts.some((p) => p.phase !== 'planned' || total(p.made));
      let contact = corp.contacts.find((c) => c.hull === hull.id);
      if (!visible) {
        if (contact) contact.live = false;
        continue;
      }
      if (!contact) {
        contact = {
          id: FIRST_CONTACT + corp.nextContact++,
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
            ship: contact.id,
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

    for (const deposit of state.deposits) {
      const find = corp.finds.find((f) => f.deposit === deposit.id);
      if (sees(deposit.x, deposit.y, deposit.radius)) discover(state, corp, deposit, true);
      else if (find) find.live = false;
    }
    corp.finds = corp.finds.filter((find) => {
      if (state.deposits.some((d) => d.id === find.deposit)) return true;
      if (find.live) return false;
      // The rock is gone, but this player has not looked yet.
      const passed = (state.tick - find.at) / 10;
      const x = find.x + find.vx * passed,
        y = find.y + find.vy * passed;
      return !(find.leaves !== null && state.tick >= find.leaves) && !sees(x, y, 0);
    });
  }
}

/** Records what a corporation knows about a deposit right now. */
export function discover(state: State, corp: Corp, deposit: Deposit, live: boolean) {
  let find = corp.finds.find((f) => f.deposit === deposit.id);
  if (!find) {
    find = {
      id: corp.nextFind++,
      deposit: deposit.id,
      kind: deposit.kind,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      at: 0,
      radius: 0,
      stock: [],
      seen: 0,
      live,
      leaves: null,
    };
    corp.finds.push(find);
  }
  find.x = deposit.x;
  find.y = deposit.y;
  find.vx = deposit.vx;
  find.vy = deposit.vy;
  find.at = state.tick;
  find.radius = deposit.radius;
  find.stock = [...deposit.stock];
  find.seen = state.tick;
  find.live = live;
  find.leaves = deposit.leaves;
  return find;
}

/** Lifts the fog from tiles whose middle is in sight. */
function lift(corp: Corp, eyes: { x: number; y: number; range: number }[]) {
  const size = fogRows();
  const middle = (i: number) => i * FOG_TILE - MAP_RADIUS + FOG_TILE / 2;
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
