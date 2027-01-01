import { MODULES, type OwnShipView } from '../shared';
import { aimedAt, ready, weapon } from './controls';
import { canResume, combatBar, resumeRoute } from './combat-controls';
import { button, esc, icon, tool } from './icons';
import { splitAction } from './action-group';
import { words } from './presentation';

/** Mining a rock at once instead of the route, ahead of it, or after it. */
export function mineControl(s: OwnShipView, wreck: boolean) {
  const off = !ready(s) || !Object.values(s.modules).some(m => MODULES[m.type].drill);
  return splitAction(wreck ? 'Mine this wreck' : 'Mine this asteroid',
    `<button type="button" data-do="mine" class="${wreck ? '' : 'hot'}" aria-label="Mine now" ${off ? 'disabled' : ''}>${icon('mine')}<span>Mine</span></button>`,
    tool('mine:first', 'Mine first, then the rest of the route', 'first', '', off),
    tool('mine:last', 'Mine after the rest of the route', 'last', '', off));
}

export function approachControl(s: OwnShipView, station: number) {
  return splitAction('Approach the depot',
    button('approach', 'Approach', 'move', s.near.station === station ? '' : 'go', !ready(s)),
    tool('approach:last', 'Approach after the rest of the route', 'last', '', !ready(s)));
}

export function flightControls(s: OwnShipView, warning: boolean, relief: string, tick: number) {
  const rooms = Object.values(s.modules);
  const drills = rooms.filter(m => MODULES[m.type].drill);
  const activity = s.activity === 'mining' && drills.length && drills.every(m => m.status.state === 'blocked')
    ? 'Drill paused' : words(s.activity);
  const planned = Object.keys(s.ghosts).length || rooms.filter(m => MODULES[m.type].bots && (m.leaving || m.moveTo)).length;
  const stop = !s.still || s.launchBlocked || s.route.length || s.combat?.attack;
  const flight = splitAction('Flight',
    relief || button('move', 'Move', 'move', 'go', !ready(s)),
    tool('route', 'Flight orders', 'next', s.route.length || s.combat?.paused ? 'routed' : ''),
    canResume(s.combat) ? resumeRoute() : button('stop', 'Stop', 'stop', 'danger', !stop));
  const cargo = splitAction('Cargo and transfers', button('transfer', 'Transfer', 'trade'),
    tool('cargo', 'Cargo', 'cargo'),
    `<button type="button" data-do="collect" aria-pressed="${s.collect}" title="Auto collect" aria-label="Auto collect">${icon('collect')}</button>`);
  const build = splitAction('Construction', button('build', 'Build', 'build'),
    planned ? tool('construction', planned + ' planned · Construction', 'jobs', 'warn') : '');
  return `<div class="ship-status">${tool('collapse', 'Hide ship controls', 'next', 'plain')}
    <button data-do="systems" class="systems${warning ? ' warn' : ''}" aria-label="Systems · ${esc(activity)} · ${s.crew.staffed}/${s.crew.posts} posts">
      <b>Systems</b><small>${esc(activity)} · ${s.crew.staffed}/${s.crew.posts}</small></button></div>
    ${flight}
    ${weapon(s) ? button('takeAim', 'Attack', 'aim', 'fire' + (aimedAt(s) ? ' active' : ''), s.derelict || s.activity === 'foundation') : ''}
    ${cargo}${build}${combatBar(s.combat, tick)}`;
}
