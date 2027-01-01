import {
  MAX_AUTOMATION_JOBS, MODULES, GOOD_INFO, RAW, RECIPES, goodsIn, units,
  type AutomationEndpoint as End, type AutomationJobView as Job, type AutomationPlan as Plan,
  type Command, type FabGood, type Good, type OwnShipView, type RawGood, type View,
} from '../shared';
import { shortageActions } from './shortages';
import { constructionStatus, constructionProgress } from './materials';
import { splitAction } from './action-group';
import { orderLabel, orderTitle } from './ship-production';
import { badge } from './atlas';
import { forecast, more, readings } from './automation-estimate';
import { activeJobs, assigned, basicOrders, chipFor, jobCount, openJobs, isFree, jobChip, jobStatus, jobTitle, progress, unlocked } from './automation-state';
import { button, esc, fmt, icon, tool } from './icons';
import { recipesIn, fabFor } from './goods';
import { pick, type Option } from './picker';
import { contents } from './presentation';
import { exchangesOf, stationName, stationNear } from './station';
import { meter, quantityField, stepper, tabs } from './widgets';

const kinds = { industry: 'Industry', mine: 'Mining', freight: 'Freight' };
const regionName = (v: View, index: number | null) => index === null ? 'Nearest deposit' : index ? v.map.regions?.[index - 1]?.name ?? 'Unknown region' : 'Starting zone';
const endpoint = (key: string): End => key.startsWith('s') ? { ship: +key.slice(1) } : { station: +key.slice(1) };
const endLabel = (v: View, end: End) => 'ship' in end ? (v.ships[end.ship]?.own ? v.ships[end.ship].name : 'Lost ship')
  : end.station < exchangesOf(v).length ? stationName(v, end.station) : 'Lost depot';

export function destinations(v: View, id: number): Option[] {
  const stops = exchangesOf(v).map((_, i) => ({ value: 'd' + i, label: stationName(v, i), icon: icon('depot') }));
  return stops.concat(Object.entries(v.ships).flatMap(([k, h]) =>
    +k !== id && h.own ? [{ value: 's' + k, label: h.name, icon: icon('ship') }] : []));
}

const afterMining = (name?: string) => name === undefined ? 'Wait when full' : 'Unload at ' + name;

function summary(v: View, p: Plan) {
  if (p.kind === 'industry') return p.target === 'maintain' ? 'Keep ' + p.qty + ' aboard' : 'Produce ' + p.qty + ' units';
  if (p.kind === 'mine') return regionName(v, p.region) + ' · ' + afterMining(p.to ? endLabel(v, p.to) : undefined);
  return endLabel(v, p.from) + ' → ' + endLabel(v, p.to);
}

function field(text: string, widget: string) {
  return `<div class="auto-field"><span>${text}</span>${widget}</div>`;
}
function material(g: Good) {
  return { value: g, label: GOOD_INFO[g].name, icon: badge(g) };
}

export const slots = (s: OwnShipView) => (s.automation?.used ?? 0) + '/' + (s.automation?.slots ?? 0) + ' slots';

export function automationAction(s: OwnShipView) {
  const a = s.automation;
  const locked = !unlocked(a), count = jobCount(s);
  const state = locked ? 'Needs Automation Core' : isFree(a) ? count ? count + (count === 1 ? ' job' : ' jobs') : 'Add a job' :
    !a!.powered ? 'Core offline' : slots(s);
  const label = 'Automation · ' + state;
  return `<button type="button" data-do="automation" class="auto-tool" aria-label="${label}" title="${label}"
    data-locked="${locked}">${icon('automation')}<span>Automation</span>
    ${locked ? '<i class="auto-lock"></i>' : isFree(a) && !count ? '' : `<i class="${!a!.slots || (isFree(a) && !a!.used) ? 'waiting' : 'automated'}"></i>`}</button>`;
}

function jobRow(prefix: 'auto' | 'autoWork' | 'partsQueue', id: number | undefined, title: string, primary: string, paused: boolean, busy: boolean) {
  const suffix = id === undefined ? '' : ':' + id;
  const toggle = paused ? 'resume' : 'pause';
  return splitAction(title, primary,
    tool(prefix + ':' + toggle + suffix, (paused ? 'Resume ' : 'Pause ') + title, paused ? 'play' : 'pause', paused ? 'mint' : '', busy),
    tool(prefix + ':cancel' + suffix, 'Cancel ' + title, 'clear', 'coral', busy));
}

/** The queue is owned by the host. Only the unfinished form and the selected row live here. */
export class Automation {
  private page: 'list' | 'add' | 'job' | 'rooms' = 'list';
  private selected?: number;
  private addingAfter?: Set<number>;
  private kind: Plan['kind'] = 'industry';
  private product: FabGood = 'steel';
  private target: 'make' | 'maintain' = 'make';
  private qty = 1;
  /** In order of priority. */
  private ores: RawGood[] = ['iron'];
  /** Null goes to the nearest deposit of each ore, wherever it is. */
  private region: number | null = null;
  /** Orders that follow once the host has taken the one before. */
  private rest: Command[] = [];
  private freight: Good = 'steel';
  private from = '';
  private to = '';
  private mineTo = 'wait';
  private reserve = 0;
  private minimum = 1;
  private expanded = false;
  room?: number;
  error = '';

  constructor(v: View, readonly ship: number, start?: string, ores: readonly Good[] = []) {
    const stops = destinations(v, ship);
    this.from = 'd' + stationNear(v, ship);
    this.to = stops.find(o => o.value !== this.from)?.value ?? '';
    this.qty = RECIPES[this.product].output;
    const s = v.ships[ship];
    if (!s?.own) return;
    // Begin with work this ship can do. The starters carry no fabricator.
    const rooms = Object.values(s.modules).filter(m => !m.leaving);
    this.kind = rooms.some(m => m.fab) ? 'industry' : rooms.some(m => MODULES[m.type].drill) ? 'mine' : 'freight';
    const jobs = activeJobs(s);
    if (start === 'mine' || start === 'freight') {
      this.page = 'add';
      this.kind = start;
      const known = RAW.filter(g => ores.includes(g));
      if (known.length) this.ores = known;
    } else if (start && jobs.some(j => j.id === +start)) {
      this.selected = +start;
      this.page = 'job';
    } else if (!jobCount(s)) this.page = 'add';
  }

  input(name: string, n: number) {
    if (name === 'autoQty') this.qty = n;
    else if (name === 'autoReserve') this.reserve = n;
    else if (name === 'autoMin') this.minimum = n;
    else return;
    this.error = '';
  }

  pick(name: string, value: string) {
    this.error = '';
    switch (name) {
      case 'autoProduct':
        this.product = value as FabGood;
        this.qty = RECIPES[this.product].output;
        break;
      case 'autoRegion': this.region = value === 'near' ? null : +value; break;
      case 'autoMineTo': this.mineTo = value; break;
      case 'autoGood': this.freight = value as Good; break;
      case 'autoFrom':
        if (value === this.to) this.to = this.from;
        this.from = value;
        break;
      case 'autoTo': this.to = value; break;
    }
  }

  plan(v: View, ore = this.ores[0]): Plan | undefined {
    const has = (key: string) => destinations(v, this.ship).some(o => o.value === key);
    if (this.kind === 'industry') return { kind: 'industry', good: this.product, target: this.target, qty: this.qty };
    if (this.kind === 'mine') {
      const wait = this.mineTo === 'wait';
      if (!ore || (!wait && !has(this.mineTo)) || (this.region ?? 0) > (v.map.regions?.length ?? 0)) return;
      return { kind: 'mine', ore, region: this.region, to: wait ? null : endpoint(this.mineTo) };
    }
    if (this.from !== this.to && has(this.from) && has(this.to))
      return { kind: 'freight', good: this.freight, from: endpoint(this.from), to: endpoint(this.to),
        minStock: this.reserve, minCargo: this.minimum };
  }

  /** One job for each chosen ore that no job on this ship mines yet, first choice first. */
  private mining(v: View, s: OwnShipView) {
    const jobs = s.automation?.jobs ?? [];
    return this.ores.flatMap(ore => {
      const plan = this.plan(v, ore);
      return plan?.kind === 'mine' && !jobs.some(({ plan: p }) => p.kind === 'mine' && p.ore === ore && p.region === plan.region) ? [plan] : [];
    });
  }

  /** The next order of a series, if the last one was taken. */
  more() {
    return this.rest.shift();
  }

  refused(error: string) {
    this.rest = [];
    this.error = error;
  }

  act(v: View, s: OwnShipView, key: string, arg: string, n: string, qty?: number): Command | undefined {
    if (!s.automation || !unlocked(s.automation)) return;
    const ship = this.ship, jobs = activeJobs(s);
    this.error = '';
    this.rest = [];
    if (key === 'autoType' && arg !== this.kind) this.expanded = false;
    if (key === 'autoType' && (arg === 'industry' || arg === 'mine' || arg === 'freight')) this.kind = arg;
    const ore = key === 'autoOre' && RAW.find(g => g === arg);
    if (ore) this.ores = this.ores.includes(ore) ? this.ores.filter(g => g !== ore) : [...this.ores, ore];
    if (key === 'autoFull') this.mineTo = arg === 'unload' ? 'd' + stationNear(v, ship) : 'wait';
    if (key === 'autoTarget' && (arg === 'make' || arg === 'maintain')) this.target = arg;
    if (key === 'autoWork' && (arg === 'pause' || arg === 'resume' || arg === 'cancel')) {
      const order = basicOrders(s).find(o => o.id === +n);
      if (order) return { type: 'productionOrder', ship, order: order.id, action: arg };
    }
    if (key !== 'auto') return;
    if (arg === 'list' || arg === 'rooms' || arg === 'add') {
      this.page = arg;
      this.expanded = false;
    }
    if (arg === 'details') this.expanded = !this.expanded;
    if (arg === 'job' && jobs.some(j => j.id === +n)) {
      this.selected = +n;
      this.page = 'job';
    }
    if (arg === 'submit' && this.page === 'add') {
      const plans = this.kind === 'mine' ? this.mining(v, s) : [this.plan(v)];
      const [first, ...rest] = plans.flatMap((plan): Command[] => plan ? [{ type: 'automate', ship, plan }] : [])
        .slice(0, MAX_AUTOMATION_JOBS - s.automation.jobs.length);
      this.rest = rest;
      return first;
    }
    if (arg === 'resumeAll') {
      const [first, ...rest] = jobs.filter(j => j.paused).map((j): Command => ({ type: 'automationJob', ship, job: j.id, action: 'resume' }));
      this.rest = rest;
      return first;
    }
    if (arg === 'quantity' && qty !== undefined && Number.isInteger(qty) && qty >= 1 && qty <= 100000) {
      const job = jobs.find(j => j.id === +n);
      if (job?.plan.kind === 'industry' && job.plan.qty !== qty)
        return { type: 'automationJob', ship, job: job.id, action: 'quantity', qty };
    }
    if (arg === 'up' || arg === 'down' || arg === 'pause' || arg === 'resume' || arg === 'cancel') {
      const job = jobs.find(j => j.id === +n);
      if (job) return { type: 'automationJob', ship, job: job.id, action: arg };
    }
  }

  accepted(before: OwnShipView, command: Command) {
    if ((command.type === 'automationJob' || command.type === 'productionOrder') && command.action === 'cancel') {
      this.selected = undefined;
      this.page = jobCount(before) === 1 ? 'add' : 'list';
      return;
    }
    if (command.type !== 'automate') return;
    this.expanded = false;
    // After a series the whole list is of interest, not its last job.
    this.addingAfter = command.plan.kind === 'mine' && this.ores.length > 1 ? undefined : new Set(before.automation?.jobs.map(j => j.id));
    this.page = 'list';
  }

  private fields(v: View) {
    const stops = destinations(v, this.ship);
    if (this.kind === 'industry') {
      const r = RECIPES[this.product];
      return field('Recipe', pick('autoProduct', 'Recipe', recipesIn(v.mode).map(r => material(r.good)), this.product)) +
        field('Goal', tabs('autoTarget', { make: 'Make', maintain: 'Maintain' }, this.target)) +
        field(this.target === 'make' ? 'New units' : 'Keep aboard', stepper('autoQty', 'Units', this.qty, 1, 100000)) +
        `<small>${esc(contents(r.inputs))} → ${r.output} ${esc(GOOD_INFO[r.good].name)} per batch</small>`;
    }
    if (this.kind === 'mine') {
      const stop = stops.find(o => o.value === (this.mineTo === 'wait' ? 'd' + stationNear(v, this.ship) : this.mineTo));
      return `<div class="auto-ores" role="group" aria-label="Ores in order of priority">${RAW.map(g => {
        const rank = this.ores.indexOf(g) + 1;
        return `<button type="button" data-do="autoOre:${g}" aria-pressed="${rank > 0}" aria-label="${GOOD_INFO[g].name}${rank ? ', priority ' + rank : ''}">
          ${badge(g)}<span>${GOOD_INFO[g].name.replace(' ore', '')}</span>${rank ? `<b>${rank}</b>` : ''}</button>`;
      }).join('')}</div>` + field('When full', tabs('autoFull', { wait: 'Wait', unload: 'Unload' + (stop ? ' · ' + esc(stop.label) : '') },
        this.mineTo === 'wait' ? 'wait' : 'unload'));
    }
    return field('Cargo', pick('autoGood', 'Cargo', goodsIn(v.mode).map(material), this.freight)) +
      '<div class="auto-pair">' + field('From', pick('autoFrom', 'Freight source', stops, this.from)) +
      field('To', pick('autoTo', 'Freight destination', stops.filter(o => o.value !== this.from), this.to)) +
      '</div><small>Fly between stops. Existing cargo stays aboard.</small>';
  }

  /** Where to mine and to unload. The nearest of each unless the player says otherwise. */
  private places(v: View) {
    const regions = [{ label: regionName(v, null), value: 'near' }, { label: regionName(v, 0), value: '0' },
      ...(v.map.regions ?? []).map((r, i) => ({ label: r.name, value: String(i + 1) }))];
    return field('Region', pick('autoRegion', 'Region', regions, this.region === null ? 'near' : String(this.region))) +
      (this.mineTo === 'wait' ? '' : field('Unload at', pick('autoMineTo', 'Unload at', destinations(v, this.ship), this.mineTo)));
  }

  private limits() {
    return '<div class="auto-pair">' + field('Leave at source', stepper('autoReserve', 'Units kept at source', this.reserve, 0, 100000)) +
      field('Min. shipment', stepper('autoMin', 'Minimum shipment', this.minimum, 1, 100000)) +
      '</div><small>Repeats when stocked. Each trip can carry more than the minimum.</small>';
  }

  private requirement(s: OwnShipView, plan: Plan) {
    if (!s.automation?.slots) return 'Power the Automation Core';
    const rooms = Object.values(s.modules).filter(m => !m.leaving);
    if (plan.kind === 'industry') {
      const { tier } = RECIPES[plan.good];
      const compatible = rooms.filter(m => m.fab && m.fab.tier >= tier);
      if (!compatible.length) return 'Build ' + fabFor(tier);
      if (!compatible.some(m => m.fab?.auto)) return 'Enable ship orders in Modules';
    }
    if (plan.kind === 'mine' && !rooms.some(m => MODULES[m.type].drill)) return 'Build a drill';
  }

  private form(v: View, s: OwnShipView, busy: boolean) {
    const a = s.automation;
    const plan = this.plan(v);
    const estimate = unlocked(a) && plan ? forecast(v, this.ship, s, plan) : undefined;
    const existing = plan?.kind === 'industry' && s.production?.some(o => o.good === plan.good && o.status !== 'done');
    const fail = !a || !unlocked(a) ? '' : a.jobs.length >= MAX_AUTOMATION_JOBS ?
      'Remove a job before adding another.' : existing ? 'This product already has an order.' :
      this.kind === 'mine' && !this.ores.length ? 'Pick an ore' : !plan ? 'Choose a valid route.' :
      this.kind === 'mine' && !this.mining(v, s).length ? 'Already in the list' : '';
    const showing = !!(this.expanded && plan && estimate);
    const wait = unlocked(a) && !fail && plan && (this.requirement(s, plan) || estimate?.wait);
    const reason = fail || wait || estimate?.key || '';
    const cargo = plan && (plan.kind === 'mine' ? plan.ore : plan.good);
    const name = cargo === 'niu' ? 'NIU' : cargo ? GOOD_INFO[cargo].name : '';
    const subject = plan?.kind === 'industry'
      ? (plan.target === 'make' ? 'Make ' : 'Maintain ') + fmt(plan.qty) + ' ' + name
      : name + (plan ? ' · ' + summary(v, plan) : '');
    const heading = showing && estimate ? `<div class="decision-summary auto-subject"><b>${esc(subject)}</b>${
      plan?.kind === 'industry' && estimate.detail[0] !== reason ? '<small>' + esc(estimate.detail[0]) + '</small>' : ''
    }</div>` : '';
    const label = showing ? 'Back to settings' : this.kind === 'industry' ? 'Materials &amp; timing' :
      this.kind === 'mine' ? 'Flight &amp; capacity' : 'Load limits &amp; flight';
    return `<div class="auto-form" data-key="config">
      ${tabs('autoType', kinds, this.kind)}
      <div class="auto-fields scroll" data-key="${this.kind}-${showing}">
        ${showing && estimate ? heading + readings(this.kind === 'industry' ? { ...estimate, detail: estimate.detail.slice(1) } : estimate,
          this.kind === 'freight' ? this.limits() : this.kind === 'mine' ? this.places(v) : '') : this.fields(v)}
      </div>
      <div class="auto-submit">${estimate ? `<button type="button" class="auto-summary" data-do="auto:details" aria-expanded="${showing}">
          <span class="decision-summary"><b class="${estimate.warning || wait || fail ? 'gold' : ''}">${esc(reason)}</b><small>${label}</small></span>
          ${icon(showing ? 'back' : 'next')}</button>` : fail ? `<small>${esc(fail)}</small>` : ''}
      ${button('auto:submit', this.kind === 'mine' ? 'Auto mine' : wait ? 'Queue & wait' : 'Queue job', wait ? undefined : 'check', wait ? 'warn' : 'go', busy || !!fail)}</div></div>`;
  }

  private job(v: View, s: OwnShipView, j: Job, rank: number, count: number, busy: boolean) {
    const p = j.plan;
    const rooms = j.modules.map(id => s.modules[id] && MODULES[s.modules[id].type].name).filter(Boolean);
    const target = p.kind === 'industry' ? `<label class="auto-goal">${p.target === 'make' ? 'Total' : 'Target'}
      ${quantityField('autoGoal-' + j.id, p.target === 'make' ? 'Total units to make' : 'Units to keep aboard', p.qty, 1, 100000)}</label>` : '';
    const path = p.kind === 'industry' ? '' : `<p>${esc(summary(v, p))}</p>`;
    const estimate = forecast(v, this.ship, s, p, j);
    const state = isFree(s.automation) ? j.active ? 'Running' : 'Not running' : j.active ? 'Using 1 slot' : 'No slot in use';
    const need = j.remainingMissing ?? j.missing;
    const actions = j.order === undefined ? '' : shortageActions(v, this.ship, 'p' + j.order);
    const parts = actions || (need && units(need) ? `<small class="gold">${j.remainingMissing ? 'Target short' : 'Next batch short'} ${esc(contents(need))}</small>` : '');
    return `<div class="auto-detail" data-key="job-${j.id}">
      <div class="auto-heading">${badge(p.kind === 'mine' ? p.ore : p.good)}<h2>${esc(jobTitle(j))}</h2>${target}</div>
      ${path}
      <div class="auto-reading"><b class="${j.paused ? '' : j.status === 'stocked' ? 'mint' : jobChip(j)}">${esc(jobStatus(j))}</b><b>${p.kind !== 'industry' ? progress(j) : j.progress + (p.target === 'make' ? ' made' : ' aboard')}</b></div>
      ${p.kind === 'industry' ? meter(Math.min(p.qty, j.progress), p.qty, 'Units') : ''}
      ${parts}
      <small>${esc(estimate.key)}</small>
      <small>${state}${rooms.length ? ' · ' + esc(rooms.join(', ')) : ''}</small>
      ${count > 1 ? `<div class="auto-rank"><span>Priority ${rank} of ${count}</span>
        ${tool('auto:up:' + j.id, 'Raise priority', 'raise', '', busy || rank === 1)}
        ${tool('auto:down:' + j.id, 'Lower priority', 'lower', '', busy || rank === count)}</div>` : ''}
      ${more(p, estimate)}
    </div>`;
  }

  private rooms(s: OwnShipView) {
    return `<div class="auto-machines" data-key="rooms"><h3>Participating modules</h3>
      ${Object.entries(s.modules).flatMap(([key, m]) => {
        const j = assigned(s, +key);
        const mark = chipFor(s, +key, m);
        if (m.leaving || (!m.fab && m.type !== 'automationCore' && m.type !== 'command' && !MODULES[m.type].drill)) return [];
        const label = m.type === 'automationCore' ? m.automationPowered ? 'Powered' : 'Offline' :
          j ? jobTitle(j) : m.fab ? m.fab.auto ? mark === 'waiting' ? 'Waiting' : 'Ready' : 'Manual' : 'No assignment';
        return [`<button data-do="autoRoom:${key}" data-key="participant-${key}">
          <span>${esc(MODULES[m.type].name)} <small>· ${m.x}, ${m.y}</small></span>
          <span class="${mark ?? ''}">${mark ? icon('automation') : ''}${esc(label)}</span>${icon('next')}</button>`];
      }).join('')}
      <small>${icon('automation')} Blue means automated. Amber means waiting. Manual rooms have no chip.</small></div>`;
  }

  html(v: View, s: OwnShipView, busy: boolean) {
    const a = s.automation, entries = openJobs(s);
    const jobs = entries.flatMap(row => row.kind === 'automation' ? [row.job] : []);
    const count = entries.length;
    if (this.addingAfter) {
      const added = a?.jobs.find(j => !this.addingAfter!.has(j.id));
      if (added) {
        this.selected = added.id;
        this.addingAfter = undefined;
        this.page = 'job';
      }
    }
    const current = jobs.find(j => j.id === this.selected);
    if (this.page === 'job' && !current) this.page = 'list';
    const locked = !unlocked(a), free = isFree(a);
    const full = (a?.jobs.length ?? 0) >= MAX_AUTOMATION_JOBS;
    const page = locked ? 'add' : this.page;
    const detail = page === 'rooms' ? this.rooms(s) : page === 'add' ? this.form(v, s, busy || locked) :
      page === 'job' && current ? this.job(v, s, current, jobs.indexOf(current) + 1, jobs.length, busy) : '';
    const row = (j: Job, index: number) => {
      const title = jobTitle(j), selected = page === 'job' && current === j;
      const state = j.paused ? '' : j.status === 'stocked' ? 'mint' : jobChip(j);
      const route = j.plan.kind === 'industry' ? '' : summary(v, j.plan);
      const primary = `<button type="button" data-do="auto:job:${j.id}" data-key="job-row-${j.id}" aria-pressed="${selected}">
        <span class="auto-index">${index + 1}</span><span class="auto-label"><b>${esc(title)}</b>
        <small class="${state}">${esc(jobStatus(j))}</small></span>
        ${route ? '<small class="auto-route cut">' + esc(route) + '</small>' : ''}
        <small class="auto-progress">${progress(j)}</small>${icon('next')}</button>`;
      return jobRow('auto', j.id, title, primary, j.paused, busy);
    };
    const list = entries.map(entry => {
      if (entry.kind === 'automation') return row(entry.job, jobs.indexOf(entry.job));
      if (entry.kind === 'build') {
        const job = entry.job;
        const primary = `<button type="button" data-do="construction" data-key="build-job">
          ${icon('build')}<span class="auto-label"><b>Construction</b><small>${constructionStatus(job)}</small></span>
          <small class="auto-progress">${constructionProgress(job)}</small>${icon('next')}</button>`;
        return jobRow('partsQueue', undefined, 'construction', primary, job.paused, busy);
      }
      const o = entry.job;
      const title = orderTitle(o);
      const primary = `<button type="button" data-do="resource:${o.good}" data-key="order-row-${o.id}">
        ${badge(o.good)}<span class="auto-label"><b>${esc(title)}</b><small>${esc(orderLabel(o))}</small></span>${icon('next')}</button>`;
      return jobRow('autoWork', o.id, title, primary, o.paused, busy);
    }).join('');
    const power = a?.cores ? a.powered + '/' + a.cores + ' powered' : '';
    const nav = `<div class="auto-nav">${tabs('auto', { list: 'Jobs ' + count, rooms: 'Modules' }, page)}
      ${button('auto:add', 'Add job', 'plus', page === 'add' ? 'active' : 'go', busy || locked || full)}</div>`;
    const error = !locked && this.error ? `<p class="coral" role="alert">${esc(this.error)}</p>` : '';
    return `<section class="auto-console" aria-label="Automation" data-page="${page}">
      <header>${button('leaveMarket', 'Back', 'back')}<h2>Automation</h2><strong class="cut">${esc(s.name)}</strong>
        ${free ? nav : locked ? '' : `<span class="auto-power ${a?.powered ? 'mint' : 'gold'}">${icon('power')}${power}</span>
        <span class="auto-slots">${icon('automation')}${slots(s)}</span>`}</header>
      ${locked ? `<div class="auto-unlock" role="status">${icon('automation')}<span>Automations are unlocked by adding an Automation Core to your ship</span></div>` : ''}
      <fieldset class="auto-body"${locked ? ' disabled' : ''}>
        ${free ? '' : nav}
        ${page === 'add' && !locked ? '' : `<div class="auto-list scroll">
          ${page === 'list' ? error : ''}
          ${jobs.filter(j => j.paused).length > 1 ? button('auto:resumeAll', 'Resume all', 'play', 'go', busy) : ''}
          ${count ? list : '<h3>No jobs yet</h3>'}
          ${locked || !count ? '' : `<small>${free ? 'One flight at a time.' : 'Running jobs keep their slots. Ready jobs start in order. One flight at a time.'}</small>`}
          ${!locked && full ? '<small class="gold">Queue full. Remove a job to add another.</small>' : ''}
        </div>`}
        ${detail ? `<div class="auto-focus scroll" data-key="focus-${page}-${page === 'job' ? current?.id : ''}">${error}${detail}</div>` : ''}
      </fieldset></section>`;
  }
}
