import {
  LIFE, MODULES, NEEDS, TICK_RATE, personName,
  type LifeView, type OwnModuleView, type OwnShipView, type PersonView, type View,
} from '../../shared';
import { button, esc, fmt, icon, tool } from '../icons';
import { displayTime, words } from '../presentation';
import { meter, type SheetData } from '../widgets';
import { accommodation } from './planning';

const activity = {
  idle: 'Idle', walk: 'Walking', queue: 'In line', eat: 'Eating', wash: 'Washing', play: 'Exercising',
  rest: 'Resting', chat: 'Talking', argue: 'Arguing', suitUp: 'Getting suited', cross: 'Crossing',
};
const needs = { oxygen: 'Oxygen', hunger: 'Food', thirst: 'Water', hygiene: 'Hygiene', recreation: 'Recreation' };
const seconds = (tick: number, until: number) => Math.max(0, Math.ceil((until - tick) / TICK_RATE));

/** The owner projection includes people still moving through an airlock. */
export const passengers = (v: View, ship: number) =>
  Object.entries(v.colony?.people ?? {}).flatMap(([id, person]) =>
    (person.ship ?? person.berth?.ship) === ship ? [{ id: +id, person }] : []);

/** Show the option only for someone visible outside a wreck or ship. The host checks airlock range. */
export function outside(v: View) {
  if (!v.colony) return false;
  return Object.values(v.colony.people).some((p) =>
    p.state === 'stranded' && p.place !== 'depot' && 'from' in p.place) ||
    Object.values(v.colony.strangers).some(({ place }) =>
      place !== 'depot' && 'from' in place && place.end <= v.tick);
}

/** The two portions have the same relative weight as health and happiness in a fare. */
export function quality(health: number | null, happiness: number | null, labels = true) {
  if (health === null || happiness === null) return '';
  const description = `Health ${health}%, happiness ${happiness}%`;
  return `${labels ? `<span class="row"><b class="mint">Health ${health}%</b><b class="gold">Happiness ${happiness}%</b></span>` : ''}
    <span class="wellbeing" role="img" aria-label="${description}">
      <span><i style="width:${health}%"></i></span><span><i style="width:${happiness}%"></i></span>
    </span>`;
}

const duration = (n: number | null) => n === null ? '—' : n === 0 ? '<1m' : n + 'm';
const routeTime = (s: OwnShipView) => s.route.reduce((n, w) => n + w.eta, 0);
function low(s: OwnShipView, life: LifeView) {
  if (!life.people) return [];
  const trip = routeTime(s);
  const short = (n: number | null) => n !== null && n * 60 * TICK_RATE <= trip;
  return [life.air.people < life.people && 'Air', short(life.food) && 'Food', short(life.water) && 'Water'].filter(Boolean);
}

export function passengerHud(s: OwnShipView) {
  const life = s.life;
  if (!life?.berths) return '';
  const { taken, berths, health, happiness, air, food, water } = life;
  const warning = low(s, life);
  const supply = (key: string, value: string) => `${warning.includes(key) ? '!' : ''}${key} ${value}`;
  const oxygen = life.people ? supply('Air', air.reserve + 's') : '';
  const stores = life.people
    ? supply('Food', duration(food)) + ' · ' + supply('Water', duration(water))
    : life.free + ' reachable';
  const supplies = oxygen ? oxygen + ' · ' + stores : stores;
  return `<button class="manifest${warning.length ? ' warn' : ''}" data-do="passengers" aria-label="Passengers · ${taken} of ${berths} berths taken · ${esc(supplies)}${health === null ? '' : ' · Health ' + health + '% · Happiness ' + happiness + '%'}${warning.length ? ' · Low · ' + warning.join(', ') : ''}">
    ${icon('people')}<span><span class="row"><b>${taken}/${berths}</b>${quality(health, happiness, false)}${oxygen ? `<small>${esc(oxygen)}</small>` : ''}</span>
    <small>${esc(stores)}</small></span></button>`;
}

export function personRow(id: number, person: PersonView, prefix = '') {
  const status = person.says ? words(person.says) : person.state === 'aboard' ? activity[person.doing] : words(person.state);
  return `<button data-do="person:${id}" class="row person" data-key="person-${id}">
    <span>${esc(prefix + personName(person.looks))}</span><small class="${person.says ? 'coral' : ''}">${status}</small>
    ${quality(person.health, person.happiness, false)}</button>`;
}

export function passengerSheet(v: View, ship: number, s: OwnShipView, selected?: number): SheetData | undefined {
  const life = s.life;
  if (!v.colony || !life?.berths) return;
  const list = passengers(v, ship);
  if (selected !== undefined) {
    const p = list.find(({ id }) => id === selected)?.person;
    const foot = button('passengers', 'All passengers', 'back');
    if (!p) return { title: 'Passenger', body: '<p>No longer on this ship.</p>', foot };
    const { berth, at, suit } = p;
    const room = at && s.modules[at.module];
    const cabin = berth?.ship === ship && s.modules[berth.module] &&
      button('module:' + berth.module, 'Cabin #' + berth.module + ' · Berth ' + (berth.bed + 1), 'people');
    return {
      title: personName(p.looks),
      body: `<div class="row"><b>${activity[p.doing]}${p.until && p.until > v.tick ? ' · ' + seconds(v.tick, p.until) + 's' : ''}</b>
        <span class="${p.says ? 'coral' : 'sky'}">${words(p.says ?? p.state)}</span></div>
        ${quality(p.health, p.happiness)}
        <div class="vitals">${NEEDS.map((key, i) => {
          const n = p.needs[i];
          return `<span class="${n < LIFE.mood.low ? 'coral' : ''}">${needs[key]}</span>${meter(n, 100, needs[key])}<b>${n}%</b>`;
        }).join('')}</div>
        ${suit !== undefined ? `<b class="gold">Suit air · ${seconds(v.tick, suit)}s left</b>` : ''}
        ${room && at.module !== berth?.module ? button('module:' + at.module, MODULES[room.type].name, 'inspect') : ''}
        ${cabin ? '' : '<small>No berth assigned.</small>'}`,
      foot: cabin ? tool('passengers', 'All passengers', 'back') + cabin : foot,
    };
  }
  const { air, health, happiness, taken, berths, free, people, food, water } = life;
  const warning = low(s, life).join(', ');
  const eta = routeTime(s);
  const enabled = accommodation(Object.values(s.modules).filter((m) => m.on && m.health >= 30));
  return {
    title: 'Passengers',
    body: `<div class="row"><b>${people} aboard</b><span>${taken}/${berths} berths taken</span></div>
      ${quality(health, happiness)}
      ${warning ? `<b class="coral">Low supply · ${warning}. Check generators, stocks and bot routes.</b>` : ''}
      <small>${free} free berths reachable from an airlock</small>
      ${enabled ? `<small>Enabled · ${enabled.seats} dining seats · ${enabled.stalls} wash stalls · ${enabled.play} recreation places</small>` : ''}
      ${outside(v) ? button('rescue:outside', 'Rescue within airlock range', 'people', '', !free) : ''}
      <div class="row">Oxygen output<b>For ${air.people} people</b></div>
      ${people ? `<div class="row">Air reserve<b>${air.reserve}s</b></div>
        <div class="row"><span>Food ≈ ${esc(duration(food))}</span><span>Water ≈ ${esc(duration(water))}</span></div>
        <small>At current use${eta ? ' · Flight time ≈ ' + displayTime(eta) : ''}</small>` : ''}
      ${list.map(({ id, person }) => personRow(id, person)).join('') || '<p>Choose a depot in Transfer to bring passengers aboard.</p>'}`,
    foot: button('transfer:passengers', 'Transfer', 'trade', 'go'),
  };
}

export function livingRoom(v: View, ship: number, m: OwnModuleView) {
  const { living } = m;
  const s = v.ships[ship];
  if (!v.colony || !s?.own || !living) return '';
  const { users, queue, wait, beds, opened, making } = living;
  const person = (id: number, prefix = '') => {
    const p = v.colony!.people[id];
    return p && s.life?.berths && (p.ship ?? p.berth?.ship) === ship ? personRow(id, p, prefix) : '';
  };
  return [
    beds?.map((id, i) => id === null ? `<small>Berth ${i + 1} · Empty</small>` : person(id, `${i + 1} · `)).join(''),
    making !== undefined && s.life?.berths ? `<b>Oxygen output · ${making} of ${MODULES[m.type].air!.people} people</b>` : '',
    opened !== undefined ? `<span>Water in open barrel · ${fmt(opened)}</span>` : '',
    users ? `<div class="row"><b>${users.filter((id) => id !== null).length}/${users.length} in use</b>
      <span>${queue?.length ?? 0} waiting${wait === undefined ? '' : ' · ≈ ' + wait + 's'}</span></div>` : '',
    users?.map((id) => id === null ? '' : person(id)).join(''),
    queue?.map((id, i) => person(id, `Queue ${i + 1} · `)).join(''),
  ].join('');
}
