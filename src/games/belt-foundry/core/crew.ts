import {
  CELL,
  PACKET,
  PRESET_PRIORITIES,
  STACK,
  GOODS,
  bomOf,
  distance,
  ticks,
  toWorld,
  cellOf,
  isProject,
  type Task,
} from '../shared';
import { BATCHES, KINDS, STEEL, bag, pour, total, type Bag } from './bag';
import { jettison, remove } from './debris';
import {
  accessOf,
  beside,
  cargoOf,
  changed,
  defOf,
  doorstep,
  hasCommand,
  holdSpace,
  hullOf,
  isCommand,
  linksOf,
  meter,
  numberOf,
  partOf,
  planOf,
  sound,
} from './hull';
import { notify } from './notices';
import {
  FAR,
  accessNodes,
  depotWays,
  doorsNear,
  inReach,
  nodeKey,
  nodeOf,
  spotPart,
  stepsBetween,
  stepsTo,
  touchesAssist,
  walkwaysOf,
  type Walkways,
} from './paths';
import { AGEING, BATCHES_KEPT, ENGAGED, HANDLE, MAX_AGEING, ORE_BIN, OUTSIDE, SUPPORT, WALK } from './rules';
import type { Corp, Factory, Hull, Job, Part, Spot, State, Worker } from './state';

/** Something robots could do now, before anyone has taken it. */
export interface Need {
  key: string;
  kind: Job['kind'];
  task: Task;
  hull: Hull;
  good: number | null;
  /** Units or energy still wanted, beyond what is on its way. */
  n: number;
  /** One fixed place, or null for the nearest that fits. */
  from: Spot | null;
  to: Spot | null;
  /** For a load without a fixed source or target: the hull it must come from or go to. */
  fromHull: Hull | null;
  toHull: Hull | null;
  priority: number;
  urgent: boolean;
  since: number;
  transfer: Job['transfer'];
}

/** What robots on a job will still take away or bring. Always worked out from their jobs. */
export interface Claims {
  out: Map<number, Bag>;
  into: Map<number, Bag>;
  packetsOut: Map<number, number>;
  packetsIn: Map<number, number>;
  labour: Set<number>;
  depotOut: Bag;
  depotIn: number;
  transfers: Map<number, { load: Bag; unload: Bag }>;
}
const at = (spot: { hull: number; part: number }) => nodeKey(spot.hull, spot.part);
const none = bag();
const bagIn = (map: Map<number, Bag>, key: number) => {
  let found = map.get(key);
  if (!found) map.set(key, (found = bag()));
  return found;
};
const more = (map: Map<number, number>, key: number, n: number) => map.set(key, (map.get(key) ?? 0) + n);

export function claimsOf(corp: Corp): Claims {
  const claims: Claims = {
    out: new Map(),
    into: new Map(),
    packetsOut: new Map(),
    packetsIn: new Map(),
    labour: new Set(),
    depotOut: bag(),
    depotIn: 0,
    transfers: new Map(),
  };
  for (const { job } of corp.workers) if (job) claim(claims, job);
  return claims;
}
function claim(claims: Claims, job: Job) {
  const before = job.step === 'toSource' || job.step === 'loading';
  if (job.kind === 'labour') {
    if (job.to !== 'depot') claims.labour.add(at(job.to));
  } else if (job.kind === 'energy') {
    if (before && job.from && job.from !== 'depot') more(claims.packetsOut, at(job.from), job.n);
    if (job.to !== 'depot') more(claims.packetsIn, at(job.to), job.n);
  } else {
    const good = job.good!;
    if (before && job.from === 'depot') claims.depotOut[good] += job.n;
    else if (before && job.from)
      bagIn(claims.out, at(job.from as { hull: number; part: number }))[good] += job.n;
    if (job.to === 'depot') claims.depotIn += job.n;
    else bagIn(claims.into, at(job.to))[good] += job.n;
    if (job.transfer) {
      const { id, load } = job.transfer;
      let moving = claims.transfers.get(id);
      if (!moving) claims.transfers.set(id, (moving = { load: bag(), unload: bag() }));
      moving[load ? 'load' : 'unload'][good] += job.n;
    }
  }
}

const priorityOf = (hull: Hull, task: Task, part?: Part) =>
  part?.priority ?? hull.priorities[task] ?? PRESET_PRIORITIES[hull.preset][task];
/** In a fight, or fired at a moment ago. */
export const engaged = (state: State, hull: Hull) =>
  !!hull.target || (!!hull.provoked && state.tick - hull.provoked.tick < ENGAGED);

/** Units robots may take out of a part's bins right now. */
export function takeable(part: Part, good: number): number {
  if (part.phase === 'removing') {
    const loose = (part.hold?.[good] ?? 0) + (part.input?.[good] ?? 0) + (part.output?.[good] ?? 0);
    return loose + (taken(part) ? part.made[good] : 0);
  }
  if (part.phase !== 'built') return 0;
  if (part.hold) return part.hold[good];
  let n = part.output?.[good] ?? 0;
  if (part.input && part.factory && !needsInput(part, good)) n += part.input[good];
  return n;
}
/** Dismantling work is done, so only its materials are left. */
export const taken = (part: Part) => part.phase === 'removing' && part.work >= defOf(part).work * 5;
const needsInput = (part: Part, good: number) =>
  part.factory!.good !== null && BATCHES[part.factory!.good]!.inputs[good] > 0;

function takeFrom(part: Part, good: number, want: number): number {
  let left = Math.min(want, takeable(part, good));
  const got = left;
  for (const bin of [part.hold, part.output, part.input, taken(part) ? part.made : null]) {
    if (!bin || !left) continue;
    if (bin === part.input && part.phase === 'built' && needsInput(part, good)) continue;
    const n = Math.min(left, bin[good]);
    bin[good] -= n;
    left -= n;
  }
  return got - left;
}

/** Ingredients a factory likes to keep on hand. */
export function wanted(part: Part, good: number): number {
  const { factory } = part;
  if (!factory || factory.good === null) return 0;
  const need = BATCHES[factory.good]!.inputs[good] * defOf(part).factory!.scale;
  return need && Math.max(need * BATCHES_KEPT, STACK);
}
/** True while the recipe's stock limit leaves nothing to do. */
export function limited(state: State, hull: Hull, part: Part): boolean {
  const { factory } = part;
  if (!factory || factory.good === null || factory.limit === null) return false;
  let have = state.accounts[hull.owner].stock[factory.good];
  for (const p of hull.parts) have += (p.hold?.[factory.good] ?? 0) + (p.output?.[factory.good] ?? 0);
  return have >= factory.limit;
}

/** Every request on one set of linked hulls that no robot has taken yet. */
export function needsOf(state: State, corp: Corp, ways: Walkways, claims: Claims): Need[] {
  const needs: Need[] = [];
  const add = (
    hull: Hull,
    task: Task,
    kind: Job['kind'],
    good: number | null,
    n: number,
    rest: Partial<Need> & { part?: Part; id?: string },
  ) => {
    if (n <= 0) return;
    const { part, id, ...more } = rest;
    const key = hull.id + task[0] + task[1] + (part?.id ?? 'x') + kind[0] + (good ?? '') + (id ?? '');
    const since = corp.waits[key] ?? state.tick;
    let priority = priorityOf(hull, task, part);
    // Guns and shields come first in a fight, unless the player decided otherwise.
    if (part && part.priority === null && defOf(part).group === 'combat' && engaged(state, hull))
      priority = Math.max(priority, SUPPORT);
    needs.push({
      key,
      kind,
      task,
      hull,
      good,
      n,
      from: null,
      to: null,
      fromHull: null,
      toHull: null,
      priority: priority + Math.min(MAX_AGEING, Math.floor((state.tick - since) / AGEING)),
      urgent: false,
      since,
      transfer: null,
      ...more,
    });
  };
  const nearDepot = depotWays(state, ways).exits.length > 0;
  const account = state.accounts[corp.seat];
  // Building materials go to modules in the order they were planned.
  const spare = bag();
  // What arms and factories have ready goes to a hold first, unless a lost command module needs it.
  const fresh = bag();
  let sites = false;
  for (const hull of ways.hulls)
    for (const part of hull.parts) {
      if (part.phase === 'built' && (part.hold || part.output))
        for (let g = 0; g < KINDS; g++)
          (part.hold ? spare : fresh)[g] +=
            takeable(part, g) - (claims.out.get(at({ hull: hull.id, part: part.id }))?.[g] ?? 0);
      if (part.phase === 'planned' || part.hp < defOf(part).integrity) sites = true;
    }
  if (sites && nearDepot)
    for (let g = 0; g < KINDS; g++) spare[g] += account.stock[g] - account.held[g] - claims.depotOut[g];

  for (const hull of ways.hulls) {
    const planned: Part[] = [];
    for (const part of hull.parts) {
      const def = defOf(part);
      const spot = { hull: hull.id, part: part.id };
      const key = at(spot);
      const into = claims.into.get(key) ?? none;
      const out = claims.out.get(key) ?? none;
      if (part.phase === 'planned') {
        planned.push(part);
        continue;
      }
      if (part.phase === 'removing') {
        let left = 0;
        for (let g = 0; g < KINDS; g++) {
          const n = takeable(part, g);
          left += n;
          add(hull, 'build', 'goods', g, n - out[g], { part, from: spot, toHull: hull });
        }
        if (!taken(part) && !left && !claims.labour.has(key) && detachable(state, hull, part))
          add(hull, 'build', 'labour', null, 1, { part, to: spot });
        continue;
      }
      if (part.hp < def.integrity) {
        const command = isCommand(part);
        const bom = bag(bomOf(part.type, state.project));
        for (let g = 0; g < KINDS; g++) {
          const n = Math.min(bom[g] - part.made[g] - into[g], spare[g]);
          if (n > 0) spare[g] -= n;
          add(hull, 'repair', 'goods', g, n, { part, to: spot, urgent: command });
        }
        if (part.hp < repairable(state, part) && !claims.labour.has(key))
          add(hull, 'repair', 'labour', null, 1, { part, to: spot, urgent: command });
      }
      if (!sound(part)) continue;
      if (def.energy && part.on) {
        const { store } = def.energy;
        const short = store - part.energy - (claims.packetsIn.get(key) ?? 0);
        const command = isCommand(part);
        if (short >= Math.min(PACKET, store / 2))
          add(hull, 'energy', 'energy', null, short, {
            part,
            to: spot,
            urgent: command && part.energy < 60,
          });
      }
      if (def.capacitor && part.on) {
        const short = def.capacitor.store - part.energy - (claims.packetsIn.get(key) ?? 0);
        if (short >= PACKET) add(hull, 'charge', 'energy', null, short, { part, to: spot });
      }
      if (def.weapon?.bin && part.on) {
        const short = def.weapon.bin - part.input![STEEL] - into[STEEL];
        if (short >= Math.min(STACK, def.weapon.bin / 2))
          add(hull, 'ammo', 'goods', STEEL, short, { part, to: spot });
      }
      if (part.factory) {
        const { good, left, next, retool } = part.factory;
        const busy = part.on && good !== null && !next && !retool && !limited(state, hull, part);
        const batch = good === null ? none : BATCHES[good]!.inputs;
        for (let g = 0; g < KINDS; g++) {
          if (busy && batch[g]) {
            const short = wanted(part, g) - part.input![g] - into[g];
            if (short >= STACK || part.input![g] + into[g] <= batch[g] * def.factory!.scale)
              add(hull, 'supply', 'goods', g, short, { part, to: spot });
          }
          const ready = takeable(part, g) - out[g];
          if (ready >= STACK || (ready > 0 && (g !== good || !left)))
            add(hull, 'clear', 'goods', g, ready, { part, from: spot, toHull: hull });
        }
      }
      if (def.mining) {
        // A wreck gives a little of everything, so a full bin may hold no full load of anything.
        const rest = total(part.output!) >= ORE_BIN || !digging(state, hull, part);
        for (let g = 0; g < KINDS; g++) {
          const ready = takeable(part, g) - out[g];
          if (ready >= STACK || (ready > 0 && rest))
            add(hull, 'clear', 'goods', g, ready, { part, from: spot, toHull: hull });
        }
      }
    }

    // Nothing matters more to a ship that lost its command module.
    const lost = !hull.building && planned.some(isCommand) && !hasCommand(hull);
    const first = (part: Part) => (lost && isCommand(part) ? 100 : 0) + priorityOf(hull, 'build', part);
    planned.sort((a, b) => first(b) - first(a));
    for (const part of planned) {
      if (!accessNodes(state, ways, hull, part).length) continue;
      const spot = { hull: hull.id, part: part.id };
      const into = claims.into.get(at(spot)) ?? none;
      const bom = bag(bomOf(part.type, state.project));
      const urgent = lost && isCommand(part);
      let missing = 0;
      for (let g = 0; g < KINDS; g++) {
        const short = bom[g] - part.made[g];
        missing += short;
        const n = Math.min(short - into[g], spare[g] + (urgent ? fresh[g] : 0));
        if (n > 0) spare[g] -= n;
        add(hull, 'build', 'goods', g, n, { part, to: spot, urgent });
      }
      if (!missing && !claims.labour.has(at(spot)))
        add(hull, 'build', 'labour', null, 1, { part, to: spot, urgent });
    }

    if (hull.leaving === null) shipments(state, ways, hull, claims, nearDepot, add);
  }
  return needs;
}

/**
 * Walkways come apart after everything they serve, from the outside in, so a
 * larger dismantling job never cuts itself off half way.
 */
function detachable(state: State, hull: Hull, part: Part): boolean {
  if (!defOf(part).walk) return true;
  const others = hull.parts.filter((p) => p.phase === 'removing' && p !== part);
  if (!others.length) return true;
  if (others.some((p) => !defOf(p).walk)) return false;
  // The airlock a foundation hangs on goes last of all, from the other side.
  const moored = linksOf(state, hull).map((l) => (l.a.hull === hull.id ? l.a.part : l.b.part));
  if (moored.includes(part.id)) return false;
  // The largest walkway left must still touch every other part that has to go.
  const rest = new Set(planOf(hull).walk.filter((cell) => cell !== part.id));
  let main = new Set<number>();
  for (const start of rest) {
    const found = new Set([start]);
    for (const cell of found)
      for (let d = 0; d < 4; d++) if (rest.has(beside(cell, d))) found.add(beside(cell, d));
    if (found.size > main.size) main = found;
    for (const cell of found) rest.delete(cell);
  }
  return others.every(
    (p) => (moored.includes(p.id) && main.has(p.id)) || accessOf(hull, p).some((cell) => main.has(cell)),
  );
}

/** Transfers and standing cargo rules. */
function shipments(
  state: State,
  ways: Walkways,
  hull: Hull,
  claims: Claims,
  nearDepot: boolean,
  add: (
    h: Hull,
    t: Task,
    k: Job['kind'],
    g: number,
    n: number,
    rest: Partial<Need> & { id?: string },
  ) => void,
) {
  for (const transfer of hull.transfers) {
    const other = transfer.with === 'depot' ? null : hullOf(state, transfer.with);
    if (transfer.with === 'depot' ? !nearDepot : !other || !ways.hulls.includes(other)) continue;
    const moving = claims.transfers.get(transfer.id);
    for (let g = 0; g < KINDS; g++) {
      add(hull, 'transfer', 'goods', g, transfer.load[g] - (moving?.load[g] ?? 0), {
        id: 'l' + transfer.id,
        from: other ? null : 'depot',
        fromHull: other,
        toHull: hull,
        transfer: { id: transfer.id, load: true },
      });
      add(hull, 'transfer', 'goods', g, transfer.unload[g] - (moving?.unload[g] ?? 0), {
        id: 'u' + transfer.id,
        fromHull: hull,
        to: other ? null : 'depot',
        toHull: other,
        transfer: { id: transfer.id, load: false },
      });
    }
  }
  if (!nearDepot || !hull.rules.length) return;
  const cargo = cargoOf(hull);
  for (const { good, min, max } of hull.rules) {
    let coming = 0,
      going = 0;
    for (const part of planOf(hull).holds) {
      const key = at({ hull: hull.id, part: part.id });
      coming += claims.into.get(key)?.[good] ?? 0;
      going += claims.out.get(key)?.[good] ?? 0;
    }
    const have = cargo[good] + coming - going;
    if (min !== null && have < min)
      add(hull, 'transfer', 'goods', good, min - have, { id: 'min', from: 'depot', toHull: hull });
    if (max !== null && have > max)
      add(hull, 'transfer', 'goods', good, have - max, { id: 'max', fromHull: hull, to: 'depot' });
  }
}

/** Strength the materials still in a damaged part can support. */
export function repairable(state: State, part: Part): number {
  const def = defOf(part);
  const all = total(bag(bomOf(part.type, state.project)));
  const have = total(part.made);
  if (have >= all) return def.integrity;
  // The other side of `shed`, which drops half the materials by the time all strength is gone.
  return Math.max(1, Math.floor((def.integrity * (2 * have - all)) / all));
}
const digging = (state: State, hull: Hull, part: Part) =>
  hull.mining !== null && part.on && part.energy > 0 && state.deposits.some((d) => d.id === hull.mining);

interface Choice {
  worker: Worker;
  from: Spot | null;
  to: Spot;
  n: number;
  cost: number;
}
export type Blocked = 'noRobot' | 'noStock' | 'noRoom' | 'noEnergy' | 'unreachable';

/** Finds the cheapest robot, source and target for a need, or says what is missing. */
export function choose(
  state: State,
  corp: Corp,
  ways: Walkways,
  claims: Claims,
  need: Need,
  idle: readonly Worker[],
): Choice | Blocked {
  const depot = depotWays(state, ways);
  const account = state.accounts[corp.seat];
  const spare = (hull: Hull, part: Part, good: number) =>
    takeable(part, good) - (claims.out.get(nodeKey(hull.id, part.id))?.[good] ?? 0);
  const room = (hull: Hull, part: Part) =>
    holdSpace(part) - total(claims.into.get(nodeKey(hull.id, part.id)) ?? none);

  // Where it can end up.
  const targets: { spot: Spot; steps: Int32Array; most: number }[] = [];
  const depotRoom = account.capacity - total(account.stock) - account.incoming - claims.depotIn;
  if (need.to === 'depot') {
    if (depotRoom <= 0) return 'noRoom';
    targets.push({ spot: 'depot', steps: depot.steps, most: depotRoom });
  } else if (need.to) {
    const spot = spotPart(state, need.to);
    if (!spot) return 'unreachable';
    targets.push({ spot: need.to, steps: stepsTo(state, ways, spot.hull, spot.part), most: need.n });
  } else {
    const holdsOf = (hull: Hull) => {
      for (const part of planOf(hull).holds) {
        const most = sound(part) ? room(hull, part) : 0;
        if (most > 0)
          targets.push({
            spot: { hull: hull.id, part: part.id },
            steps: stepsTo(state, ways, hull, part),
            most,
          });
      }
    };
    holdsOf(need.toHull!);
    // What comes off a module goes next door, or to the depot, when its own ship has no room for it.
    if (!targets.length && need.task === 'build') {
      for (const hull of ways.hulls) if (hull !== need.toHull) holdsOf(hull);
      if (!targets.length && depot.exits.length && depotRoom > 0)
        targets.push({ spot: 'depot', steps: depot.steps, most: depotRoom });
    }
    if (!targets.length) return 'noRoom';
  }

  let best: Choice | null = null;
  let reason: Blocked = need.kind === 'energy' ? 'noEnergy' : 'noStock';
  const consider = (
    from: Spot | null,
    amount: number,
    reach: (w: Worker) => number,
    onward: (steps: Int32Array) => number,
  ) => {
    let to: (typeof targets)[number] | null = null,
      far = FAR;
    for (const target of targets) {
      const d = onward(target.steps);
      if (d < far) {
        far = d;
        to = target;
      }
    }
    if (!to) {
      reason = 'unreachable';
      return;
    }
    let who: Worker | null = null,
      near = FAR;
    for (const worker of idle) {
      const d = reach(worker);
      if (d < near) {
        near = d;
        who = worker;
      }
    }
    if (!who) {
      if (reason !== 'unreachable' || !idle.length) reason = 'noRobot';
      return;
    }
    const n = Math.min(amount, to.most, need.n, need.kind === 'energy' ? PACKET : STACK);
    if (n > 0 && (!best || near + far < best.cost))
      best = { worker: who, from, to: to.spot, n, cost: near + far };
  };
  const walk = (steps: Int32Array) => (w: Worker) => {
    if (w.atDepot) return FAR;
    const node = nodeOf(ways, w.hull, w.cell);
    return node === undefined ? FAR : steps[node];
  };

  if (need.kind === 'labour') {
    const [target] = targets;
    if (target.steps.every((n) => n >= FAR)) return 'unreachable';
    consider(null, 1, walk(target.steps), () => 0);
  } else if (need.from === 'depot') {
    const amount = account.stock[need.good!] - account.held[need.good!] - claims.depotOut[need.good!];
    if (amount > 0)
      consider(
        'depot',
        amount,
        (w) => (w.atDepot ? 0 : walk(depot.steps)(w)),
        (steps) => Math.min(FAR, ...depot.exits.map((e) => e.steps + steps[e.node])),
      );
  } else {
    const from = (hull: Hull, part: Part, amount: number) => {
      if (amount <= 0) return;
      const steps = stepsTo(state, ways, hull, part);
      consider({ hull: hull.id, part: part.id }, amount, walk(steps), (onward) =>
        stepsBetween(state, ways, { hull, part }, onward),
      );
    };
    if (need.from) {
      const spot = spotPart(state, need.from);
      if (spot) from(spot.hull, spot.part, spare(spot.hull, spot.part, need.good!));
    } else
      for (const hull of need.fromHull ? [need.fromHull] : ways.hulls) {
        if (need.kind === 'energy') {
          for (const part of hull.parts) {
            const def = defOf(part);
            if (!sound(part) || !(def.reactor || (def.capacitor && need.task !== 'charge'))) continue;
            const amount = part.energy - (claims.packetsOut.get(nodeKey(hull.id, part.id)) ?? 0);
            if (amount >= Math.min(need.n, PACKET) || (need.urgent && amount > 0)) from(hull, part, amount);
          }
          continue;
        }
        // Other ships and the depot only get what a standing rule does not hold back.
        let free = Infinity;
        if (need.fromHull || hull !== need.hull) {
          free = cargoOf(hull)[need.good!] - (hull.rules.find((r) => r.good === need.good)?.min ?? 0);
          for (const part of planOf(hull).holds)
            free -= claims.out.get(nodeKey(hull.id, part.id))?.[need.good!] ?? 0;
        }
        for (const part of hull.parts) {
          if (part.phase !== 'built' || !(part.hold || part.output) || !sound(part)) continue;
          from(hull, part, Math.min(part.hold ? free : Infinity, spare(hull, part, need.good!)));
        }
      }
    // Builders may fetch bought parts straight from the depot.
    if (
      need.kind === 'goods' &&
      (need.task === 'build' || need.task === 'repair') &&
      need.to &&
      need.hull.leaving === null
    ) {
      const amount = account.stock[need.good!] - account.held[need.good!] - claims.depotOut[need.good!];
      if (amount > 0)
        consider(
          'depot',
          amount,
          (w) => (w.atDepot ? 0 : walk(depot.steps)(w)),
          (steps) => Math.min(FAR, ...depot.exits.map((e) => e.steps + steps[e.node])),
        );
    }
  }
  return best ?? reason;
}
/** Hands waiting work to idle robots, best first. */
function assign(state: State, corp: Corp, ways: Walkways, claims: Claims) {
  const near = depotWays(state, ways).exits.length > 0;
  const here = (hull: number) => ways.hulls.some((h) => h.id === hull);
  const crew = corp.workers.filter((w) =>
    w.atDepot ? near && (!w.home || here(w.home)) : !w.out && here(w.hull),
  );
  let idle = crew.filter((w) => !w.job && !w.step && !w.n && !w.packet && !recalled(state, w));
  // Without a free robot, requests still need to age now and then.
  if (!idle.length && (state.tick + ways.hulls[0].id) % 10) return;
  const needs = needsOf(state, corp, ways, claims);
  const waiting = new Set(needs);
  needs.sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.priority - a.priority || a.since - b.since);
  for (let start = 0; start < needs.length && idle.length;) {
    let end = start;
    while (
      end < needs.length &&
      needs[end].urgent === needs[start].urgent &&
      needs[end].priority === needs[start].priority
    )
      end++;
    const tier = needs.slice(start, end);
    start = end;
    while (idle.length && tier.length) {
      let pick = -1,
        best: Choice | null = null;
      for (let i = tier.length - 1; i >= 0; i--) {
        const found = choose(state, corp, ways, claims, tier[i], idle);
        if (typeof found === 'string') {
          complain(state, tier[i], found);
          // Nothing assigned later in this pass frees up what it lacks.
          tier.splice(i, 1);
          pick--;
          continue;
        }
        if (!best || found.cost <= best.cost) {
          best = found;
          pick = i;
        }
      }
      if (!best) break;
      const need = tier[pick];
      const { worker, from, to, n } = best as Choice;
      worker.job = {
        kind: need.kind,
        task: need.task,
        good: need.good,
        n,
        from,
        to,
        step: 'toSource',
        wait: 0,
        priority: need.priority,
        urgent: need.urgent,
        since: need.since,
        transfer: need.transfer,
      };
      claim(claims, worker.job);
      idle = idle.filter((w) => w !== worker);
      need.n -= n;
      if (need.n <= 0 || need.kind === 'labour') {
        waiting.delete(need);
        tier.splice(pick, 1);
      }
    }
  }
  if (idle.length) for (const hull of ways.hulls) lacking(state, hull, claims);
  const prefix = new Set(ways.hulls.map((h) => String(h.id)));
  for (const key of Object.keys(corp.waits))
    if (prefix.has(key.slice(0, key.search(/[a-z]/)))) delete corp.waits[key];
  for (const need of waiting) corp.waits[need.key] = need.since;
}

/** How long the same ship stays quiet about the same trouble. */
const QUIET = ticks(120);
/** A module that waits this long for energy will not get it by itself. */
const STARVED = ticks(30);
/** Tells the owner why work cannot go on, when only the owner can change that. */
function complain(state: State, need: Need, why: Blocked) {
  const { owner } = need.hull;
  const ship = numberOf(need.hull);
  if (why === 'noRoom' && need.to === 'depot')
    notify(state, owner, { code: 'depotFull', urgent: false }, QUIET);
  else if (why === 'noRoom') notify(state, owner, { code: 'holdFull', urgent: false, ship }, QUIET);
  else if (why === 'noEnergy' && need.to && need.to !== 'depot' && state.tick - need.since > STARVED)
    notify(state, owner, { code: 'noEnergy', urgent: false, ship, module: need.to.part }, QUIET);
}
/** Robots stand idle while a planned module lacks parts that nobody is bringing. */
function lacking(state: State, hull: Hull, claims: Claims) {
  if (state.tick % 50) return;
  const need = bag();
  for (const part of hull.parts) {
    if (part.phase !== 'planned') continue;
    const into = claims.into.get(nodeKey(hull.id, part.id)) ?? none;
    const bom = bag(bomOf(part.type, state.project));
    for (let g = 0; g < KINDS; g++) need[g] += Math.max(0, bom[g] - part.made[g] - into[g]);
  }
  const n = Math.max(...need);
  if (n)
    notify(
      state,
      hull.owner,
      { code: 'missingParts', urgent: false, ship: numberOf(hull), good: need.indexOf(n), n },
      QUIET,
    );
}

/** Outside with no way back in, out of reach of every ship at the depot. */
export const stranded = (state: State, owner: number, worker: Worker) =>
  !worker.hull && !worker.door && !state.hulls.some((h) => h.owner === owner && inReach(state, h));

/** Its ship is about to leave without it. */
function recalled(state: State, worker: Worker): boolean {
  const home = worker.home ? hullOf(state, worker.home) : undefined;
  if (home && home.leaving !== null && (worker.atDepot || worker.hull !== home.id)) return true;
  const here = worker.hull ? hullOf(state, worker.hull) : undefined;
  return !!here && here.leaving !== null && here !== home && !!home && worker.hull !== worker.home;
}

const moveSteps = (
  worker: Worker,
  ways: Walkways,
  steps: Int32Array,
  busy: Uint8Array,
): 'there' | 'walking' | 'waiting' | 'lost' => {
  const node = nodeOf(ways, worker.hull, worker.cell);
  if (node === undefined || steps[node] >= FAR) return 'lost';
  const left = steps[node];
  if (!left) return 'there';
  for (let d = 0; d < 5; d++) {
    const to = ways.next[node * 5 + d];
    if (to < 0 || steps[to] !== left - 1 || busy[node * 5 + d]) continue;
    busy[node * 5 + d] = 1;
    worker.way = d;
    worker.toHull = ways.cells[to].hull.id;
    worker.toCell = ways.cells[to].cell;
    worker.step = WALK;
    return 'walking';
  }
  return 'waiting';
};

export function runCrew(state: State) {
  const all = walkwaysOf(state);
  for (const corp of state.corps) {
    const groups = all.filter((w) => w.owner === corp.seat);
    const busy = new Map(groups.map((w) => [w, new Uint8Array(w.cells.length * 5)]));
    const where = new Map(groups.flatMap((w) => w.hulls.map((h) => [h.id, w] as const)));
    for (const worker of corp.workers) {
      if (worker.step > 0 && --worker.step === 0) {
        worker.hull = worker.toHull;
        worker.cell = worker.toCell;
      }
      if (!worker.step || worker.out) continue;
      const ways = where.get(worker.hull);
      const node = ways && nodeOf(ways, worker.hull, worker.cell);
      if (node !== undefined) busy.get(ways!)![node * 5 + worker.way] = 1;
    }
    for (const worker of corp.workers) {
      if (worker.step) continue;
      if (worker.out) fly(state, worker, where);
      else if (worker.atDepot) atDepot(state, corp, worker, where);
      else {
        const ways = where.get(worker.hull);
        if (!ways || nodeOf(ways, worker.hull, worker.cell) === undefined) settle(state, worker);
        else aboard(state, corp, worker, ways, busy.get(ways)!);
      }
    }
    const claims = claimsOf(corp);
    for (const ways of groups) {
      unburden(state, corp, ways, claims);
      assign(state, corp, ways, claims);
    }
    corp.workers = corp.workers.filter((w) => !(w.retiring && !w.job && !w.n && !w.packet));
    if (state.tick % 20) continue;
    const lost = corp.workers.filter((w) => w.out && stranded(state, corp.seat, w)).length;
    if (lost) notify(state, corp.seat, { code: 'robotStranded', urgent: false, n: lost }, QUIET);
  }
}

const handling = (state: State, spot: Spot) => {
  const place = spot === 'depot' ? null : spotPart(state, spot);
  return place && touchesAssist(place.hull, place.part) ? Math.ceil(HANDLE / 2) : HANDLE;
};
const quit = (worker: Worker) => {
  worker.job = null;
};

/** One tick for a robot standing on a walkway. */
function aboard(state: State, corp: Corp, worker: Worker, ways: Walkways, busy: Uint8Array) {
  const { job } = worker;
  if (!job) {
    if (recalled(state, worker)) goHome(state, worker, ways, busy);
    return;
  }
  const goal =
    job.kind === 'labour' || job.step === 'carrying' || job.step === 'unloading' || job.step === 'working'
      ? job.to
      : job.from!;
  if (goal === 'depot') {
    const { steps, exits } = depotWays(state, ways);
    const node = nodeOf(ways, worker.hull, worker.cell)!;
    const exit = exits.find((e) => e.node === node && e.steps === steps[node]);
    if (ways.hulls.some((h) => h.leaving !== null)) {
      quit(worker);
      return;
    }
    if (!exit) {
      if (moveSteps(worker, ways, steps, busy) === 'lost') quit(worker);
      return;
    }
    const here = doorstep(exit.hull, exit.part);
    worker.out = { x: Math.round(here.x), y: Math.round(here.y) };
    worker.door = null;
    worker.hull = worker.toHull = 0;
    worker.cell = worker.toCell = 0;
    return;
  }
  const place = spotPart(state, goal);
  if (!place || (job.kind === 'labour' && !labourLeft(state, place.part))) {
    quit(worker);
    return;
  }
  const moved = moveSteps(worker, ways, stepsTo(state, ways, place.hull, place.part), busy);
  if (moved === 'lost') quit(worker);
  if (moved !== 'there') return;
  switch (job.step) {
    case 'toSource':
      if (job.kind === 'labour') {
        job.step = 'working';
        labour(state, worker, place.hull, place.part);
        return;
      }
      job.step = 'loading';
      job.wait = handling(state, goal);
      return;
    case 'loading':
      if (--job.wait > 0) return;
      if (job.kind === 'energy') {
        const n = Math.min(job.n, place.part.energy);
        place.part.energy -= n;
        worker.packet = job.n = n;
      } else {
        const n = takeFrom(place.part, job.good!, job.n);
        worker.n = job.n = n;
        worker.good = n ? job.good : null;
        dismantled(state, place.hull, place.part);
      }
      if (job.n) job.step = 'carrying';
      else quit(worker);
      return;
    case 'carrying':
      job.step = 'unloading';
      job.wait = handling(state, goal);
      return;
    case 'unloading':
      if (--job.wait > 0) return;
      deliver(state, corp, worker, place.hull, place.part);
      return;
    case 'working':
      labour(state, worker, place.hull, place.part);
  }
}

function deliver(state: State, corp: Corp, worker: Worker, hull: Hull, part: Part) {
  const job = worker.job!;
  const def = defOf(part);
  if (job.kind === 'energy') {
    const store = def.energy?.store ?? def.capacitor?.store ?? def.reactor?.store ?? 0;
    const n = part.phase === 'built' ? Math.max(0, Math.min(worker.packet, store - part.energy)) : 0;
    part.energy += n;
    worker.packet -= n;
    meter(hull, state.tick, 'delivered', n);
    quit(worker);
    return;
  }
  const good = job.good!;
  let n = 0;
  if (job.task === 'build' || job.task === 'repair') {
    if (part.phase === 'removing') n = 0;
    else {
      n = Math.min(
        worker.n,
        Math.max(0, (bomOf(part.type, state.project)[GOODS[good]] ?? 0) - part.made[good]),
      );
      part.made[good] += n;
      if (!n && part.hold) n = stow(part, good, worker.n);
    }
  } else if (part.phase === 'built' && part.hold) n = stow(part, good, worker.n);
  else if (part.phase === 'built' && part.input) {
    const most = def.weapon?.bin ?? wanted(part, good);
    n = Math.max(0, Math.min(worker.n, most - part.input[good]));
    part.input[good] += n;
  }
  handOver(corp, state, worker, n);
}
function stow(part: Part, good: number, want: number) {
  const n = Math.max(0, Math.min(want, holdSpace(part)));
  part.hold![good] += n;
  return n;
}
/** Records a delivery and lets go of the job. Anything left stays in the robot's hands. */
function handOver(corp: Corp, state: State, worker: Worker, n: number) {
  const { transfer, good } = worker.job!;
  worker.n -= n;
  if (!worker.n) worker.good = null;
  if (transfer)
    for (const hull of state.hulls) {
      if (hull.owner !== corp.seat) continue;
      const entry = hull.transfers.find((t) => t.id === transfer.id);
      if (!entry) continue;
      const list = transfer.load ? entry.load : entry.unload;
      const counted = Math.min(n, list[good!]);
      list[good!] -= counted;
      entry.moved += counted;
      if (!total(entry.load) && !total(entry.unload))
        hull.transfers = hull.transfers.filter((t) => t !== entry);
    }
  quit(worker);
}

const labourLeft = (state: State, part: Part) =>
  part.phase === 'planned'
    ? total(part.made) >= total(bag(bomOf(part.type, state.project)))
    : part.phase === 'removing'
      ? !taken(part)
      : part.hp < repairable(state, part);

function labour(state: State, worker: Worker, hull: Hull, part: Part) {
  const def = defOf(part);
  if (part.phase === 'built') {
    const worked = sound(part);
    part.hp = Math.min(
      repairable(state, part),
      part.hp + Math.max(1, Math.round(def.integrity / (def.work * 10))),
    );
    if (!worked && sound(part)) changed(state, hull);
    if (!labourLeft(state, part)) quit(worker);
    return;
  }
  part.work++;
  if (part.phase === 'planned' && part.work >= def.work * 10) {
    finish(state, hull, part);
    announce(state, hull, part);
    quit(worker);
  } else if (taken(part)) {
    dismantled(state, hull, part);
    quit(worker);
  }
}

function announce(state: State, hull: Hull, part: Part) {
  const at = { urgent: false, ship: numberOf(hull), module: part.id };
  if (!isProject(part.type)) {
    if (defOf(part).group !== 'structure') notify(state, hull.owner, { code: 'moduleBuilt', ...at });
    return;
  }
  notify(state, hull.owner, { code: 'projectPart', ...at });
  for (const { seat } of state.corps)
    if (seat !== hull.owner)
      notify(state, seat, { code: 'rivalProjectPart', urgent: true, seat: hull.owner });
}
/** Turns a finished site into a working module. */
export function finish(state: State, hull: Hull, part: Part) {
  const def = defOf(part);
  part.phase = 'built';
  part.work = 0;
  part.hp = def.integrity;
  part.on = true;
  prepare(part);
  changed(state, hull);
  if (def.robots) staff(state, hull, part, def.robots);
}
/** Gives a built part the bins its type needs. */
export function prepare(part: Part) {
  const def = defOf(part);
  if (def.hold) part.hold ??= bag();
  if (def.factory || def.weapon?.bin) part.input ??= bag();
  if (def.factory || def.mining) part.output ??= bag();
  if (def.factory) part.factory ??= newFactory();
}
export const newFactory = (): Factory => ({
  good: null,
  next: null,
  limit: null,
  left: 0,
  runs: 1,
  retool: 0,
  recent: Array(12).fill(0),
});

/** Exactly as many robots as the quarters hold. Robots that lost their quarters here move in first. */
function staff(state: State, hull: Hull, bed: Part, count: number) {
  const corp = state.corps[hull.owner];
  const ways = walkwaysOf(state).find((w) => w.hulls.includes(hull))!;
  const lost = corp.workers.filter((w) => !w.home && !w.retiring);
  const near = lost.filter((w) => ways.hulls.some((h) => h.id === w.hull)).slice(0, count);
  for (const worker of near) Object.assign(worker, { home: hull.id, bed: bed.id });
  for (const worker of lost.filter((w) => !near.includes(w)).slice(0, count - near.length))
    worker.retiring = true;
  const [cell] = accessOf(hull, bed);
  if (cell === undefined) return;
  for (let i = near.length; i < count; i++)
    corp.workers.push({
      id: corp.nextWorker++,
      home: hull.id,
      bed: bed.id,
      hull: hull.id,
      cell,
      toHull: hull.id,
      toCell: cell,
      way: 0,
      step: 0,
      out: null,
      door: null,
      atDepot: false,
      good: null,
      n: 0,
      packet: 0,
      job: null,
      retiring: false,
    });
}

/** Clears away a part once robots have carried everything off it. */
function dismantled(state: State, hull: Hull, part: Part) {
  if (
    !taken(part) ||
    total(part.made) ||
    total(part.hold ?? none) ||
    total(part.input ?? none) ||
    total(part.output ?? none)
  )
    return;
  state.ledger.energyLost += part.energy;
  hull.parts = hull.parts.filter((p) => p !== part);
  for (const worker of state.corps[hull.owner].workers)
    if (worker.home === hull.id && worker.bed === part.id)
      Object.assign(worker, { home: 0, bed: 0, retiring: true });
  changed(state, hull);
  if (!hull.parts.length) dissolve(state, hull);
}

/** Breaks up a foundation without a single finished part. Its materials float free. */
export function scrap(state: State, hull: Hull) {
  const loose = bag();
  for (const part of hull.parts) {
    for (const bin of [part.made, part.hold, part.input, part.output]) if (bin) pour(loose, bin);
    state.ledger.energyLost += part.energy;
  }
  jettison(state, hull, loose);
  hull.parts = [];
  changed(state, hull);
  dissolve(state, hull);
}
/** Takes a hull out of the match. Robots still aboard float free and look for another way in. */
export function dissolve(state: State, hull: Hull) {
  for (const worker of state.corps[hull.owner].workers) {
    if (worker.home === hull.id) worker.home = worker.bed = 0;
    if (worker.toHull === hull.id) stay(worker);
    if (worker.hull === hull.id) settle(state, worker);
  }
  remove(state, hull);
}
/** The way ahead is gone, so a robot stays on the cell it was leaving. */
export function stay(worker: Worker) {
  worker.step = 0;
  worker.toHull = worker.hull;
  worker.toCell = worker.cell;
}

/** Finds a place for whatever a robot still holds after its job fell through. */
function unburden(state: State, corp: Corp, ways: Walkways, claims: Claims) {
  for (const worker of corp.workers) {
    if (worker.job || worker.step || (!worker.n && !worker.packet)) continue;
    if (worker.out || !ways.hulls.some((h) => h.id === worker.hull)) continue;
    const node = nodeOf(ways, worker.hull, worker.cell);
    if (node === undefined) continue;
    let to: Spot | null = null,
      near = FAR;
    const consider = (spot: Spot, steps: number) => {
      if (steps < near) {
        near = steps;
        to = spot;
      }
    };
    for (const hull of ways.hulls)
      for (const part of hull.parts) {
        if (!sound(part)) continue;
        const def = defOf(part);
        const key = nodeKey(hull.id, part.id);
        const fits = worker.packet
          ? (def.energy?.store ?? def.capacitor?.store ?? def.reactor?.store ?? 0) -
              part.energy -
              (claims.packetsIn.get(key) ?? 0) >=
            worker.packet
          : !!part.hold && holdSpace(part) - total(claims.into.get(key) ?? none) > 0;
        if (fits) consider({ hull: hull.id, part: part.id }, stepsTo(state, ways, hull, part)[node]);
      }
    const account = state.accounts[corp.seat];
    if (
      !to &&
      worker.n &&
      account.capacity - total(account.stock) - account.incoming - claims.depotIn >= worker.n
    )
      consider('depot', depotWays(state, ways).steps[node]);
    if (!to) continue;
    worker.job = {
      kind: worker.packet ? 'energy' : 'goods',
      task: 'clear',
      good: worker.packet ? null : worker.good,
      n: worker.packet || worker.n,
      from: null,
      to,
      step: 'carrying',
      wait: 0,
      priority: 5,
      urgent: false,
      since: state.tick,
      transfer: null,
    };
    claim(claims, worker.job);
  }
}

function goHome(state: State, worker: Worker, ways: Walkways, busy: Uint8Array) {
  const home = hullOf(state, worker.home);
  const bed = home && partOf(home, worker.bed);
  if (home && bed && worker.hull !== home.id && ways.hulls.includes(home))
    moveSteps(worker, ways, stepsTo(state, ways, home, bed), busy);
}

/** The best airlock to come back through, for a job aboard or just to get home. */
function doorFor(state: State, worker: Worker, where: Map<number, Walkways>) {
  const { job } = worker;
  const inside =
    job && job.to !== 'depot' && job.step !== 'toSource' && job.step !== 'loading'
      ? spotPart(state, job.to)
      : null;
  const home = worker.home ? hullOf(state, worker.home) : undefined;
  const { depot } = state.world;
  const from = worker.out ?? depot;
  // Robots without a home, or adrift far from the depot, take any door of their company.
  const anywhere = distance(from.x, from.y, depot.x, depot.y) > depot.safe;
  const wanted = anywhere ? undefined : (inside?.hull ?? home);
  let best: { hull: number; part: number } | null = null,
    near = FAR;
  for (const ways of new Set(where.values())) {
    if (wanted && !ways.hulls.includes(wanted)) continue;
    const steps =
      inside && ways.hulls.includes(inside.hull) ? stepsTo(state, ways, inside.hull, inside.part) : null;
    for (const exit of exits(state, ways, worker)) {
      const door = doorstep(exit.hull, exit.part);
      const far =
        Math.ceil(distance(from.x, from.y, door.x, door.y) / OUTSIDE / WALK) + (steps ? steps[exit.node] : 0);
      if (far < near) {
        near = far;
        best = { hull: exit.hull.id, part: exit.part.id };
      }
    }
  }
  return best;
}

/** Doors a robot outside can use: those close to the depot, and any close to itself. */
const exits = (state: State, ways: Walkways, { out }: Worker) =>
  out ? [...depotWays(state, ways).exits, ...doorsNear(state, ways, out)] : depotWays(state, ways).exits;

function fly(state: State, worker: Worker, where: Map<number, Walkways>) {
  const { depot } = state.world;
  const out = worker.out!;
  const { job } = worker;
  if (worker.door) {
    const { door } = worker;
    const ways = where.get(door.hull);
    if (!ways || !exits(state, ways, worker).some((e) => e.hull.id === door.hull && e.part.id === door.part))
      worker.door = doorFor(state, worker, where);
  } else if (!(state.tick % 5) && job?.to !== 'depot' && (job?.from !== 'depot' || worker.n))
    // Nothing takes it to the depot, so it looks for a way back in.
    worker.door = doorFor(state, worker, where);
  const hull = worker.door && hullOf(state, worker.door.hull);
  const door = worker.door && hull ? doorstep(hull, partOf(hull, worker.door.part)!) : null;
  const goal = door ?? depot;
  const far = distance(out.x, out.y, goal.x, goal.y);
  const stop = door ? 0 : depot.radius;
  if (far - stop > OUTSIDE) {
    out.x = Math.round(out.x + ((goal.x - out.x) * OUTSIDE) / far);
    out.y = Math.round(out.y + ((goal.y - out.y) * OUTSIDE) / far);
    return;
  }
  worker.out = null;
  if (door) {
    worker.hull = worker.toHull = worker.door!.hull;
    worker.cell = worker.toCell = worker.door!.part;
    worker.door = null;
  } else worker.atDepot = true;
}

/** One tick for a robot at the depot. */
function atDepot(state: State, corp: Corp, worker: Worker, where: Map<number, Walkways>) {
  const account = state.accounts[corp.seat];
  const { job } = worker;
  if (job && job.to === 'depot' && worker.n) {
    if (job.step === 'carrying') {
      job.step = 'unloading';
      job.wait = HANDLE;
    } else if (--job.wait <= 0) {
      const n = putIn(state, corp, worker);
      handOver(corp, state, worker, n);
    }
    return;
  }
  if (job && job.from === 'depot' && !worker.n) {
    if (job.step === 'toSource') {
      job.step = 'loading';
      job.wait = HANDLE;
    } else if (--job.wait <= 0) {
      const n = Math.max(0, Math.min(job.n, account.stock[job.good!] - account.held[job.good!]));
      if (!n) {
        quit(worker);
        return;
      }
      account.stock[job.good!] -= n;
      worker.good = job.good;
      worker.n = job.n = n;
      job.step = 'carrying';
    }
    return;
  }
  // On its way back: with a load for the ship, or empty-handed.
  const door = doorFor(state, worker, where);
  if (door) {
    worker.atDepot = false;
    worker.out = depotEdge(state, door);
    worker.door = door;
    return;
  }
  // No ship to return to. Give the load back if there is room, and wait here.
  if (job) quit(worker);
  if (worker.n) {
    const n = putIn(state, corp, worker);
    worker.n -= n;
    if (!worker.n) worker.good = null;
  }
}
function putIn(state: State, corp: Corp, worker: Worker): number {
  const account = state.accounts[corp.seat];
  const n = Math.max(0, Math.min(worker.n, account.capacity - total(account.stock) - account.incoming));
  account.stock[worker.good!] += n;
  return n;
}
function depotEdge(state: State, door: { hull: number; part: number }) {
  const { depot } = state.world;
  const hull = hullOf(state, door.hull)!;
  const to = doorstep(hull, partOf(hull, door.part)!);
  const far = Math.max(1, distance(depot.x, depot.y, to.x, to.y));
  return {
    x: Math.round(depot.x + ((to.x - depot.x) * depot.radius) / far),
    y: Math.round(depot.y + ((to.y - depot.y) * depot.radius) / far),
  };
}

/** A robot whose floor is gone steps onto a walkway next to it, or floats free. */
export function settle(state: State, worker: Worker) {
  const hull = hullOf(state, worker.hull);
  const from = cellOf(worker.cell);
  let best = -1,
    near = 3;
  if (hull)
    for (const cell of planOf(hull).walk) {
      const { x, y } = cellOf(cell);
      const d = Math.abs(x - from.x) + Math.abs(y - from.y);
      if (d < near) {
        near = d;
        best = cell;
      }
    }
  if (best >= 0) {
    worker.cell = worker.toCell = best;
    return;
  }
  if (hull) {
    const here = toWorld(hull, hull.pivot, { x: (from.x + 0.5) * CELL, y: (from.y + 0.5) * CELL });
    worker.out = { x: Math.round(here.x), y: Math.round(here.y) };
  } else worker.atDepot = true;
  worker.hull = worker.toHull = worker.cell = worker.toCell = 0;
  worker.door = null;
}

/** True while robots still have cargo to move for this ship's transfers and rules. */
export function loading(state: State, hull: Hull): boolean {
  if (!hull.transfers.length && !hull.rules.length) return false;
  const corp = state.corps[hull.owner];
  const own = new Set(hull.transfers.map((t) => t.id));
  if (
    corp.workers.some(
      ({ job, home, hull: on }) =>
        job?.task === 'transfer' &&
        (job.transfer ? own.has(job.transfer.id) : home === hull.id || on === hull.id),
    )
  )
    return true;
  const ways = walkwaysOf(state).find((w) => w.hulls.includes(hull))!;
  const claims = claimsOf(corp);
  const needs: Need[] = [];
  shipments(
    state,
    ways,
    hull,
    claims,
    depotWays(state, ways).exits.length > 0,
    (h, task, kind, good, n, rest) => {
      if (n > 0)
        needs.push({
          key: '',
          kind,
          task,
          hull: h,
          good,
          n,
          from: null,
          to: null,
          fromHull: null,
          toHull: null,
          priority: 0,
          urgent: false,
          since: 0,
          transfer: null,
          ...rest,
        });
    },
  );
  return needs.some((need) => {
    const found = choose(state, corp, ways, claims, need, []);
    return found === 'noRobot';
  });
}
