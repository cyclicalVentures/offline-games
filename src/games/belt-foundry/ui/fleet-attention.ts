import {
  GOODS, GOOD_INFO, MODULES, TICK_RATE, explain, isProject, type AutomationStatus,
  type Good, type OwnModuleView, type OwnShipView, type Stock, type View,
} from '../shared';
import { jobStatus, jobTitle } from './automation-state';
import { esc, icon } from './icons';
import { reasons } from './ship-production';

type Link = { room: number } | { job: number } | { good: Good } | { people: true };
type Issue = { key: string; title: string; reason: string; link: Link };

const needsChoice = new Set<AutomationStatus>([
  'tier', 'manual', 'off', 'route', 'power', 'crew', 'storage', 'inputs', 'noOre', 'noSource',
  'noDestination', 'noDrill', 'depleted', 'destinationFull', 'threat',
]);

// Resolve the room from this hull only. Never combine two ships' project rooms.
export function projectProblem(m: OwnModuleView) {
  const cause = m.status.blockers[0];
  if (!cause || m.status.state !== 'blocked') return '';
  if (cause.code === 'noOperator') {
    const short = cause.need - cause.have;
    return short + (short === 1 ? ' post empty' : ' posts empty') +
      (cause.bot === 'coming' ? ' · Staffing' : ' · Check crew');
  }
  if (cause.code === 'noEnergy') return cause.supply === 'coming' ? 'Power on the way' : 'No power · Check delivery';
  if (cause.code === 'damaged') return m.health + '% intact · Check repair';
  if (cause.code === 'unreachable') return 'No crew path · Check doors';
  return explain(cause).label;
}

function batchShortage(missing?: Stock) {
  if (!missing) return;
  const goods = GOODS.filter(g => (missing[g] ?? 0) > 0);
  const g = goods[0];
  if (g) return 'Next batch needs ' + missing[g] + ' ' + GOOD_INFO[g].name +
    (goods.length > 1 ? ' · +' + (goods.length - 1) + ' more' : '');
}

function* problems(s: OwnShipView): Generator<Issue> {
  if (s.life?.people && s.life.air.people < s.life.people)
    yield { key: 'air', title: 'Passengers', reason: 'Low oxygen · Check air supply', link: { people: true } };
  for (const id in s.modules) {
    const m = s.modules[id];
    if (!isProject(m.type) || m.leaving) continue;
    const cause = m.status.blockers[0];
    if (!cause || cause.code === 'off' || (cause.code === 'noOperator' && cause.bot === 'coming') ||
      (cause.code === 'noEnergy' && cause.supply === 'coming')) continue;
    const reason = projectProblem(m);
    if (reason) yield { key: 'room-' + id + '-' + cause.code, title: MODULES[m.type].name, reason, link: { room: +id } };
  }
  const jobs = s.automation?.jobs ?? [];
  // One power interruption is one decision even when several jobs lose their slot.
  if (jobs.some(j => !j.paused && j.status === 'corePower')) {
    const core = Object.keys(s.modules).find(id => s.modules[+id].type === 'automationCore' && !s.modules[+id].leaving);
    if (core !== undefined) {
      const m = s.modules[+core];
      const cause = m.status.blockers[0];
      if (!(cause?.code === 'noEnergy' && cause.supply === 'coming'))
        yield { key: 'core', title: 'Automation Core', reason: cause ? explain(cause).label : 'Offline', link: { room: +core } };
    }
  }
  for (const j of jobs) {
    if ((j.paused && j.status !== 'threat') || !needsChoice.has(j.status)) continue;
    const need = j.status === 'inputs' ? batchShortage(s.production?.find(o => o.job === j.id)?.nextMissing) : undefined;
    yield { key: 'job-' + j.id + '-' + j.status, title: jobTitle(j), reason: need ?? jobStatus(j), link: { job: j.id } };
  }
  for (const o of s.production ?? []) {
    if (o.job !== undefined || o.paused || !needsChoice.has(o.status)) continue;
    const need = o.status === 'inputs' ? batchShortage(o.nextMissing) : undefined;
    yield { key: 'order-' + o.id + '-' + o.status, title: GOOD_INFO[o.good].name,
      reason: need ?? reasons[o.status], link: { good: o.good } };
  }
}

/** Current, owner-only choices. No history entries, sounds, toasts or saved timers.
 * The normal launch, crew change and resupply transients must settle first. */
export class FleetAttention {
  private since = new Map<string, number>();
  private live = new Map<number, Issue[]>();

  update(v: View) {
    const next = new Map<string, number>();
    this.live.clear();
    if (!v.practice && !v.result) for (const id in v.ships) {
      const s = v.ships[id];
      if (!s.own) continue;
      const list: Issue[] = [];
      for (const issue of problems(s)) {
        const key = id + '/' + issue.key;
        const start = Math.min(v.tick, this.since.get(key) ?? v.tick);
        next.set(key, start);
        if (v.tick - start >= 5 * TICK_RATE || issue.key === 'air') list.push(issue);
      }
      if (list.length) this.live.set(+id, list);
    }
    this.since = next;
  }

  get count() { return this.live.size; }
  hint(ship: number) {
    const first = this.live.get(ship)?.[0];
    return first && first.title + ' · ' + first.reason;
  }
  target(ship: number, key: string) {
    return this.live.get(ship)?.find(issue => issue.key === key)?.link;
  }
  rows(ship: number, label: string, compact = false) {
    const issues = this.live.get(ship);
    if (!issues) return '';
    const row = ({ key, title, reason }: Issue) => `<button type="button" class="check-work" data-do="checkWork:${ship}:${key}">
      <span>${compact ? '' : esc(label) + ' · '}${esc(title)}<small>${esc(reason)}</small></span>${icon('next')}</button>`;
    return row(issues[0]) + (compact || issues.length < 2 ? '' :
      `<details data-key="issues-${ship}"><summary>${issues.length - 1} more on ${esc(label)}</summary>${issues.slice(1).map(row).join('')}</details>`);
  }
}
