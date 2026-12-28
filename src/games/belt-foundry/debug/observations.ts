import { GOODS, isProject } from '../shared';
import { oreIn } from '../core/rocks';
import { shapeOf } from '../core/physics';
import type { State } from '../core/state';
import { loggedName } from './format';

type Write = (tag: string, ...fields: unknown[]) => void;
type Change = (key: string, ...args: Parameters<Write>) => void;

// Serialize just the map catalogue, never the state, account identities,
// transport objects, guest views or mutable save. This runs once per log.
export function opening(s: State, exactStart: boolean, push: Write) {
  const original = s.startingMap;
  const map = original ?? s.world;
  const q = map.quasar;
  const exactRocks = exactStart ? new Map(s.rocks.map(rock => [rock.id,rock])) : undefined;
  push('map', original ? 2 : exactStart ? 1 : 0, map.radius, map.reach ?? -1, q?.x ?? 0, q?.y ?? 0,
    q?.radius ?? 0, q?.reach ?? 0, original?.sites.length ?? s.rocks.length, +exactStart);
  map.stations.forEach((v,i) => push('station', i, v.x, v.y, v.radius, v.safe, +!!v.colony));
  map.zones.forEach((v,i) => push('zone', i, v.x, v.y, v.radius));
  for (const v of original?.players ?? []) push('spawn', v.seat, v.x, v.y, v.heading);
  for (const r of original?.regions ?? []) push('region', loggedName(r.name), r.x, r.y);
  for (const v of original?.sites ?? s.rocks) {
    const rock = 'rows' in v ? v : exactRocks?.get(v.id);
    const overrides = Object.entries(rock?.odd ?? {}).flatMap(([cell, qty]) => [Number(cell),qty]);
    push('site', [v.id, +(v.kind === 'wreck'), v.x, v.y, v.heading, 'rows' in v ? shapeOf(v).radius : v.radius,
      v.pivot.x, v.pivot.y, rock?.vx ?? 0, rock?.vy ?? 0, rock?.spin ?? 0],
      'rows' in v ? v.rows : v.cells, 'rows' in v ? oreIn(v) : GOODS.map(g => v.stock[g] ?? 0), overrides);
  }
}

/** Per-tick events use the existing bounded match event queue. More expensive
 * fleet summaries are sampled every five seconds and on clean close. */
export class Observations {
  private next: number;
  private output = new Map<number, { gathered: number[]; made: number[] }>();
  private shots = new Map<number,string>();
  private transfers = new Map<number,Map<number,number>>();
  private fleet = new Set<number>();
  constructor(private state: State) { this.next = state.events?.next ?? 1; }

  events(push: Write) {
    const s = this.state;
    if (s.events && s.events.next !== this.next) {
      for (const e of s.events.list) if (e.id >= this.next) {
        push('module', e.what, e.type, [e.tick,e.owner,e.hull,e.part,e.x,e.y,e.rot,e.at.x,e.at.y,
          e.was?.x ?? -1,e.was?.y ?? -1,e.was?.rot ?? -1,e.n ?? 0,e.rock ?? -1]);
      }
      this.next = s.events.next;
    }
    for (const f of s.shots) {
      if (this.shots.get(f.id) === f.result) continue;
      this.shots.set(f.id,f.result);
      push('shot', f.weapon, f.result, [f.id,f.owner,f.from.hull,f.target.hull,f.target.part,
        f.damage,f.struck?.hull ?? -1,f.struck?.part ?? -1,f.shield ?? -1,f.rock ?? -1]);
    }
    if (this.shots.size > s.shots.length + 32) {
      const live = new Set(s.shots.map(f => f.id));
      for (const id of this.shots.keys()) if (!live.has(id)) this.shots.delete(id);
    }
    for (const c of s.corps) {
      const t = c.tally;
      if (t) {
        const old = this.output.get(c.seat);
        if (!old || t.gathered.some((v,i) => v !== old.gathered[i]) || t.made.some((v,i) => v !== old.made[i])) {
          this.output.set(c.seat, { gathered: t.gathered.slice(), made: t.made.slice() });
          push('output',c.seat,t.gathered,t.made);
        }
      }
      let jobs = this.transfers.get(c.seat);
      if (!jobs && !c.transfers.length) continue;
      if (!jobs) this.transfers.set(c.seat, jobs = new Map());
      for (const t of c.transfers) if (jobs.get(t.id) !== t.moved) {
        jobs.set(t.id,t.moved);
        push('transfer', [c.seat,t.id,t.station ?? -1,t.from === 'depot' ? -1 : t.from,t.to === 'depot' ? -1 : t.to,
          t.moved,+!!t.unload,+!!t.pickup,t.sale?.ready ?? -1,t.deal?.cash ?? 0],t.left);
      }
      for (const id of jobs.keys()) if (!c.transfers.some(t => t.id === id)) {
        jobs.delete(id);
        push('transferEnd',c.seat,id);
      }
    }
  }

  sample(changed: Change, push: Write) {
    const s = this.state;
    if (s.colony) {
      const { town, clock } = s.colony;
      changed('town','town',town.people,town.homes,town.farms,town.strength,town.sites.length,
        s.accounts[town.account].cash,clock.ends);
    }
    const live = new Set<number>();
    for (const h of s.hulls) {
      live.add(h.id);
      changed('fleet'+h.id,'ship',loggedName(h.name),[h.owner,h.id,h.x,h.y,h.heading,h.vx,h.vy,h.spin,h.pivot.x,h.pivot.y]);
      changed('progress'+h.id,'project', h.owner,h.id,h.parts.filter(p => isProject(p.type)).length,h.ghosts.filter(g => isProject(g.type)).length);
      if (!this.fleet.has(h.id)) {
        for (const p of h.parts) {
          push('part',p.type,[h.id,p.id,p.x,p.y,p.rot,p.hp,p.energy,+p.on,0],p.made,p.input ?? [],p.output ?? [],
            p.store?.flatMap(slot => slot ?? [-1,0]) ?? []);
        }
        for (const p of h.ghosts)
          push('part',p.type,[h.id,p.id,p.x,p.y,p.rot,0,0,0,1],p.made,[],[],[]);
      }
    }
    for (const id of this.fleet) if (!live.has(id)) push('shipEnd',id);
    this.fleet = live;
  }
}
