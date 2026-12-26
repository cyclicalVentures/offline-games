import type { MatchOptions } from '../shared';
import type { State } from '../core/state';
import { ManualClock } from './clock';
import type { Device, Line, Meeting, Page, PairRequest, Partner } from './device';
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

const alone = {
  pair: () => Promise.reject(Error('This phone plays alone.')),
  meet: () => () => {},
};

/**
 * A real match on a clock you turn by hand. The same options and commands give
 * the same match every time, so interface tests can rely on exact numbers.
 */
export async function openFixture(options: Partial<MatchOptions> = {}, prepare?: (state: State) => void) {
  const clock = new ManualClock();
  const page = new TestPage();
  const session = HostSession.open('solo', 'fixture', 'Kenneth', {
    store: new MemoryStore(),
    clock,
    page,
    ...alone,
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

interface Waiting {
  request: Pick<PairRequest, 'check' | 'name' | 'match' | 'host'>;
  phone: string;
  resolve: (line: Line) => void;
  reject: (error: Error) => void;
}

/** Phones on one clock. Two that pair at the same time get a road that a test can break. */
class Phones {
  readonly clock = new ManualClock();
  private waiting: Waiting | null = null;
  /** Who has a live link to the host phone through the lobby, and looks for a match on it. */
  private linked = new Set<string>();
  private meetings = new Map<string, Meeting>();
  /** The road each phone last had to the host. */
  readonly roads = new Map<string, Road>();

  constructor(private readonly host: string) {}

  make(id: string) {
    const page = new TestPage();
    const store = new MemoryStore();
    const pair = (request: PairRequest) =>
      new Promise<Line>((resolve, reject) => {
        const me: Waiting = { request, phone: id, resolve, reject };
        request.signal.addEventListener('abort', () => reject(Error('Pairing cancelled.')));
        const other = this.waiting;
        this.waiting = other ? null : me;
        if (other) this.connect(other, me);
      });
    const meet = (meeting: Meeting) => {
      this.meetings.set(id, meeting);
      this.look();
      return () => {
        if (this.meetings.get(id) === meeting) this.meetings.delete(id);
      };
    };
    const device: Device = { store, clock: this.clock, page, pair, meet };
    return { id, store, page, device };
  }
  /** The road between the host phone and another one. It outlives its lines, as a test may listen to it. */
  road(id: string) {
    let road = this.roads.get(id);
    if (!road) this.roads.set(id, (road = new Road(this.clock)));
    return road;
  }
  private connect(a: Waiting, b: Waiting) {
    const [host, guest] = a.request.host ? [a, b] : [b, a];
    const as = ({ phone, request }: Waiting): Partner => ({
      id: phone,
      name: request.name,
      match: request.match,
    });
    try {
      host.request.check(as(guest));
      guest.request.check(as(host));
    } catch (error) {
      a.reject(error as Error);
      b.reject(error as Error);
      return;
    }
    const [hostEnd, guestEnd] = this.road(guest.phone).join(as(host), as(guest));
    host.resolve(hostEnd);
    guest.resolve(guestEnd);
  }
  /** Joins this phone to the host phone in the lobby. They meet at a match without pairing. */
  link(id: string, on = true) {
    if (on) this.linked.add(id);
    else this.linked.delete(id);
    this.look();
  }
  private look() {
    const host = this.meetings.get(this.host);
    for (const id of this.linked) {
      const guest = this.meetings.get(id);
      if (!host || !guest) continue;
      const failed = (meeting: Meeting) => (error: Error) => meeting.nearby([], error.message);
      this.connect(
        { request: host, phone: this.host, resolve: host.got, reject: failed(host) },
        { request: guest, phone: id, resolve: guest.got, reject: failed(guest) },
      );
    }
  }
}

/**
 * Two phones on one hand-turned clock, joined by a road a test can break. Both
 * run the real sessions. Only the radio is made up.
 */
export function openTable({ host: hostName = 'Kenneth', guest: guestName = 'Fenix' } = {}) {
  const all = new Phones(HOST_PHONE);
  const { clock } = all;
  const phones = {
    host: all.make(HOST_PHONE),
    guest: all.make('b'.repeat(64)),
    stranger: all.make('c'.repeat(64)),
  };
  // Both share one road here, as only one of them can be at the table.
  const road = all.road(phones.guest.id);
  all.roads.set(phones.stranger.id, road);
  const table = {
    clock,
    road,
    phones,
    host: HostSession.open('host', 'table', hostName, phones.host.device),
    guest: GuestSession.open(guestName, phones.guest.device),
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
      table.guest = GuestSession.open(name, phones[who].device);
    },
  };
  return table;
}

const HOST_PHONE = 'a'.repeat(64);

/**
 * A host and up to three guests, each on its own phone with its own road. They
 * are in the lobby together, so they meet without pairing.
 */
export function openParty({ host: hostName = 'Kenneth', guests: names = ['Ben', 'Cleo', 'Dan'] } = {}) {
  const all = new Phones(HOST_PHONE);
  const { clock } = all;
  const hostPhone = all.make(HOST_PHONE);
  const guests = names.map((name, i) => {
    const phone = all.make('bcde'[i].repeat(64));
    return { name, phone, road: all.road(phone.id), session: GuestSession.open(name, phone.device) };
  });
  const party = {
    clock,
    hostPhone,
    guests,
    host: HostSession.open('host', 'party', hostName, hostPhone.device),
    advance: (ticks: number) => clock.advance(ticks * 100),
    /** Puts phones into the lobby of the host, or takes them out again. */
    link: (who: number, on = true) => all.link(guests[who].phone.id, on),
    async start(options: Partial<MatchOptions> = {}, prepare?: (state: State) => void) {
      for (const i of guests.keys()) party.link(i);
      await clock.advance(300);
      party.host.configure({ seed: 7, rivals: 1, ...options });
      for (const s of [party.host, ...guests.map((g) => g.session)]) s.setReady(true);
      await clock.advance(200);
      await party.host.start(prepare);
      await clock.advance(300);
    },
    async reopenHost() {
      party.host = await HostSession.resume('host', 'party', hostName, hostPhone.device);
    },
    async reopenGuest(who: number) {
      const guest = guests[who];
      guest.session = await GuestSession.resume('party', guest.name, guest.phone.device);
    },
    /** A phone that was never here taps Join. */
    stranger(name = 'Mallory') {
      const phone = all.make('f'.repeat(64));
      const session = GuestSession.open(name, phone.device);
      all.link(phone.id);
      return session;
    },
  };
  return party;
}
