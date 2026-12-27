/** The same match goes on for 20 minutes after its time was up, on every phone, also after any of them was closed. */
import { describe, expect, it, vi } from 'vitest';
import { EXTRA_MINUTES, ticks, type Command, type Receipt } from '../../../src/games/belt-foundry/shared';
import { problems } from '../../../src/games/belt-foundry/core/audit';
import type { State } from '../../../src/games/belt-foundry/core/state';
import type { Authority } from '../../../src/games/belt-foundry/net/authority';
import { openFixture, openParty, openTable } from '../../../src/games/belt-foundry/net/fixture';

vi.setConfig({ testTimeout: 30_000 });

const EXTEND: Command = { type: 'extend' };
const options = { mode: 'colony', minutes: 30, rivals: 1 } as const;
/** The time is up five seconds after the start. */
const soon = (state: State) => void (state.colony!.clock.ends = state.tick + 50);
const matchOf = (host: object) => (host as { authority: Authority }).authority.state;
function answer(promise: Promise<Receipt>) {
  const seen: { value: Receipt | null } = { value: null };
  void promise.then((value) => (seen.value = value));
  return seen;
}

describe('a colony match goes on after its time', () => {
  it('for somebody who plays alone, from the very tick at which it ended', async () => {
    const { session, advance } = await openFixture(options, soon);
    await advance(80);
    expect(session.phase).toBe('over');
    const end = session.view!.result!.tick;
    const before = structuredClone(matchOf(session));
    expect(before.tick).toBe(end);

    const sent = answer(session.send(EXTEND));
    await advance(2);
    expect(sent.value).toMatchObject({ ok: true });
    expect(session.phase).toBe('playing');
    expect(session.view!.result).toBeNull();
    expect(session.view!.colony!.clock).toMatchObject({ ends: end + ticks(EXTRA_MINUTES * 60), extended: 1 });
    expect(matchOf(session).accounts.map((a) => a.cash)).toEqual(before.accounts.map((a) => a.cash));

    // No time was made up for while the results were looked at.
    await advance(100);
    expect(session.view!.tick - end).toBeGreaterThan(80);
    expect(session.view!.tick - end).toBeLessThanOrEqual(102);
    expect(problems(matchOf(session))).toEqual([]);
  });
  it('does not make up for a long look at the results', async () => {
    const { session, advance } = await openFixture(options, soon);
    await advance(80);
    const end = session.view!.result!.tick;
    await advance(3000);
    expect(session.view!.tick).toBe(end);
    void session.send(EXTEND);
    await advance(20);
    expect(session.view!.tick - end).toBeLessThanOrEqual(22);
    expect(session.view!.tick).toBeGreaterThan(end);
  });
  it('more than once, and orders and the pause work as before', async () => {
    const { session, advance } = await openFixture(options, soon);
    for (const n of [1, 2]) {
      await advance(80);
      expect(session.phase, 'end ' + n).toBe('over');
      void session.send(EXTEND);
      await advance(5);
      expect(session.view!.colony!.clock.extended).toBe(n);
      matchOf(session).colony!.clock.ends = matchOf(session).tick + 40;
    }
    const ship = +Object.keys(session.view!.ships).find((id) => session.view!.ships[+id].own)!;
    const named = answer(session.send({ type: 'rename', ship, name: 'Plover' }));
    await advance(3);
    expect(named.value).toMatchObject({ ok: true });
    session.askPause();
    await advance(3);
    const { tick } = session.view!;
    await advance(20);
    expect(session.view!.tick).toBe(tick);
    session.resume();
    await advance(80);
    expect(session.phase).toBe('over');
  });

  it('for guests as well, but only when the host says so', async () => {
    const party = openParty({ guests: ['Ben', 'Cleo'] });
    await party.start(options, soon);
    await party.advance(100);
    const all = () => [party.host, ...party.guests.map((g) => g.session)];
    expect(all().map((s) => s.phase)).toEqual(['over', 'over', 'over']);
    const refused = answer(party.guests[0].session.send(EXTEND));
    await party.advance(10);
    expect(refused.value).toMatchObject({ ok: false, code: 'notHost' });
    expect(all().every((s) => s.view!.result)).toBe(true);

    void party.host.send(EXTEND);
    await party.advance(20);
    expect(all().map((s) => s.phase)).toEqual(['playing', 'playing', 'playing']);
    expect(all().map((s) => s.view!.result)).toEqual([null, null, null]);
    const [tick] = all().map((s) => s.view!.tick);
    await party.advance(30);
    for (const s of all()) expect(s.view!.tick).toBeGreaterThan(tick + 15);

    // And a guest can play again, and is missed again.
    const { session } = party.guests[1];
    const ship = +Object.keys(session.view!.ships).find((id) => session.view!.ships[+id].own)!;
    const named = answer(session.send({ type: 'rename', ship, name: 'Plover' }));
    await party.advance(10);
    expect(named.value).toMatchObject({ ok: true });
    party.guests[1].road.cut();
    await party.advance(100);
    expect(party.host.pause).not.toBeNull();
  });

  it('after the host was closed on the results, and after it was closed in the time that was added', async () => {
    const table = openTable();
    await table.start(options, soon);
    await table.advance(100);
    expect(table.host.phase).toBe('over');
    const end = table.host.view!.result!.tick;
    await table.host.close();
    await table.reopenHost();
    expect(table.host.phase).toBe('over');
    const sent = answer(table.host.send(EXTEND));
    await table.advance(5);
    expect(sent.value).toMatchObject({ ok: true });
    expect(table.host.phase).toBe('playing');

    await table.host.save();
    await table.host.close();
    await table.reopenHost();
    expect(table.host.phase).toBe('playing');
    expect(table.host.view!.result).toBeNull();
    expect(table.host.view!.colony!.clock).toMatchObject({ ends: end + ticks(EXTRA_MINUTES * 60), extended: 1 });
  });
  it('reopens a contract 18 guest result offline with the same public cash totals', async () => {
    const table = openTable();
    await table.start(options, soon);
    await table.advance(100);
    const final = structuredClone(table.guest.view!);
    expect(final.result).toBeTruthy();
    await table.guest.close();
    const { store } = table.phones.guest;
    const guest = (await store.load('table'))!.guest!;
    guest.ended!.contract = 18;
    Reflect.deleteProperty(guest.ended!.colony!, 'scores');
    await store.commit('table', { guest });
    await table.reopenGuest();
    expect(table.guest.phase).toBe('over');
    expect(table.guest.view).toEqual(final);
    expect((await store.load('table'))!.guest!.ended!.contract).toBe(18);
  });
  it('on a guest that was closed on the results and comes back later', async () => {
    const table = openTable();
    await table.start(options, soon);
    await table.advance(100);
    expect(table.guest.phase).toBe('over');
    await table.guest.close();
    await table.reopenGuest();
    // Without the host it still shows how the match ended.
    expect(table.guest.phase).toBe('over');
    void table.host.send(EXTEND);
    await table.advance(5);
    await table.pair();
    await table.advance(20);
    expect(table.guest.phase).toBe('playing');
    expect(table.guest.view!.result).toBeNull();

    // Closed once more, it does not remember an end that is no end any more.
    await table.guest.close();
    await table.reopenGuest();
    expect(table.guest.phase).not.toBe('over');
  });
  it('waits for a guest who is not there, and then for everybody to be ready', async () => {
    const party = openParty({ guests: ['Ben', 'Cleo'] });
    await party.start(options, soon);
    await party.advance(100);
    const end = party.host.view!.result!.tick;
    const [ben, cleo] = party.guests;
    cleo.road.cut();
    await party.advance(100);
    expect(party.host.phase).toBe('over');
    const sent = answer(party.host.send(EXTEND));
    await party.advance(100);
    expect(sent.value).toMatchObject({ ok: true });
    expect(party.host.phase).toBe('playing');
    expect(party.host.pause).toMatchObject({ reason: 'disconnected', waitingFor: [2] });
    cleo.road.mend();
    await party.advance(100);
    // The one who asked for more time is ready. The others say so themselves.
    expect(party.host.pause).toMatchObject({ reason: 'restored', waitingFor: [1, 2] });
    ben.session.resume();
    await party.advance(100);
    expect(party.host.pause).toMatchObject({ reason: 'restored', waitingFor: [2] });
    expect(party.host.view!.tick).toBe(end);
    cleo.session.resume();
    await party.advance(100);
    expect([party.host, ben.session, cleo.session].map((s) => s.pause)).toEqual([null, null, null]);
    expect(cleo.session.view!.tick).toBeGreaterThan(end + 30);
    expect(problems(matchOf(party.host))).toEqual([]);
  });
  it('says so in the list of saved matches on both phones, also when a phone was cut off right after it', async () => {
    const table = openTable();
    await table.start(options, soon);
    await table.advance(100);
    const { host, guest } = table.phones;
    const said = async () => Promise.all([host, guest].map(async ({ store }) => (await store.list())[0].phase));
    expect(await said()).toEqual(['over', 'over']);
    void table.host.send(EXTEND);
    await table.advance(5);
    expect(await said()).toEqual(['playing', 'playing']);
    expect((await guest.store.load('table'))!.guest!.ended).toBeUndefined();
    // What is stored at this moment is all that is left after the phone was cut off.
    const row = (await host.store.load('table'))!;
    const saved = JSON.parse(row.checkpoint!.state) as State;
    expect(saved.result).toBeNull();
    expect(saved.colony!.clock.extended).toHaveLength(1);
  });
  it('is not lost when the phone could not save it at once', async () => {
    const table = openTable();
    await table.start(options, soon);
    await table.advance(100);
    const end = table.host.view!.result!.tick;
    table.phones.host.store.before = () => Promise.reject(Error('Full'));
    const sent = answer(table.host.send(EXTEND));
    await table.advance(20);
    // Nobody sees or hears of it before it is stored.
    expect(sent.value).toBeNull();
    expect([table.host.phase, table.guest.phase]).toEqual(['over', 'over']);
    expect(table.guest.view!.result).not.toBeNull();
    table.phones.host.store.before = null;
    await table.advance(100);
    expect(sent.value).toMatchObject({ ok: true });
    expect([table.host.phase, table.guest.phase]).toEqual(['playing', 'playing']);
    expect(table.guest.view!.tick).toBeGreaterThan(end);
  });
});
