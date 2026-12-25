import type { BeltSession, OpenOptions, SaveSlot } from '../shared';
import { RULES } from './authority';
import { browserClock } from './clock';
import { HostSession } from './host';
import { BrowserStore, type Store } from './store';

let store: Store | null = null;
const saves = () => (store ??= new BrowserStore());

/** Opens a new or saved match. Two-phone matches arrive behind the same call. */
export async function openSession({ mode, name, match, signal }: OpenOptions): Promise<BeltSession> {
  if (mode !== 'solo') throw Error('Two-phone play is not ready in this build.');
  const session = match
    ? await HostSession.resume(match, name, saves(), browserClock)
    : new HostSession(crypto.randomUUID(), name, saves(), browserClock);
  signal?.addEventListener('abort', () => void session.close(), { once: true });
  return session;
}

/** Saved matches on this phone, newest first. */
export async function listSaves(): Promise<SaveSlot[]> {
  const slots = await saves().list();
  return slots
    .sort((a, b) => b.updated - a.updated)
    .map(({ match, title, mode, names, updated, tick, phase }) => ({ match, title, mode, names, updated, tick, phase, problem: '' }));
}
export const deleteSave = (match: string) => saves().remove(match);
export const rulesVersion = RULES;
