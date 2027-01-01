import { TICK_RATE, type OwnShipView } from '../shared';
import { splitAction } from './action-group';
import { button, icon } from './icons';
import { words } from './presentation';
import { distance } from './gestures';
import { cells } from './inspection';

type Combat = OwnShipView['combat'];
export const canResume = (c: Combat) => !!c?.paused && !c.attack;
export const resumeRoute = () => `<button type="button" class="go" data-do="resumeRoute" aria-label="Resume route">${icon('play')}<span>Resume</span></button>`;

function status(c: Combat, tick: number) {
  const attack = c?.attack;
  if (attack) {
    if (!attack.visible) return 'Target out of sight';
    if (!attack.armed) return 'No working weapon';
    return attack.helm === 'manual' ? 'Manual helm' : 'Pursuing';
  }
  if (c?.ended && tick - c.ended.at < 8 * TICK_RATE)
    return c.ended.why === 'destroyed' ? 'Target destroyed' : 'Target lost';
  return '';
}

/** Follow the owner's projection. Never reconstruct or restart a route locally. */
export function combatBar(c: Combat, tick: number) {
  const attack = c?.attack;
  const paused = c?.paused;
  const label = status(c, tick);
  if (!label && !paused) return '';
  const waiting = !paused ? '' : paused.route.length ? 'Route paused' : paused.jobs.length === 1 ? 'Job paused' : 'Jobs paused';
  const end = attack ? button('endAttack', 'End attack', 'close', 'danger') : '';
  const actions = attack?.helm === 'manual'
    ? splitAction('Combat', button('pursue', 'Pursue', 'move', 'go', !attack.armed), end) : end;
  return `<div class="combat-bar"><div class="helm">${label ? `<b>${label}</b>` : ''}
    ${waiting ? `<small class="gold">${icon('pause')}${waiting}</small>` : ''}</div>${actions}</div>`;
}

export function pausedPlan(s: Pick<OwnShipView, 'combat' | 'x' | 'y'>) {
  const p = s.combat?.paused;
  if (!p) return '';
  const jobs = p.jobs.length;
  return `<section class="paused-plan"><h3>${icon('pause')}Paused</h3>
    ${p.route.map((w,i) => `<div class="row"><b>${i + 1}. ${words(w.kind)}</b><small>${cells(distance(s, w))}</small></div>`).join('')}
    ${jobs ? `<div>${jobs} ${jobs === 1 ? 'job' : 'jobs'} waiting</div>` : ''}
    <small>${s.combat?.attack ? 'End the attack to resume.' : 'Resume replaces the current course.'}</small>
    ${canResume(s.combat) ? resumeRoute() : ''}</section>`;
}
