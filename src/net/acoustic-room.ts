import type { OpenRoom } from '../play/room';
import { AcousticLink } from './acoustic-link';
import { Radio } from './radio';
import { openSessionRoom } from './session-room';

function seatNonce(gameId: number): number {
  const key = `room.nonce.${gameId}`;
  try {
    const saved = Number(sessionStorage.getItem(key));
    if (Number.isInteger(saved) && saved >= 1 && saved <= 65534) return saved;
  } catch { /* Private browsing can disable storage. */ }
  const nonce = 1 + Math.floor(Math.random() * 65534);
  try { sessionStorage.setItem(key, String(nonce)); } catch { /* Joining still works. */ }
  return nonce;
}

export const openAcousticRoom: OpenRoom = async (role, name, game, options, changed) => {
  const radio = new Radio();
  try {
    await radio.start();
    const link = new AcousticLink(radio, 1);
    let status = '';
    radio.onInterrupted = () => { status = 'Microphone interrupted. Leave the table and join again.'; changed(); };
    return openSessionRoom(link, role, name, game, options, changed, async () => {
      radio.onInterrupted = null;
      link.close();
      await radio.stop();
    }, role === 'crew' ? seatNonce(options.gameId) : undefined, () => status);
  } catch (error) {
    await radio.stop();
    throw error;
  }
};
