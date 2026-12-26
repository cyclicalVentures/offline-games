/** Browser-only session spy. It records intents and never runs a match. */
import {
  PoseBuffer,
  DEFAULT_OPTIONS,
  parseCommand,
  type BeltSession,
  type Command,
  type OpenOptions,
  type SessionChange,
} from '../src/games/belt-foundry/shared';
import { sample } from './belt-foundry-fixture';

const log: Command[] = [];
Object.assign(window, { intentLog: log });
export async function listSaves() {
  return [];
}
export async function openSession(options: OpenOptions): Promise<BeltSession> {
  const listeners = new Set<(reason: SessionChange) => void>();
  const publish = (reason: SessionChange) => listeners.forEach((l) => l(reason));
  let started = false,
    paused = false;
  const poses = new PoseBuffer();
  const fixture = structuredClone(sample);
  fixture.map.zones[0].radius = 250;
  // Enough for the core of a second ship.
  for (const s of Object.values(fixture.ships)) if (s.own) Object.assign(s.cargo.stock, { steel: 80, wire: 40, polymer: 20 });
  poses.sync(fixture, performance.now());
  const session: BeltSession = {
    mode: options.mode,
    seat: 0,
    match: fixture.match,
    get view() {
      return started ? fixture : null;
    },
    get pause() {
      return paused ? { reason: 'asked' as const, waitingFor: [0], resumesIn: null } : null;
    },
    get phase() {
      return started ? 'playing' : 'lobby';
    },
    poses,
    pending: [],
    link: { state: 'none', problem: '', fastPoses: false, nearby: [] },
    savedTick: 0,
    lobby: {
      options: DEFAULT_OPTIONS,
      seats: [{ seat: 0, name: options.name, ready: true, you: true, connected: true, host: true, presence: 'here' }],
      canStart: true,
    },
    async start() {
      started = true;
      publish('view');
    },
    async pair() {
      throw Error('No pairing in this spy');
    },
    configure(o) {
      this.lobby.options = { ...this.lobby.options, ...o };
      publish('lobby');
    },
    setReady(on) {
      this.lobby.seats[0].ready = on;
      publish('lobby');
    },
    askPause() {
      paused = true;
      publish('pause');
    },
    resume() {
      paused = false;
      publish('pause');
    },
    async save() {
      publish('saved');
    },
    async close() {
      publish('closed');
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async send(c) {
      if (!parseCommand(c)) throw Error('Bad command ' + JSON.stringify(c));
      log.push(c);
      const r = { id: String(log.length), seq: log.length, tick: 0 };
      return c.type === 'placeOrder' ? { ...r, ok: false, code: 'noCash' } : { ...r, ok: true, made: null };
    },
  };
  return session;
}
