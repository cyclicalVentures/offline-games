import { GOODS, isPirateLevel, type PirateDifficulty, isModuleType, parseCommand, REASONS, type Command, type Outcome } from '../shared';

// This is the complete interchange format, used at capture, export and intake.
// Only display names, validated IP literals, game vocabulary and typed data.
export const KEEP_LOGS = 5;
export const MAX_BYTES = 25_000_000;
export const MAX_PACKED = MAX_BYTES;
const encoder = new TextEncoder();
export const byteSize = (text: string) => encoder.encode(text).byteLength;
export const MAX_LINE = 48 * 1024;
export const MAX_TICK = 100_000_000;
export type Header = {
  format: 1 | 2; names?: string[]; build: string; rules: string; schema: number; seed: number;
  mode: 'warp' | 'colony'; role: 'solo' | 'host'; practice: boolean; minutes: number;
  pirates?: PirateDifficulty;
  players: ('human' | 'standard' | 'relaxed')[]; start: number; time: number;
};
export type Event = [tick: number, time: number, tag: string, ...fields: unknown[]];
export const alerts = new Set([
  'depotFull', 'noEnergy', 'unreachable', 'moduleBuilt', 'shipReady', 'blocked', 'arrived',
  'moduleLost', 'shipLost', 'transferDone', 'orderCut', 'stopTriggered', 'freightIn',
  'contractFilled', 'boarded', 'delivered', 'personDied', 'dealDone', 'raidersSighted', 'extended',
]);

// parseCommand is the game's exact, nested wire whitelist. Only these two commands
// have player-authored text. Review new command types before enabling them here.
const approved = new Set([
  'move', 'mine', 'visitDepot', 'undoWaypoint', 'stop', 'rename', 'setPriority', 'setActive',
  'setRecipe', 'queueParts', 'produce', 'productionOrder', 'setFabAuto', 'automate', 'automationJob', 'setSharing', 'setStorage', 'setFirst', 'setCollect', 'transfer',
  'unload', 'pickup', 'routePurchase', 'collectPurchases', 'sellCargo', 'sellHold', 'cancelTransfer', 'jettison', 'refit', 'scrapShip', 'claim', 'cancelRefit',
  'buildShip', 'expandDepot', 'setStance', 'attack', 'pursue', 'endAttack', 'resumeRoute', 'placeOrder', 'cancelOrder', 'board',
  'disembark', 'deal', 'rescue', 'extend', 'concede', 'offerDraw',
] satisfies Command['type'][]);
export function displayName(s: unknown): s is string {
  return typeof s === 'string' && s.length > 0 && s.length <= 24 && s === s.trim() &&
    !/[\p{Cc}\p{Cs}<>\u2028-\u202e\u2066-\u2069]|:\/\/|(?:bearer\s|(?:password|token|secret|ice-pwd)\s*[:=]|^a=candidate:)/iu.test(s);
}
export const loggedName = (s: string) => displayName(s) ? s : 'Name withheld';
export function safeCommand(c: Command): Command {
  if (c.type === 'rename') return { ...c, name: loggedName(c.name) };
  if (c.type === 'buildShip') return { ...c, blueprint: { ...c.blueprint, name: loggedName(c.blueprint.name) } };
  return c;
}
export function literalIP(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 45) return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value))
    return value.split('.').every(n => Number(n) <= 255 && String(Number(n)) === n);
  if (!value.includes(':') || !/^[a-f0-9:.]+$/i.test(value)) return false;
  try { return new URL('https://[' + value + ']').hostname.startsWith('['); } catch { return false; }
}

export function outcome(o: Outcome | null): number[] {
  if (!o) return [];
  switch (o.type) {
    case 'order': return [o.order ?? -1, o.filled, o.cash, o.open, o.cut];
    case 'ship': return [o.ship];
    case 'transfer': return [o.transfer];
    case 'refit': return [o.built.length, o.ghosts.length];
  }
}
const nat = (n: unknown, max = Number.MAX_SAFE_INTEGER): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max;
const numbers = (a: unknown, max = 16) =>
  Array.isArray(a) && a.length <= max && a.every(n => Number.isSafeInteger(n));
const buildPattern = /^(?:development|[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}(?:-b[0-9]{8}\.[0-9]{4})?)$/;
export function validHeader(value: unknown): value is Header {
  const h = value as Header;
  return !!h && typeof h === 'object' && ((h.format === 1 && Object.keys(h).length === 12) ||
      (h.format === 2 && (Object.hasOwn(h, 'pirates')
        ? Object.keys(h).length === 14 && !h.practice && isPirateLevel(h.pirates)
        : Object.keys(h).length === 13) && Array.isArray(h.names) &&
        h.names.length === h.players?.length && h.names.every(displayName))) && typeof h.build === 'string' && buildPattern.test(h.build) &&
    typeof h.rules === 'string' && /^\d{1,4}\.\d{1,4}$/.test(h.rules) && nat(h.schema, 9999) &&
    nat(h.seed, 9_999_999_999) && ['warp', 'colony'].includes(h.mode) && ['solo', 'host'].includes(h.role) &&
    typeof h.practice === 'boolean' && [0, 30, 40, 50].includes(h.minutes) &&
    Array.isArray(h.players) && h.players.length <= 8 && h.players[0] === 'human' &&
    h.players.every(p => ['human', 'standard', 'relaxed'].includes(p)) && nat(h.start, MAX_TICK) && nat(h.time);
}
const tuple = (a: unknown, size: number) => Array.isArray(a) && a.length === size && a.every(n => Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER);
// Only accept an address observed in the selected ICE pair. No DNS resolution.
export function addressKind(v: unknown) {
  if (literalIP(v)) return 'ip';
  if (typeof v === 'string' && v.length <= 253 && !/^[0-9.]+$/.test(v) &&
      /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]\.?$/i.test(v)) return 'hostname';
  return 'hidden';
}
const endpoint = (v: unknown) => Array.isArray(v) && v.length === 5 && v[4] === addressKind(v[0]) && (v[4] !== 'hidden' || v[0] === null) &&
  nat(v[1], 65535) && ['host','srflx','prflx','relay','unknown'].includes(v[2]) && ['udp','tcp','unknown'].includes(v[3]);

export function validEvent(e: unknown, format = 2): e is Event {
  if (!Array.isArray(e) || !nat(e[0], MAX_TICK) || !nat(e[1])) return false;
  const [, , tag, ...p] = e;
  switch (tag) {
    case 'start': return p.length === 2 && nat(p[0]) && numbers(p[1], 9);
    case 'resume': return p.length === 4 && nat(p[0]) && numbers(p[1], 9) && nat(p[2]) && typeof p[3] === 'boolean';
    case 'saved': return p.length === 4 && nat(p[0]) && nat(p[1]) && nat(p[2]) && numbers(p[3], 9);
    case 'order': case 'ai': {
      const [seat, seq, index, raw, answer, result] = p;
      if (p.length !== 6 || !nat(seat, 8) || !nat(seq) || !nat(index) ||
          typeof answer !== 'string' || !(answer === 'ok' || Object.hasOwn(REASONS, answer)) || !numbers(result, 5)) return false;
      const c = parseCommand(raw);
      return !!c && approved.has(c.type) && (c.type !== 'rename' || (format === 1 ? c.name === 'Ship' : displayName(c.name)))
        && (c.type !== 'buildShip' || (format === 1 ? c.blueprint.name === 'Ship' : displayName(c.blueprint.name)));
    }
    case 'refusal': return p.length === 2 && nat(p[0],8) && typeof p[1] === 'string' && Object.hasOwn(REASONS, p[1]);
    case 'device': return p.length === 6 && ['Safari','Firefox','Edge','Chrome','Other'].includes(p[0]) && nat(p[1],9999)
      && ['iOS','Android','Windows','macOS','Linux','Other'].includes(p[2]) && nat(p[3],9999)
      && ['iPhone','iPad','Android','Desktop','Unknown'].includes(p[4]) && typeof p[5] === 'boolean';
    case 'peer': return p.length === 5 && nat(p[0],8) && nat(p[1]) && endpoint(p[2]) && endpoint(p[3]) && tuple(p[4],6);
    case 'map': return tuple(p, 9);
    case 'region': return p.length === 3 && displayName(p[0]) && tuple(p.slice(1),2);
    case 'station': return tuple(p,6);
    case 'zone': return tuple(p,4);
    case 'spawn': return tuple(p,4);
    case 'site': return p.length === 4 && tuple(p[0],11) && Array.isArray(p[1]) && p[1].length <= 128 &&
      p[1].every(row => typeof row === 'string' && /^[.#a-x]{1,128}$/.test(row)) &&
      numbers(p[2],GOODS.length) && numbers(p[3],4096);
    case 'ship': return p.length === 2 && displayName(p[0]) && tuple(p[1],10);
    case 'part': return p.length === 6 && isModuleType(p[0]) && tuple(p[1],9) && numbers(p[2],GOODS.length)
      && numbers(p[3],GOODS.length) && numbers(p[4],GOODS.length) && numbers(p[5],1024);
    case 'module': return p.length === 3 && ['built','moved','removed','destroyed','brokeOff','repaired'].includes(p[0])
      && isModuleType(p[1]) && tuple(p[2],14);
    case 'hit': return tuple(p,9);
    case 'shot': return p.length === 3 && isModuleType(p[0]) && ['flying','hit','shielded','intercepted','blocked','missed'].includes(p[1]) && tuple(p[2],10);
    case 'output': return p.length === 3 && nat(p[0],8) && numbers(p[1],GOODS.length) && numbers(p[2],GOODS.length);
    case 'transfer': return p.length === 2 && tuple(p[0],10) && numbers(p[1],GOODS.length);
    case 'transferEnd': return tuple(p,2);
    case 'shipEnd': return tuple(p,1);
    case 'town': return tuple(p,7);
    case 'project': return tuple(p,4);
    case 'limit': return p.length === 1 && nat(p[0], MAX_TICK);
    case 'notice': return p.length === 7 && alerts.has(p[1]) && numbers([p[0], ...p.slice(2)]);
    case 'fill': return p.length === 7 && numbers(p);
    case 'economy': return p.length === 12 && numbers(p);
    case 'course': return p.length === 12 && numbers(p);
    case 'timing': return p.length === 5 && numbers(p);
    case 'link': return p.length === 4 && nat(p[0], 8) && ['here','away','joining','gone'].includes(p[1]) && numbers(p.slice(2));
    case 'network': return p.length === 3 && ['none','unpaired','pairing','syncing','connected','reconnecting','lost'].includes(p[0]) && numbers(p.slice(1));
    case 'pause': return p.length === 1 && ['host','asked','away','disconnected','restored','saveFailed','playing'].includes(p[0]);
    case 'error': return p.length === 1 && ['step','command','save','network','invalid','stalled'].includes(p[0]);
    case 'end': return p.length === 2 && ['project','draw','conceded','cash'].includes(p[0]) && numbers(p[1], 8);
    case 'close': return !p.length;
    default: return false;
  }
}

// Walk one canonical line at a time. Never allocate an array of all decoded
// events in the receiver or in the phone's upload/export path.
export function* records(raw: string, bytes = byteSize(raw)): Generator<Event, Header> {
  if (bytes > MAX_BYTES || !raw.endsWith('\n')) throw Error('Invalid log');
  let h: Header | undefined, count = 0;
  for (let i = 0; i < raw.length;) {
    const end = raw.indexOf('\n', i);
    if (end <= i || end - i > MAX_LINE) throw Error('Invalid line');
    const line = raw.slice(i, end);
    const value: unknown = JSON.parse(line);
    if (JSON.stringify(value) !== line || (line.length > MAX_LINE / 4 && byteSize(line) > MAX_LINE)) throw Error('Noncanonical log');
    if (!h) {
      if (!validHeader(value)) throw Error('Invalid header');
      h = value;
    } else {
      if (!validEvent(value, h.format) || (!count && value[2] !== 'start')) throw Error('Invalid event');
      count++;
      yield value;
    }
    i = end + 1;
  }
  if (!h || !count) throw Error('Missing start');
  return h;
}

export function decode(raw: string) {
  const events: Event[] = [];
  const it = records(raw);
  for (;;) {
    const item = it.next();
    if (item.done) return { header: item.value, events };
    events.push(item.value);
  }
}
