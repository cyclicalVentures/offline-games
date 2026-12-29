import {
  PIRATE_LEVELS, PIRATE_SCHEDULE, isPirateLevel, pirateLevelOf, type PirateDifficulty,
  DIFFICULTIES, MATCH_MINUTES, MAX_HUMANS, MAX_RIVALS, RIVAL_NAMES, isDifficulty, isGameMode, isMatchMinutes, rivalLevels,
  type BeltSession, type GameMode, type LobbySeat, type MatchOptions, type RivalDifficulty, type SaveSlot,
} from '../shared';
import { COLONY_LESSON_SEED } from '../shared/colony-practice';
import { allows } from '../../../lobby/role';
import { keepScreenAwake } from '../../../transport/wifi/awake';
import { disclosure } from './debug';
import { MatchNotes } from './release-notes';
import './release-notes.css';
import { Bridge } from './bridge';
import { interrupted, saveRow, trackSeat } from './continuation';
import { button, esc, tool } from './icons';
import { paint } from './dom';
import { tabs } from './widgets';
import { ask, askName } from './ask';

const place = (s: LobbySeat) =>
  s.presence === 'away'
    ? 'In another app'
    : s.presence === 'joining'
      ? 'Connecting…'
      : !s.connected
        ? 'Waiting'
        : s.ready
          ? 'Ready'
          : 'Not ready yet';

// The simulation stays off the title screen.
const sessions = () => import('../net/index.ts');
const modes = { warp: 'Warp Race', colony: 'Colony Expedition' };
const lengths = Object.fromEntries(MATCH_MINUTES.map((n) => [n, n + ' min']));
const levelName: Record<RivalDifficulty, string> = { relaxed: 'Relaxed', standard: 'Standard' };
const preferenceKey = (mode: GameMode) => 'belt-foundry:rival-levels:' + mode;
function preferredLevels(mode: GameMode) {
  try {
    return rivalLevels(JSON.parse(localStorage.getItem(preferenceKey(mode)) ?? 'null'));
  } catch {
    return rivalLevels(null);
  }
}

const pirateKey = (mode: GameMode) => 'belt-foundry:pirates:' + mode;
const pirateNames: Record<PirateDifficulty, string> = { easy: 'Easy', standard: 'Standard', hard: 'Hard' };
function preferredPirates(mode: GameMode): PirateDifficulty {
  try { return pirateLevelOf(localStorage.getItem(pirateKey(mode))); }
  catch { return 'standard'; }
}
function pirateControls({ pirates }: MatchOptions, host: boolean) {
  if (!pirates) return '';
  if (!host) return `<span>Pirates · ${pirateNames[pirates]}</span>`;
  const { first, every } = PIRATE_SCHEDULE[pirates];
  return `<div class="row" role="group" aria-label="Pirate difficulty">Pirates
    <div class="tabs">${PIRATE_LEVELS.map(level => `<button type="button" data-do="pirates:${level}"
      aria-pressed="${level === pirates}" class="${level === pirates ? 'active' : ''}">${pirateNames[level]}</button>`).join('')}</div></div>
    <small class="mode-note">First raid at ${first} min, then every ${every} min. Tougher ships carry better salvage.</small>`;
}

function rivalControls({ rivals, difficulties }: MatchOptions, host: boolean) {
  if (!rivals) return '';
  const levels = rivalLevels(difficulties).slice(0, rivals);
  const summary = levels.every((d) => d === levels[0]) ? levelName[levels[0]] : 'Mixed';
  const rows = levels.map((level, i) => {
    const name = RIVAL_NAMES[i];
    if (!host) return `<div class="row"><span>${name}</span><strong>${levelName[level]}</strong></div>`;
    return `<div class="rival-level" role="group" aria-label="${name} difficulty"><span>${name}</span>
      <div class="tabs">${DIFFICULTIES.map((d) => `<button type="button" data-do="difficulty:${i}:${d}"
        aria-pressed="${level === d}" class="${level === d ? 'active' : ''}">${levelName[d]}</button>`).join('')}</div></div>`;
  });
  return `<details class="rival-levels" data-key="rival-levels"><summary>Rival difficulty <strong>${summary}</strong></summary>
    <div class="stack">${rows.join('')}
    <small>Relaxed rivals take more time and avoid starting fights. Both levels play by the same rules.</small>
    </div></details>`;
}

async function startLesson(seat: BeltSession, mode: 'warp' | 'colony') {
  seat.configure({ practice: true, mode, rivals: 0, seed: mode === 'warp' ? 1 : COLONY_LESSON_SEED });
  seat.setReady(true);
  await seat.start();
}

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
  private resuming = false;
  private notes?: MatchNotes;
  constructor(
    private el: HTMLElement,
    private name: string,
    private home: (note?: string) => void,
  ) {}
  /** Read only an interrupted seat on the title page. Revalidate on open through
   * the normal host/guest path, including match, device key and version checks. */
  async interruptedSeat() {
    const match = interrupted();
    if (!match) return;
    try {
      const slots = await (await sessions()).listSaves();
      return slots.find(s => s.match === match && !s.problem && s.mode !== 'solo' && s.phase === 'playing');
    } catch { return; }
  }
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
  private window(body: string, actions = '', problem = '', notes = '') {
    // A guest needs the host's lobby snapshot before we can report an off state.
    const seat = this.seat;
    const status = seat?.lobby.recording ? '<small class="gold">Recording on</small>'
      : seat && (seat.mode !== 'guest' || seat.link.state === 'connected') ? '<small>Recording off</small>' : '';
    paint(
      this.el,
      `<main class="menu-bg setup"><section class="window pad stack">
      <div class="row"><h2>${this.restoredGuest ? 'Rejoin match' : this.seat ? { solo: 'Solo game', host: 'Host a match', guest: 'Join a match' }[this.seat.mode] : 'Saved matches'}</h2>${status}${tool('back', 'Back', 'close')}</div>
      <div class="stack scroll">${notes ? notes + '<div class="stack scroll setup-options">' + body + '</div>' : body}</div>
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
  async enter(mode: BeltSession['mode'] | 'slots', match?: string, practice?: 'warp' | 'colony') {
    if ((mode === 'host' || mode === 'guest') && !allows(mode === 'host', 'belt-foundry')) {
      this.window('<p>Return to Games and leave the Wi-Fi lobby to change roles or games.</p>');
      return;
    }
    const scope = (this.scope = new AbortController());
    this.error = '';
    this.launched = false;
    this.restoredGuest = mode === 'guest' && !!match;
    this.resuming = !!match;
    this.notes = undefined;
    try {
      this.window('<p>Opening…</p>');

      const net = await sessions();
      if (mode === 'slots') {
        this.slots = await net.listSaves();
        if (scope.signal.aborted) return;
        this.window(
          this.slots
            .map(
              (s, i) => `<div class="save"><button class="row" data-do="slot:${i}" ${s.problem ? 'disabled' : ''}>
          ${saveRow(s)}</button>${button('renameSlot:' + i, 'Rename')}</div>${s.problem ? button('deleteSlot:' + i, 'Delete incompatible save…', undefined, 'danger') : ''}`,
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
      if (!practice && !match && mode !== 'guest') seat.configure({
        difficulties: preferredLevels(seat.lobby.options.mode), pirates: preferredPirates(seat.lobby.options.mode),
      });
      if (practice) {
        await startLesson(seat, practice);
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
      trackSeat(session);
      this.unsubscribe?.();
      this.unsubscribe = undefined;
      this.el.onclick = this.el.oninput = null;
      new Bridge(this.el, scope.signal, () => void this.act('back'), session, !this.resuming);
      if (session.phase === 'playing' && !session.view.practice) this.notes?.started();
      return;
    }
    const { lobby: l, mode, link } = session;
    const mine = l.seats.find((s) => s.you);
    const { rivals, mode: game, minutes } = l.options;
    const host = mode !== 'guest',
      solo = mode === 'solo';
    const paired = solo || link.state === 'connected';
    // A guest can connect directly to a running game. Only a real pre-game
    // lobby qualifies. A resumed seat or a practice session never earns a mark.
    const fresh = !this.resuming && session.phase === 'lobby' && !l.options.practice &&
      (host || (paired && l.seats.some(s => s.host && s.connected)));
    if (fresh) this.notes ??= MatchNotes.open();
    const pairing = link.state === 'pairing';
    const guests = l.seats.filter((s) => !s.host && s.presence !== 'gone');
    const { nearby } = link;
    // Everybody else is connected to that phone and not to this one.
    const centre = host && !solo ? nearby.find((n) => n.centre) : undefined;
    const row = (name: string, note: string, tone: string) =>
      `<div class="row"><span class="cut">${esc(name)}</span><b class="${tone}">${esc(note)}</b></div>`;
    const seats = l.seats.filter((s) => s.you || s.host || s.presence !== 'gone' || this.restoredGuest);
    const free = MAX_HUMANS - 1 - guests.length;
    const hint = solo || link.problem
      ? ''
      : this.restoredGuest && (link.state === 'syncing' || link.state === 'connected')
        ? 'Connected · Waiting for the host’s match state.'
        : this.restoredGuest && link.state === 'reconnecting'
          ? 'Seat saved · Reconnecting to the host…'
      : centre && !guests.length
        ? `${centre.name} hosts this lobby. Go back and tap Join.`
        : host
          ? nearby.length
            ? 'They only need to open Belt Foundry and tap Join.'
            : guests.length
              ? ''
              : 'Up to three friends can join. Add their phones here or in the Wi-Fi lobby.'
          : paired
            ? ''
            : nearby.length
              ? `Connected to ${nearby[0].name}. Waiting for them to ${this.restoredGuest ? 'open this match' : 'host'}.`
              : 'Pair with the host’s phone. Both need the same Wi-Fi or hotspot.';
    const objective = game === 'colony' ? 'Most cash wins when time runs out.' : 'Run all 3 warp rooms together on one ship to win.';
    const options = host
      ? `<div class="match-options stack"><div class="row">Mode ${tabs('mode', modes, game)}</div>
      <small class="mode-note">${objective}</small>
      ${game === 'colony' ? `<div class="row">Time ${tabs('minutes', lengths, String(minutes))}</div>` : ''}
      <div class="row">Rivals ${tabs('rivals', Object.fromEntries(Array.from({ length: MAX_RIVALS + 1 }, (_, i) => [i, String(i)])), String(rivals))}</div>
      ${rivalControls(l.options, true)}
      ${pirateControls(l.options, true)}
      <label class="row">Map seed <input name="seed" inputmode="numeric" maxlength="10" placeholder="Random" value="${esc(this.seed)}"></label></div>`
      : paired
        ? `<span>${modes[game]}${game === 'colony' ? ' · ' + minutes + ' min' : ''} · ${rivals} ${rivals === 1 ? 'rival' : 'rivals'}</span><small class="mode-note">${objective}</small>${rivalControls(l.options, false)}${pirateControls(l.options, false)}`
        : '';
    const adding = host && !solo && free > nearby.length;
    // Why it cannot start yet, and who everybody waits for.
    const late = l.seats.filter((s) => !s.you && s.presence !== 'gone' && !(s.ready && s.connected)).map((s) => s.name);
    const wait =
      !host || solo
        ? paired && !solo && mine?.ready
          ? 'Waiting for the host to start.'
          : ''
        : !guests.length
          ? 'Waiting for a friend to join.'
          : late.length
            ? `Waiting for ${late.length > 1 ? late.slice(0, -1).join(', ') + ' and ' : ''}${late[late.length - 1]}.`
            : mine?.ready
              ? ''
              : 'Everybody else is ready.';
    const add = (label: string, tone: string) =>
      button('pair', pairing ? 'Pairing…' : label, 'link', tone, this.busy || pairing);
    this.window(
      `
      ${solo ? '' : seats.map((s) => row(s.name + (s.you ? ' · You' : '') + (s.host ? ' · Host' : ''), place(s), s.ready ? 'mint' : 'sky')).join('')}
      ${host && !solo ? nearby.map((n) => row(n.name, 'In the lobby', 'sky')).join('') : ''}
      ${hint ? `<p>${esc(hint)}</p>` : ''}
      ${adding && !guests.length && !nearby.length ? add('Add a phone', '') : ''}
      ${options}
      ${adding && (guests.length || nearby.length) ? add('Add another phone', '') : ''}
      ${!solo && l.recording ? '<small class="gold">' + disclosure + '</small>' : ''}`,
      `${wait ? `<small class="wait" role="status">${esc(wait)}</small>` : ''}<div class="actions">${
        solo
          ? (game === 'colony' ? button('colonyPractice', 'Colony practice', 'people', 'go', this.busy) : '') +
            button('start', 'Start match', 'play', 'hot', this.busy)
          : (host || paired
              ? button('ready', mine?.ready ? 'Not ready' : 'Ready', 'check', mine?.ready ? 'active' : 'go', this.busy)
              : '') +
            (host
              ? button('start', 'Start match', 'play', 'hot', this.busy || !guests.length || !l.canStart)
              : paired
                ? ''
                : add(nearby.length ? 'Pair another phone' : 'Pair phone', nearby.length ? '' : 'go'))
      }</div>`,
      link.problem,
      fresh ? this.notes?.html : '',
    );
  }
  private async act(action: string) {
    if (action === 'back') {
      if (this.busy && this.launched) return;
      this.busy = true;
      try {
        const leaving = this.seat;
        if (await this.close()) {
          if (leaving) trackSeat(leaving, true);
          this.el.oninput = null;
          this.home();
        }
      } finally {
        this.busy = false;
      }
      return;
    }
    if (this.busy) return;
    const [key, arg, level] = action.split(':');
    if (key === 'dismissNotes') {
      this.notes?.dismiss();
      this.lobby();
      this.el.querySelector('.window > .scroll')?.scrollTo(0, 0);
      return;
    }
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
    if (key === 'renameSlot') {
      const slot = this.slots[+arg];
      const { scope } = this;
      this.busy = true;
      try {
        const title = await askName(this.el, slot.title, { title: 'Rename this match', text: 'Name', yes: 'Save' }, scope?.signal);
        if (!title || scope?.signal.aborted) return;
        await (await sessions()).renameSave(slot.match, title);
        scope?.abort();
        await this.enter('slots');
      } catch {
        this.error = 'This phone could not save the name.';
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
      if (s.mode !== 'guest') {
        if (key === 'rivals') s.configure({ rivals: Number(arg) });
        if (key === 'mode' && isGameMode(arg) && arg !== s.lobby.options.mode) s.configure({ mode: arg, difficulties: preferredLevels(arg), pirates: preferredPirates(arg) });
        if (key === 'pirates' && isPirateLevel(arg)) {
          s.configure({ pirates: arg });
          try { localStorage.setItem(pirateKey(s.lobby.options.mode), arg); }
          catch { /* The authoritative setting is in the match. */ }
        }
        if (key === 'difficulty' && isDifficulty(level)) {
          const i = Number(arg);
          const { mode, rivals, difficulties } = s.lobby.options;
          if (!Number.isInteger(i) || i < 0 || i >= rivals) return;
          const levels = rivalLevels(difficulties);
          levels[i] = level;
          s.configure({ difficulties: levels });
          try {
            localStorage.setItem(preferenceKey(mode), JSON.stringify(levels));
          } catch {
            // The host's match still carries the choice when preferences cannot be saved.
          }
        }
        const minutes = Number(arg);
        if (key === 'minutes' && isMatchMinutes(minutes)) s.configure({ minutes });
      }
      if (s.mode !== 'guest' && ['pair', 'ready', 'start'].includes(key)) {
        if (this.seed && !/^\d{1,10}$/.test(this.seed)) throw Error('Use digits for the map seed.');
        const seed = this.seed === '' ? null : Number(this.seed);
        if (seed !== s.lobby.options.seed) s.configure({ seed });
      }
      if (key === 'colonyPractice' && s.mode === 'solo' && s.lobby.options.mode === 'colony') {
        // Leave the match settings alone, including if the lesson fails to save.
        if (await this.close()) await this.enter('solo', undefined, 'colony');
        return;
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
