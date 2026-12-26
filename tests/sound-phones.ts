/** Phones for the test room that run the real pairing and recovery code. */
import { createHash } from 'node:crypto';
import { Turns, answerBySound, callBySound, sleep, type Prepared, type Talk } from '../src/transport/wifi/acoustic';
import { markedId } from '../src/transport/wifi/acoustic-message';
import type { PairOptions, Verified } from '../src/transport/wifi/identity';
import type { PeerSession } from '../src/transport/wifi/peer';
import {
  recoverBySound,
  type RecoveryRequest,
  type RecoveryStep,
  type World,
} from '../src/transport/wifi/recover';
import type { PairCode } from '../src/transport/wifi/signaling';
import { signalBySound } from './sound-pairing-0.10.0';
import { lend } from './sound-radio-0.10.0';
import { FakePeer, Network, Room, type Speaker } from './sound-room';

export const idOf = (name: string) => createHash('sha256').update(name).digest('hex');
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class Phone {
  readonly id: string;
  readonly speaker: Speaker;
  readonly known = new Set<string>();
  readonly steps: RecoveryStep[] = [];
  readonly found: string[] = [];
  readonly watchers = new Set<() => void>();
  lost: string[] = [];
  away?: (id: string) => boolean;
  opened = 0;
  /** Not sure that everybody it knows was updated. */
  older = false;
  newer = true;
  constructor(
    readonly room: Room,
    readonly net: Network,
    readonly name: string,
  ) {
    this.id = idOf(name);
    this.speaker = room.phone(name);
  }
  get open() {
    return this.speaker.open;
  }
  get said() {
    return this.room.said.filter((s) => s.who === this.name);
  }
  set(state: World['permission']['state']) {
    this.world.permission.state = state;
    for (const changed of [...this.watchers]) changed();
  }
  private options: PairOptions = {
    local: { game: 'test', name: 'x', client: '1', match: '', revision: 0 },
    check: () => {},
  };
  readonly world: World = {
    listen: async (signal) => {
      await wait(150 + this.room.random() * 200);
      signal.throwIfAborted();
      this.speaker.start();
      signal.addEventListener('abort', () => this.speaker.stop(), { once: true });
      this.opened++;
      return { link: this.speaker, close: async () => this.speaker.stop() };
    },
    me: async () => this.id,
    trusted: (id) => this.known.has(id),
    peer: (role, offer) => this.net.peer(this.id, role, offer),
    prove: async (peer, _host, options) => {
      await wait(60);
      const other = (peer as unknown as FakePeer).other!;
      const who: Verified = { ...options.local, id: other.owner };
      if (!this.known.has(who.id) || !options.sound?.(who)) throw Error('Use QR to pair this phone first.');
      return who;
    },
    permission: {
      state: 'ready',
      look: async () => {},
      learn: async () => this.set('blocked'),
      subscribe: (changed) => {
        this.watchers.add(changed);
        return () => {
          this.watchers.delete(changed);
        };
      },
    },
  };
  recover(host: boolean, lost: string[], signal = new AbortController().signal, more: Partial<RecoveryRequest> = {}) {
    this.lost = lost;
    return recoverBySound(
      {
        host,
        missing: () => this.lost,
        options: this.options,
        away: this.away,
        signal,
        step: (s) => this.steps.push(s),
        found: (peer) => {
          this.found.push(peer.identity!.id);
          this.lost = this.lost.filter((id) => id !== peer.identity!.id);
        },
        ...more,
      },
      this.world,
    );
  }

  /** The pairing screen of this version after a tap on Use sound. Resolves with the linked peer. */
  async pair(host: boolean): Promise<FakePeer> {
    const life = new AbortController();
    let peer!: PeerSession;
    const make = (offer: PairCode | null) => {
      peer?.close();
      peer = this.net.peer(this.id, host ? 'host' : 'join', offer);
      peer.changed = () => {
        if (peer.stage === 'linked') life.abort();
      };
      return peer;
    };
    const prepared = (): Prepared => ({
      id: peer.id,
      code: peer.code,
      description: peer.pc.localDescription!,
    });
    const ear = await this.world.listen(life.signal, () => {});
    const talk: Talk = {
      turns: new Turns(ear.link, life.signal),
      me: this.id,
      known: [...this.known],
      older: this.older,
      newer: this.newer,
      show: () => {},
    };
    try {
      if (!host)
        await answerBySound(talk, async (offer) => {
          await make(offer).start();
          return prepared();
        });
      for (;;) {
        const id = await markedId(this.id);
        make(null).id = id;
        await peer.start();
        await callBySound(talk, prepared(), (answer) => void peer.acceptAnswer(answer));
        await sleep(10000, life.signal);
      }
    } catch (error) {
      if (!life.signal.aborted) throw error;
    } finally {
      await ear.close();
    }
    return peer as unknown as FakePeer;
  }
  /** The same with the code of version 0.10.0. The player taps again after a failure. */
  async pairOld(host: boolean, tries = 1): Promise<FakePeer> {
    for (let n = 1; ; n++) {
      const life = new AbortController();
      let peer: PeerSession | undefined;
      const make = (offer: PairCode | null) => {
        peer = this.net.peer(this.id, host ? 'host' : 'join', offer);
        peer.changed = () => {
          if (peer!.stage === 'linked') life.abort();
        };
        return peer.start();
      };
      if (host) await make(null);
      try {
        lend(this.speaker);
        const answer = await signalBySound(
          host ? { id: peer!.id, code: peer!.code } : undefined,
          life,
          async (offer) => {
            await make(offer);
            return peer!.code;
          },
          () => {},
        );
        if (answer) await peer!.acceptAnswer(answer);
        while (peer!.stage !== 'linked') await wait(50);
        return peer as unknown as FakePeer;
      } catch (error) {
        if (peer?.stage === 'linked') return peer as unknown as FakePeer;
        peer?.close();
        if (n === tries) throw error;
        await wait(1500);
      }
    }
  }
}

/** A room in which everybody has met everybody else before. */
export function friends(names: string[], options: ConstructorParameters<typeof Room>[0] = {}, hosts?: string[]) {
  const room = new Room(options),
    net = new Network(hosts);
  const phones = names.map((name) => new Phone(room, net, name));
  for (const a of phones) for (const b of phones) if (a !== b) a.known.add(b.id);
  return { room, net, phones };
}
