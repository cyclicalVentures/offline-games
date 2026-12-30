import type { PairCode } from './signaling';
export class PeerSession {
  constructor(
    role: 'host' | 'join',
    offer: PairCode | null,
    changed: () => void,
    log: (text: string) => void,
  );
  readonly role: 'host' | 'join';
  pc: RTCPeerConnection;
  identity?: import('./identity').Verified;
  remoteAway: boolean;
  hidden: boolean;
  standby?: { ready: boolean };
  changed: () => void;
  id: string;
  stage: string;
  code: string;
  problem: string;
  readonly stopped: boolean;
  readonly ready: boolean;
  waitingForHost?: boolean;
  needCamera?: boolean;
  channel: RTCDataChannel | null;
  start(withCamera?: boolean): Promise<void>;
  acceptAnswer(packet: PairCode): Promise<void>;
  visibility(hidden: boolean): void;
  close(announce?: boolean): void;
}
