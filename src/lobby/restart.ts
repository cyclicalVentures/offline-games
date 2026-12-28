import { digest, sharing, urlAt } from '../peer-update/release';
import { updateWorker } from '../peer-update/transfer';
import { compareVersion, versionLabel } from '../pwa/version.js';
import { loadPlayerId } from '../settings';
import { deviceKey, phones } from '../transport/wifi/identity';
import type { Updates } from './updates';

export interface Member {
  id: string;
  name: string;
  host: boolean;
}

interface Target {
  version: string;
  hash: string;
}

// Session storage follows this tab through reload. Never serialize a transport,
// identity key, seat token, game state or a URL supplied by another phone.
export interface Handoff extends Target {
  at: number;
  from: string;
  scope: string;
  device: string;
  player: number;
  members: Member[];
  open: boolean;
  focus?: string;
  scroll: number;
}

const pending = 'offline-games.lobby.return.1';
const attempted = 'offline-games.lobby.restart.1';
const updated = 'last-light.pwa-updated';
const lifetime = 5 * 60_000;
const validId = (s: unknown) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const running = () => document.querySelector<HTMLMetaElement>('meta[name=last-light-build]')?.content ?? '';
const root = () => document.querySelector<HTMLDetailsElement>('.game-library .lib-lobby');

export function readHandoff(
  text: string,
  build: string,
  scope: string,
  device: string,
  player: number,
  now: number,
) {
  try {
    const h: Handoff = JSON.parse(text);
    if (
      !h ||
      h.scope !== scope ||
      h.device !== device ||
      !validId(h.device) ||
      h.player !== player ||
      h.version !== build ||
      !(compareVersion(build, h.from) > 0) ||
      !validId(h.hash) ||
      !Number.isSafeInteger(h.at) ||
      h.at > now ||
      now - h.at > lifetime ||
      typeof h.open !== 'boolean' ||
      !Number.isFinite(h.scroll) ||
      (h.focus !== undefined && (typeof h.focus !== 'string' || !/^open-[a-z-]{1,30}$/.test(h.focus))) ||
      !Array.isArray(h.members) ||
      !h.members.length ||
      h.members.length > 3 ||
      h.members.some(
        (m) =>
          !validId(m.id) ||
          m.id === device ||
          typeof m.host !== 'boolean' ||
          (!m.host && h.members.length !== 1),
      ) ||
      new Set(h.members.map((m) => m.id)).size !== h.members.length
    )
      return;
    return h;
  } catch {
    return;
  }
}

function remembered(members: readonly Member[]): Member[] {
  const known = phones();
  return members.flatMap(({ id, host }) => {
    const phone = known.find((p) => p.id === id && !p.revoked);
    return phone && typeof host === 'boolean' ? [{ id, host, name: phone.name }] : [];
  });
}

/** Only the first document that consumes the ticket may initiate a reunion.
 * The receiving document still has to authenticate every phone over a new link. */
export async function resumeLobby(scope: string, recent: () => (Member & { at: number })[]) {
  try {
    const build = running();
    const text = sessionStorage.getItem(pending);
    sessionStorage.removeItem(pending);
    if (sessionStorage.getItem(updated) !== build || sessionStorage.getItem(attempted) === build) return;
    if (!text) {
      // Old launchers saved the role on pagehide and set only the PWA restart
      // marker. Never revive a lobby from an earlier visit or another tab.
      sessionStorage.setItem(attempted, build);
      const now = Date.now();
      if (
        performance
          .getEntriesByType('navigation')
          .some((n) => (n as PerformanceNavigationTiming).type === 'reload')
      )
        return remembered(recent().filter((p) => p.at <= now && now - p.at < 15_000));
      return;
    }
    sessionStorage.setItem(attempted, build);
    const h = readHandoff(text, build, scope, (await deviceKey()).id, loadPlayerId(), Date.now());
    if (!h) return;
    const local = await sharing(scope);
    if (local.release.version !== build || (await digest(local.envelope)) !== h.hash) return;
    const panel = root();
    if (!panel) return;
    panel.open = h.open;
    if (h.focus)
      document
        .querySelector<HTMLElement>(`.lib-game[data-testid="${h.focus}"]`)
        ?.focus({ preventScroll: true });
    window.scrollTo(0, h.scroll);
    return remembered(h.members);
  } catch {
    return;
  }
}

/** The worker already checked every file on install. Check the selected
 * signed inventory again before giving up an authenticated live link. */
export async function checkTarget(scope: string, target: Target) {
  const { release, envelope, cache } = await sharing(scope);
  if (release.version !== target.version || (await digest(envelope)) !== target.hash)
    throw Error('The installed build changed. Check for updates again.');
  for (const file of release.files) {
    const res = await cache.match(urlAt(scope, file.path));
    const bytes = res && new Uint8Array(await res.arrayBuffer());
    if (!bytes || bytes.length !== file.size || (await digest(bytes)) !== file.hash)
      throw Error('An update file is missing or damaged. Retry the download.');
  }
  const { version } = await updateWorker({ running: running() });
  if (version !== target.version) throw Error('The installed build is still changing. Retry in a moment.');
}

export class LobbyRestart {
  private timer?: number;
  private working = false;
  private leaving = false;
  private failed = '';
  private fast = false;
  private locked = false;
  status = '';
  constructor(
    private updates: Updates,
    private members: () => Member[],
    private busy: () => boolean,
    private depart: (members: Member[]) => void,
    private changed: () => void,
  ) {}

  private show(text: string) {
    if (this.status === text) return;
    this.status = text;
    this.changed();
  }

  /** Manual Restart goes through the same transfer and game gates. */
  request() {
    if (!root() || !this.members().length) return false;
    this.fast = true;
    this.failed = '';
    try {
      // A fresh tap may retry a stale worker, an automatic callback may not.
      const tag = sessionStorage.getItem(attempted);
      if (tag?.startsWith(running() + '/')) sessionStorage.removeItem(attempted);
    } catch {
      // The write check before navigation will show a storage error.
    }
    clearTimeout(this.timer);
    this.timer = undefined;
    this.updates.retry();
    this.look();
    return true;
  }

  look() {
    if (this.leaving || this.working) return;
    const target = this.updates.target;
    if (!target || !this.members().length || !root() || !(compareVersion(target.version, running()) > 0)) {
      clearTimeout(this.timer);
      this.timer = undefined;
      this.show('');
      return;
    }
    if (this.failed === target.hash) return;
    if (this.timer === undefined)
      this.timer = window.setTimeout(() => void this.tryRestart(target), this.fast ? 250 : 1700);
    this.show(
      this.updates.sharingBusy || this.busy()
        ? ''
        : this.locked
          ? 'Installed update. Return every game tab to Games to restart.'
          : 'Installed ' + versionLabel(target.version) + ' · Reopening the lobby…',
    );
  }

  private clear(target: Target) {
    return (
      !!root() &&
      !document.hidden &&
      !this.busy() &&
      !this.updates.sharingBusy &&
      !document.querySelector('dialog[open]:not([data-peer-update]),[role=dialog]:not([data-peer-update])') &&
      this.members().length > 0 &&
      this.updates.target?.hash === target.hash
    );
  }
  private async tryRestart(target: Target) {
    this.timer = undefined;
    this.working = true;
    this.fast = false;
    try {
      if (!this.clear(target)) return;
      const scope = this.updates.scope;
      const { id: device } = await deviceKey();
      const from = running();
      const tag = from + '/' + target.hash;
      if (sessionStorage.getItem(attempted) === tag)
        throw Error('The browser reopened the previous build. Check for updates and retry.');
      const finish = async () => {
        await checkTarget(scope, target);
        if (!this.clear(target)) return;
        const members = remembered(this.members());
        if (!members.length || members.length !== this.members().length)
          throw Error('Check Remembered phones before restarting.');
        const handoff: Handoff = {
          ...target,
          at: Date.now(),
          from,
          scope,
          device,
          player: loadPlayerId(),
          members,
          open: root()!.open,
          scroll: window.scrollY,
          focus: document.activeElement?.closest<HTMLElement>('.lib-game')?.dataset.testid,
        };
        const text = JSON.stringify(handoff);
        sessionStorage.setItem(pending, text);
        sessionStorage.setItem(updated, target.version);
        sessionStorage.setItem(attempted, tag);
        if (sessionStorage.getItem(pending) !== text || sessionStorage.getItem(attempted) !== tag)
          throw Error('Cannot save the lobby for a restart.');
        this.leaving = true;
        this.depart(members);
        location.reload();
      };
      if (navigator.locks) {
        await navigator.locks.request('offline-games.play', { ifAvailable: true }, (lock) => {
          this.locked = !lock;
          if (lock) return finish();
        });
      } else await finish();
    } catch (e) {
      this.failed = target.hash;
      this.show(
        e instanceof Error && e.name === 'Error'
          ? e.message
          : 'Could not save this lobby. Check storage and retry.',
      );
    } finally {
      this.working = false;
      this.look();
    }
  }
}
