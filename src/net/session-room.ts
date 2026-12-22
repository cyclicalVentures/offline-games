import type { Player, SessionGame } from '../games/contract';
import type { GameRoom, RoomOptions } from '../play/room';
import type { Clock, Link } from './link';
import { GuestSave, type GuestCheckpoint } from './guest-checkpoint';
import { HostSave } from './host-checkpoint';
import { ClientSession, HostSession } from './session';

export function openSessionRoom(link: Link, role: 'host' | 'crew', name: string, game: SessionGame,
  options: RoomOptions & {clock?: Clock}, changed: () => void, closeLink: () => Promise<void>,
  playerId: number, linkStatus: () => string = () => '', sound?: {readonly paused: boolean; resume(): Promise<void>}): GameRoom {
  const session = role === 'host' ? new HostSession(link, game, { ...options, name, playerId })
    : new ClientSession(link, game, { ...options, name });
  let failure = '';
  const save = new HostSave(options.store, options.gameId);
  const guest = new GuestSave(options.store, options.guestKey ?? 'guest.checkpoint.' + options.gameId);
  let guestState: GuestCheckpoint | undefined;
  session.onChange = () => {
    if (session instanceof HostSession && session.started) save.write(session.checkpoint());
    changed();
  };
  if (session instanceof HostSession) {
    if (options.resume) {
      try { session.restore(save.read()); }
      catch (error) { session.close(); game.reset(); throw error; }
    } else session.openLobby();
  } else {
    if (options.resume) {
      try { guestState = guest.read(); session.restore(guestState, playerId); }
      catch (error) { session.close(); game.reset(); throw error; }
    }
    session.onCheckpoint = value => { guestState = value; guest.write(value); };
    void session.join(playerId).catch((error: Error) => { failure = error.message; changed(); });
  }

  return {
    get soundPaused() { return !!sound?.paused; },
    resumeSound: sound?.resume,
    get catchingUp() { return session instanceof ClientSession && session.catchingUp; },
    get awaitingOrder() { return session instanceof ClientSession && session.awaitingOrder; },
    get connections() { return session.connections; },
    get players(): Player[] {
      if (session instanceof HostSession) return session.lobbyPlayers;
      return session.started ? session.players : session.slot < 0 ? [] : [{ slot: session.slot, name, lobbyChoice:options.lobbyChoice }];
    },
    get seat() { return session.slot < 0 ? null : session.slot; },
    get started() { return session.started; },
    get status() { return linkStatus() || failure || session.status; },
    get locked() { return session.locked; },
    start(config) {
      if (session instanceof HostSession && !session.started) session.startGame(config);
    },
    async submit(slot, data) {
      if (slot !== session.slot || !session.started) return false;
      return session instanceof HostSession ? session.submit(data) === 0 : (await session.submit(data)).ok;
    },
    standIn: session instanceof HostSession ? (slot, data) => session.standIn(slot, data) : undefined,
    save: () => session instanceof HostSession ? save.write(session.checkpoint(), true) : !!guestState && guest.write(guestState),
    requestUpdate: session instanceof ClientSession ? () => session.reconnect() : async () => session.announce(),
    discard: session instanceof HostSession ? () => save.discard() : () => { session.onCheckpoint = null; guest.discard(); },
    async close() { session.close(); await closeLink(); },
  };
}
