import type { BeltSession, OpenOptions, SaveSlot } from '../shared';
import { RULES } from './authority';
import { browserClock } from './clock';
import type { Device } from './device';
import { GuestSession } from './guest';
import { HostSession } from './host';
import { browserPage, pairPhone } from './phone';
import { BrowserStore } from './store';

let device: Device | null = null;
const here = () =>
  (device ??= { store: new BrowserStore(), clock: browserClock, page: browserPage, pair: pairPhone });

/** Opens a new or saved match, alone or with another phone. */
export async function openSession({ mode, name, match, signal }: OpenOptions): Promise<BeltSession> {
  signal?.throwIfAborted();
  const session =
    mode === 'guest'
      ? match
        ? await GuestSession.resume(match, name, here())
        : new GuestSession(name, here())
      : match
        ? await HostSession.resume(mode, match, name, here())
        : new HostSession(mode, crypto.randomUUID(), name, here());
  const leave = () => void session.close().catch(() => session.close());
  if (signal?.aborted) leave();
  signal?.addEventListener('abort', leave, { once: true });
  return session;
}

/** Saved matches on this phone, newest first. */
export async function listSaves(): Promise<SaveSlot[]> {
  const slots = await here().store.list();
  return slots
    .sort((a, b) => b.updated - a.updated)
    .map(({ match, title, mode, names, updated, tick, phase }) => ({
      match,
      title,
      mode,
      names,
      updated,
      tick,
      phase,
      problem: '',
    }));
}
export const deleteSave = (match: string) => here().store.remove(match);
export const rulesVersion = RULES;
