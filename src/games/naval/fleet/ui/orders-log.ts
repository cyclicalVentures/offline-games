import { ceasefire, crewAt, ownVessels, siteOwner, rubyYield, type Bot, type Order } from '../model';
import { generator, production } from '../planning';
import { FLEET, UPGRADES, travelEnergy, weight } from '../upgrades';
import { spaces } from './view';
import { buildName, escape, icon, title } from './visuals';
import type { Play } from './view';

const resources = ['titanium', 'energy', 'rubies'] as const;
const botCount = (n: number) => n + (n === 1 ? ' bot' : ' bots');

function ownBot(v: Play, bot: Bot) {
  if (bot.at === 'flagship') return bot.idAt === v.slot;
  if (bot.at === 'place') return siteOwner(v.state, v.state.places[bot.idAt]) === v.slot;
  return v.state.vessels.some(b => b.id === bot.idAt && b.slot === v.slot);
}

export function holdStrip(v: Play) {
  const ship = v.state.ships[v.slot];
  const cargo = (['titanium','energy'] as const).map(key => {
    const label = icon(key === 'titanium' ? 'titanium' : 'bolt');
    return `<span class="fl-hold-item"><strong aria-label="${ship[key]} ${key}">${label} ${ship[key]}</strong><small>+${v.preview.income[key]}/rd</small></span>`;
  }).join('');
  const total = v.state.bots.filter(b => ownBot(v, b)).length;
  return `<button data-action="accounts" class="fl-hold-open" aria-label="Bots and income">
    ${cargo}<span class="fl-bot-key">${icon('bot')} ${botCount(total)}</span></button>`;
}

export function accounts(v: Play) {
  const {state, slot} = v;
  const rows: string[] = [];
  function addCrew(name: string, where: Bot['at'], id: number, detail: string) {
    const bots = crewAt(state, where, id);
    const names = bots.map(b => b.name + (b.job === 'miner' ? ' (miner)' : b.job === 'rov' ? ' (ROV)' : '')).join(', ');
    rows.push(`<li><b>${escape(name)}</b><strong>${botCount(bots.length)}</strong>
      <small>${escape(names ? detail + ' · ' + names : detail)}</small></li>`);
  }
  addCrew('Flagship', 'flagship', slot, state.places[state.ships[slot].site].name);
  for (const boat of ownVessels(state, slot)) {
    if (boat.kind === 'landing') addCrew(FLEET.landing.name, 'vessel', boat.id, state.places[boat.site].name);
  }
  for (const place of state.places) {
    if (siteOwner(state,place) !== slot) continue;
    if (place.kind === 'lighthouse') addCrew(place.name, 'place', place.id, crewAt(state,'place',place.id).length ? '+1 ruby per round' : 'Assign a bot to mine');
    if (place.kind === 'home') addCrew(place.name, 'place', place.id, 'Waiting at home');
    if (place.kind === 'scrapyard' || place.kind === 'power') {
      const group = crewAt(state,'place',place.id);
      const count = group.filter(b=>b.job !== 'miner').length;
      const amount = count * production(state, slot, place.id);
      const resource = place.kind === 'power' ? 'energy' : 'titanium';
      addCrew(place.name, 'place', place.id, `+${amount} ${resource} per round` + (group.some(b=>b.job === 'miner') ? ` · +${rubyYield(place)} rubies` : ''));
    }
  }
  const totals = resources.map(key =>
    `<div><dt>${title(key)}</dt><dd>+${v.preview.income[key]}</dd></div>`
  ).join('');
  return `<h3>Expected income this round</h3><dl class="fl-income-totals">${totals}</dl>
    <p>Your ships share one energy reserve for sailing, crane work and laser fire. Your generator adds ${generator(state, slot)} energy each round. Bots ashore add energy at power stations and titanium at scrapyards. Titanium pays for builds, upgrades and gunfire. This estimate includes planned crew moves, captures and rubies docking at home. A rival can interrupt them.</p>
    <h3>Where your bots are now</h3><ul class="fl-ledger">${rows.join('')}</ul>`;
}

function shot(v: Play, fire: Order['fire']) {
  if (ceasefire(v.state)) return 'Guns silent during the ceasefire';
  if (!fire) return 'No shot ordered';
  if ('slot' in fire) return 'Fire at ' + v.state.ships[fire.slot].name + '’s ' + fire.system;
  const boat = v.state.vessels.find(b => b.id === fire.vessel)!;
  return 'Fire at ' + v.state.ships[boat.slot].name + '’s ' + FLEET[boat.kind].name.toLowerCase();
}

function orderRow(name: string, detail: string[], edit: string, id?: number | string) {
  const idAttr = id === undefined ? '' : `data-id="${escape(id)}"`;
  return `<li><button data-action="review-edit" data-edit="${edit}" ${idAttr}>
    <span><b>${escape(name)}</b><small>${escape(detail.join(' · '))}</small></span>${icon('next')}</button></li>`;
}

export function ordersLog(v: Play) {
  const { draft, state, slot } = v;
  const ship = state.ships[slot];
  const place = (id: number) => state.places[id].name;
  const sail = (path: number[], origin: number) =>
    path.length ? 'Sail ' + spaces(path.length) + ' to ' + path.map(place).join(' → ') : 'Hold at ' + place(origin);

  const destination = state.places[draft.path.at(-1) ?? ship.site];
  const flagship = [sail(draft.path, ship.site)];
  if (draft.crane !== 'off') flagship.push(draft.crane === 'raid' ? 'Raid the vault' : destination.kind === 'lighthouse' ? 'Light the lamp' : 'Capture ' + destination.name);
  if (draft.mine) flagship.push(destination.kind === 'reef' ? 'Send ROV to reef' : 'Assign miner');
  flagship.push(shot(v, draft.fire));
  const rows = [orderRow('Flagship', flagship, 'ship')];
  for (const [i, boat] of ownVessels(state, slot).entries()) {
    const order = draft.vessels[i];
    const detail = [sail(order.path, boat.site)];
    if (order.scrap) detail.push('Salvage at home');
    if (order.mine) detail.push(state.places[order.path.at(-1) ?? boat.site].kind === 'reef' ? 'Send ROV to reef' : 'Assign miner');
    if (order.capture) detail.push('Capture ' + place(order.path.at(-1) ?? boat.site));
    if (boat.kind === 'patrol' || boat.kind === 'sub') detail.push(order.weapons ? 'Auto fire ON' : 'Auto fire OFF');
    if (order.transfer) {
      const { count, with: other } = order.transfer;
      const location = other === 'place' ? place(boat.site) : 'flagship';
      detail.push(count > 0 ? `Load ${botCount(count)} from ${location}` : `Unload ${botCount(-count)} to ${location}`);
    }
    rows.push(orderRow(FLEET[boat.kind].name + ' ' + (boat.id % 6 + 1), detail, 'vessel', boat.id));
  }
  let crew = 'Keep crew in place';
  if (draft.crew) {
    const move = draft.crew > 0 ? 'Put ashore ' : 'Bring aboard ';
    crew = move + botCount(Math.abs(draft.crew)) + ' at ' + place(ship.site);
  }
  rows.push(orderRow('Flagship crew', [crew], 'crew'));
  const build = draft.builds.length ? 'Build ' + draft.builds.map(buildName).join(' + ') : 'No build ordered';
  rows.push(orderRow('Home port', [build], 'build'));
  const path = draft.upgrade;
  const upgrade = path ? 'Install ' + UPGRADES[path][ship.levels[path]][0] : 'No upgrade ordered';
  rows.push(orderRow('Upgrades', [upgrade], 'refit'));
  for (const system of draft.fixSystems) rows.push(orderRow('Paid repair', ['Fix ' + system], 'system-repair', system));
  for (const id of draft.fixVessels) {
    const boat = state.vessels.find(b => b.id === id)!;
    rows.push(orderRow('Paid repair', ['Fix ' + FLEET[boat.kind].name.toLowerCase()], 'vessel-repair', id));
  }
  const costs = ['Flagship ' + travelEnergy(weight(ship),draft.path.length), ...ownVessels(state,slot).map((boat,i)=>FLEET[boat.kind].name+' '+travelEnergy(FLEET[boat.kind].weight,draft.vessels[i].path.length)), 'Crane '+(draft.crane === 'off' ? 0 : 10)];
  return `<p><b>${v.preview.cost} energy ordered · ${ship.energy-v.preview.cost} left</b><br>${costs.join(' · ')}<br>Expected after orders: +${v.preview.income.energy} energy from production.</p><p>Round ${state.round}. Tap an order to change it before you’re ready.</p><ul class="fl-order-list">${rows.join('')}</ul>`;
}
