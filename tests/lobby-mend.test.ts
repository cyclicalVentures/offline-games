import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GRACE, Mender, PATIENCE, type Known, type Link, type World } from '../src/lobby/mend';
import { cardOf } from '../src/lobby/overlay';
import type { PeerSession } from '../src/transport/wifi/peer';
import type { RecoveryRequest } from '../src/transport/wifi/recover';

vi.mock('../src/lobby/room', () => ({}));
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const ben: Known = { id: 'ben', name: 'Ben' },
  cleo: Known = { id: 'cleo', name: 'Cleo' };
/** A phone with a lobby whose links the test turns on and off. */
class Phone {
  links = new Map<string, Link>();
  away = new Set<string>();
  strangers = new Set<string>();
  roles = new Map<string, boolean>();
  hidden = false;
  permission: ReturnType<World['sound']> = 'ready';
  searches: (RecoveryRequest & { end(problem?: string): void; ended: boolean })[] = [];
  mender = new Mender(
    {
      links: () => [...this.links.values()],
      welcome: (id) => !this.strangers.has(id),
      away: (id) => this.away.has(id),
      role: (id) => this.roles.get(id),
      idle: () => this.hidden,
      sound: () => this.permission,
      find: (request) =>
        new Promise((resolve, reject) => {
          const search = {
            ...request,
            ended: false,
            end: (problem?: string) => {
              search.ended = true;
              if (problem) reject(Error(problem));
              else resolve();
            },
          };
          this.searches.push(search);
          request.signal.addEventListener('abort', () => search.end());
        }),
      options: () => ({ local: { game: 'lobby', name: 'Me', client: '1', match: '', revision: 0 }, check() {} }),
      adopt: (peer) => this.join((peer as unknown as { is: Known }).is, false),
    },
    () => {},
  );
  life = new AbortController();
  join(phone: Known, host = true) {
    this.links.set(phone.id, { ...phone, host, ready: true, silent: false });
    this.roles.set(phone.id, host);
    this.mender.look();
  }
  /** Nothing gets through any more. */
  silence(phone: Known, silent = true) {
    Object.assign(this.links.get(phone.id)!, { ready: !silent, silent });
    this.mender.look();
  }
  /** The browser gave the link up. */
  drop(phone: Known) {
    this.links.delete(phone.id);
    this.mender.broke(phone);
  }
  match(host: boolean, ...phones: Known[]) {
    this.mender.want({ host, phones: () => phones }, this.life.signal);
  }
  show(hidden: boolean) {
    this.hidden = hidden;
    if (hidden) this.mender.look();
    else this.mender.retry();
  }
  get running() {
    return this.searches.filter((s) => !s.ended);
  }
}
const found = (is: Known) => ({ is }) as unknown as PeerSession;

describe('a phone that comes back from another app', () => {
  it('makes no sound when its link still works', () => {
    const p = new Phone();
    p.join(ben, false);
    p.match(false, ben);
    for (const wakes of [80, 900, GRACE - 100]) {
      p.show(true);
      vi.advanceTimersByTime(60000);
      p.show(false);
      p.silence(ben);
      expect(p.mender.status).toBeNull();
      vi.advanceTimersByTime(wakes);
      p.silence(ben, false);
      vi.advanceTimersByTime(60000);
      expect(p.mender.status).toBeNull();
    }
    expect(p.searches).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('looks for the host by itself once the link stays silent, and is quiet again when it is found', async () => {
    const p = new Phone();
    p.join(ben, false);
    p.match(false, ben);
    p.silence(ben);
    vi.advanceTimersByTime(GRACE - 100);
    expect(p.searches).toHaveLength(0);
    vi.advanceTimersByTime(200);
    expect(p.running).toHaveLength(1);
    const [search] = p.searches;
    expect([search.host, search.missing()]).toEqual([false, ['ben']]);
    search.step({ phase: 'joining', phone: 'ben', progress: 0.85, attempt: 1, attempts: 5, problem: '' });
    expect(p.mender.status).toMatchObject({ host: false, done: false, step: { phase: 'joining' } });
    search.found(found(ben));
    expect(search.signal.aborted).toBe(true);
    expect(p.mender.status).toMatchObject({ done: true, phones: [{ name: 'Ben' }] });
    await vi.advanceTimersByTimeAsync(950);
    p.mender.look();
    expect(p.mender.status?.done).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(p.mender.status).toBeNull();
    expect(p.running).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('replaces the success notice on another reconnect and drops it when the page hides', () => {
    const p = new Phone();
    for (const phone of [ben, cleo]) {
      p.drop(phone);
      const [search] = p.running;
      search.step({ phase: 'joining', phone: phone.id, progress: 0.85, attempt: 1, attempts: 5, problem: '' });
      search.found(found(phone));
      vi.advanceTimersByTime(600);
      expect(cardOf(p.mender.status!).title).toBe(phone.name + ' is back');
    }
    p.show(true);
    expect(p.mender.status).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('stops at once when the old link wakes up in the middle of it', async () => {
    const p = new Phone();
    p.join(ben, false);
    p.match(false, ben);
    p.silence(ben);
    vi.advanceTimersByTime(GRACE + 10);
    expect(p.running).toHaveLength(1);
    p.silence(ben, false);
    expect(p.running).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(p.mender.status).toBeNull();
  });
  it('does nothing in the background and starts over on return', async () => {
    const p = new Phone();
    p.match(false, ben);
    expect(p.running).toHaveLength(1);
    p.show(true);
    expect(p.running).toHaveLength(0);
    expect(p.mender.status).toBeNull();
    await vi.advanceTimersByTimeAsync(600000);
    expect(p.searches).toHaveLength(1);
    p.show(false);
    expect(p.running).toHaveLength(1);
  });
});

describe('looking for phones', () => {
  it('starts at once after a restart into a match, with the side from before', () => {
    const p = new Phone();
    p.roles.set('ben', true);
    p.match(false, ben);
    expect(p.running).toHaveLength(1);
    expect(p.running[0].host).toBe(true);
  });
  it('waits for a yes before the microphone is ever opened', () => {
    const p = new Phone();
    p.permission = 'off';
    p.match(true, ben);
    vi.advanceTimersByTime(120000);
    expect(p.searches).toHaveLength(0);
    expect(p.mender.status).toMatchObject({ ask: true, step: null });
    p.permission = 'ready';
    p.mender.look();
    expect(p.running).toHaveLength(1);
    expect(p.mender.status!.ask).toBe(false);
  });
  it('gives up after a refusal until the player wants another try', async () => {
    const p = new Phone();
    p.match(true, ben);
    const failed = { phase: 'failed' as const, phone: null, progress: 0, attempt: 1, attempts: 1, problem: 'Blocked.' };
    p.searches[0].step(failed);
    p.searches[0].end();
    await vi.advanceTimersByTimeAsync(600000);
    expect(p.searches).toHaveLength(1);
    expect(p.mender.status).toMatchObject({ step: failed });
    p.mender.retry();
    expect(p.running).toHaveLength(1);
    p.running[0].end('The microphone broke.');
    await vi.advanceTimersByTimeAsync(600000);
    expect(p.searches).toHaveLength(2);
    expect(p.mender.status!.step).toMatchObject({ phase: 'failed', problem: 'The microphone broke.' });
  });
  it('leaves the player alone after Not now, until the next return', async () => {
    const p = new Phone();
    p.match(true, ben, cleo);
    p.mender.skip();
    await vi.advanceTimersByTimeAsync(600000);
    expect(p.mender.status).toBeNull();
    expect(p.running).toHaveLength(0);
    p.show(true);
    p.show(false);
    expect(p.running).toHaveLength(1);
    expect(p.running[0].missing()).toEqual(['ben', 'cleo']);
  });
  it('never looks for a phone that was forgotten or that left on purpose', () => {
    const p = new Phone();
    p.strangers.add('ben');
    p.match(true, ben);
    p.mender.broke(ben);
    vi.advanceTimersByTime(60000);
    expect(p.searches).toHaveLength(0);
    expect(p.mender.status).toBeNull();
  });
  it('goes on for a match, but not for long without one', async () => {
    const alone = new Phone();
    alone.join(ben);
    alone.drop(ben);
    expect(alone.running).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(PATIENCE + 100);
    expect(alone.running).toHaveLength(0);
    expect(alone.mender.status).toBeNull();
    const busy = new Phone();
    busy.join(ben);
    busy.match(true, ben);
    busy.drop(ben);
    await vi.advanceTimersByTimeAsync(PATIENCE * 3);
    expect(busy.running).toHaveLength(1);
    busy.life.abort();
    expect(busy.running).toHaveLength(0);
    expect(busy.mender.status).toBeNull();
  });
  it('only listens for a phone in another app, and only when a match waits for it', () => {
    const p = new Phone();
    p.join(ben);
    p.away.add('ben');
    // Its link rests. That is normal.
    p.silence(ben, false);
    vi.advanceTimersByTime(60000);
    expect(p.searches).toHaveLength(0);
    p.drop(ben);
    expect(p.searches).toHaveLength(0);
    p.match(true, ben);
    expect(p.running).toHaveLength(1);
    expect(p.running[0].away!('ben')).toBe(true);
    p.running[0].step({ phase: 'listening', phone: 'ben', progress: 0, attempt: 1, attempts: 5, problem: '' });
    expect(cardOf(p.mender.status!).title).toBe('Ben is in another app');
  });
  it('finds one and goes on for the other', () => {
    const p = new Phone();
    p.roles.set('ben', true).set('cleo', true);
    p.match(true, ben, cleo);
    const [search] = p.searches;
    expect(search.missing()).toEqual(['ben', 'cleo']);
    search.found(found(ben));
    expect(p.running).toEqual([search]);
    expect(search.missing()).toEqual(['cleo']);
    expect(p.mender.status!.phones.map((q) => q.name)).toEqual(['Cleo']);
  });
});

describe('what the players read', () => {
  const base = { phones: [{ ...ben, away: false }], host: false, ask: false, step: null, done: false };
  const step = (phase: 'listening' | 'sending' | 'joining' | 'waiting' | 'tap' | 'failed', progress = 0.5) => ({
    ...base,
    step: { phase, phone: 'ben', progress, attempt: 1, attempts: 5, problem: phase === 'failed' ? 'No answer.' : '' },
  });
  it('says whose phone to hold together, and on the other phone the same with the other name', () => {
    expect(cardOf(step('listening')).title).toBe('Hold your phone next to Ben’s phone');
    expect(cardOf({ ...step('sending'), host: true, phones: [base.phones[0], { ...cleo, away: false }] }).title).toBe(
      'Hold your phone next to the phones of Ben and Cleo',
    );
  });
  it('shows the microphone whenever it is open and at no other time', () => {
    const open = (['listening', 'sending', 'joining', 'waiting'] as const).map((phase) => cardOf(step(phase)).listening);
    expect(open).toEqual([true, true, true, true]);
    for (const status of [base, { ...base, ask: true }, { ...base, done: true }, step('tap'), step('failed'), step('waiting', 0)])
      expect(cardOf(status).listening).toBe(false);
  });
  it('always leaves a way out, and offers a code when sound does not help', () => {
    const keys = (status: Parameters<typeof cardOf>[0]) => cardOf(status).choices.map((c) => c.key);
    expect(keys({ ...base, ask: true })).toEqual(['allow', 'code', 'skip']);
    expect(keys(step('tap'))).toEqual(['allow', 'code', 'skip']);
    expect(keys(step('failed'))).toEqual(['retry', 'code', 'skip']);
    // The other phone may have no microphone, and then needs the code of this one.
    expect(keys(step('sending'))).toEqual(['code', 'skip']);
    expect(cardOf({ ...base, ask: true }).text).toContain('Nothing is recorded');
  });
});
