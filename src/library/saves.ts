import { fnv1a } from '../games/state-hash';
import { partner } from './packages';
import { isScenario, minimumSeats, type Scenario } from './scenarios/catalog';
import type { Verified } from '../transport/wifi/identity';

// The adapter in guest-window.js is specific to this verified publisher release.
// Upgrading it requires testing the state schema and migrating existing saves.
export const adapter = '5817bf5d51ca5ed17226e9e7ef1fabd47ba9fb01d1e27e0e178d976ab0a1ee88';
const prefix = 'offline-games.catan.v1.';
export type Mode = 'host' | 'guest' | 'local';
export type GameAction = { type: string; [key: string]: unknown };
export type Request = { client: string; id: string; base: number };
type Pending = Omit<Request, 'client'> & { action: GameAction };
type Player = { id: string; name: string; isHost: boolean; isBot: boolean; isConnected: boolean };
export type Snapshot = {
  gameState: null | {
    scenario?: Scenario;
    roomCode: string;
    status: string;
    players: Player[];
    phase: string;
    currentPlayerId: string;
    turnOrder: string[];
    hexes: unknown[];
    vertices: unknown;
    edges: unknown;
    devCardDeckCount: number;
    log: unknown[];
  };
  onlineLobby: null | { roomCode: string; players: Player[]; status: string; settings?: { scenario?: Scenario } };
  onlineRole: string | null;
  localPlayerId: string;
  gameMode: string;
  devCardDeckOrder: unknown[];
  chatMessages: unknown[];
};
export type Table = {
  scenario?: Scenario;
  id: string;
  role: Mode;
  title: string;
  name: string;
  client: string;
  owner: string;
  channel: string;
  bindings: Record<string, string>;
  revision: number;
  pendingAction?: Pending;
  receipts?: Record<string, Omit<Request, 'client'>>;
  state?: Snapshot;
  saved: number;
  version: string;
  package: string;
};
export const validChannel = (s: string) => /^catan-web-bc-[A-Z0-9]{6}$/.test(s);
export const validId = (s: string) =>
  typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s);
const clientId = (s: string) => typeof s === 'string' && s.startsWith('c_') && validId(s.slice(2));
export function newTable(role: Mode, name: string, owner: string): Table {
  return {
    id: role === 'guest' ? '' : crypto.randomUUID(),
    role,
    name,
    client: 'c_' + crypto.randomUUID(),
    owner,
    title: '',
    channel: '',
    bindings: {},
    revision: 0,
    saved: 0,
    version: '',
    package: adapter,
  };
}
export function roster(s: Snapshot) {
  return s.gameState?.players ?? s.onlineLobby?.players ?? [];
}
function validateBindings(t: Table, people: Player[]) {
  const clients = Object.keys(t.bindings);
  const keys = Object.values(t.bindings);
  if (t.role === 'local') return;
  const pins = people.filter((p) => !p.isBot && p.isHost === (t.role === 'guest'));
  if (
    !/^[a-f0-9]{64}$/.test(t.owner) ||
    new Set(keys).size !== keys.length ||
    keys.includes(t.owner) ||
    clients.some((id) => !clientId(id) || id === t.client) ||
    keys.some((id) => !/^[a-f0-9]{64}$/.test(id)) ||
    (people.length
      ? pins.length !== clients.length || pins.some((p) => !t.bindings[p.id])
      : t.role !== 'guest' || clients.length !== 1 || !validChannel(t.channel) || t.revision !== 0)
  )
    throw Error('This saved seat does not match the paired phones.');
}
export function validateState(t: Table, s: Snapshot) {
  const g = s.gameState,
    lobby = s.onlineLobby,
    people = roster(s);
  validateBindings(t, people);
  const ids = people.map((p) => p.id);
  if (
    (g && g.scenario !== t.scenario) ||
    (lobby && lobby.settings?.scenario !== t.scenario) ||
    (t.scenario && (!isScenario(t.scenario) || (g && (ids.length < minimumSeats(t.scenario) || ids.length > (t.scenario === 'land-ho' ? 4 : 6) ||
      people.some((p) => p.isBot) || ('private' in g) !== (t.role !== 'guest')))))
  ) throw Error('This board does not match the saved scenario.');
  if (
    !Array.isArray(people) ||
    people.length < 1 ||
    people.length > 8 ||
    new Set(ids).size !== ids.length ||
    people.some((p) => typeof p.id !== 'string' || typeof p.name !== 'string') ||
    !ids.includes(s.localPlayerId) ||
    !Array.isArray(s.devCardDeckOrder) ||
    !Array.isArray(s.chatMessages) ||
    (t.role === 'local'
      ? !g || s.onlineRole !== null || !['hotseat', 'solo'].includes(s.gameMode)
      : !lobby ||
        s.onlineRole !== t.role ||
        s.gameMode !== 'online' ||
        t.client !== s.localPlayerId ||
        !validChannel(t.channel) ||
        lobby.roomCode !== t.channel.slice(-6) ||
        lobby.players.length !== ids.length ||
        lobby.players.some((p, i) => p.id !== ids[i]) ||
        people.filter((p) => p.isHost).length !== 1 ||
        people.find((p) => p.id === t.client)?.isHost !== (t.role === 'host') ||
        people.some((p) => !p.isBot && !clientId(p.id))) ||
    (g &&
      (g.roomCode !== (t.role === 'local' ? 'LOCAL' : lobby!.roomCode) ||
        !ids.includes(g.currentPlayerId) ||
        typeof g.phase !== 'string' ||
        typeof g.status !== 'string' ||
        !Array.isArray(g.hexes) ||
        !g.hexes.length ||
        !g.vertices ||
        !g.edges ||
        !Array.isArray(g.log) ||
        !Array.isArray(g.turnOrder) ||
        g.turnOrder.length !== ids.length ||
        !ids.every((id) => g.turnOrder.includes(id)) ||
        s.devCardDeckOrder.length !== (t.role === 'guest' ? 0 : g.devCardDeckCount)))
  )
    throw Error('The saved board, deck or player seat is inconsistent.');
  if (
    t.state?.gameState &&
    (!g ||
      t.state.gameState.players.some((p, i) => p.id !== ids[i]) ||
      t.state.gameState.players.length !== ids.length)
  )
    throw Error('The saved game cannot be replaced with a different roster.');
}
export function checkSeat(t: Table, p: Verified) {
  if (!clientId(p.client) || p.client === t.client) throw Error('Invalid player identity.');
  if (t.role === 'guest') {
    if (!validId(p.match) || (t.id && p.match !== t.id))
      throw Error('Wrong game. Open the matching save on both phones.');
    if (t.id && t.bindings[p.client] !== p.id) throw Error('This is not the saved host phone.');
    if (p.revision < t.revision) throw Error('The host has an older save. Check the game on both phones.');
  } else {
    if (p.match && p.match !== t.id) throw Error('Wrong game. Open the matching save on both phones.');
    if (p.revision > t.revision) throw Error('This guest has a newer save. Check the host game.');
    if (t.bindings[p.client] && t.bindings[p.client] !== p.id)
      throw Error('That seat belongs to another phone.');
    if (Object.entries(t.bindings).some(([id, key]) => key === p.id && id !== p.client))
      throw Error('This phone already has a seat. Choose its saved game.');
    if (
      t.state?.gameState &&
      (!p.match ||
        t.bindings[p.client] !== p.id ||
        !roster(t.state).some((player) => player.id === p.client && !player.isHost && !player.isBot))
    )
      throw Error('This game has started. Choose your saved seat.');
  }
}
// Connection status, chat, a new browser window and the explicit exit flush
// can change storage versions without ever advancing the game.
function progress(state: Snapshot) {
  return JSON.stringify(
    state.gameState ? [state.gameState, state.devCardDeckOrder] : state.onlineLobby,
    (key, value) => (key === 'isConnected' ? undefined : value),
  );
}
export function nextRevision(t: Table, state: Snapshot) {
  return t.state && progress(state) === progress(t.state) ? t.revision : t.revision + 1;
}

function validateActions(t: Table) {
  const p = t.pendingAction;
  if (
    p !== undefined &&
    (t.role !== 'guest' ||
      !t.state?.gameState ||
      !validId(p?.id) ||
      !Number.isSafeInteger(p.base) ||
      p.base < 1 ||
      p.base > t.revision ||
      typeof p.action?.type !== 'string')
  )
    throw Error('Invalid pending move.');
  if (
    t.receipts !== undefined &&
    (t.role !== 'host' ||
      !t.state?.gameState ||
      !t.receipts ||
      typeof t.receipts !== 'object' ||
      Array.isArray(t.receipts) ||
      Object.entries(t.receipts).some(
        ([client, r]) =>
          !clientId(client) ||
          !t.bindings[client] ||
          !validId(r?.id) ||
          !Number.isSafeInteger(r.base) ||
          r.base < 1 ||
          r.base >= t.revision,
      ))
  )
    throw Error('Invalid saved move receipt.');
}

// One outstanding move per authenticated seat. A later move necessarily uses
// a newer board, so a single receipt per seat suffices even after log trimming.
export function disposition(t: Table, req: Request) {
  if (
    t.role !== 'host' ||
    !t.state?.gameState ||
    !clientId(req.client) ||
    !t.bindings[req.client] ||
    !validId(req.id) ||
    !Number.isSafeInteger(req.base) ||
    req.base < 1
  )
    throw Error('Invalid move request.');
  const last = t.receipts?.[req.client];
  if (last?.id === req.id) return last.base === req.base ? 'repeat' : 'stale';
  return req.base === t.revision ? 'apply' : 'stale';
}
export function queueAction(t: Table, action: GameAction, store: Storage = localStorage) {
  if (t.pendingAction) throw Error('Still waiting for the host to confirm your move.');
  commit(t, t.state, t.revision, store, {
    pendingAction: { id: crypto.randomUUID(), base: t.revision, action },
  });
}
export function saveHost(t: Table, state: Snapshot, req?: Request, store: Storage = localStorage) {
  const revision = nextRevision(t, state);
  if (!req) return commit(t, state, revision, store);
  if (disposition(t, req) !== 'apply' || revision !== req.base + 1)
    throw Error('Unexpected board for this move.');
  const receipts = { ...t.receipts, [req.client]: { id: req.id, base: req.base } };
  commit(t, state, revision, store, { receipts });
}
export function saveView(
  t: Table,
  state: Snapshot,
  revision: number,
  id?: string,
  store: Storage = localStorage,
) {
  const confirmed = t.pendingAction && t.pendingAction.id === id && revision > t.pendingAction.base;
  commit(t, state, revision, store, confirmed ? { pendingAction: undefined } : {});
}
const checksum = (value: string) => fnv1a(new TextEncoder().encode(value));
export function loadTable(id: string, store: Storage = localStorage): Table {
  const raw = validId(id) && store.getItem(prefix + id);
  if (!raw) throw Error('This game is no longer saved here.');
  const { table, check } = JSON.parse(raw);
  if (
    !table ||
    (table.scenario !== undefined && !isScenario(table.scenario)) ||
    (!table.state && table.role !== 'guest') ||
    table.id !== id ||
    !['local', 'host', 'guest'].includes(table.role) ||
    !validId(table.version) ||
    !Number.isSafeInteger(table.revision) ||
    table.revision < (table.state ? 1 : 0) ||
    typeof table.title !== 'string' ||
    typeof table.name !== 'string' ||
    !clientId(table.client) ||
    typeof table.owner !== 'string' ||
    typeof table.bindings !== 'object' ||
    !table.bindings ||
    Object.entries(table.bindings).some(
      ([k, v]) => !clientId(k) || typeof v !== 'string' || !/^[a-f0-9]{64}$/.test(v),
    ) ||
    checksum(JSON.stringify(table)) !== check
  )
    throw Error('This saved game is damaged.');
  if (table.package !== adapter || adapter !== partner.files[0].sha256)
    throw Error('This save needs a compatible Catan release.');
  if (table.state) validateState(table, table.state);
  else validateBindings(table, []);
  validateActions(table);
  return table;
}
export function listTables(store: Storage = localStorage) {
  return Object.keys(store)
    .filter((k) => k.startsWith(prefix))
    .map((k) => {
      const id = k.slice(prefix.length);
      try {
        return { id, table: loadTable(id, store) };
      } catch {
        return { id, table: undefined };
      }
    })
    .sort((a, b) => (b.table?.saved ?? 0) - (a.table?.saved ?? 0));
}
export function removeTable(id: string, store: Storage = localStorage) {
  if (validId(id)) store.removeItem(prefix + id);
}

// One atomic write per game. A page restored from history must never overwrite
// a newer session's checkpoint or resurrect a slot deleted in another tab.
export function commit(
  t: Table,
  state: Snapshot | undefined,
  revision: number,
  store: Storage = localStorage,
  changes: Pick<Table, 'pendingAction' | 'receipts'> = {},
) {
  // Before sending the first JOIN_REQUEST, save the authenticated seat ticket.
  // Reloading between host acceptance and the reply must retain our client ID.
  if (state) validateState(t, state);
  else {
    if (t.role !== 'guest' || t.state || revision !== 0) throw Error('Missing game state.');
    validateBindings(t, []);
  }
  if (
    t.role === 'guest' &&
    t.state?.gameState &&
    state &&
    revision === t.revision &&
    progress(state) !== progress(t.state)
  )
    throw Error('This board conflicts with the saved game. Check the host checkpoint.');
  if (
    !validId(t.id) ||
    !Number.isSafeInteger(revision) ||
    revision < (state ? 1 : 0) ||
    revision < t.revision
  )
    throw Error('An older game update was refused.');
  if (t.version ? loadTable(t.id, store).version !== t.version : store.getItem(prefix + t.id) !== null)
    throw Error('This save changed in another window. Reopen it to continue.');
  const name = state && t.role !== 'local' ? roster(state).find((p) => p.id === t.client)!.name : t.name;
  const table = { ...t, ...changes, state, name, revision, saved: Date.now(), version: crypto.randomUUID() };
  validateActions(table);
  const value = JSON.stringify(table);
  try {
    store.setItem(prefix + t.id, JSON.stringify({ table, check: checksum(value) }));
  } catch {
    throw Error('Could not save. Storage is full or unavailable. Only the previous checkpoint is safe.');
  }
  Object.assign(t, table);
}
