/** PLACEHOLDER by Mercury until the original of Astra in `../art` takes its place, see `../README.md`. Do not polish. */
import { LOCKER_SPOTS, MODULES, boxOf, type OwnModuleView } from '../../../shared';
import type { Pen } from '../../atlas';
import { Shop } from '../../metal';
import { balls } from './people';
import { bar, counter, crops, cubicleDoor, lockerSuit, platform } from './rooms';

/** Ticks that a platform takes to reach a level it has not been on, only for the eye. */
const RISE = 6;
const lifts = new Map<string, { at: number; from: number; to: number; since: number }>();

/**
 * What is really in a room of a colony match: meals on the counter, suits in the lockers, plants as large as the food that
 * waits, a door that is shut, balls in the air and the lift on its way. The pen is on the ship. Only for rooms of your own.
 */
export function furnish(c: Pen, m: OwnModuleView, s: number, tick: number, suits: readonly boolean[] = []) {
  const { living } = m;
  if (!living && !m.storage?.lift) return;
  const { w, h } = MODULES[m.type],
    b = boxOf(m);
  c.save();
  c.translate((m.x + b.w / 2) * s, (m.y + b.h / 2) * s);
  c.rotate((m.rot * Math.PI) / 2);
  c.scale(s / 100, s / 100);
  c.translate(-w * 50, -h * 50);
  const p = new Shop(c);
  const stock = m.input?.stock ?? {};
  switch (m.type) {
    case 'cabin':
      // An empty hook tells that somebody wears it right now.
      LOCKER_SPOTS.forEach((spot, i) => !suits[i] && lockerSuit(p, spot));
      break;
    case 'cafeteria':
      counter(p, stock.food ?? 0, (stock.water ?? 0) + (living?.opened ?? 0));
      break;
    case 'bathroom':
      cubicleDoor(p, living?.users?.some((u) => u !== null) ?? false);
      break;
    case 'recHall':
      if ((living?.users?.[3] ?? null) === null) bar(p);
      balls(c, (living?.users ?? []).map((u) => u !== null), tick);
      break;
    case 'greenhouse': {
      const lit = m.status.state === 'running';
      const most = MODULES.greenhouse.shelf!.food!;
      // The water in the opened barrel runs out as the plants grow, and what is ripe waits on the bed.
      crops(p, (m.output?.food ?? 0) >= most ? 0.98 : 1 - (living?.opened ?? 0), lit, tick);
      break;
    }
    case 'denseStorage': {
      const { lift } = m.storage!,
        { levels } = MODULES.denseStorage.storage!.lift!;
      const busy = !!lift && lift.until > tick;
      platform(p, ride(m, busy, levels, tick), busy, levels);
    }
  }
  c.restore();
}
/** It is somewhere above while a bot rides it, and comes down again after that. */
function ride(m: OwnModuleView, busy: boolean, levels: number, tick: number) {
  const key = m.x + '/' + m.y + '/' + m.rot;
  let r = lifts.get(key);
  if (!r) lifts.set(key, (r = { at: 0, from: 0, to: 0, since: tick }));
  const until = m.storage!.lift?.until ?? 0;
  // The host tells when a ride ends, and longer rides go higher.
  const { first, each } = MODULES.denseStorage.storage!.lift!;
  const left = Math.max(0, until - tick) / 10;
  const goal = busy ? Math.min(levels - 1, Math.max(0, (left - first / 2) / each)) : 0;
  if (Math.abs(goal - r.to) > 0.5 || tick < r.since) r = { at: r.at, from: r.at, to: goal, since: tick };
  const part = Math.min(1, Math.max(0, (tick - r.since) / RISE));
  r.at = r.from + (r.to - r.from) * part * (2 - part);
  lifts.set(key, r);
  return r.at;
}
