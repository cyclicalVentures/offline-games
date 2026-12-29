import {
  AUTOMATION_SLOTS, MAX_AUTOMATION_JOBS, MODULES, GOOD_INFO, RAW, RECIPES, bomOf, goodsIn, units,
  type AutomationEndpoint as End, type AutomationJobView as Job, type AutomationPlan as Plan,
  type Command, type FabGood, type Good, type OwnShipView, type RawGood, type View,
} from '../shared';
import { shortageActions } from './shortages';
import { badge } from './atlas';
import { forecast, more, readings } from './automation-estimate';
import { assigned, chipFor, jobChip, jobStatus, jobTitle, progress } from './automation-state';
import { button, esc, fmt, icon, tool } from './icons';
import { recipesIn, fabFor } from './goods';
import { bill, fundsOf, lacking } from './parts';
import { pick, type Option } from './picker';
import { contents } from './presentation';
import { exchangesOf, stationName, stationNear } from './station';
import { meter, quantityField, stepper, tabs } from './widgets';

const kinds = { industry: 'Industry', mine: 'Mining', freight: 'Freight' };
const regionName = (v: View, index: number) => index ? v.map.regions?.[index - 1]?.name ?? 'Unknown region' : 'Starting zone';
const endpoint = (key: string): End => key.startsWith('s') ? { ship: +key.slice(1) } : { station: +key.slice(1) };
const endLabel = (v: View, end: End) => 'ship' in end ? (v.ships[end.ship]?.own ? v.ships[end.ship].name : 'Lost ship')
  : end.station < exchangesOf(v).length ? stationName(v, end.station) : 'Lost depot';

export function destinations(v: View, id: number): Option[] {
  const stops = exchangesOf(v).map((_, i) => ({ value: 'd' + i, label: stationName(v, i), icon: icon('depot') }));
  return stops.concat(Object.entries(v.ships).flatMap(([k, h]) =>
    +k !== id && h.own ? [{ value: 's' + k, label: h.name, icon: icon('ship') }] : []));
}

const afterMining = (name?: string) => name === undefined ? 'Wait for pickup' : 'Unload at ' + name + ', then return';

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
  const state = !a?.cores ? 'Needs Automation Core' : !a.powered ? 'Core offline' : slots(s);
  const label = 'Automation · ' + state;
  // Keep the reason touch-accessible. The locked control can only show the build requirements.
  return `<button type="button" data-do="automation" class="auto-tool" aria-label="${label}" title="${label}"
    ${!a?.cores ? 'aria-disabled="true"' : ''}>${icon('automation')}<span>Automation</span>
    ${!a?.cores ? '<i class="auto-lock"></i>' : `<i class="${!a.powered ? 'waiting' : 'automated'}"></i>`}</button>`;
}

export function lockedAutomation(v: View, ship: number) {
  const h = v.ships[ship];
  const cost = bomOf('automationCore', v.project), funds = fundsOf(v, ship);
  const { missing, bring } = lacking(cost, funds);
  const parts = (list: typeof missing) => list.map(([g, n]) =>
    n + ' ' + (g === 'niu' ? 'NIU' : g === 'control' && n > 1 ? 'control assemblies' : GOOD_INFO[g].name.toLowerCase())).join(' · ');
  const shortage = missing.length ? 'Missing ' + parts(missing) : bring.length ? 'Bring ' + parts(bring) : '';
  return {
    title: 'Automation Core required',
    foot: (v.practice ? '' : button('resource:niu', 'NIU sources', 'info')) + button('buildCore', 'Build Core', 'build', 'go'),
    wide: true,
    body: `<div class="decision-summary"><b class="${shortage ? 'gold' : 'mint'}">${esc(shortage || 'All parts in reach')}</b>
      <small>Build → Command · One powered 2×2 Core runs ${AUTOMATION_SLOTS} jobs on ${esc(h.name)}.</small></div>
      <div class="auto-heading">${badge('niu')}<span>${v.mode === 'warp' ? 'Make an NIU in Fabricator III or buy one on the Market.' :
        'Buy an NIU at the Colony or on the Market when a delivery lands.'}</span></div>
      ${h.own && h.automation?.jobs.length ? button('automation:list', 'Review waiting jobs', 'jobs') : ''}
      ${bill(v, ship, cost, funds)}
      <small>Basic Make and Maintain in Resources work without a Core.</small>`,
  };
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
  private ore: RawGood = 'iron';
  private region = 0;
  private freight: Good = 'steel';
  private from = '';
  private to = '';
  private mineTo = 'wait';
  private reserve = 0;
  private minimum = 1;
  private expanded = false;
  room?: number;
  error = '';

  constructor(v: View, readonly ship: number, start?: string) {
    const stops = destinations(v, ship);
    this.from = 'd' + stationNear(v, ship);
    this.to = stops.find(o => o.value !== this.from)?.value ?? '';
    this.qty = RECIPES[this.product].output;
    const s = v.ships[ship];
    if (!s?.own) return;
    const jobs = s.automation?.jobs ?? [];
    if (start === 'mine' || start === 'freight') {
      this.page = 'add';
      this.kind = start;
    } else if (start && jobs.some(j => j.id === +start)) {
      this.selected = +start;
      this.page = 'job';
    } else if (!jobs.length) this.page = 'add';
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
      case 'autoRegion': this.region = +value; break;
      case 'autoOre': this.ore = value as RawGood; break;
      case 'autoMineTo': this.mineTo = value; break;
      case 'autoGood': this.freight = value as Good; break;
      case 'autoFrom':
        if (value === this.to) this.to = this.from;
        this.from = value;
        break;
      case 'autoTo': this.to = value; break;
    }
  }

  plan(v: View): Plan | undefined {
    const has = (key: string) => destinations(v, this.ship).some(o => o.value === key);
    if (this.kind === 'industry') return { kind: 'industry', good: this.product, target: this.target, qty: this.qty };
    if (this.kind === 'mine') {
      const wait = this.mineTo === 'wait';
      if ((!wait && !has(this.mineTo)) || this.region > (v.map.regions?.length ?? 0)) return;
      return { kind: 'mine', ore: this.ore, region: this.region, to: wait ? null : endpoint(this.mineTo) };
    }
    if (this.from !== this.to && has(this.from) && has(this.to))
      return { kind: 'freight', good: this.freight, from: endpoint(this.from), to: endpoint(this.to),
        minStock: this.reserve, minCargo: this.minimum };
  }

  act(v: View, s: OwnShipView, key: string, arg: string, n: string, qty?: number): Command | undefined {
    const ship = this.ship, jobs = s.automation?.jobs ?? [];
    this.error = '';
    if (key === 'autoType' && arg !== this.kind) this.expanded = false;
    if (key === 'autoType' && (arg === 'industry' || arg === 'mine' || arg === 'freight')) this.kind = arg;
    if (key === 'autoTarget' && (arg === 'make' || arg === 'maintain')) this.target = arg;
    if (key !== 'auto') return;
    if (arg === 'list' || arg === 'rooms' || arg === 'add') {
      this.page = arg;
      this.expanded = false;
    }
    if (arg === 'details') this.expanded = !this.expanded;
    if (arg === 'job') {
      this.selected = +n;
      this.page = 'job';
    }
    if (arg === 'submit' && s.automation?.cores && this.page === 'add') {
      const plan = this.plan(v);
      if (plan && jobs.length < MAX_AUTOMATION_JOBS) return { type: 'automate', ship, plan };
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
    if (command.type === 'automationJob' && command.action === 'cancel') {
      this.selected = undefined;
      this.page = before.automation?.jobs.length === 1 ? 'add' : 'list';
      return;
    }
    if (command.type !== 'automate') return;
    this.expanded = false;
    this.addingAfter = new Set(before.automation?.jobs.map(j => j.id));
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
      const regions = [{ label: regionName(v, 0), value: '0' },
        ...(v.map.regions ?? []).map((r, i) => ({ label: r.name, value: String(i + 1) }))];
      const actions = [{ value: 'wait', label: afterMining(), icon: icon('cargo') },
        ...stops.map(stop => ({ ...stop, label: afterMining(stop.label) }))];
      return field('Ore', pick('autoOre', 'Ore', RAW.map(material), this.ore)) +
        field('Region', pick('autoRegion', 'Region', regions, String(this.region))) +
        field('When full', pick('autoMineTo', 'When full', actions, this.mineTo)) +
        (this.mineTo === 'wait' ? '<small>Fly to known deposits. Wait at the asteroid until there’s room.</small>' :
          '<small>Fly to known deposits. Unload the mined ore and repeat.</small>');
    }
    return field('Cargo', pick('autoGood', 'Cargo', goodsIn(v.mode).map(material), this.freight)) +
      '<div class="auto-pair">' + field('From', pick('autoFrom', 'Freight source', stops, this.from)) +
      field('To', pick('autoTo', 'Freight destination', stops.filter(o => o.value !== this.from), this.to)) +
      '</div><small>Fly between stops. Existing cargo stays aboard.</small>';
  }

  private limits() {
    return '<div class="auto-pair">' + field('Leave at source', stepper('autoReserve', 'Units kept at source', this.reserve, 0, 100000)) +
      field('Min. shipment', stepper('autoMin', 'Minimum shipment', this.minimum, 1, 100000)) +
      '</div><small>Minimum per trip. Extra stock may travel too. One flight at a time.</small>';
  }

  private requirement(s: OwnShipView, plan: Plan) {
    if (!s.automation?.powered) return 'Power the Automation Core';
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
    const estimate = plan && forecast(v, this.ship, s, plan);
    const existing = plan?.kind === 'industry' && s.production?.some(o => o.good === plan.good && o.status !== 'done');
    const fail = !a?.cores ? 'Add an Automation Core.' : a.jobs.length >= MAX_AUTOMATION_JOBS ?
      'Remove a job before adding another.' : existing ? 'This product already has an order.' : !plan ? 'Choose a valid route.' : '';
    const showing = !!(this.expanded && plan && estimate);
    const wait = !fail && plan && (this.requirement(s, plan) || estimate?.wait);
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
          this.kind === 'freight' ? this.limits() : '') : this.fields(v)}
      </div>
      <div class="auto-submit">${estimate ? `<button type="button" class="auto-summary" data-do="auto:details" aria-expanded="${showing}">
          <span class="decision-summary"><b class="${estimate.warning || wait || fail ? 'gold' : ''}">${esc(reason)}</b><small>${label}</small></span>
          ${icon(showing ? 'back' : 'next')}</button>` : `<small>${esc(fail)}</small>`}
      ${button('auto:submit', wait ? 'Queue & wait' : 'Queue job', wait ? undefined : 'check', wait ? 'warn' : 'go', busy || !!fail)}</div></div>`;
  }

  private job(v: View, s: OwnShipView, j: Job, rank: number, busy: boolean) {
    const p = j.plan;
    const rooms = j.modules.map(id => s.modules[id] && MODULES[s.modules[id].type].name).filter(Boolean);
    const target = p.kind === 'industry' ? `<label class="auto-goal">${p.target === 'make' ? 'Total' : 'Target'}
      ${quantityField('autoGoal-' + j.id, p.target === 'make' ? 'Total units to make' : 'Units to keep aboard', p.qty, 1, 100000)}</label>` : '';
    const path = p.kind === 'industry' ? '' : `<p>${esc(summary(v, p))}</p>`;
    const estimate = forecast(v, this.ship, s, p, j);
    const state = j.active ? 'Using 1 slot' : 'No slot in use';
    const need = j.remainingMissing ?? j.missing;
    const actions = j.order === undefined ? '' : shortageActions(v, this.ship, 'p' + j.order);
    const parts = actions || (need && units(need) ? `<small class="gold">${j.remainingMissing ? 'Target short' : 'Next batch short'} ${esc(contents(need))}</small>` : '');
    const count = s.automation!.jobs.length;
    return `<div class="auto-detail" data-key="job-${j.id}">
      <div class="auto-heading">${badge(p.kind === 'mine' ? p.ore : p.good)}<h2>${esc(jobTitle(j))}</h2>${target}</div>
      ${path}
      <div class="auto-reading"><b class="${j.paused ? '' : j.status === 'done' || j.status === 'stocked' ? 'mint' : jobChip(j)}">${esc(jobStatus(j))}</b><b>${p.kind !== 'industry' ? progress(j) : j.progress + (p.target === 'make' ? ' made' : ' aboard')}</b></div>
      ${p.kind === 'industry' ? meter(Math.min(p.qty, j.progress), p.qty, 'Units') : ''}
      ${parts}
      <div class="auto-ops">${j.status === 'done' ? '' : button('auto:' + (j.paused ? 'resume:' : 'pause:') + j.id,
        j.paused ? 'Resume job' : 'Pause job', j.paused ? 'play' : 'pause', j.paused ? 'go' : '', busy)}
        ${button('auto:cancel:' + j.id, j.status === 'done' ? 'Remove' : 'Cancel job', 'clear', 'plain coral', busy)}</div>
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
    const a = s.automation, jobs = a?.jobs ?? [];
    if (this.addingAfter) {
      const added = jobs.find(j => !this.addingAfter!.has(j.id));
      if (added) {
        this.selected = added.id;
        this.addingAfter = undefined;
        this.page = 'job';
      }
    }
    if (!jobs.length && this.page !== 'rooms') this.page = 'add';
    const current = jobs.find(j => j.id === this.selected) ?? jobs[0];
    const detail = this.page === 'rooms' ? this.rooms(s) :
      this.page === 'add' || !current ? this.form(v, s, busy) : this.job(v, s, current, jobs.indexOf(current) + 1, busy);
    const row = (j: Job, index: number) => `<button data-do="auto:job:${j.id}" data-key="job-row-${j.id}"
        aria-pressed="${current === j && this.page !== 'add' && this.page !== 'rooms'}">
        <span class="auto-index">${index + 1}</span><span class="auto-label"><b>${esc(jobTitle(j))}</b>
        <small class="${j.paused ? '' : j.status === 'done' || j.status === 'stocked' ? 'mint' : jobChip(j)}">${esc(jobStatus(j))}</small></span>
        ${j.active ? icon('automation') : icon(j.paused ? 'pause' : 'next')}</button>`;
    const power = a?.cores ? a.powered + '/' + a.cores + ' powered' : 'Core required';
    return `<section class="auto-console" aria-label="Automation" data-page="${this.page}">
      <header>${button('leaveMarket', 'Back', 'back')}<h2>Automation</h2><strong class="cut">${esc(s.name)}</strong>
        <span class="auto-power ${a?.powered ? 'mint' : 'gold'}">${icon('power')}${power}</span>
        <span class="auto-slots">${icon('automation')}${slots(s)}</span></header>
      <div class="auto-body">
        <div class="auto-queue">
          <div class="auto-nav">${button('auto:list', 'Jobs ' + jobs.length, undefined, this.page === 'list' || this.page === 'job' ? 'active' : '')}
            ${button('auto:rooms', 'Modules', undefined, this.page === 'rooms' ? 'active' : '')}
            ${button('auto:add', 'Add job', 'plus', 'go', busy || !a?.cores || jobs.length >= MAX_AUTOMATION_JOBS)}</div>
          <div class="auto-list scroll">${jobs.length ? jobs.map(row).join('') : '<h3>No jobs yet</h3>'}
            <small>Running jobs keep their slots. Ready jobs start in order. One flight at a time.</small>
            ${jobs.length >= MAX_AUTOMATION_JOBS ? '<small class="gold">Queue full. Remove a job to add another.</small>' : ''}
          </div>
        </div>
        <div class="auto-focus scroll" data-key="focus-${this.page}-${this.page === 'job' ? current?.id : ''}">${this.error ? `<p class="coral" role="alert">${esc(this.error)}</p>` : ''}${detail}</div>
      </div></section>`;
  }
}
