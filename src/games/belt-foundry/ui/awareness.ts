import { linkStatus } from '../../../lobby/state';
import { pairButton } from '../../../lobby/controls';
import type { BeltSession, View } from '../shared';
import { paint } from './dom';
import { timeLeft } from './expedition/guide';
import { holdOf } from './hold';
import { button, clock, esc, icon } from './icons';
import { displayTime } from './presentation';
import './awareness.css';

/** Use the seat's projected tick, including pauses, extensions and interrupted links. */
export function matchTime(v: View) {
  if (v.practice) return '<span class="match-time">Practice · No deadline</span>';
  const left = v.colony ? timeLeft(v) : null;
  const tone = left === null || left > 600 ? '' : left > 60 ? ' soon' : ' final';
  return `<span class="match-time${tone}">${icon('clock')}${left === null ? displayTime(v.tick) + ' played' : clock(left) + ' left'}</span>`;
}

function controls(session: BeltSession, v: View, portrait: boolean, subject: string) {
  if (v.result) return portrait ? '<strong>Match finished</strong>' : '';
  const hold = holdOf(session, v);
  const guest = session.mode === 'guest';
  const lost = session.link.state === 'lost' || session.link.state === 'unpaired';
  const paused = hold?.title ?? (lost ? 'Disconnected' : session.link.state === 'reconnecting' ? linkStatus(session.link.state) : '');
  const state = paused || (guest ? 'Live · Guest' : 'Live');
  const action = hold?.pair || lost
    ? pairButton('belt-foundry', { again: true })
    : hold?.resume
      ? button('resume', 'Resume', 'play', 'go')
      : !paused && !guest && session.phase === 'playing'
        ? button('pause', 'Pause', 'pause')
        : '';
  return matchTime(v) +
    `<span class="match-state">${esc(state)}${hold?.count ? ' · ' + hold.count : ''}</span>` +
    (portrait && hold?.text ? `<span>${esc(hold.text)}</span>` : '') +
    (subject && !paused ? `<span class="watch-subject">${esc(subject)}</span>` : '') + action;
}

/** One warning node. Move it out of the inert stage when the rotation guard takes over.
 * The Resources and builder headers keep their own width and never own the timer. */
export class MatchWatch {
  private bar = document.createElement('div');
  private alert = document.createElement('div');
  private status = document.createElement('div');
  private warning = '';
  private detail = '';

  constructor(private stage: HTMLElement, signal: AbortSignal, run: (key: string) => void) {
    this.bar.className = 'match-watch';
    this.alert.className = 'attack-warning';
    this.alert.setAttribute('role', 'alert');
    this.alert.setAttribute('aria-atomic', 'true');
    this.status.className = 'match-status';
    this.bar.append(this.alert, this.status);
    this.bar.addEventListener('click', (event) => {
      event.stopPropagation();
      const target = (event.target as Element).closest<HTMLButtonElement>('button[data-do]');
      if (target && !target.disabled && !target.closest('[inert]')) run(target.dataset.do!);
    }, { signal });
    signal.addEventListener('abort', () => this.bar.remove(), { once: true });
  }

  show(session: BeltSession, v: View, warning: string, covered: boolean, subject: string) {
    const screen = this.stage.querySelector<HTMLElement>('.console')!;
    const turn = this.stage.inert && this.stage.closest('.bf')?.querySelector<HTMLElement>('.turn');
    const parent = turn || screen;
    if (this.bar.parentElement !== parent) parent.append(this.bar);
    // Keep the landscape layout stable while it is covered.
    screen.classList.toggle('watching', !!warning || (covered && !v.result));
    if (this.warning !== warning) {
      this.warning = warning;
      paint(this.alert, warning);
    }
    const detail = turn || covered ? controls(session, v, !!turn, turn || !warning ? subject : '') : '';
    if (this.detail !== detail) {
      this.detail = detail;
      paint(this.status, detail);
    }
  }
}
