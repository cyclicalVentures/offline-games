import { connectionCard } from '../transport/wifi/connection-card';
import type { GamePeer } from './session';

interface Player {
  identity: { name: string; id: string };
  status: string;
}

/** A single live phone needs no selection. Never broadcast an invitation to a group. */
export async function choosePlayer<T extends Player>(
  host: boolean,
  signal: AbortSignal,
  peers: T[],
  open: (phone: T, signal: AbortSignal) => Promise<GamePeer>,
  canAdd: boolean,
) {
  signal.throwIfAborted();
  const d = document.createElement('dialog');
  d.className = 'll-pair ll-pairing';
  d.dataset.choosePeer = '';
  d.setAttribute('aria-labelledby', 'll-pair-title');
  d.innerHTML = connectionCard({
    title: host ? 'Pair a phone' : 'Join over Wi-Fi',
    cancel: '<button data-cancel>Cancel</button>',
    body: '<p role="status">Choose a phone for this game.</p><div data-players></div>' +
      (canAdd ? '<button data-direct>Pair another phone</button>' : ''),
  });
  document.body.append(d);
  const attempt = new AbortController();
  try {
    d.showModal();
    return await new Promise<GamePeer | undefined>((resolve, reject) => {
      const cancel = () => {
        attempt.abort();
        reject(Error('Pairing cancelled.'));
      };
      signal.addEventListener('abort', cancel, { signal: attempt.signal });
      d.oncancel = cancel;
      d.querySelector<HTMLButtonElement>('[data-cancel]')!.onclick = cancel;
      const add = d.querySelector<HTMLButtonElement>('[data-direct]');
      if (add) add.onclick = () => {
        resolve(undefined);
        attempt.abort();
      };
      const list = d.querySelector<HTMLElement>('[data-players]')!;
      const select = async (c: T) => {
        list.replaceChildren();
        d.querySelector('p')!.textContent = 'Waiting for ' + c.identity.name + '… ' +
          (host ? 'Choose Join over Wi-Fi or Resume on their phone.' : 'Choose Pair a phone in the same game on their phone.');
        try {
          const peer = await open(c, attempt.signal);
          if (attempt.signal.aborted) peer.close();
          else resolve(peer);
        } catch (e) {
          reject(e);
        }
      };
      if (peers.length === 1) void select(peers[0]);
      else for (const c of peers) {
        const b = document.createElement('button');
        b.textContent = c.identity.name + ' · ' + c.identity.id.slice(0, 8) + ' · ' + c.status;
        b.onclick = () => void select(c);
        list.append(b);
      }
    });
  } finally {
    attempt.abort();
    d.close();
    d.remove();
  }
}
