import type { PeerSession } from './peer';

// One non-exportable key per browser installation. Game IDs and display names
// are claims authenticated by this key, never used as credentials.
const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
const signature = { name: 'ECDSA', hash: 'SHA-256' };
const prefix = 'offline-games.phone.';
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const encode = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));
const digest = async (s: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');

async function loadKey() {
  const fresh = await crypto.subtle.generateKey(algorithm, false, ['sign', 'verify']);
  return new Promise<CryptoKeyPair>((resolve, reject) => {
    const req = indexedDB.open('offline-games.device', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('keys');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('keys', 'readwrite');
      const store = tx.objectStore('keys');
      const get = store.get('device');
      get.onsuccess = () => {
        if (!get.result) store.add(fresh, 'device');
      };
      tx.oncomplete = () => {
        db.close();
        resolve(get.result ?? fresh);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

let device: Promise<CryptoKeyPair> | undefined;
export async function deviceKey() {
  const pair = await (device ??= loadKey().catch((err) => {
    device = undefined;
    throw err;
  }));
  const key = encode(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { pair, key, id: await digest(key) };
}
/** `sound: 1` means that the phone knows the short form of pairing by sound. */
export type Phone = { id: string; name: string; seen: number; revoked?: boolean; sound?: 1; ofdm?: 1 };
export function phones(): Phone[] {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix))
      .flatMap((k) => {
        let p;
        try {
          p = JSON.parse(localStorage.getItem(k)!);
        } catch {
          return [];
        }
        return p && k === prefix + p.id && /^[a-f0-9]{64}$/.test(p.id) && typeof p.name === 'string'
          ? [p]
          : [];
      })
      .sort((a, b) => b.seen - a.seen);
  } catch {
    return [];
  }
}
export function revoke(id: string) {
  localStorage.setItem(
    prefix + id,
    JSON.stringify({ id, revoked: true, name: 'Forgotten phone', seen: Date.now() }),
  );
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('phone-blocked', { detail: id }));
}
export function unblock(id: string) {
  localStorage.removeItem(prefix + id);
}
export function trusted(id: string) {
  const entry = localStorage.getItem(prefix + id);
  return !!entry && JSON.parse(entry).revoked === undefined;
}
export interface Claim {
  game: string;
  name: string;
  client: string;
  match: string;
  revision: number;
}
export type Verified = Claim & { id: string };
export type PairOptions = {
  local: Claim;
  check: (phone: Verified) => void;
  sound?: (phone: Verified) => boolean;
};
export const blocked = 'This phone was forgotten. Allow pairing in Remembered phones first.';
export function checkPhone(id: string) {
  if (JSON.parse(localStorage.getItem(prefix + id) ?? 'null')?.revoked) throw Error(blocked);
}
// Phones sign the hello as they got it, so older ones carry `sound` along without knowing it.
type Hello = { key: string; nonce: string; claim: Claim; sound?: 1; ofdm?: 1 };
export function proofInput(offer: Hello, answer: Hello, fingerprints: string[], host: boolean) {
  return new TextEncoder().encode(JSON.stringify(['Offline Games v1', offer, answer, fingerprints, host]));
}

// The QR exchange authenticates first contact. Each subsequent connection must
// prove possession of the pinned key on this specific pair of DTLS endpoints.
export async function authenticate(
  peer: PeerSession,
  host: boolean,
  options: PairOptions,
  signal: AbortSignal,
  acoustic: boolean,
) {
  const dc = peer.channel!;
  const local = await deviceKey();
  signal.throwIfAborted();
  const fp = (sdp?: string) => {
    const f = sdp?.match(/^a=fingerprint:sha-256 ([0-9a-f:]+)/im)?.[1];
    if (!f) throw Error('Could not verify the Wi-Fi channel.');
    return f.toUpperCase();
  };
  const fingerprints = [fp(peer.pc.localDescription?.sdp), fp(peer.pc.remoteDescription?.sdp)];
  if (!host) fingerprints.reverse();
  const mine: Hello = { key: local.key, nonce: crypto.randomUUID(), claim: options.local, sound: 1, ofdm: 1 };
  let other: Hello | undefined,
    proof = '',
    verified: Verified | undefined,
    ready = false;
  const tag = 'identity:';
  return new Promise<Verified>((resolve, reject) => {
    let done = false;
    const send = (packet: object) => {
      if (!done) dc.send(tag + JSON.stringify(packet));
    };
    const exchange = () => {
      try {
        send({ hello: mine });
        if (proof) send({ proof });
        if (verified) send({ ready: true });
      } catch {
        disconnected();
      }
    };
    const disconnected = () => finish(Error('Connection lost while checking phone identity.'));
    const finish = (error?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(deadline);
      clearInterval(retry);
      signal.removeEventListener('abort', disconnected);
      dc.removeEventListener('close', disconnected);
      dc.removeEventListener('message', read);
      if (error) reject(error);
      else resolve(verified!);
    };
    const input = (role: boolean) =>
      proofInput(host ? mine : other!, host ? other! : mine, fingerprints, role);
    async function receive(raw: string) {
      if (done) return;
      const msg = JSON.parse(raw);
      if (msg.rejected)
        throw Error('The other phone rejected this pairing. Check its saved game and remembered phones.');
      if (msg.hello && !other) {
        const h = msg.hello,
          c = h.claim;
        if (
          h.key === local.key ||
          typeof h.key !== 'string' ||
          h.key.length !== 88 ||
          typeof h.nonce !== 'string' ||
          h.nonce.length !== 36 ||
          !c ||
          c.game !== mine.claim.game ||
          typeof c.name !== 'string' ||
          c.name.length > 64 ||
          typeof c.client !== 'string' ||
          c.client.length > 64 ||
          typeof c.match !== 'string' ||
          !Number.isSafeInteger(c.revision) ||
          c.revision < 0
        )
          throw Error('Choose the same game on two different phones.');
        other = h;
        proof = encode(await crypto.subtle.sign(signature, local.pair.privateKey, input(host)));
        exchange();
      } else if (msg.proof && other && !verified) {
        const key = await crypto.subtle.importKey('raw', bytes(other.key), algorithm, true, ['verify']);
        if (encode(await crypto.subtle.exportKey('raw', key)) !== other.key)
          throw Error('Invalid phone key.');
        if (!(await crypto.subtle.verify(signature, key, bytes(msg.proof), input(!host))))
          throw Error('Phone signature did not verify.');
        const id = await digest(other.key);
        if (done) return;
        checkPhone(id);
        const phone = { ...other.claim, id };
        if (acoustic && (!trusted(id) || !options.sound?.(phone)))
          throw Error('Use QR to pair this phone first.');
        options.check(phone);
        verified = phone;
        send({ ready: true });
      } else if (msg.ready && other) ready = true;
      if (ready && verified && !done) {
        checkPhone(verified.id);
        localStorage.setItem(
          prefix + verified.id,
          JSON.stringify({
            id: verified.id,
            name: verified.name,
            seen: Date.now(),
            ...(other?.sound === 1 && { sound: 1 }),
            ...(other?.sound === 1 && other.ofdm === 1 && { ofdm: 1 }),
          }),
        );
        finish();
      }
    }
    let pending = Promise.resolve();
    function read(e: MessageEvent) {
      if (typeof e.data !== 'string' || !e.data.startsWith(tag) || e.data.length > 2048) return;
      pending = pending
        .then(() => receive(e.data.slice(tag.length)))
        .catch((err) => {
          try {
            send({ rejected: true });
          } catch {
            /* already closed */
          }
          finish(err);
        });
    }
    const retry = setInterval(exchange, 500);
    const deadline = setTimeout(
      () => finish(Error('Phone verification timed out. Check the game and build on both phones.')),
      12000,
    );
    signal.addEventListener('abort', disconnected, { once: true });
    dc.addEventListener('close', disconnected);
    dc.addEventListener('message', read);
    exchange();
  });
}

export function onRevocation(signal: AbortSignal, disconnect: (id: string) => void) {
  window.addEventListener('phone-blocked', (e) => disconnect((e as CustomEvent<string>).detail), { signal });
  window.addEventListener(
    'storage',
    (e) => {
      if (e.key?.startsWith(prefix) && !trusted(e.key.slice(prefix.length)))
        disconnect(e.key.slice(prefix.length));
    },
    { signal },
  );
}
