import { loadPlayerId } from '../../../settings';
import type { PairOptions } from '../../../transport/wifi/identity';
import { addPhone, keepTogether, meetGame } from '../../../lobby/room';
import { GameRoute } from '../../../lobby/route';
export { browserPage } from '../../../lobby/page';
import type { Line, Meeting, PairRequest } from './device';
import { Joiner, chunks } from './wire';

const GAME = 'belt-foundry';

const claim = ({ name, match, check }: Pick<PairRequest, 'name' | 'match' | 'check'>): PairOptions => ({
  local: { game: GAME, name, match, revision: 0, client: String(loadPlayerId()) },
  check: (other) => check({ id: other.id, name: other.name, match: other.match }),
});

/**
 * Opens the shared pairing screen for a phone without a live link. It joins the
 * lobby, where it stays when the match ends, and `meetPhones` brings it here.
 */
export async function pairPhone(request: PairRequest): Promise<Line | null> {
  const { host, name, signal } = request;
  await addPhone(host, name, signal);
  return null;
}

/** Finds the phones that are connected in the lobby and open the same match. Nobody has to pair for it. */
export function meetPhones({ got, nearby, ...meeting }: Meeting): () => void {
  const life = new AbortController();
  const { signal } = life;
  meetGame({
    host: meeting.host,
    options: claim(meeting),
    signal,
    got: (phone) => got(phoneLine(new GameRoute(phone, { label: 'belt-positions', id: 7 }))),
    nearby,
  });
  return () => life.abort();
}

/** Asks the lobby to look for these phones whenever they are gone. */
export function keepPhones(host: boolean, who: () => readonly { id: string; name: string }[]): () => void {
  const life = new AbortController();
  keepTogether(host, who, life.signal);
  return () => life.abort();
}

/** Belt's messages span several ordered frames. A new route starts a new message. */
function phoneLine(peer: GameRoute): Line {
  const { id, name, match } = peer.identity!;
  let generation = peer.route;
  let joiner = new Joiner();
  const line: Line = {
    partner: { id, name, match },
    get up() { return peer.up; },
    get lost() { return peer.lost; },
    get problem() { return peer.problem; },
    get away() { return peer.away; },
    get route() { return peer.route; },
    get fast() { return peer.fast; },
    get backlog() { return peer.backlog; },
    gameStats: () => peer.gameStats(),
    receive() {},
    changed() {},
    send(message) {
      for (const chunk of chunks(message)) peer.send(chunk);
    },
    sendFast: (bytes) => peer.sendFast(bytes),
    close: () => peer.drain(),
  };
  peer.changed = () => line.changed();
  peer.receive = (bytes, fast) => {
    if (fast) return line.receive(bytes, true);
    if (generation !== peer.route) {
      generation = peer.route;
      joiner = new Joiner();
    }
    let message;
    try { message = joiner.add(bytes); } catch { return peer.fail(); }
    if (message) line.receive(message, false);
  };
  return line;
}
