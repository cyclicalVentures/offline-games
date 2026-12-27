import { describe, expect, it, vi } from 'vitest';
import { payloadHash, type BeltSession, type Command, type Receipt, type View } from '../../src/games/belt-foundry/shared';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { indexOf } from '../../src/games/belt-foundry/core/bag';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import type { Authority } from '../../src/games/belt-foundry/net/authority';
import { openParty } from '../../src/games/belt-foundry/net/fixture';
import { decode, encode, type GuestMessage } from '../../src/games/belt-foundry/net/wire';

vi.setConfig({ testTimeout: 30_000 });

type Party = ReturnType<typeof openParty>;
const matchOf = (party: Party) =>
  (party.host as unknown as { authority: Authority }).authority.state;
const first = (view: View | null) => Number(Object.keys(view!.ships).find((id) => view!.ships[+id].own));
const everyone = (party: Party): BeltSession[] => [party.host, ...party.guests.map((g) => g.session)];
const pauses = (party: Party) => everyone(party).map((s) => s.pause);
const rename = (session: BeltSession, name: string): Command => ({
  type: 'rename',
  ship: first(session.view),
  name,
});
function follow<T>(promise: Promise<T>) {
  const seen: { value: T | null; error: string } = { value: null, error: '' };
  promise.then(
    (value) => (seen.value = value),
    (error: Error) => (seen.error = error.message),
  );
  return seen;
}
/** Every phone shows exactly what the rules let its own seat see. */
async function settled(party: Party) {
  if (!party.host.pause) party.host.askPause();
  await party.advance(12);
  const state = matchOf(party);
  expect(problems(state)).toEqual([]);
  for (const { session } of party.guests) {
    const real = JSON.parse(JSON.stringify(viewFor(state, session.seat!))) as View;
    for (const key of ['ships', 'rocks'] as const)
      for (const [id, body] of Object.entries(real[key])) {
        const { at, x, y, heading } = session.view![key][Number(id)];
        Object.assign(body, { at, x, y, heading });
      }
    expect(session.view).toEqual(real);
  }
}

describe('a host and three guests', () => {
  it('come together from the lobby without anybody pairing, and play', async () => {
    const party = openParty({ guests: ['Ben', 'Ben', 'Kenneth'] });
    const { host, guests } = party;
    expect(host.lobby.canStart).toBe(false);
    for (const i of guests.keys()) party.link(i);
    await party.advance(3);
    expect(host.lobby.seats.map((s) => [s.seat, s.name, s.presence, s.ready])).toEqual([
      [0, 'Kenneth', 'here', false],
      [1, 'Ben', 'here', false],
      [2, 'Ben 2', 'here', false],
      [3, 'Kenneth 2', 'here', false],
    ]);
    expect(guests.map((g) => [g.session.seat, g.session.link.state])).toEqual([
      [1, 'connected'],
      [2, 'connected'],
      [3, 'connected'],
    ]);
    for (const [i, { session }] of guests.entries())
      expect(session.lobby.seats.map((s) => s.you)).toEqual([0, 1, 2, 3].map((seat) => seat === i + 1));

    host.configure({ seed: 7, rivals: 4 });
    host.setReady(true);
    guests[0].session.setReady(true);
    guests[1].session.setReady(true);
    await party.advance(3);
    expect(host.lobby.canStart).toBe(false);
    await expect(host.start()).rejects.toThrow('Everyone has to be ready');
    guests[2].session.setReady(true);
    await party.advance(3);
    expect(host.lobby.canStart).toBe(true);
    await host.start();
    await party.advance(3);
    for (const session of everyone(party)) {
      expect(session.phase).toBe('playing');
      expect(session.view!.seat).toBe(session.seat);
      expect(Object.values(session.view!.corps).map((c) => c.human)).toEqual([
        ...[true, true, true, true],
        ...[false, false, false, false],
      ]);
    }
    const answers = everyone(party).map((s, i) => follow(s.send(rename(s, 'Ship ' + i))));
    await party.advance(4);
    for (const answer of answers) expect(answer.value).toMatchObject({ ok: true, seq: 1 });
    for (const [i, session] of everyone(party).entries())
      expect(session.view!.ships[first(session.view)].name).toBe('Ship ' + i);
    await party.advance(60);
    await settled(party);
  });

  it('close ranks when somebody leaves before the start', async () => {
    const party = openParty();
    const { host, guests } = party;
    for (const i of guests.keys()) party.link(i);
    await party.advance(3);
    for (const s of everyone(party)) s.setReady(true);
    await party.advance(3);
    await guests[0].session.close();
    await party.advance(3);
    expect(host.lobby.seats.map((s) => [s.seat, s.name, s.ready])).toEqual([
      [0, 'Kenneth', true],
      [1, 'Cleo', true],
      [2, 'Dan', true],
    ]);
    expect(guests.slice(1).map((g) => g.session.seat)).toEqual([1, 2]);
    expect(host.lobby.canStart).toBe(true);
    host.configure({ rivals: 0, seed: 7 });
    await host.start();
    await party.advance(3);
    const answer = follow(guests[2].session.send(rename(guests[2].session, 'Plover')));
    await party.advance(3);
    expect(answer.value).toMatchObject({ ok: true });
    expect(matchOf(party).hulls.map((h) => h.owner)).toEqual([0, 1, 2]);
    expect(matchOf(party).hulls[2].name).toBe('Plover');
  });

  it('have no place for a fifth phone, nor for a stranger once the match runs', async () => {
    const party = openParty();
    for (const i of party.guests.keys()) party.link(i);
    await party.advance(3);
    const extra = party.stranger();
    await party.advance(3);
    expect(extra.link).toMatchObject({ state: 'lost', problem: 'The table is full.' });
    await extra.close();
    await party.guests[1].session.close();
    for (const s of everyone(party)) if (s.phase !== 'closed') s.setReady(true);
    await party.advance(3);
    await party.host.start();
    await party.advance(3);
    const late = party.stranger();
    await party.advance(3);
    expect(late.link.problem).toBe('That match belongs to other phones.');
    expect(late.view).toBeNull();
    expect(party.host.lobby.seats).toHaveLength(3);
  });
});

describe('one phone after the other drops out', () => {
  it('and only that one is waited for. Time stands still and nobody loses anything', async () => {
    const party = openParty();
    await party.start({ rivals: 1 });
    for (const [i, { session, road, phone }] of party.guests.entries()) {
      const others = party.guests.filter((g) => g.session !== session);
      await party.advance(10);
      const order = follow(session.send(rename(session, 'Kept ' + i)));
      road.cut();
      await party.advance(43);
      expect(party.host.pause).toBeNull();
      await party.advance(10);
      const { tick } = matchOf(party);
      expect(party.host.pause).toMatchObject({ reason: 'disconnected', waitingFor: [i + 1] });
      expect(party.host.lobby.seats[i + 1]).toMatchObject({ connected: false, presence: 'joining' });
      for (const other of others) {
        expect(other.session.link.state).toBe('connected');
        expect(other.session.pause).toEqual(party.host.pause);
        expect(other.session.lobby.seats[i + 1].presence).toBe('joining');
      }
      // The host cannot go on without the player who is missing.
      party.host.resume();
      await party.advance(600);
      expect(matchOf(party).tick).toBe(tick);
      // The connection is lost for good. The phone comes back through the lobby by itself.
      party.link(i, false);
      road.lose();
      await party.advance(3);
      expect(party.host.lobby.seats[i + 1].presence).toBe('gone');
      expect(session.link.state).toBe('lost');
      party.link(i);
      await party.advance(3);
      expect(party.host.lobby.seats[i + 1].presence).toBe('here');
      expect(order.value).toBeNull();
      expect(pauses(party).every((p) => p?.resumesIn)).toBe(true);
      await party.advance(33);
      expect(order.value).toMatchObject({ ok: true });
      expect(pauses(party)).toEqual([null, null, null, null]);
      expect(matchOf(party).tick - tick).toBeLessThan(12);
      expect(session.seat).toBe(i + 1);
      expect(phone.id).toBe(matchOwner(party, i + 1));
    }
    await settled(party);
  });

  it('also two at once, and play waits for the last of them', async () => {
    const party = openParty();
    await party.start({ rivals: 0 });
    party.guests[0].road.hide('guest');
    await party.advance(3);
    expect(party.host.pause).toMatchObject({ reason: 'away', waitingFor: [1] });
    party.guests[2].road.cut();
    await party.advance(3);
    // Who is gone counts more than who is only looking at something else.
    expect(party.host.pause).toMatchObject({ reason: 'disconnected', waitingFor: [3] });
    party.guests[2].road.mend();
    await party.advance(3);
    expect(party.host.pause).toMatchObject({ reason: 'away', waitingFor: [1], resumesIn: null });
    party.guests[0].road.mend();
    await party.advance(3);
    expect(pauses(party)).toEqual([null, null, null, null]);
    await party.advance(33);
    expect(pauses(party)).toEqual([null, null, null, null]);
    await settled(party);
  });

  it('with a reload in between: same seat, same unanswered order, once', async () => {
    const party = openParty();
    await party.start({ rivals: 0 });
    const guest = party.guests[1];
    // The answers of the host never arrive.
    guest.road.watch = (from) => from === 'guest';
    void guest.session.send({ type: 'expandDepot', station: 0 }).catch(() => {});
    await party.advance(3);
    const [asked] = guest.session.pending;
    const cash = matchOf(party).accounts[2].cash;
    party.link(1, false);
    await guest.session.close();
    await party.advance(3);
    expect(party.host.link.problem).toContain('Cleo left');
    guest.road.watch = () => true;
    await party.reopenGuest(1);
    expect(guest.session.pending).toEqual([asked]);
    party.link(1);
    await party.advance(40);
    expect(guest.session).toMatchObject({ seat: 2, pending: [], pause: null });
    expect(matchOf(party).accounts[2].cash).toBe(cash);
    // Joining again without the save finds the same seat as well.
    party.link(1, false);
    await guest.session.close();
    await party.advance(3);
    await settled({ ...party, guests: [party.guests[0], party.guests[2]] } as Party);
  });

  it('when the host reloads, everybody comes back to their own seat', async () => {
    const party = openParty();
    await party.start({ rivals: 1 });
    await party.advance(50);
    for (const { session } of party.guests) void session.send(rename(session, 'Seat ' + session.seat));
    await party.advance(5);
    await party.host.close();
    await party.advance(3);
    for (const { session } of party.guests)
      expect(session.link.problem).toBe('Kenneth closed the match. It is saved on their phone.');
    const { tick } = matchOf(party);
    await party.reopenHost();
    expect(party.host.lobby.seats.map((s) => s.name)).toEqual(['Kenneth', 'Ben', 'Cleo', 'Dan']);
    await party.advance(5);
    expect(party.guests.map((g) => g.session.link.state)).toEqual(['connected', 'connected', 'connected']);
    expect(party.host.pause).toMatchObject({ reason: 'restored', waitingFor: [0, 1, 2, 3] });
    for (const session of everyone(party)) session.resume();
    await party.advance(3);
    expect(party.host.pause).toMatchObject({ reason: 'restored', waitingFor: [], resumesIn: 3000 });
    expect(matchOf(party).tick).toBe(tick);
    await party.advance(33);
    expect(pauses(party)).toEqual([null, null, null, null]);
    for (const { session } of party.guests)
      expect(session.view!.ships[first(session.view)].name).toBe('Seat ' + session.seat);
    await settled(party);
  });

  it('when the host phone sleeps, nothing is caught up afterwards', async () => {
    const party = openParty();
    await party.start({ rivals: 1 });
    const { tick } = matchOf(party);
    party.hostPhone.page.hide(true);
    for (const { road } of party.guests) road.hide('host');
    await party.advance(2);
    for (const { session } of party.guests)
      expect(session.pause).toMatchObject({ reason: 'away', waitingFor: [0] });
    // The phone stops running for a minute.
    party.clock.nap(60_000);
    await party.advance(100);
    party.hostPhone.page.hide(false);
    for (const { road } of party.guests) road.mend();
    await party.advance(36);
    expect(pauses(party)).toEqual([null, null, null, null]);
    expect(matchOf(party).tick - tick).toBeLessThan(15);
    await settled(party);
  });
});
const matchOwner = (party: Party, seat: number) =>
  (party.host as unknown as { chairs: { seat: number; owner: string }[] }).chairs.find((c) => c.seat === seat)!.owner;

describe('the pause button of the host', () => {
  it('stops everybody at once, and only the host goes on', async () => {
    const party = openParty();
    await party.start();
    await party.advance(20);
    const { tick } = matchOf(party);
    party.host.askPause();
    expect(party.host.pause).toEqual({ reason: 'host', waitingFor: [0], resumesIn: null });
    await party.advance(2);
    for (const { session } of party.guests) {
      expect(session.pause).toEqual(party.host.pause);
      session.resume();
    }
    await party.advance(100);
    expect(matchOf(party).tick).toBe(tick);
    expect(party.host.pause).toMatchObject({ reason: 'host', waitingFor: [0] });
    party.host.resume();
    await party.advance(1);
    expect(pauses(party).map((p) => p!.resumesIn)).toEqual([3000, 3000, 3000, 3000]);
    // Stopping again in the middle of the countdown works right away.
    await party.advance(15);
    party.host.askPause();
    await party.advance(60);
    expect(matchOf(party).tick).toBe(tick);
    party.host.resume();
    await party.advance(33);
    expect(pauses(party)).toEqual([null, null, null, null]);
    expect(matchOf(party).tick - tick).toBeLessThan(8);
  });

  it('does not go on over somebody who is missing, but does so once they are back', async () => {
    const party = openParty();
    await party.start();
    party.host.askPause();
    party.guests[1].road.cut();
    await party.advance(25);
    const { tick } = matchOf(party);
    expect(party.host.pause).toMatchObject({ reason: 'disconnected', waitingFor: [2] });
    party.host.resume();
    await party.advance(100);
    expect(matchOf(party).tick).toBe(tick);
    party.guests[1].road.mend();
    await party.advance(2);
    expect(party.host.pause).toMatchObject({ waitingFor: [], resumesIn: 3000 });
    await party.advance(33);
    expect(party.host.pause).toBeNull();
  });

  it('leaves the rule for guests as it was: whoever asked, all have to agree', async () => {
    const party = openParty();
    await party.start();
    party.guests[2].session.askPause();
    await party.advance(2);
    expect(party.host.pause).toMatchObject({ reason: 'asked', waitingFor: [0, 1, 2, 3] });
    party.host.resume();
    party.guests[0].session.resume();
    party.guests[1].session.resume();
    await party.advance(5);
    expect(party.host.pause).toMatchObject({ reason: 'asked', waitingFor: [3] });
    party.guests[2].session.resume();
    await party.advance(35);
    expect(pauses(party)).toEqual([null, null, null, null]);
  });
});

describe('orders of several guests', () => {
  it('count once, in order, and only for the own seat', async () => {
    const party = openParty();
    await party.start({ rivals: 0 });
    const [ben, cleo] = party.guests;
    // Every order of Ben arrives twice, and the second copy much later.
    const late: Uint8Array[] = [];
    ben.road.watch = (from, message) => {
      const inside = from === 'guest' ? decode(message) : null;
      if (inside && 'value' in inside && (inside.value as GuestMessage).t === 'command') late.push(message.slice());
      return true;
    };
    const cash = matchOf(party).accounts.map((a) => a.cash);
    const answers = [follow(ben.session.send({ type: 'expandDepot', station: 0 })), follow(ben.session.send(rename(ben.session, 'Two')))];
    await party.advance(5);
    const receipts = answers.map((a) => a.value as Receipt);
    const { accounts } = matchOf(party);
    const spent = accounts.map((a, i) => cash[i] - a.cash);
    const ends = (party.host as unknown as { chairs: { remote: { line: { receive(b: Uint8Array): void } } }[] }).chairs;
    for (const copy of [...late].reverse()) ends[0].remote.line.receive(copy);
    await party.advance(5);
    expect(matchOf(party).accounts.map((a, i) => cash[i] - a.cash)).toEqual(spent);
    expect(receipts.map((r) => r.seq)).toEqual([1, 2]);
    // Cleo's phone claims to sit on Ben's chair, and uses a number that is long gone.
    const { epoch } = cleo.session as unknown as { epoch: number };
    const forged = (seat: number, seq: number) => {
      const command: Command = { type: 'concede' };
      const envelope = { match: 'party', seat, seq, id: crypto.randomUUID(), hash: payloadHash(command), command };
      ends[1].remote.line.receive(encode({ t: 'command', epoch, envelope }));
    };
    forged(1, 3);
    forged(0, 1);
    await party.advance(5);
    expect(matchOf(party).corps.map((c) => c.conceded)).toEqual([false, false, false, false]);
    await settled(party);
  });
});

it('tells no guest anything that another seat hides', async () => {
  const words = ['Nightjar', 'Whimbrel'];
  const listen = async (secret: (state: State) => void) => {
    const party = openParty();
    const heard = party.guests.map(() => [] as unknown[]);
    party.guests.forEach(({ road }, i) => {
      road.watch = (from, message) => {
        if (from === 'host') heard[i].push(decode(message));
        return true;
      };
    });
    await party.start({ rivals: 1, seed: 21 }, secret);
    await party.advance(300);
    return heard.map((all) =>
      JSON.stringify(all, (key, value) =>
        key === 'epoch' || key === 'token' ? 0 : value,
      ),
    );
  };
  const plain = await listen(() => {});
  const secret = await listen((state) => {
    // The host and the third player each keep something to themselves.
    for (const [i, seat] of [0, 3].entries()) {
      state.accounts[seat].cash += 77_777;
      state.ledger.cashStart += 77_777;
      state.accounts[seat].stock[0][indexOf.stellium] += 31;
      state.ledger.start[indexOf.stellium] += 31;
      state.ledger.stations[0].start[indexOf.stellium] += 31;
      state.hulls.find((h) => h.owner === seat)!.name = words[i];
      state.corps[seat].notices.push({ id: 999, tick: 0, code: 'arrived', urgent: true, ship: 1 });
    }
  });
  for (const i of [0, 1]) {
    expect(plain[i].length).toBeGreaterThan(20_000);
    expect(secret[i]).toBe(plain[i]);
    for (const word of [...words, '77777', '"seed":21', '"streams"', '"ledger"'])
      expect(secret[i].includes(word)).toBe(false);
  }
  // The one who has the secret does see it, so the comparison means something.
  expect(secret[2]).not.toBe(plain[2]);
  expect(secret[2]).toContain('Whimbrel');
  expect(secret[2]).not.toContain('Nightjar');
});
