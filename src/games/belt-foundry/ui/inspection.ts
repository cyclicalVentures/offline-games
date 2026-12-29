import { assigned, jobStatus, jobTitle, progress } from './automation-state';
import { slots } from './automation';
import {
  CELL,
  GOOD_INFO,
  goodsIn,
  MODULES,
  PACKET,
  RECIPES,
  TICK_RATE,
  batchSeconds,
  botAt,
  explain,
  progressAt,
  quiet,
  reasonsOf,
  units,
  ghostBill,
  repairBill,
  remaining,
  addStock,
  type BuildSupply,
  type Blocker,
  type BotView,
  type GhostView,
  type Good,
  type FabGood,
  type GameMode,
  type OwnModuleView,
  type OwnShipView,
  type Place,
  type RockView,
  type View,
  type Stock,
} from '../shared';
import { stockKinds, badge } from './atlas';
import { button, esc, fmt, icon } from './icons';
import { changeSeconds, changingUntil } from './changeover';
import { countdown } from './freight';
import { hopeOf, type Hope } from './signs';
import { contents, displayTime, moduleText, words } from './presentation';
import { advanced, tabs, meter, quantityField } from './widgets';
import { pick, type Option } from './picker';
import { facts } from './editor';
import { actual, nominal } from './throughput';
import { recipesIn } from './goods';
import { batchEnergy, drillPace, effect, power } from './stats';
import { livingRoom } from './expedition/passengers';
import { contains } from './plan';

export const label = (g: Good) => badge(g) + esc(GOOD_INFO[g].name);
export const stocks = (stock: Stock, empty = 'Empty') =>
  stockKinds(stock)
    .map((g) => `<div class="row rule"><span>${label(g)}</span><b>${stock[g]}</b></div>`)
    .join('') || `<small>${empty}</small>`;
/** What is in a rock. In sight the units are exact, out of sight only the kinds are known. */
export function ores(rock: RockView, title = `<h3>${rock.kind === 'wreck' ? 'In the wreck' : 'In the rock'}</h3>`) {
  const { live, stock } = rock;
  const kinds = live && stock ? stockKinds(stock) : rock.ores;
  return `${title}${
    kinds
      .map(
        (g) =>
          `<button type="button" class="ore" data-do="resource:${g}" aria-label="${esc(GOOD_INFO[g].name)}, ${live && stock ? stock[g] + ' units' : 'amount unknown'}"><span>${label(g)}</span><b>${live && stock ? stock[g] : '?'}</b></button>`,
      )
      .join('') || '<p>Rock only, no ore.</p>'
  }${
    live
      ? ''
      : `<small>${rock.due === undefined ? 'Out of sight.' : `It was drifting. Expected to rest here from ${displayTime(rock.due)} on, unless something pushes it.`} Fly closer to see how much there is.</small>`
  }`;
}
export const placeName = (v: View, p: Place | null) => {
  if (!p) return '';
  if (p === 'depot') return 'Depot';
  if ('pile' in p) return 'Space';
  if ('rock' in p) return 'Wreck';
  const s = v.ships[p.ship],
    m = s?.modules[p.module] ?? (s?.own ? s.ghosts[p.module] : undefined);
  return m ? MODULES[m.type].name + ' #' + p.module : 'Site';
};
export function botRow(v: View, id: string, b: BotView) {
  const cargo = b.carrying;
  const item = !cargo
    ? ''
    : cargo === 'energy'
      ? badge('energy') + PACKET + ' energy'
      : badge(cargo.good) + cargo.n + ' ' + GOOD_INFO[cargo.good].name;
  const hands =
    b.act && b.act.start <= v.tick && (b.act.end === null || b.act.end > v.tick) ? b.act.do : null;
  const state =
    b.step === 'resting'
      ? 'At home'
      : b.step === 'home'
        ? 'Returning home'
        : b.step === 'working' && hands
          ? {
              operate: 'At post',
              repair: 'Repairing',
              pickUp: 'Picking up',
              putDown: b.task === 'build' ? 'Delivering parts' : 'Unloading',
            }[hands]
          : b.step === 'toSource'
            ? 'Going to collect'
            : b.task === 'operate'
              ? 'Going to post'
              : b.task === 'repair' && !cargo
                ? 'Going to repair'
                : b.task === 'claim'
                  ? 'Going to take over a wreck'
                  : cargo
                    ? 'Carrying'
                    : words(b.task ?? 'idle');
  return `<div class="rule"><div class="row"><span>Bot ${id} · ${state}</span><b>${item}</b></div>
    <small>${[placeName(v, b.from), placeName(v, b.to)].filter(Boolean).join(' → ') || 'Bot bay #' + b.home.module}</small></div>`;
}
export function bots(v: View, id: number, m?: OwnModuleView) {
  return (
    Object.entries(v.bots)
      .filter(([, b]) => {
        const p = botAt(b.place, v.tick);
        return m ? p?.ship === id && contains(m, p) : b.home.ship === id;
      })
      .map(([k, b]) => botRow(v, k, b))
      .join('') || '<small>No bots here.</small>'
  );
}
function roomReason(m: OwnModuleView, blocker: Blocker, ship?: OwnShipView) {
  if (blocker.code === 'noMaterial') return explain(blocker, m.input?.incoming[blocker.good]);
  if (m.fab && blocker.code === 'outputFull' && !blocker.room) {
    const { label, detail } = explain(blocker);
    return { label, detail: detail + ' Use some goods, add storage, or set a limit under Advanced.' };
  }
  if (!MODULES[m.type].drill || blocker.code !== 'outputFull') return explain(blocker);
  // Drill output floats beside the ship. There is no internal bin to unload.
  const label = 'Loose goods nearby';
  const advice =
    ship && !ship.collect
      ? 'Turn on Auto collect or move to another rock.'
      : ship && !Object.values(ship.modules).some((r) => r.type === 'airlock')
        ? 'Build an airlock so bots can bring goods inside.'
        : 'Check storage filters and free space for pickup, or move to another rock.';
  return { label, detail: 'The drill paused until bots clear some space. ' + advice };
}

const tones: Record<Hope, string> = { coming: 'sky', waiting: 'gold', none: 'coral' };
const tone = (b: Blocker) => (quiet(b) ? 'mint' : tones[hopeOf(b)]);
/** Everything a room lacks, with the same symbols and colors as on the room itself. */
export function status(m: OwnModuleView, ship?: OwnShipView) {
  if (m.living?.making === 0 && m.living.opened === 0 && m.input && !m.input.stock.water && !reasonsOf(m).length) {
    return `<b class="gold">${m.input.incoming.water ? 'Waiting for water' : 'No water at generator'}</b>`;
  }
  return (
    reasonsOf(m)
      .map((b) => {
        const { label, detail } = roomReason(m, b, ship);
        const good = b.code === 'noEnergy' ? 'energy' : b.code === 'noMaterial' || b.code === 'outputFull' || b.code === 'stockTarget' ? b.good : null;
        return `<div class="reason"><b class="${tone(b)}">${good ? badge(good) : b.code === 'noOperator' ? icon('bot') : ''}${esc(label)}</b><p>${esc(detail)}</p></div>`;
      })
      .join('') || `<b class="mint">${m.status.state === 'running' ? 'Running' : 'Ready'}</b>`
  );
}

/** What a recipe takes and gives. Goods the ship has too little of stand out. */
export function recipeOption(k: FabGood, stock: Stock = {}, change = 0, tier = RECIPES[k].tier): Option {
  const { inputs, output } = RECIPES[k];
  const seconds = batchSeconds(RECIPES[k], tier);
  const name = GOOD_INFO[k].name;
  const needs = stockKinds(inputs);
  const max = nominal(k, tier);
  return {
    value: k,
    label: name,
    icon: badge(k),
    note: `<small class="makes">${needs
      .map((g) => `<span class="${(stock[g] ?? 0) < inputs[g]! ? 'coral' : ''}">${badge(g)}${inputs[g]}</span>`)
      .join('')}${icon('next')}<span>${badge(k)}${output}</span></small><small class="time">${seconds} s</small><small class="nominal">${esc(max)}</small>${change ? `<small class="setup">${change} s to change</small>` : ''}`,
    say: `${name}. ${needs.map((g) => inputs[g] + ' ' + GOOD_INFO[g].name).join(', ')} make ${output} in ${seconds} seconds. ${max}${change ? `. The change takes ${change} seconds` : ''}`,
  };
}

function automationPanel(m: OwnModuleView, s: OwnShipView) {
  const a = s.automation;
  if (m.type === 'automationCore') return `<div class="row">
    <b class="${m.automationPowered ? 'mint' : 'gold'}">${m.automationPowered ? 'Powered' : 'Offline'}</b>
    <span>${slots(s)} · ${a?.jobs.length ?? 0} jobs</span></div>
    ${button('automation', 'Manage automation', 'automation', 'go')}`;
  if (m.type !== 'command') return '';
  if (!a?.cores) return button(a?.jobs.length ? 'automation:list' : 'automation',
    a?.jobs.length ? 'Review waiting jobs' : 'Automation Core required', 'automation');
  const route = a.jobs.find(j => j.active && j.plan.kind !== 'industry');
  return `<div class="row"><h3>Automation</h3><small>${slots(s)}</small></div>
    ${route ? `<small>${esc(jobTitle(route))} · ${esc(jobStatus(route))}</small>` : ''}
    <div class="actions">${button('automation:mine', 'Mining', 'mine')}${button('automation:freight', 'Freight', 'cargo')}</div>
    ${a.jobs.length ? button('automation', 'Manage jobs', 'jobs') : ''}`;
}

function factory(m: OwnModuleView, id: number, ship: OwnShipView | undefined, mode: GameMode) {
  const f = m.fab!;
  const job = ship && assigned(ship, id);
  const enabled = !!ship?.automation?.cores;
  const tier = MODULES[m.type].fab!.tier;
  const free = ship ? remaining(ship.cargo.stock, ship.cargo.held) : {};
  const loaded = addStock(addStock({ ...free }, m.input?.stock ?? {}), m.input?.incoming ?? {});
  const choices = recipesIn(mode).filter((r) => r.tier <= tier).map((r) => r.good);
  const g = f.good;
  const duration = g ? batchSeconds(RECIPES[g], tier) : 0;
  const average = !Number.isInteger(duration * TICK_RATE);
  const longest = Math.max(0, ...choices.filter((k) => k !== g).map((k) => changeSeconds(f, k)));
  return `<div class="row field"><span>Recipe</span>${pick('recipe', 'Recipe', [{ value: '', label: 'No recipe' }, ...choices.map((k) => recipeOption(k, k === g ? loaded : free, k === g ? 0 : changeSeconds(f, k), tier))], g ?? '')}</div>
    ${actual(f.flow)}
    <button class="row" data-do="fabAuto" aria-pressed="${!!f.auto}"><span>${enabled ? 'Automation &amp; ship orders' : 'Use for ship orders'}</span><b>${f.auto ? 'On' : 'Off'}</b></button>
    ${job ? `<button data-do="automation:${job.id}" class="auto-linked">${icon('automation')}<span>${esc(jobTitle(job))}
        <small>${progress(job)} · ${esc(jobStatus(job))}</small></span>${icon('next')}</button>` : ''}
    ${f.work ? `<small>Ship order · Afterward ${f.work.manual ? GOOD_INFO[f.work.manual].name + (f.work.limit ? ' up to ' + f.work.limit : ' without a limit') : 'no recipe'}. A manual change takes over.</small>`
      : '<small>Set orders in Resources. Construction goes first.</small>'}
    ${
      g
        ? `<p>Per batch · ${contents(RECIPES[g].inputs)} → ${RECIPES[g].output} ${GOOD_INFO[g].name.toLowerCase()} in ${duration}s · ${batchEnergy(m.type, g)} energy${average ? ' on average' : ''}</p>
    <small>${f.have} in stock or committed · ${esc(nominal(g, tier))}</small>
    <small>${longest ? `Getting ready for another recipe takes ${longest} seconds. It makes nothing meanwhile. ` : ''}Changing returns the ingredients. Time and energy spent are lost.</small>`
        : '<small>A recipe runs for as long as there are ingredients and room in storage. You can set a limit under Advanced.</small>'
    }`;
}
/** When a fabricator stops. It stands under Advanced: without a limit it goes on until storage is full. */
function stopAt(f: NonNullable<OwnModuleView['fab']>, limit: number | null | undefined) {
  const g = f.good;
  if (!g) return '';
  const target = limit === undefined ? f.limit : limit;
  return `<label class="stack">${target === null ? 'No stock limit · ' + GOOD_INFO[g].name : 'Stop producing when ship has ' + (Number.isInteger(target) ? target : '…') + ' ' + GOOD_INFO[g].name.toLowerCase()}
      ${quantityField('limit', 'Stock target', target ?? '', 1, 100000)}</label>
    <div class="actions">${button('limit', 'Set target', undefined, 'go', !Number.isInteger(target) || !target || target < 1 || target > 100000)}${button('unlimited', 'Unlimited', undefined, f.limit === null ? 'active' : '')}</div>`;
}

function filterSummary(allowed: Good[] | null, known: readonly Good[]) {
  if (!allowed || allowed.length === known.length) return 'Accepts all goods';
  if (!allowed.length) return 'Accepts nothing';
  const excluded = known.filter((g) => !allowed.includes(g));
  const list = (goods: Good[]) => goods.map((g) => GOOD_INFO[g].name).join(' · ');
  return excluded.length < allowed.length ? 'All except ' + list(excluded) : list(allowed);
}

function storage(m: OwnModuleView, { mode, tick }: View) {
  const s = m.storage!;
  const lift = s.lift;
  const stock: Stock = {};
  for (const entry of s.stacks) if (entry) stock[entry[0]] = (stock[entry[0]] ?? 0) + entry[1];
  const mismatch = stockKinds(stock).filter((g) => s.allow && !s.allow.includes(g));
  return `<div class="row"><b>${s.stacks.filter(Boolean).length}/${s.stacks.length} stacks</b><small>${units(stock)} units</small></div>
    ${MODULES[m.type].storage?.lift ? `<div class="row"><b>Lift · ${lift && lift.until > tick ? Math.ceil((lift.until - tick) / TICK_RATE) + 's left' : 'Idle'}</b><span>${lift?.waiting ?? 0} waiting</span></div>` : ''}
    ${mismatch.length ? '<p class="coral">Waiting to move ' + mismatch.map((g) => GOOD_INFO[g].name).join(', ') + '. Free a compatible storage slot and a bot.</p>' : ''}
    ${stocks(stock)}<small>${filterSummary(s.allow, goodsIn(mode))}</small><p>Reserved · ${contents(s.held)}<br>Inbound · ${contents(s.incoming)}</p>`;
}
export function filterList(allow: Good[], mode: GameMode) {
  return `<p>Bots move other goods when compatible space opens.</p>
  <div class="actions">${button('all', 'All goods')}${button('none', 'Clear')}</div>
  <div class="choices">${goodsIn(mode).map((g) => `<button data-do="allow:${g}" aria-pressed="${allow.includes(g)}">${label(g)}</button>`).join('')}</div>`;
}

/**
 * A part of a panel that comes and goes. It always keeps its place, so that the button or field below it stays the same
 * one: a tap on it counts, and a number can be typed while a batch ends.
 */
const slot = (html: string) => `<div class="slot">${html}</div>`;

export function roomInfo(v: View, id: number, mid: number, m: OwnModuleView, limit?: number | null) {
  const { staff, energy, input, output, fab } = m;
  const d = MODULES[m.type];
  const bins = input && d.bins ? { ...d.bins, ...input.want } : input?.want;
  const passive = !d.floor && !d.energy;
  const packets = d.battery && energy ? Math.floor(energy.stored / PACKET) : 0;
  const does = effect(m.type);
  const [burn, swing] = m.burn ?? [0, 0];
  const draw = d.thrust ? fmt(burn * d.energy!.use) + '/s now' : power(m.type, true);
  const until = changingUntil(m) ?? 0,
    changing = until > v.tick;
  const percent = fab?.batch ? Math.floor(progressAt(fab.batch, v.tick) * 100) : 0;
  const workers = Object.entries(v.bots).filter(([, b]) =>
    [b.from, b.to].some(
      (p) => p && typeof p === 'object' && 'ship' in p && p.ship === id && p.module === mid,
    ),
  );
  const ship = v.ships[id];
  const reactors = ship?.own ? Object.values(ship.modules).filter((m) => MODULES[m.type].reactor) : [];
  const off =
    reasonsOf(m).some((b) => b.code === 'noEnergy') && reactors.length && reactors.every((r) => !r.on);
  const own = ship?.own ? ship : undefined;
  const steered = !passive && m.type !== 'corridor';
  const toggle = button('power', m.on ? 'Switch off' : 'Switch on', 'power', m.on ? '' : 'go');
  // First what is going on and what to do about it, then the main control and what the room is for,
  // then what it holds and who works there. Fine tuning comes last.
  return `${slot(((changing || m.type === 'automationCore') && !reasonsOf(m).length ? '' : status(m, own)) + (off ? '<p>Switch on a reactor to restore power.</p>' : ''))}
    ${slot(changing ? `<div class="row changing"><b>Getting ready${fab?.set ? ' for ' + GOOD_INFO[fab.set].name.toLowerCase() : ''}</b><b>${countdown(until, v.tick)}</b></div><small>It makes nothing until then.</small>` : '')}
    ${slot(steered && !m.on ? toggle : '')}
    ${slot(own ? automationPanel(m, own) : '')}
    ${slot(steered && m.type === 'automationCore' && m.on ? toggle : '')}
    ${slot(livingRoom(v, id, m))}
    <div class="wrap readings">
    ${d.thrust ? `<b class="does">${fmt(burn * d.thrust.main)} / ${fmt(d.thrust.main)} push</b><span>Nozzle ${swing > 0 ? '+' : ''}${fmt(swing * d.thrust.tilt)}°</span>` : ''}
    ${does && ('weapon' in d || 'shield' in d || 'reactor' in d || 'battery' in d) ? `<b class="does">${does}</b>` : ''}
    ${staff ? `<span><b>${icon('bot')}${'drill' in d && staff.have ? drillPace(staff.have, staff.need) : `${staff.have}/${staff.need} staffed`}</b>${staff.coming ? ` · ${staff.coming} coming` : ''}</span>` : passive ? '' : '<span>No operator needed</span>'}
    ${energy ? `<span><b>${badge('energy')}${fmt(energy.stored)}/${fmt(energy.capacity)}</b> ${d.battery ? '· ' + packets + (packets === 1 ? ' packet' : ' packets') : draw}${energy.incoming ? ' · ' + energy.incoming + ' coming' : ''}</span>` : ''}
    ${m.ready && m.ready > v.tick ? `<span>Reloads in ${fmt((m.ready - v.tick) / TICK_RATE)} s</span>` : ''}
    ${m.health < 100 ? `<b class="coral">${m.health}% intact</b>` : ''}</div>
    ${slot((m.lacks && !m.leaving ? repairText(m) : '') + (m.moveTo || m.leaving ? '<small>Waiting to ' + (m.leaving ? 'deconstruct' : 'relocate') + '</small>' : ''))}
    ${slot(m.storage ? storage(m, v) : '')}
    ${m.drill ? `<small>${m.status.state === 'running' ? 'Cutting rock #' + m.drill.rock + ' · ' : 'Paused at '}${Math.round(progressAt(m.drill.cut, v.tick) * 100)}%</small>` : ''}
    ${slot(fab?.queue ? `<b>Construction queue · ${fab.queue.paused ? 'Paused' : esc(v.ships[fab.queue.site]?.name ?? 'Active')}</b>
      <small>Afterward · ${fab.queue.manual ? GOOD_INFO[fab.queue.manual].name + (fab.queue.limit ? ' up to ' + fab.queue.limit : ' without a limit') : 'No recipe'}. Changing the recipe or limit ends this queue.</small>` : '')}
    ${slot(fab ? factory(m, mid, own, v.mode) : '')}
    ${slot(fab?.batch ? meter(percent, 100, 'Batch') + '<small>Batch ' + percent + '%</small>' : '')}
    <p>${esc(moduleText(m.type, v.mode))}</p>
    ${slot(
      input && bins
        ? '<h3>Loaded</h3>' +
          stockKinds(bins)
            .map(
              (g) =>
                `<div class="row"><span>${label(g)}</span>${input.stock[g] ?? 0}/${bins[g]}${input.incoming[g] ? ' · ' + input.incoming[g] + ' incoming' : ''}</div>`,
            )
            .join('')
        : '',
    )}
    ${slot(output ? '<h3>Output</h3>' + stocks(output) : '')}
    ${slot(d.floor ? '<h3>Inside</h3>' + bots(v, id, m) : '')}
    ${slot(workers.length ? '<h3>Assigned here</h3>' + workers.map(([key, b]) => botRow(v, key, b)).join('') : '')}
    ${facts(m.type, false, v.mode)}
    ${advanced(`${m.storage ? button('filter', 'Storage filter', 'jobs') : ''}
      ${m.storage ? `<button class="row" data-do="first" aria-pressed="${!!m.storage.first}"><span>Fill first</span><b>${m.storage.first ? 'On' : 'Off'}</b></button><small>Applies to incoming goods. Existing stacks stay in place.</small>` : ''}
      ${fab ? stopAt(fab, limit) : ''}
      ${steered ? '<span>Bot priority</span>' + tabs('priority', { high: 'High', medium: 'Medium', low: 'Low' }, m.priority) + (m.on && m.type !== 'automationCore' ? toggle : '') : ''}`)}`;
}

function breakdown(bill: Stock, supply?: BuildSupply) {
  const missing = remaining(bill, supply?.owned ?? {});
  const bring = remaining(bill, supply?.available ?? {}, missing);
  return { missing, bring };
}

function repairText(m: OwnModuleView) {
  const { missing, bring } = breakdown(repairBill(m), m.repairSupply);
  const details = [
    units(missing) && 'Missing ' + contents(missing),
    units(bring) && 'Bring ' + contents(bring),
    m.repairing && 'On the way ' + contents(m.repairing),
  ].filter(Boolean);
  return '<p>Auto repair · ' + (details.join(' · ') || 'Materials available') + '</p>';
}

function buildReason(g: GhostView, v?: View) {
  if (!g.blocker) return '';
  const { ship, good, reason } = g.blocker;
  const text = {
    reserved: 'Stock committed to other work', sharing: 'Share spare materials is off',
    motion: 'Slow both ships and match their speed', port: 'No usable bot hatch',
    range: 'Outside bot range', path: 'No bot path to the site',
    crew: 'No bot can reach this stock', store: 'Storage unavailable',
  }[reason];
  const donor = v?.ships[ship];
  return GOOD_INFO[good].name + (donor?.own ? ' · ' + donor.name : '') + ' · ' + text;
}

function waitReason(g: GhostView, v?: View) {
  if (g.waits === 'support') return 'Waiting for a connecting room';
  if (g.waits === 'space') return 'Waiting for clear space';
  if (g.waits === 'stop') return 'Stop the ship to finish';
  if (g.blocker) return buildReason(g, v);
  if (!units(g.wanting)) return 'All parts on site';
  if (g.build?.status === 'hauling') return 'Bots delivering parts';
  if (g.build?.status === 'waiting') return 'Reserved · Waiting for a bot';
  if (g.build?.status === 'ready') return 'Ready to install';
  if (units(ghostBill(g))) return 'Waiting for parts';
  return units(g.incoming) ? 'Bots delivering parts' : 'Parts set aside';
}
export function plannedRoom(g: GhostView) {
  const { missing, bring } = breakdown(ghostBill(g), g.supply);
  const detail = units(missing) ? 'Missing ' + contents(missing) : units(bring) ?
    (g.blocker && g.blocker.reason !== 'range' ? 'Unavailable ' : 'Bring ') + contents(bring) : '';
  const reason = detail && g.blocker ? ' · ' + waitReason(g) : '';
  const order = g.build ? '#' + g.build.rank + ' ' : '';
  const priority = g.build && g.build.priority !== 'medium' ? ' · ' + words(g.build.priority) : '';
  return order + MODULES[g.type].name + priority + ' · ' + (detail || waitReason(g)) + reason;
}
export function ghostInfo(g: GhostView, mode: GameMode = 'warp', v?: View, actions = '') {
  const { missing, bring } = breakdown(ghostBill(g), g.supply);
  const ready = addStock({ ...g.core }, g.supply?.available ?? {});
  return `<b class="gold">${g.build ? '#' + g.build.rank + ' · ' : ''}${esc(waitReason(g, v))}</b>
    ${g.build ? '<h3>Build priority</h3>' + tabs('priority', { high: 'High', medium: 'Medium', low: 'Low' }, g.build.priority) : ''}
    <h3>Still needed</h3>${stocks(missing, 'Nothing to buy or make')}
    ${units(bring) ? '<p>Owned but unavailable · ' + contents(bring) + '</p>' : ''}
    <p>On site · ${contents(g.delivered)}<br>On the way · ${contents(g.incoming)}${units(ready) ? '<br>Available · ' + contents(ready) : ''}</p>
    ${actions}
    <small>Connected rooms finish automatically when supplied.</small>
    ${facts(g.type, true, mode)}${button('construction', 'All construction', 'build')}`;
}
/** Rooms that nobody but the player can help. */
export const stuckRooms = (s: OwnShipView) =>
  Object.keys(s.modules).filter((k) => {
    const [why] = reasonsOf(s.modules[+k]);
    return why && tone(why) === 'coral';
  });
/** `first` are the rooms at the top of the list. */
export function systems(s: OwnShipView, first: string[] = []) {
  return `<div class="row"><b>${s.crew.staffed}/${s.crew.posts} posts staffed</b>${button('bots', 'Bots', 'bot')}</div>
    <button class="row" data-do="rates"><span>${icon('power')} Power · ${fmt(s.energy.output)}/s generated · ${fmt(s.energy.used)}/s used</span><span>Rates ${icon('next')}</span></button>
    ${s.energy.kept ? `<small>${fmt(s.energy.kept.stored)}/${fmt(s.energy.kept.capacity)} in battery rooms</small>` : ''}
    ${Object.entries(s.modules)
      .filter(([, m]) => m.type !== 'corridor' && m.type !== 'plating' && m.type !== 'wedge')
      .sort(([a], [b]) => +first.includes(b) - +first.includes(a))
      .map(([id, m]) => {
        const [why] = reasonsOf(m);
        return `<button class="row" data-do="module:${id}"><span>${MODULES[m.type].name}</span><span class="${why ? tone(why) : 'mint'}">${why ? esc(roomReason(m, why, s).label) : words(m.status.state)}</span></button>`;
      })
      .join('')}`;
}
export const cells = (n: number) => fmt(n < 100 * CELL ? n / CELL : Math.round(n / CELL)) + ' cells';
