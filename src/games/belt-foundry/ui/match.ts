import { Contact, helm, stances } from './controls';
import { PartsReview, stockForBuild } from './parts';
import { totals } from './builder';
import {
  CREDIT,
  MAX_NAME,
  parseCommand,
  GOOD_INFO,
  MADE,
  MODULES,
  PROJECT,
  RECIPES,
  TASKS,
  PRESETS,
  inspect,
  frontOf,
  reasonFor,
  units,
  type Command,
  type BeltSession,
  type Receipt,
  type Good,
  type Task,
  type Preset,
  type Stance,
  type MadeGood,
  type Notice,
  type OwnShipView,
  type Stock,
} from '../shared';
import { overlap } from './draft';
import type { Bridge } from './bridge';
import { button, esc, fmt } from './icons';
import { botText, cents, contents, displayTime, words, placement, idOf, cellCount } from './presentation';
import { meter, tabs } from './widgets';
import { badge } from './tiles';

const title = (s: string) => words(s).replace('No energy', 'Power low');
const noticeText = (n: Notice) =>
  [
    n.code === 'blocked'
      ? 'Route blocked · Choose a stop around the traffic'
      : n.code === 'targetGone'
        ? 'Target lost · Order cleared'
        : n.code === 'brokeOff'
          ? 'Hull separated'
          : title(n.code),
    n.code === 'brokeOff' && n.n ? n.n + ' modules' : n.n,
    n.good && GOOD_INFO[n.good].name,
    n.price && fmt(n.price / CREDIT) + ' cr',
  ]
    .filter(Boolean)
    .join(' · ');
export function message(receipt: Receipt) {
  if (!receipt.ok) {
    if (receipt.code === 'keepsHull') return 'Keep the hull connected. Cancel any attached plans first.';
    if (receipt.code === 'docked') return 'Keep the connected airlock until last or undock first.';
    return botText(reasonFor(receipt));
  }
  const r = receipt.made;
  if (!r) return 'Order confirmed';
  if (r.type === 'order')
    return `${r.filled ? 'Filled ' + r.filled + ' · ' + fmt(r.cash / CREDIT) + ' cr · Avg ' + fmt(r.cash / CREDIT / r.filled) : 'No fill'} · ${r.open} open`;
  if (r.type === 'transfer') return 'Transfer #' + r.transfer + ' queued';
  if (r.type === 'ship') return 'Hull #' + r.ship + ' planned';
  return r.modules.length + ' modules planned';
}
export function construction(ui: Bridge) {
  const modules = ui.draft.pieces.map(placement);
  const full = ui.build.newHull ? modules : [...ui.ship.blocks.map(placement), ...modules];
  const report = inspect(full, ui.view.project);
  const parent = ui.ship.blocks.find(
    (p) =>
      p.part === 'airlock' &&
      (!ui.build.newHull || ui.build.port === undefined || idOf(p) === ui.build.port) &&
      !!ui.ship.own.modules[idOf(p)]?.built &&
      frontOf(placement(p)).some((c) =>
        modules.some(
          (m) => m.type === 'airlock' && c.x === m.x && c.y === m.y && m.rot === (placement(p).rot + 2) % 4,
        ),
      ),
  );
  const connect = parent
    ? modules.findIndex(
        (m) => m.type === 'airlock' && frontOf(placement(parent)).some((c) => c.x === m.x && c.y === m.y),
      )
    : -1;
  const clash = ui.build.newHull && ui.draft.pieces.some((m) => ui.ship.blocks.some((p) => overlap(m, p)));
  const issue = report.issues[0];
  const problem = clash
    ? 'Move the drawing clear of the parent hull.'
    : issue
      ? {
          outside: 'Move the marked part inside the grid.',
          overlap: 'Separate the overlapping modules.',
          detached: 'Connect the loose modules to the hull.',
          blockedFront: 'Clear the space in front of the marked port or nozzle.',
          noAccess: 'Add a corridor beside the isolated module.',
          cutOff: 'Join the separated walkways.',
          noCommand: 'Add a command cabin or bridge.',
          noQuarters: 'Add quarters for the bots.',
          noReactor: 'Add a reactor for power.',
          noAirlock: 'Add an airlock.',
        }[issue.code]
      : ui.build.newHull && connect < 0
        ? 'Face an airlock toward the selected parent port.'
        : '';
  // The host also supports incremental work. A finished editor drawing
  // needs the shared operational checks as well, including stationary bases.
  const valid = modules.length > 0 && report.buildable && report.operational && !problem;
  return { modules, report, parent, connect, valid, clash, problem };
}
export function orderTicket(ui: Bridge): Command {
  const m = ui.market;
  return {
    type: 'placeOrder',
    side: m.buy ? 'buy' : 'sell',
    kind: m.kind,
    good: m.item(ui.data.instruments).id,
    qty: m.qty,
    limit: cents(m.price),
    stop: m.stop ? cents(m.trigger) : null,
    maxSpend: m.buy && m.kind === 'market' ? cents(m.price) * m.qty : null,
  };
}
function roster(names: readonly string[], current: string, action: string) {
  return tabs(action, Object.fromEntries(names.map((k) => [k, words(k)])), current);
}
function cargoFree(ship: OwnShipView, k: Good) {
  const c = ship.cargo;
  return Math.max(0, (c.stock[k] ?? 0) - (c.held[k] ?? 0) - (c.unreachable[k] ?? 0));
}
export function buildSummary(ui: Bridge) {
  const { valid, report: r, problem } = construction(ui);
  const { draft } = ui;
  if (!draft.pieces.length) return { summary: '', action: '' };
  return {
    summary: `${problem ? '<p role="alert">' + esc(problem) + '</p>' : ''}
    <div class="row"><span>${r.mobile ? 'Ship' : 'Station'} · ${r.mass} mass</span><span>${r.robots} bots · ${r.hold} capacity</span></div>
    <small>Generation ${r.output}/s · Demand ${r.demand}/s · ${r.operational ? 'Operational layout' : 'Incomplete layout'}</small>`,
    action: ui.live
      ? button(
          'construct',
          ui.build.newHull ? 'Start new hull' : 'Queue construction',
          'build',
          'hot',
          !valid || ui.live.busy,
        )
      : '',
  };
}
export class Live {
  private pending = 0;
  get busy() {
    return this.pending > 0 || this.session.pending.length > 0;
  }
  private values = new Map<string, string>();
  input(input: HTMLInputElement) {
    if (input.name.startsWith('detail.')) this.values.set(input.name, input.value);
  }
  private field(key: string, label: string, value: string | number | null, numeric = true) {
    const name = 'detail.' + this.ship + '.' + key;
    return `<label class="row">${label}<input class="detail-field" ${numeric ? 'type="number" min="0" max="100000" inputmode="numeric" placeholder="No limit"' : 'maxlength="' + MAX_NAME + '"'} name="${name}" value="${esc(this.values.get(name) ?? value ?? '')}"></label>`;
  }
  private read(key: string) {
    return this.ui.el
      .querySelector<HTMLInputElement>('.sheet input[name="detail.' + this.ship + '.' + key + '"]')!
      .value.trim();
  }
  private limit(key: string) {
    const raw = this.read(key);
    return raw === '' ? null : Number(raw);
  }
  stockRules(g: Good) {
    const rule = this.own.rules[g];
    return `<h3>Automatic depot transfers</h3><small>Bots collect up to the minimum and unload above the maximum while in range. Leave either blank to remove that limit.</small>
    ${this.field(g + '.min', 'Ship minimum', rule?.min ?? null)}
    ${this.field(g + '.max', 'Ship maximum', rule?.max ?? null)}
    ${button('rule', 'Save stock rule', 'check', 'go')}
    ${!this.ui.load ? button('dropStock', 'Jettison ' + (this.ui.amount || 0) + '…', undefined, 'danger', !(this.ui.amount > 0 && this.ui.amount <= this.free(g))) : ''}`;
  }
  contact?: Contact;
  target: 'depot' | number = 'depot';
  constructor(
    readonly ui: Bridge,
    readonly session: BeltSession,
    readonly signal: AbortSignal,
  ) {
    let timer: number | undefined;
    const link = () => {
      clearTimeout(timer);
      this.offerPair = false;
      if (session.link.state === 'reconnecting')
        timer = window.setTimeout(() => {
          this.offerPair = true;
          if (ui.panel === 'menu') ui.render();
        }, 3000);
    };
    link();
    const off = session.subscribe((reason) => {
      if (reason === 'link') link();
    });
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        off();
      },
      { once: true },
    );
  }
  private offerPair = false;
  get ship() {
    return Number(this.ui.ship?.key);
  }
  get own() {
    return this.ui.ship?.own;
  }
  get view() {
    return this.ui.view;
  }
  readThrough = -1;
  get latest() {
    return Object.entries(this.view.feed)
      .reverse()
      .find(([id, n]) => n.urgent && +id > this.readThrough)?.[1];
  }
  get issue() {
    if (this.session.pause) return 'Paused';
    if (this.session.pending.length) return 'Confirming';
    if (this.latest) return noticeText(this.latest);
    const s = this.own;
    if (units(s.shortage)) return 'Missing parts';
    if (s.work.find((w) => w.blocked)) return title(s.work.find((w) => w.blocked)!.blocked!);
    return helm(s).state || title(s.activity);
  }
  async send(cmd: Command, accepted?: (r: Receipt) => void, quiet = false) {
    if (this.signal.aborted) return;
    if (this.session.pause) {
      this.ui.panel = 'menu';
      this.ui.toast('Match paused. Resume play before sending orders.');
      return;
    }
    if (!parseCommand(cmd)) {
      this.ui.toast('Check the amounts, name or selected position.');
      return;
    }
    if (this.busy && cmd.type !== 'move') {
      this.ui.toast('Awaiting confirmation. Try again shortly.');
      return;
    }
    this.pending++;
    try {
      const r = await this.session.send(cmd);
      if (this.signal.aborted) return;
      if (r.ok) accepted?.(r);
      if (!r.ok) this.ui.lessonState?.interrupt(message(r));
      if (!quiet) this.ui.toast(message(r));
      return r;
    } catch (err) {
      if (!this.signal.aborted) this.ui.toast(String(err));
    } finally {
      this.pending--;
      if (!this.signal.aborted) this.ui.refresh();
    }
  }
  account() {
    const v = this.view;
    return `<h3>Recent fills</h3>${
      Object.values(v.me.fills)
        .reverse()
        .map(
          (r) => `<div class="row rule"><small>${displayTime(r.tick)}</small>
      <span>${title(r.side)} ${r.qty} ${GOOD_INFO[r.good].ticker}</span><span>${fmt(r.price / CREDIT)} cr each</span></div>`,
        )
        .join('') || '<small>No fills yet</small>'
    }`;
  }
  mission() {
    const { session: s, view: v } = this;
    if (v.result) {
      const r = v.result;
      return `<h3>${r.winners.length === 0 ? 'Draw' : r.winners.length > 1 ? 'Shared victory' : r.winners.includes(v.seat) ? 'Victory' : 'Race over'}</h3>
        <p>${esc(r.winners.map((seat) => v.corps[seat].name).join(' & '))} · ${title(r.reason)} · ${displayTime(r.tick)}</p>
        ${button('race', 'Project standings', 'project')}${button('exit', 'Back to title', 'back')}`;
    }
    const pause = s.pause;
    const waiting = pause?.waitingFor
      .filter((i) => i !== v.seat)
      .map((i) => v.corps[i].name)
      .join(', ');
    const manual = pause && (pause.reason === 'asked' || pause.reason === 'restored');
    const resume = manual && pause.waitingFor.includes(v.seat);
    const pair = this.offerPair || ['unpaired', 'lost'].includes(s.link.state);
    const save = s.mode === 'guest' ? 'Host saved' : 'Saved';
    const state = !pause
      ? 'In progress'
      : pause.reason === 'asked'
        ? 'Paused'
        : pause.reason === 'restored'
          ? 'Saved game'
          : 'Paused · ' + words(pause.reason);
    const status = !pause
      ? ''
      : pause.resumesIn !== null
        ? 'Resuming in ' + Math.ceil(pause.resumesIn / 1000) + 's'
        : pause.reason === 'saveFailed'
          ? 'Keep this window open and retry saving.'
          : waiting
            ? (resume ? 'Resume with ' : 'Waiting for ') + esc(waiting)
            : resume
              ? 'Ready to resume'
              : 'Waiting for connection';
    return `<div class="row session-state">
      <h3 class="${pause ? 'gold' : 'mint'}">${esc(state)}</h3><span class="line">${s.mode === 'solo' ? 'Solo' : title(s.mode) + ' · ' + title(s.link.state)} ${displayTime(v.tick)}</span></div>
      ${status ? '<span role="status">' + status + '</span>' : ''}
      ${pair ? button('pair', 'Reconnect phone', 'link', 'go') : ''}
      ${!pause ? button('pause', 'Pause', 'pause') : resume ? button('resume', 'Resume', 'play', 'go') : ''}
      ${s.link.problem ? '<p role="alert">' + esc(s.link.problem) + '</p>' : ''}
      <small>${save} at ${displayTime(s.savedTick)}${s.pending.length ? ' · ' + s.pending.length + ' awaiting confirmation' : ''}</small>
      ${s.pending.map(({ seq, command }) => `<span class="gold">#${seq} · ${title(command.type)} · Awaiting host</span>`).join('')}
      <div class="actions">${button('save', s.mode === 'guest' ? 'Save seat' : 'Save', 'save')}${button('exit', 'Save & exit', 'back')}</div>
      ${button('guide', 'First delivery', 'bot')}${button('help', 'How to play', 'help')}${button('motion', this.ui.el.classList.contains('calm') ? 'Use system motion' : 'Reduce motion', 'layers')}
      ${button('draw', v.corps[v.seat].offersDraw ? 'Withdraw draw offer' : 'Offer draw')}
      ${button('concede', 'Concede…', undefined, 'danger')}`;
  }
  transfers() {
    const s = this.own,
      d = this.view.me.depot;
    return `<div class="row"><span class="${s.depotInReach ? 'mint' : 'gold'}">${s.depotInReach ? 'In bot range' : 'Outside bot range'}</span>
    ${button('approach', 'Approach depot', 'move', 'go', !helm(s).flight)}</div>
    ${s.docked.length ? tabs('partner', { depot: 'Depot', ...Object.fromEntries(s.docked.map((k) => [k, this.view.ships[k]?.name ?? '#' + k])) }, String(this.target)) : ''}
    ${Object.entries(s.transfers)
      .map(
        ([id, t]) =>
          `<div class="row rule"><span>${title(t.state)} · ${t.moved} moved<br><small>${units(t.load) ? 'Load ' + contents(t.load) : ''}${units(t.unload) ? ' Unload ' + contents(t.unload) : ''}</small></span>${button('cancelTransfer:' + id, 'Cancel')}</div>`,
      )
      .join('')}
    ${Object.entries(s.workers)
      .filter(([, w]) => w.carrying && 'good' in w.carrying)
      .map(
        ([id, w]) =>
          '<small>Bot ' +
          id +
          ' · Carrying ' +
          (w.carrying && 'good' in w.carrying ? w.carrying.n + ' ' + GOOD_INFO[w.carrying.good].name : '') +
          '</small>',
      )
      .join('')}
    ${Object.values(this.view.me.outside)
      .map(
        (w) =>
          `<span class="${w.stranded ? 'coral' : 'sky'}">${w.stranded ? 'Stranded' : 'In transit'} · ${w.carrying ? ('good' in w.carrying ? w.carrying.n + ' ' + GOOD_INFO[w.carrying.good].name : 'Charge') : 'No cargo'}</span>`,
      )
      .join('')}
    ${units(s.cargo.unreachable) ? '<p role="alert">Unreachable · ' + contents(s.cargo.unreachable) + '</p>' + button('layer:Access', 'Trace access', 'layers') : ''}
    ${d.expansion ? button('expand', 'Expand +' + d.expansion.adds + ' · ' + contents(d.expansion.cost), 'depot') : ''}`;
  }
  free(g: Good) {
    return cargoFree(this.own, g);
  }
  review?: PartsReview;
  parts(queued = false) {
    const bill = queued ? this.own.shortage : totals(this.ui.data.parts, this.ui.draft.pieces);
    const valid = !queued && construction(this.ui).valid;
    return Object.entries(bill).map(([id, n]) =>
      stockForBuild(this.view, this.own, id as Good, n, valid, queued),
    );
  }
  shortages() {
    const s = this.own;
    if (!units(s.shortage)) return '';
    return (
      '<h3>Parts still needed on site</h3><small>After stock on this hull. Check access to linked storage rooms before buying.</small>' +
      this.parts(true)
        .map(({ good: k, needed: n, linked, inbound, depot, buy, open, take }) => {
          return `<div class="row"><span>${n} ${GOOD_INFO[k as Good].name}<br><small>${linked} linked · ${inbound} inbound · ${depot} depot${open ? ' · ' + open + ' on order' : ''}</small></span>
          ${buy ? button('restock:' + k, 'Buy ' + buy, 'trade') : open ? button('portfolio', 'Orders') : take && !s.depotInReach ? button('collect:' + k, 'Collect ' + take, 'cargo') : button('jobs', 'Check bots', 'jobs')}</div>`;
        })
        .join('')
    );
  }
  amount(g: Good) {
    const s = this.own,
      d = this.view.me.depot;
    const to = this.target === 'depot' ? undefined : this.view.ships[this.target];
    const paired = to?.own ? to : undefined;
    const available = this.ui.load
      ? paired
        ? cargoFree(paired, g)
        : (d.stock[g] ?? 0) - (d.held[g] ?? 0)
      : cargoFree(s, g);
    const free = (h: OwnShipView) => h.cargo.capacity - units(h.cargo.stock) - h.cargo.incoming;
    return { available, space: this.ui.load ? free(s) : paired ? free(paired) : this.ui.space };
  }
  jobs() {
    const s = this.own,
      job = this.ui.job as Task;
    if (job)
      return `<div class="row">${button('job:', 'Bot priorities', 'back')}<small>9 runs first</small></div>
      ${this.ui.priority(title(job), s.priorities[job])}
      ${button('priority:reset', 'Use preset')}`;
    return `<div class="row"><h3>${esc(s.name)}</h3>${button('systems', s.robots.total - s.robots.idle + ' busy · ' + s.robots.idle + ' idle', 'bot')}</div>
      ${roster(PRESETS, s.preset, 'preset')}
      <div class="task-grid">${TASKS.map((k) => `<button class="row ${job === k ? 'active' : ''}" data-do="job:${k}"><span>${title(k)}</span><b>${s.priorities[k]} / 9</b></button>`).join('')}
      </div><h3>Pending work</h3>
      ${
        s.work
          .map(
            (
              w,
            ) => `<div class="row rule"><span>${w.urgent ? 'Urgent · ' : w.priority + ' · '}${title(w.task)} ${w.good ? contents({ [w.good]: w.n }) : ''}<br><small>${w.worker === null ? 'Unassigned' : 'Bot ' + w.worker} · ${displayTime(w.since)}</small></span>
        <b class="${w.blocked ? 'coral' : 'mint'}">${title(w.blocked ?? w.step)}</b></div>`,
          )
          .join('') || '<small>Queue empty</small>'
      }`;
  }
  module() {
    const p = this.ui.build.selected;
    const m = p ? this.own.modules[idOf(p)] : undefined;
    if (!m) return '<p>This module is gone.</p>';
    const def = MODULES[m.type],
      factory = m.factory;
    return `<div class="line">${badge(p!.glyph)}<h3 class="grow">${def.name}</h3><span>${title(m.status)}</span></div>
      <p>${botText(def.about)}</p>
      <div class="row"><span>Integrity ${m.health}%</span>${button('power', m.on ? 'Switch off' : 'Switch on', 'power')}</div>
      ${m.energy ? `<span>Charge ${m.energy.stored}/${m.energy.capacity} · ${m.energy.incoming} inbound · ${def.energy?.use ?? 0}/s active</span>` : ''}
      ${m.site ? `<span>Site ${m.site.progress}% · Delivered ${contents(m.site.delivered)} · Need ${contents(m.site.missing)}</span>${meter(m.site.progress, 100, 'Construction')}` : ''}
      ${m.input || m.output ? `<small>Input ${contents(m.input)} · Output ${contents(m.output)}</small>` : ''}
      ${
        factory
          ? `<h3>Batch · ${factory.progress}%</h3>${meter(factory.progress, 100, 'Batch')}
        <span>${fmt(factory.rate)} / ${fmt(factory.bestRate)} per minute</span>
        ${MADE.filter((k) => RECIPES[k].sector === def.factory?.sector)
          .map((k) =>
            button('produce:' + k, GOOD_INFO[k].name, undefined, factory.good === k ? 'active' : ''),
          )
          .join('')}
        ${factory.good ? button('recipe:' + factory.good, 'Recipe', 'layers') + this.field('cap.' + idOf(p!), 'Stop at stock', factory.limit) + button('cap', 'Apply production limit', 'check') + button('produce:off', 'Stop production') : ''}`
          : ''
      }
      ${this.ui.priority('Priority', m.priority ?? undefined)}
      ${button('priority:reset', 'Use ship priority')}${button('dismantle', m.built ? 'Remove module…' : 'Cancel construction…', undefined, 'danger')}`;
  }
  helmInfo() {
    const h = helm(this.own);
    return `<div class="row"><strong>Command · ${h.active}/${h.total} online</strong>${h.state ? '<b class="gold">' + h.state + '</b>' : ''}</div>
      ${h.reason ? '<small>' + h.reason + '</small>' : ''}
      ${h.disabled && h.recovery ? '<small>Command repair · ' + (units(h.recovery.missing) ? 'Needs ' + contents(h.recovery.missing) : h.recovery.progress + '%') + '</small>' : ''}
      ${h.offline !== undefined ? button('restorePower:' + h.offline, 'Enable command', 'power', 'go') : h.disabled ? button('page:build', 'Inspect hull', 'build') : ''}
      ${this.view.corps[this.view.seat].truce !== null ? '<small>Truce · No firing until command recovers and the grace period ends.</small>' : ''}`;
  }
  fleet() {
    const s = this.own;
    return `<div class="row">${this.field('name', 'Ship name', s.name, false)}${button('rename', 'Rename')}</div><span>Mass ${s.mass} · Speed ${cellCount(s.motion.speed)} cells/s · Brake ${cellCount(s.motion.brake)} cells/s²</span>
      ${s.docked.length ? button('undock', 'Undock') + button('cargo', 'Transfer cargo', 'cargo') + button('abandon', 'Dismantle docked hull…', undefined, 'danger') : ''}
      ${this.ui.data.ships
        .filter((h) => h.own !== s)
        .map(
          (h) =>
            `<div class="row">${esc(h.name)}${button('dock:' + h.key, 'Dock', undefined, '', !helm(s).flight)}${button('follow:' + h.key, 'Follow', undefined, '', !helm(s).flight)}</div>`,
        )
        .join('')}
`;
  }
  combat() {
    const rivals = Object.entries(this.view.ships).filter(([, h]) => !h.own);
    return (
      this.helmInfo() +
      stances(this.own) +
      (rivals.length
        ? '<h3>In sight</h3>' +
          rivals.map(([id, h]) => button('contact:' + id, h.name + ' · Pick module', 'inspect')).join('')
        : '') +
      (this.own.activity === 'underConstruction' && this.own.docked.length
        ? button('abandon', 'Recover unfinished hull…', undefined, 'danger')
        : '')
    );
  }
  alerts() {
    const ship = this.own;
    const waiting = Object.values(ship.transfers).some(
      (t) => t.with === 'depot' && t.state === 'waitingForReach',
    );
    const blocked = ship.work.find((w) => w.blocked);
    const count = Object.keys(this.view.feed).length;
    return `<div class="row"><h3>${esc(ship.name)}</h3><span class="sky">${esc(this.issue)}</span></div>
      ${helm(ship).disabled ? this.helmInfo() : ''}
      ${waiting ? `<div class="row rule"><span>Transfer waiting<br><small>Outside bot range</small></span>${button('approach', 'Approach depot', 'move', 'go', !helm(ship).flight)}</div>` : ''}
      ${blocked ? '<p>' + title(blocked.task) + ' · ' + title(blocked.blocked!) + '</p>' : ''}
      <div class="actions">${button('jobs', 'Bot priorities', 'jobs')}${button('cargo', 'Cargo', 'cargo')}</div>
      ${!count && !waiting && !blocked ? '<small>No new alerts.</small>' : ''}
      ${units(this.own.shortage) ? '<p>Shortage · ' + contents(this.own.shortage) + '</p>' + button('cargo', 'Check depot', 'depot') : ''}
      ${Object.entries(this.view.feed)
        .reverse()
        .map(([id, n]) =>
          button('notice:' + id, displayTime(n.tick) + ' · ' + noticeText(n), n.urgent ? 'alert' : 'next'),
        )
        .join('')}`;
  }
  project() {
    return Object.entries(this.view.corps)
      .map(
        ([
          id,
          c,
        ]) => `<h3>${esc(c.name)}${+id === this.view.seat ? ' · You' : ''}${c.conceded ? ' · Conceded' : ''}</h3>
      ${PROJECT.map((k) => {
        const p = c.project[k];
        return `<div class="row"><span>${MODULES[k].name}</span><span>${p.installed}/${p.needed} · ${p.online ? 'Online' : 'Offline'}</span></div>${meter(p.installed, p.needed, k)}`;
      }).join('')}`,
      )
      .join('');
  }
  action(key: string, arg: string) {
    const { ui, session, ship, view, own } = this;
    const { market: m, flight: f, panel, build: b } = ui;
    const queue = f.queue;
    const selected = b.selected;
    const module = selected ? idOf(selected) : -1;
    const cmd = (c: Command, ok?: () => void) => {
      void this.send(c, ok);
      return true;
    };
    const done = () => {
      ui.panel = '';
      ui.page = 'map';
      f.target = '';
    };
    const task = () => {
      ui.panel = 'jobs';
    };
    const safe = (fn: () => Promise<void>) => {
      void fn().catch((e) => ui.toast(String(e)));
      return true;
    };
    switch (key) {
      case 'save':
        return safe(async () => {
          await session.save();
          ui.toast(
            session.mode === 'guest'
              ? 'Saved your seat. The host keeps the match.'
              : 'Saved at ' + displayTime(session.savedTick),
          );
        });
      case 'pause':
        session.askPause();
        return true;
      case 'resume':
        session.resume();
        return true;
      case 'pair':
        return safe(() => session.pair());
      case 'draw':
        return cmd({ type: 'offerDraw', on: !view.corps[view.seat].offersDraw });
      case 'concede':
        if (confirm('Leave this race? Your ships will stay in the belt.')) return cmd({ type: 'concede' });
        return true;
      case 'notice': {
        const n = view.feed[+arg];
        this.readThrough = Math.max(+arg, this.readThrough);
        if (!n) return true;
        if (n.ship && view.ships[n.ship]?.own) ui.choose(String(n.ship));
        if (n.module !== undefined) ui.build.selected = ui.ship.blocks.find((m) => idOf(m) === n.module);
        if (n.code === 'blocked') {
          ui.panel = 'route';
          return true;
        }
        if (['targetGone', 'attacked', 'brokeOff', 'shipLost', 'rivalSighted'].includes(n.code)) {
          ui.panel = 'fleet';
          return true;
        }
        if (n.code === 'noEnergy' || n.code === 'unreachable') {
          ui.page = 'build';
          ui.build.overlay = n.code === 'noEnergy' ? 'Power' : 'Access';
          ui.panel = '';
        } else if (n.deposit !== undefined) {
          ui.run('site', 'a' + n.deposit);
        } else
          ui.panel =
            n.code === 'depotFull'
              ? 'portfolio'
              : n.code === 'missingParts'
                ? 'materials'
                : n.code.includes('roject')
                  ? 'race'
                  : n.code.startsWith('order')
                    ? 'portfolio'
                    : 'cargo';
        return true;
      }
      case 'mine':
        return cmd(
          { type: 'mine', ship, deposit: Number(f.target.slice(1)), queue: helm(own).flight && queue },
          () => {
            done();
            ui.advance(1);
          },
        );
      case 'approach':
        return cmd({ type: 'visitDepot', ship, queue }, () => {
          done();
          ui.advance(2);
        });
      case 'pop':
        return cmd({ type: 'undoWaypoint', ship });
      case 'clear':
        if (
          own.route.length > 1 &&
          !confirm('Clear all ' + own.route.length + ' stops for ' + own.name + '?')
        )
          return true;
        return cmd({ type: 'stop', ship });
      case 'follow':
        return cmd({ type: 'follow', ship, target: +arg }, done);
      case 'dock':
        return cmd({ type: 'dock', ship, target: +arg, queue }, done);
      case 'undock':
        return cmd({ type: 'undock', ship }, done);
      case 'stance':
        return cmd({ type: 'setStance', ships: [ship], stance: arg as Stance });
      case 'contact': {
        const t = view.ships[+arg];
        if (!t || t.own) return true;
        this.contact = new Contact(+arg, t.sighting, ship);
        ui.panel = 'contact';
        return true;
      }
      case 'aim':
        if (panel === 'contact') this.contact?.pick(view, +arg);
        return true;
      case 'attack': {
        if (panel !== 'contact' || !this.contact || !session.view) return true;
        const { order, problem } = this.contact.review(session.view, ship);
        if (!order) {
          ui.toast(problem);
          return true;
        }
        const requested = this.contact;
        return cmd(order, () => {
          if (this.contact === requested && ui.panel === 'contact') done();
        });
      }
      case 'restorePower':
        if (helm(own).offline !== arg) return true;
        return cmd({ type: 'setActive', ship, module: +arg, on: true });
      case 'abandon':
        if (
          own.docked.length &&
          confirm('Dismantle all of ' + own.name + '? Transfer any cargo first. Bots will recover the parts.')
        )
          return cmd({ type: 'remove', ship, modules: Object.keys(own.modules).map(Number) });
        return true;
      case 'rename':
        return cmd({ type: 'rename', ship, name: this.read('name') });
      case 'cap': {
        const good = own.modules[module]?.factory?.good;
        if (good) return cmd({ type: 'setRecipe', ship, module, good, limit: this.limit('cap.' + module) });
        return true;
      }
      case 'dropStock':
        if (
          confirm(
            'Jettison ' + ui.amount + ' ' + GOOD_INFO[ui.cargo as Good].name + '? Any ship can collect it.',
          )
        )
          return cmd({ type: 'jettison', ship, stock: { [ui.cargo]: ui.amount } }, () => {
            ui.panel = 'cargo';
          });
        return true;
      case 'preset':
        return cmd({ type: 'setPreset', ship, preset: arg as Preset });
      case 'priority': {
        const priority = arg === 'reset' ? null : +arg;
        return panel === 'module'
          ? cmd({ type: 'setPriority', ship, module, priority })
          : cmd({ type: 'setTaskPriority', ship, task: ui.job as Task, priority }, task);
      }
      case 'power':
        return cmd({ type: 'setActive', ship, module, on: !own.modules[module].on });
      case 'produce':
        return cmd({
          type: 'setRecipe',
          ship,
          module,
          good: arg === 'off' ? null : (arg as MadeGood),
          limit: null,
        });
      case 'dismantle':
        if (confirm('Remove this module? Bots must carry its parts back.'))
          return cmd(
            { type: own.modules[module].built ? 'remove' : 'cancelBuild', ship, modules: [module] },
            () => {
              ui.panel = '';
              b.selected = undefined;
            },
          );
        return true;
      case 'reviewParts':
        this.review = new PartsReview(this, arg === 'queued');
        ui.panel = 'parts';
        return true;
      case 'include':
        this.review?.toggle(arg);
        return true;
      case 'confirmParts':
        if (panel === 'parts') void this.review?.confirm();
        return true;
      case 'restock': {
        const item = ui.data.instruments.find((i) => i.id === arg)!;
        const qty = this.parts(true).find((p) => p.good === item.id)?.buy;
        if (!qty) return true;
        m.open(item, 'ticket', true, qty);
        ui.page = 'exchange';
        ui.panel = '';
        return true;
      }
      case 'takePart':
      case 'pickup':
      case 'collect': {
        this.target = 'depot';
        ui.cargo = arg;
        ui.load = true;
        ui.retain = 0;
        const { available, space } = this.amount(arg as Good);
        ui.amount = Math.max(
          1,
          Math.min(
            available,
            space,
            key === 'pickup'
              ? available
              : (this.parts(key === 'collect').find((p) => p.good === arg)?.take ?? 0),
          ),
        );
        ui.panel = 'transfer';
        return true;
      }
      case 'partner':
        this.target = arg === 'depot' ? 'depot' : +arg;
        return true;
      case 'maximum': {
        const { available, space } = this.amount(ui.cargo as Good);
        ui.amount = Math.min(available - ui.retain, space);
        return true;
      }
      case 'transfer': {
        const goods: Stock = { [ui.cargo]: ui.amount };
        return cmd(
          {
            type: 'transfer',
            ship,
            with: this.target,
            load: ui.load ? goods : {},
            unload: ui.load ? {} : goods,
          },
          () => {
            ui.panel = 'cargo';
            if (!ui.load) ui.advance(3);
          },
        );
      }
      case 'rule':
        return cmd({
          type: 'setStockRule',
          ship,
          good: ui.cargo as Good,
          min: this.limit(ui.cargo + '.min'),
          max: this.limit(ui.cargo + '.max'),
        });
      case 'cancelTransfer':
        return cmd({ type: 'cancelTransfer', ship, transfer: +arg });
      case 'construct': {
        const { parent, connect, modules, valid } = construction(ui);
        const submitted = b.draft.pieces;
        if (!valid) return true;
        return cmd(
          b.newHull && parent
            ? {
                type: 'buildShip',
                parent: ship,
                airlock: idOf(parent),
                blueprint: { name: ui.draft.name.trim().slice(0, 24) || 'New hull', modules },
                connect,
              }
            : { type: 'build', ship, modules },
          () => {
            // A delayed acknowledgement belongs to the submitted drawing.
            if (b.draft.pieces !== submitted) return;
            b.draft.ghost = undefined;
            b.port = undefined;
            b.draft.name = '';
            b.draft.pieces = [];
            b.draft.undo = [];
            b.draft.redo = [];
            b.newHull = false;
            b.selected = undefined;
            ui.designs?.remember(String(ship), b);
            if (ui.build === b && ui.panel === 'materials') ui.panel = '';
            ui.advance(5);
          },
        );
      }
      case 'expand':
        if (confirm('Use depot stock to expand capacity?')) return cmd({ type: 'expandDepot' });
        return true;
      case 'submit': {
        if (!m.review || m.preview(m.item(ui.data.instruments), ui.data.cash, ui.space).problem) return true;
        const order = orderTicket(ui);
        m.review = false;
        return cmd(order, () => {
          m.tab = 'orders';
        });
      }
      case 'cancel':
        return cmd({ type: 'cancelOrder', order: +arg });
    }
    return false;
  }
}
