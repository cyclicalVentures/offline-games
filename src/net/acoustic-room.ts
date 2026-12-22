import type { OpenRoom } from '../play/room';
import { defaultPlayerName } from '../player';
import { loadPlayerId } from '../settings';
import { AcousticLink } from './acoustic-link';
import { gameCarriers } from './acoustic-channels';
import { Radio } from './radio';
import { openSessionRoom } from './session-room';
import { PauseClock } from './pause-clock';

export const openAcousticRoom: OpenRoom = async (role, name, game, options, changed) => {
  const playerId = loadPlayerId();
  const radio = new Radio();
  if (radio.settings.audio.volume === 0) {
    throw new Error('Transmit volume is muted. Raise it in Audio check to play on nearby phones.');
  }
  const cancel = () => { void radio.stop(); };
  options.signal?.addEventListener('abort', cancel, {once:true});
  try {
    options.signal?.throwIfAborted();
    await radio.start();
    options.signal?.throwIfAborted();
    const clock = new PauseClock();
    const link = new AcousticLink(radio, gameCarriers(radio.settings.modem.carrierHz), clock);
    let closed = false;
    let restarting: Promise<void> | null = null;
    radio.onInterrupted = () => {
      if (closed) return;
      link.pause();
      void radio.stop();
      changed();
    };
    const sound = {
      get paused() { return clock.paused; },
      resume(): Promise<void> {
        if (closed || !clock.paused) return Promise.resolve();
        if (!restarting) restarting = radio.start().then(() => {
          if (closed) return;
          link.refresh();
          clock.resume();
          changed();
          void room.requestUpdate?.().catch(() => changed());
        }).catch(async error => { await radio.stop(); throw error; }).finally(() => { restarting = null; });
        return restarting;
      },
    };
    const room = openSessionRoom(link, role, name || defaultPlayerName(playerId), game, {...options, clock}, changed, async () => {
      closed = true;
      radio.onInterrupted = null;
      link.close();
      await radio.stop();
    }, playerId, () => clock.paused ? 'Sound paused.' : '', sound);
    if (document.hidden || radio.io?.ctx?.state !== 'running') radio.onInterrupted();
    return room;
  } catch (error) {
    await radio.stop();
    throw error;
  } finally {
    options.signal?.removeEventListener('abort', cancel);
  }
};
