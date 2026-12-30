import { doorsOf, hasBotBay, type Placed } from '../shared';
import { defOf, isCommand } from './hull';
import type { Ghost, Hull, Part } from './state';

// Old journals include the original dismantle receipt and the original bot IDs.
let oldBays = false;
export const replaying58 = () => oldBays;
export function withBays58<T>(run: () => T): T {
  const saved = oldBays;
  oldBays = true;
  try {
    return run();
  } finally {
    oldBays = saved;
  }
}

/** Pre-fix refits can have no beds. Use ordinary paid construction and
 * existing friendly hauls. Never prioritize a bay lost to damage here. */
export const stranded = (hull: Hull) => !oldBays && !hull.foundation && !hasBotBay(hull.parts) &&
  !hull.ghosts.some(g => g.lost && defOf(g).bots) && hull.ghosts.some(g => defOf(g).bots);

export const changingBays = (hull: Hull) => !oldBays && !hull.foundation &&
  hull.parts.some(p => defOf(p).bots && (p.leaving || p.move));

/** A replacement needs an actual corridor to Command. Adjacent rooms have
 * no door between them. Return just the rooms on the shortest walk, so an
 * unrelated planned branch cannot delay the crew. */
export function bayPath(parts: readonly Placed[], moved: readonly Placed[]): Set<Placed> | undefined {
  const edges = parts.map((): number[] => []);
  for (const { a, b } of doorsOf(parts)) {
    edges[a].push(b);
    edges[b].push(a);
  }
  const from = new Map<number, number>();
  const queue: number[] = [];
  parts.forEach((p, i) => {
    if (isCommand(p)) {
      from.set(i, -1);
      queue.push(i);
    }
  });
  const path = new Set<Placed>();
  for (const i of queue) {
    if (defOf(parts[i]).bots) {
      if (!moved.length || moved.includes(parts[i]))
        for (let k = i; k !== -1 && !path.has(parts[k]); k = from.get(k)!) path.add(parts[k]);
      if (!moved.length) return path;
    }
    if (isCommand(parts[i]) || parts[i].type === 'corridor') {
      for (const n of edges[i]) if (!from.has(n)) {
        from.set(n, i);
        queue.push(n);
      }
    }
  }
  return path.size && moved.every(p => path.has(p)) ? path : undefined;
}

/** Plan the same whole edit that rearrange tries first. A bed and its old
 * materials remain live while bots stage any missing parts at the sites. */
export function baySites(hull: Hull): Set<Ghost> | undefined {
  if (!changingBays(hull)) return;
  const moved: Placed[] = [];
  const after = hull.parts.filter(p => !p.leaving).map(p => {
    if (!canMove(p)) return p;
    const next = { type: p.type, ...p.move! };
    if (defOf(p).bots) moved.push(next);
    return next;
  });
  if (hasBotBay(after) && bayPath(after, moved)) return;
  const candidates = hull.ghosts.filter(g => !g.lost && (g.type === 'corridor' || isCommand(g) || defOf(g).bots));
  const path = bayPath([...after, ...candidates], moved);
  if (!path) return;
  const sites = candidates.filter(g => path.has(g));
  if (sites.length) return new Set(sites);
}

export const canMove = (p: Part) => p.move && !p.leaving && p.hp >= defOf(p).integrity;
