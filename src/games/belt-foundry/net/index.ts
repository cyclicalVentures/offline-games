import { MAX_NAME, TICK_RATE, type BeltSession, type OpenOptions, type SaveSlot } from '../shared';
import { RULES, goesBack, problemOf } from './authority';
import { browserClock } from './clock';
import type { Device } from './device';
import { GuestSession } from './guest';
import { HostSession } from './host';
import { browserPage, keepPhones, meetPhones, pairPhone } from './phone';
import { BrowserStore, type Store } from './store';

let device: Device | null = null;
const here = () =>
  (device ??= {
    store: new BrowserStore(),
    clock: browserClock,
    page: browserPage,
    pair: pairPhone,
    meet: meetPhones,
    keep: keepPhones,
  });

/** Opens a new or saved match, alone or with other phones. */
export async function openSession({ mode, name, match, signal }: OpenOptions): Promise<BeltSession> {
  signal?.throwIfAborted();
  const session =
    mode === 'guest'
      ? match
        ? await GuestSession.resume(match, name, here())
        : GuestSession.open(name, here())
      : match
        ? await HostSession.resume(mode, match, name, here())
        : HostSession.open(mode, crypto.randomUUID(), name, here());
  const leave = () => void session.close().catch(() => session.close());
  if (signal?.aborted) leave();
  signal?.addEventListener('abort', leave, { once: true });
  return session;
}

/** Saved matches on this phone, newest first. */
export const listSaves = (): Promise<SaveSlot[]> => savesIn(here().store);
export async function savesIn(store: Store): Promise<SaveSlot[]> {
  const slots = (await store.list()).sort((a, b) => b.updated - a.updated);
  return Promise.all(
    slots.map(async ({ match, title, mode, names, game, practice, seat, ends, updated, tick, phase, rules }) => {
      // Only a match from another version needs a closer look.
      const row = mode === 'guest' || rules === RULES ? null : await store.load(match);
      const problem = row ? problemOf(row) : '';
      const back = row && !problem ? goesBack(row) : 0;
      const note = back ? `Goes back ${Math.ceil(back / TICK_RATE)} s, to the last full save before the update` : '';
      return { match, title, mode, names, game, practice, seat, ends, updated, tick, phase, problem, note };
    }),
  );
}
/** Two matches with the same people look alike on the list, so players can name them. */
export async function renameSave(match: string, title: string) {
  const { store } = here();
  const slot = (await store.list()).find((s) => s.match === match);
  if (slot) await store.commit(match, { slot: { ...slot, title: title.trim().slice(0, MAX_NAME) || slot.title } });
}
export const deleteSave = (match: string) => here().store.remove(match);
export const rulesVersion = RULES;
