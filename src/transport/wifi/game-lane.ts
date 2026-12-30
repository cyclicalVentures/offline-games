/** Optional RTC acceleration. A transport with only an ordered stream needs none of this. */
export function openGameLane(
  pc: RTCPeerConnection,
  { label, id }: { label: string; id: number },
  receive: (bytes: Uint8Array) => void,
  changed: () => void,
) {
  try {
    const dc = pc.createDataChannel(label, { negotiated: true, id, ordered: false, maxRetransmits: 0 });
    dc.binaryType = 'arraybuffer';
    dc.onmessage = ({ data }) => { if (data instanceof ArrayBuffer) receive(new Uint8Array(data)); };
    dc.onopen = dc.onclose = changed;
    return {
      get ready() { return dc.readyState === 'open'; },
      send(bytes: Uint8Array) {
        if (dc.readyState !== 'open' || dc.bufferedAmount > 16 * 1024) return;
        try { dc.send(new Uint8Array(bytes)); } catch { /* A newer sample will follow. */ }
      },
      close() {
        dc.onopen = dc.onclose = dc.onmessage = null;
        dc.close();
      },
    };
  } catch {
    // The game can send positions in its reliable snapshots.
  }
}
