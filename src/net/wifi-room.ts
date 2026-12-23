import type { OpenRoom } from '../play/room';
import { loadPlayerId } from '../settings';
import { WifiLink } from '../transport/wifi/link';
import { openSessionRoom } from './session-room';

export const openWifiRoom: OpenRoom = async (role, name, game, options, changed) => {
  const link = new WifiLink(role === 'host', changed),
    close = () => link.close();
  options.signal?.addEventListener('abort', close, { once: true });
  try {
    options.signal?.throwIfAborted();
    if (role === 'crew') await link.pair();
    options.signal?.throwIfAborted();
    let problem = '';
    const room = openSessionRoom(
      link,
      role,
      name,
      game,
      options,
      changed,
      async () => close(),
      loadPlayerId(),
      () => problem || (link.connected ? '' : 'Pair the other phone to connect over local Wi-Fi.'),
    );
    link.onRecovered = () => {
      void room.requestUpdate?.().catch(e => { problem = e instanceof Error ? e.message : 'Reconnect the table.'; changed(); });
    };
    room.pair = async () => {
      problem = '';
      try {
        await link.pair();
        await room.requestUpdate?.();
      } catch (e) {
        problem = e instanceof Error ? e.message : 'Wi-Fi pairing failed.';
      }
      changed();
    };
    return room;
  } catch (e) {
    close();
    throw e;
  } finally {
    options.signal?.removeEventListener('abort', close);
  }
};
