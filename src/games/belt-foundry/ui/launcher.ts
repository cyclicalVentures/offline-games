import { MAX_RIVALS, type BeltSession, type SaveSlot } from '../shared';
import { keepScreenAwake } from '../../../transport/wifi/awake';
import { Bridge } from './bridge';
import { button, esc, tool } from './icons';
import { displayTime, words } from './presentation';
import { paint } from './dom';
import { tabs } from './widgets';
import { ask } from './ask';

// The simulation stays off the title screen.
const sessions = () => import('../net/index.ts');

export class Launcher {
  private scope?: AbortController;
  private seat?: BeltSession;
  private busy = false;
  private slots: SaveSlot[] = [];
  private unsubscribe?: () => void;
  private launched = false;
  private error = '';
  private seed = '';
  private restoredGuest = false;
  constructor(
    private el: HTMLElement,
    private name: string,
    private home: (note?: string) => void,
  ) {}
  async close() {
    if (this.busy && this.seat === undefined) this.scope?.abort();
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    const session = this.seat;
    if (session) {
      try {
        await session.close();
      } catch (e) {
        this.error = e instanceof Error ? e.message : 'Could not save. Keep this window open.';
        if (session.phase !== 'closed') {
          const out = this.el.querySelector('.toast');
          if (out) out.textContent = this.error;
          else this.lobby();
          return false;
        }
      }
    }
    this.seat = undefined;
    this.scope?.abort();
    this.scope = undefined;
    this.launched = false;
    return true;
  }
  private window(body: string, actions = '', problem = '') {
    paint(
      this.el,
      `<main class="menu-bg setup"><section class="window pad stack">
      <div class="row"><h2>${this.restoredGuest ? 'Rejoin match' : this.seat ? 'Match setup' : 'Saved matches'}</h2>${tool('back', 'Back', 'close')}</div>
      <div class="stack scroll">${body}</div>
      <div role="alert">${esc(this.error || problem)}</div>${actions}</section></main>`,
    );
    this.el.onclick = (e) => {
      const action = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do;
      if (action) void this.act(action);
    };
    this.el.oninput = (e) => {
      const input = e.target as HTMLInputElement;
      if (input.name === 'seed') this.seed = input.value;
    };
  }
  async enter(mode: BeltSession['mode'] | 'slots', match?: string, practice = false) {
    const scope = (this.scope = new AbortController());
    this.error = '';
    this.launched = false;
    this.restoredGuest = mode === 'guest' && !!match;
    try {
      this.window('<p>Opening…</p>');

      const net = await sessions();
      if (mode === 'slots') {
        this.slots = await net.listSaves();
        if (scope.signal.aborted) return;
        this.window(
          this.slots
            .map(
              (s, i) => `<button class="row" data-do="slot:${i}" ${s.problem ? 'disabled' : ''}>
          <span>${esc(s.title)} · ${words(s.mode)}<br><small>${esc(s.names.join(' · '))}</small></span>
          <span>${displayTime(s.tick)}<br><small>${esc(s.problem || new Date(s.updated).toLocaleString())}</small></span></button>${s.problem ? button('deleteSlot:' + i, 'Delete incompatible save…', undefined, 'danger') : ''}`,
            )
            .join('') || '<p>No matches saved on this phone.</p>',
        );
        return;
      }
      const seat = await net.openSession({ mode, name: this.name, match, signal: scope.signal });
      if (scope.signal.aborted) {
        await seat.close();
        return;
      }
      this.seat = seat;
      this.seed = String(seat.lobby.options.seed ?? '');
      if (practice) {
        // A repeatable lesson with the starter facing a nearby mixed ore face.
        seat.configure({ practice: true, rivals: 0, seed: 1 });
        seat.setReady(true);
        await seat.start();
        if (scope.signal.aborted) return;
      }
      this.unsubscribe = seat.subscribe(() => this.lobby());
      keepScreenAwake(scope.signal);
      this.lobby();
    } catch (e) {
      if (!scope.signal.aborted) {
        await this.close();
        this.home(e instanceof Error ? e.message : 'Could not open the match.');
      }
    }
  }
  private lobby() {
    const session = this.seat,
      scope = this.scope;
    if (!session || !scope || this.launched || scope.signal.aborted) return;
    if (session.view && ['playing', 'over'].includes(session.phase)) {
      this.launched = true;
      this.unsubscribe?.();
      this.unsubscribe = undefined;
      this.el.onclick = this.el.oninput = null;
      new Bridge(this.el, scope.signal, () => void this.act('back'), session);
      return;
    }
    const { lobby: l, mode, link } = session;
    const mine = l.seats.find((s) => s.you);
    const { rivals } = l.options;
    const host = mode !== 'guest',
      solo = mode === 'solo';
    const paired = solo || link.state === 'connected';
    const busyPairing = link.state === 'pairing' || link.state === 'syncing';
    const options = host
      ? `<small>Rival corporations mine, trade and compete to power the project.</small>
      <div class="row">Rival corporations ${tabs('rivals', Object.fromEntries(Array.from({ length: MAX_RIVALS + 1 }, (_, i) => [i, String(i)])), String(rivals))}</div>
      <label class="row">Map seed <input name="seed" inputmode="numeric" maxlength="10" placeholder="Random" value="${esc(this.seed)}"></label>`
      : paired
        ? `<span>Rival corporations · ${rivals}</span>`
        : '';
    this.window(
      `
      <div class="row"><h3>${solo ? 'Solo' : host ? 'Host over Wi-Fi' : this.restoredGuest ? 'Your saved seat' : 'Join over Wi-Fi'}</h3><span>${solo ? 'On this phone' : words(link.state)}</span></div>
      ${l.seats.map((s) => `<div class="row"><span>${esc(s.name)}${s.you ? ' · You' : ''}</span><b class="${s.ready ? 'mint' : 'sky'}">${s.ready ? 'Ready' : s.connected ? 'Connected' : 'Waiting'}</b></div>`).join('')}
      ${options}
      ${!paired && !link.problem ? '<p>' + (this.restoredGuest ? 'Have the host reopen this match, then pair again.' : 'Connect both phones to the same Wi-Fi or hotspot.') + '</p>' : ''}`,
      `<div class="actions">${
        paired
          ? (!solo
              ? button(
                  'ready',
                  mine?.ready ? 'Unready' : 'Ready',
                  'check',
                  mine?.ready ? 'active' : 'go',
                  this.busy,
                )
              : '') +
            (host ? button('start', 'Start match', 'play', 'hot', this.busy || (!solo && !l.canStart)) : '')
          : button(
              'pair',
              busyPairing ? 'Connecting…' : this.restoredGuest ? 'Reconnect to host' : 'Pair phone',
              'link',
              'go',
              this.busy || busyPairing,
            )
      }</div>`,
      link.problem,
    );
  }
  private async act(action: string) {
    if (action === 'back') {
      if (this.busy && this.launched) return;
      this.busy = true;
      try {
        if (await this.close()) {
          this.el.oninput = null;
          this.home();
        }
      } finally {
        this.busy = false;
      }
      return;
    }
    if (this.busy) return;
    const [key, arg] = action.split(':');
    if (key === 'deleteSlot') {
      const slot = this.slots[+arg];
      if (!slot?.problem) return;
      this.busy = true;
      if (!(await ask(this.el, { title: 'Delete this saved match?', text: slot.title, yes: 'Delete' }, this.scope?.signal))) {
        this.busy = false;
        return;
      }
      try {
        await (await sessions()).deleteSave(slot.match);
        this.scope?.abort();
        await this.enter('slots');
      } catch {
        this.error = 'Unable to delete this save.';
        await this.enter('slots');
      } finally {
        this.busy = false;
      }
      return;
    }
    if (key === 'slot') {
      const slot = this.slots[Number(arg)];
      this.scope?.abort();
      await this.enter(slot.mode, slot.match);
      return;
    }
    const s = this.seat;
    if (!s) return;
    this.busy = true;
    this.error = '';
    try {
      if (key === 'rivals') s.configure({ rivals: Number(arg) });
      if (s.mode !== 'guest' && ['pair', 'ready', 'start'].includes(key)) {
        if (this.seed && !/^\d{1,10}$/.test(this.seed)) throw Error('Use digits for the map seed.');
        const seed = this.seed === '' ? null : Number(this.seed);
        if (seed !== s.lobby.options.seed) s.configure({ seed });
      }
      if (key === 'pair') await s.pair();
      if (key === 'ready') s.setReady(!s.lobby.seats.find((k) => k.you)?.ready);
      if (key === 'start') {
        if (s.mode === 'solo') s.setReady(true);
        await s.start();
      }
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'Check the match settings.';
    } finally {
      this.busy = false;
      this.lobby();
    }
  }
}
