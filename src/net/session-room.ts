import type { Player, SessionGame } from '../games/contract';
import type { GameRoom } from '../play/room';
import type { Link } from './link';
import { ClientSession, HostSession } from './session';

export function openSessionRoom(link: Link, role: 'host' | 'crew', name: string, game: SessionGame,
  options: { gameId: number; maxPlayers: number }, changed: () => void, closeLink: () => Promise<void>,
  nonce?: number, linkStatus: () => string = () => ''): GameRoom {
  const session = role === 'host' ? new HostSession(link, game, { ...options, name })
    : new ClientSession(link, game, { ...options, name });
  let failure = '';
  session.onChange = changed;
  if (session instanceof HostSession) session.openLobby();
  else void session.join(nonce).catch((error: Error) => { failure = error.message; changed(); });

  return {
    get players(): Player[] {
      if (session instanceof HostSession) return session.lobbyPlayers;
      return session.started ? session.players : session.slot < 0 ? [] : [{ slot: session.slot, name }];
    },
    get seat() { return session.slot < 0 ? null : session.slot; },
    get started() { return session.started; },
    get status() { return linkStatus() || failure || session.status; },
    start() {
      if (session instanceof HostSession && !session.started && session.lobbyPlayers.length >= 2) session.startGame();
    },
    async submit(slot, data) {
      if (slot !== session.slot || !session.started) return false;
      return session instanceof HostSession ? session.submit(data) === 0 : (await session.submit(data)).ok;
    },
    requestUpdate: session instanceof ClientSession ? () => session.requestSync() : undefined,
    async close() { session.close(); await closeLink(); },
  };
}
