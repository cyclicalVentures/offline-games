import { describe, expect, it, vi } from 'vitest';
import { problems } from '../../../src/games/belt-foundry/core/audit';
import type { State } from '../../../src/games/belt-foundry/core/state';
import type { Authority } from '../../../src/games/belt-foundry/net/authority';
import { openParty } from '../../../src/games/belt-foundry/net/fixture';

vi.setConfig({ testTimeout: 60_000 });

const matchOf = (party: ReturnType<typeof openParty>): State => (party.host as unknown as { authority: Authority }).authority.state;

/** A colony match with two guests that ends in a few seconds. */
async function nearlyOver() {
  const party = openParty({ guests: ['Ben', 'Ada'] });
  for (const i of party.guests.keys()) party.link(i);
  await party.advance(3);
  party.host.configure({ seed: 7, rivals: 0, mode: 'colony', minutes: 30 });
  party.host.setReady(true);
  for (const g of party.guests) g.session.setReady(true);
  await party.advance(3);
  await party.host.start();
  await party.advance(5);
  const state = matchOf(party);
  state.colony!.clock.ends = state.tick + 30;
  return party;
}

describe('more time after the end', () => {
  it('goes on from the same moment on every phone, but only when the host wants it', async () => {
    const party = await nearlyOver();
    await party.advance(6);
    const { host, guests } = party;
    const everyone = [host, ...guests.map((g) => g.session)];
    expect(everyone.map((s) => s.phase)).toEqual(['over', 'over', 'over']);
    const state = matchOf(party);
    const end = state.tick;
    expect(everyone.every((s) => s.view!.result)).toBe(true);
    // A guest cannot decide that.
    const asked = guests[0].session.send({ type: 'extend' });
    await party.advance(2);
    expect(await asked).toMatchObject({ ok: false, code: 'notHost' });
    expect(state.tick).toBe(end);

    const answer = host.send({ type: 'extend' });
    await party.advance(1);
    expect(await answer).toMatchObject({ ok: true });
    expect(state.result).toBeNull();
    expect(everyone.map((s) => s.phase)).toEqual(['playing', 'playing', 'playing']);
    await party.advance(10);
    expect(state.tick).toBeGreaterThan(end + 30);
    expect(everyone.every((s) => s.view!.result === null && s.view!.tick > end)).toBe(true);
    expect(state.colony!.clock.ends).toBe(end + 20 * 600);
    expect(problems(state)).toEqual([]);
  });

  it('also when the match was closed and opened again in between', async () => {
    const party = await nearlyOver();
    await party.advance(6);
    const end = matchOf(party).tick;
    await party.reloadHost();
    for (const i of party.guests.keys()) party.link(i);
    await party.advance(6);
    expect(party.host.phase).toBe('over');
    const answer = party.host.send({ type: 'extend' });
    await party.advance(2);
    expect(await answer).toMatchObject({ ok: true });
    for (const s of [party.host, ...party.guests.map((g) => g.session)]) s.resume();
    await party.advance(10);
    expect(party.host.phase).toBe('playing');
    expect(matchOf(party).tick).toBeGreaterThan(end);
    // And once more, this time while it runs again.
    const tick = matchOf(party).tick;
    await party.reloadHost();
    expect(party.host.phase).toBe('playing');
    expect(matchOf(party).tick).toBeGreaterThanOrEqual(tick - 10);
    expect(matchOf(party).result).toBeNull();
  });
});
