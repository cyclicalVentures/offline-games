import type { MatchOptions } from '../shared';
import type { State } from '../core/state';
import { ManualClock } from './clock';
import type { Device, Line, Page, PairRequest, Partner } from './device';
import { GuestSession } from './guest';
import { HostSession } from './host';
import { MemoryStore } from './store';

/** A page a test can hide. */
class TestPage implements Page {
  hidden = false;
  private watchers = new Set<() => void>();
  watch(change: () => void) {
    this.watchers.add(change);
    return () => void this.watchers.delete(change);
  }
  hide(on: boolean) {
    this.hidden = on;
    for (const change of [...this.watchers]) change();
  }
}

/** One end of a road that a test can cut, slow down and listen to. */
class TestLine implements Line {
  other!: TestLine;
  up = true;
  away = false;
  lost = false;
  problem = '';
  route = 1;
  backlog = 0;
  receive: Line['receive'] = () => {};
  changed = () => {};
  constructor(
    readonly partner: Partner,
    private readonly road: Road,
  ) {}
  get fast() {
    return this.up && this.road.fast;
  }
  send(message: Uint8Array) {
    this.road.carry(this, message, false);
  }
  sendFast(message: Uint8Array) {
    this.road.carry(this, message, true);
  }
  async close() {
    this.lost = true;
    this.up = false;
    this.road.leave(this.other);
  }
}

/** The road between two test phones. Slow, but it never surprises. */
export class Road {
  /** Milliseconds a message travels. */
  delay = 20;
  /** Offers the second lane for positions. */
  fast = true;
  /** Sees every message. Returns false to drop it, or other bytes to deliver instead. */
  watch: (from: 'host' | 'guest', message: Uint8Array, fast: boolean) => boolean | Uint8Array = () => true;
  private ends: [TestLine, TestLine] | null = null;
  constructor(private readonly clock: ManualClock) {}

  join(host: Partner, guest: Partner): [TestLine, TestLine] {
    const ends: [TestLine, TestLine] = [new TestLine(guest, this), new TestLine(host, this)];
    ends[0].other = ends[1];
    ends[1].other = ends[0];
    return (this.ends = ends);
  }
  carry(from: TestLine, message: Uint8Array, fast: boolean) {
    const to = from.other;
    const { route } = to;
    if (!from.up) return;
    const seen = this.watch(from === this.ends?.[0] ? 'host' : 'guest', message, fast);
    if (!seen) return;
    const bytes = (seen === true ? message : seen).slice();
    this.clock.after(this.delay, () => {
      // Whatever is still on its way when the road breaks is gone.
      if (to.up && to.route === route) to.receive(bytes, fast);
    });
  }
  /** Breaks the road. Nothing gets through until `mend`. */
  cut() {
    this.each((end) => (end.up = false));
  }
  /** A new route between the same phones. */
  mend() {
    this.each((end) => {
      end.up = true;
      end.away = false;
      end.route++;
    });
  }
  /** One phone hides its page and tells the other, as the real link does. */
  hide(who: 'host' | 'guest') {
    this.cut();
    this.ends![who === 'host' ? 1 : 0].away = true;
    this.each(() => {});
  }
  /** One phone hung up. The other hears of it after everything sent before, in the words of the real link. */
  leave(other: TestLine) {
    this.clock.after(this.delay, () => {
      if (other.lost) return;
      other.up = false;
      other.lost = true;
      other.problem = 'The other phone left the table. Pair again when it returns.';
      other.changed();
    });
  }
  /** The road is gone for good. */
  lose() {
    this.each((end) => {
      end.up = false;
      end.lost = true;
      end.problem = 'The connection is gone. Pair again.';
    });
  }
  private each(change: (end: TestLine) => void) {
    this.ends?.forEach(change);
    this.ends?.forEach((end) => end.changed());
  }
}

const noPair = () => Promise.reject(Error('This phone plays alone.'));

/**
 * A real match on a clock you turn by hand. The same options and commands give
 * the same match every time, so interface tests can rely on exact numbers.
 */
export async function openFixture(options: Partial<MatchOptions> = {}, prepare?: (state: State) => void) {
  const clock = new ManualClock();
  const page = new TestPage();
  const session = new HostSession('solo', 'fixture', 'Kenneth', {
    store: new MemoryStore(),
    clock,
    page,
    pair: noPair,
  });
  session.configure({ seed: 7, ...options });
  await session.start(prepare);
  return {
    session,
    page,
    /** Runs the match for this many ticks, ten to a second. */
    advance: (ticks: number) => clock.advance(ticks * 100),
    now: () => clock.now(),
  };
}

/**
 * Two phones on one hand-turned clock, joined by a road a test can break. Both
 * run the real sessions. Only the radio is made up.
 */
export function openTable({ host: hostName = 'Kenneth', guest: guestName = 'Fenix' } = {}) {
  const clock = new ManualClock();
  const road = new Road(clock);
  let waiting: {
    request: PairRequest;
    resolve: (line: Line) => void;
    reject: (error: Error) => void;
  } | null = null;
  const phone = (id: string) => {
    const page = new TestPage();
    const store = new MemoryStore();
    const partner = (r: PairRequest): Partner => ({ id, name: r.name, match: r.match });
    const pair = (request: PairRequest) =>
      new Promise<Line>((resolve, reject) => {
        const me = { request, partner: partner(request), resolve, reject };
        request.signal.addEventListener('abort', () => reject(Error('Pairing cancelled.')));
        if (!waiting) {
          waiting = me;
          return;
        }
        const [a, b] = [waiting as typeof me, me];
        waiting = null;
        const [host, guest] = a.request.host ? [a, b] : [b, a];
        try {
          host.request.check(guest.partner);
          guest.request.check(host.partner);
        } catch (error) {
          a.reject(error as Error);
          b.reject(error as Error);
          return;
        }
        const [hostEnd, guestEnd] = road.join(host.partner, guest.partner);
        host.resolve(hostEnd);
        guest.resolve(guestEnd);
      });
    const device: Device = { store, clock, page, pair };
    return { store, page, device };
  };
  const phones = {
    host: phone('a'.repeat(64)),
    guest: phone('b'.repeat(64)),
    stranger: phone('c'.repeat(64)),
  };
  const table = {
    clock,
    road,
    phones,
    host: new HostSession('host', 'table', hostName, phones.host.device),
    guest: new GuestSession(guestName, phones.guest.device),
    advance: (ticks: number) => clock.advance(ticks * 100),
    async pair() {
      const both = Promise.all([table.host.pair(), table.guest.pair()]);
      both.catch(() => {});
      await clock.advance(300);
      await both;
    },
    /** Pairs, readies up and starts. */
    async start(options: Partial<MatchOptions> = {}, prepare?: (state: State) => void) {
      await table.pair();
      table.host.configure({ seed: 7, rivals: 1, ...options });
      table.host.setReady(true);
      table.guest.setReady(true);
      await clock.advance(200);
      await table.host.start(prepare);
      await clock.advance(300);
    },
    /** The host's page reloads and opens its save. */
    async reopenHost() {
      table.host = await HostSession.resume('host', 'table', hostName, phones.host.device);
    },
    async reopenGuest() {
      table.guest = await GuestSession.resume('table', guestName, phones.guest.device);
    },
    /** Someone taps Join on a phone that may never have been here. */
    join(who: 'guest' | 'stranger', name = guestName) {
      table.guest = new GuestSession(name, phones[who].device);
    },
  };
  return table;
}
