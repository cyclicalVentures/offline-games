import { keepScreenAwake } from '../transport/wifi/awake';
import type { OpenRoom } from '../play/room';
import { loadPlayerId } from '../settings';
import { WifiLink } from '../transport/wifi/link';
import { openSessionRoom } from './session-room';
import { PauseClock } from './pause-clock';

export const openWifiRoom: OpenRoom = async (role, name, game, options, changed) => {
  const link = new WifiLink(role === 'host', changed);
  const clock = new PauseClock();
  const lifetime = new AbortController();
  function close() {
    lifetime.abort();
    clock.close();
    link.close();
  }
  options.signal?.addEventListener('abort', close, { once: true });
  try {
    options.signal?.throwIfAborted();
    if (role === 'crew') await link.pair();
    options.signal?.throwIfAborted();
    let problem = '';
    const room = openSessionRoom(
      link, role, name, game, { ...options, clock }, changed, async () => close(), loadPlayerId(),
      () => {
        if (link.reconnecting) return 'Reconnecting over Wi-Fi… Keep both phones on the same network.';
        return problem || (link.connected ? '' : 'Pair the other phone to connect over local Wi-Fi.');
      },
    );
    function sync() {
      if (clock.paused || lifetime.signal.aborted || !link.connected) return;
      problem = '';
      void room.requestUpdate?.().catch(e => {
        problem = e instanceof Error ? e.message : 'Could not reconnect to the game.';
        changed();
      });
    }
    function suspend() {
      if (clock.paused) return;
      clock.pause();
      link.visibility(true);
      if (room.started) room.save?.();
    }
    function resume() {
      if (document.hidden) return;
      if (!clock.paused) return;
      clock.resume();
      link.visibility(false);
      sync();
    }
    link.onRecovered = sync;
    const { signal } = lifetime;
    document.addEventListener('visibilitychange', () => document.hidden ? suspend() : resume(), { signal });
    window.addEventListener('pagehide', suspend, { signal });
    window.addEventListener('pageshow', resume, { signal });
    if (document.hidden) suspend();
    keepScreenAwake(signal);
    room.pair = async () => {
      problem = '';
      try {
        await link.pair();
        sync();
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
