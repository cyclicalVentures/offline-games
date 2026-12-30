import { linkStatus, type WifiView } from '../../../../lobby/state';
import type { PeerConnection } from '../../../../play/room';
import { escape, flag } from './visuals';

const statusText: Record<PeerConnection['status'], string> = {
  waiting: 'Waiting for a signal', heard: 'Heard', pending: 'Awaiting reply', retrying: 'Retrying', lost: 'Lost contact',
};

function age(ms: number) {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 2) return 'just now';
  if (seconds < 60) return seconds + 's ago';
  return Math.floor(seconds / 60) + ' min ago';
}

export function connectionRows(peers: PeerConnection[], host: boolean, wifi?: WifiView) {
  if (!peers.length) return '<li class="fl-no-signal">' + (host ? 'Listening for captains to join.' : 'Listening for the host.') + '</li>';
  return peers.map(p => {
    const signal = p.signal, data = p.lastData;
    const heard = signal ? age(signal.ageMs) : '';
    const state = wifi?.seatState(p.slot);
    const status = state ? linkStatus(state) : p.status === 'heard' ? 'Heard ' + heard : statusText[p.status];
    const signalText = signal ? [
      signal.modulation + ' · ' + signal.baud + ' baud',
      signal.carrierHz === undefined ? '' : (signal.carrierHz / 1000).toFixed(1) + ' kHz',
      signal.snrDb === undefined ? '' : Math.round(signal.snrDb) + ' dB SNR',
    ].filter(Boolean).join(' · ') : '';
    const tx = p.lastSend;
    const sent = tx ? 'Last ' + tx.kind + ' sent · ' + tx.modulation + ' · ' + tx.baud + ' baud · ' +
      (tx.carrierHz ? (tx.carrierHz / 1000).toFixed(1) + ' kHz' : 'channel ' + (tx.channel + 1)) +
      (tx.attempt > 1 ? ' · try ' + tx.attempt : '') : '';
    const packet = data
      ? (data.kind === 'order' ? 'Order' : 'Update') + ' packet · ' +
        (data.wireBytes === data.bytes ? data.bytes : data.bytes + ' → ' + data.wireBytes) + ' bytes · ' + data.coding
      : '';
    return `<li data-connection-slot="${p.slot}" data-contact="${state ?? p.status}"><div class="fl-contact-head">${flag(p.slot)}<strong>${escape(p.name)}</strong><span>${status}</span></div>
      ${!wifi && signalText ? '<p>' + escape(signalText) + (p.status !== 'heard' ? ' · Heard ' + heard : '') + '</p>' : ''}
      <p>${p.attempts ? p.confirmed + ' of ' + p.attempts + (host ? ' recent updates confirmed' : ' recent order sends confirmed') : 'Waiting for the first delivery result.'}</p>
      ${!wifi && sent ? '<p>' + escape(sent) + '</p>' : ''}
      ${packet ? '<p>' + escape(packet) + '</p>' : ''}</li>`;
  }).join('');
}
