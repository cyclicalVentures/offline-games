/** Lends the copied 0.10.0 exchange the speaker of a phone in the test room. */
import type { Link } from '../src/net/link';
import type { Speaker } from './sound-room';

let next: Speaker | undefined;
/** The next radio that is made belongs to this phone. */
export function lend(speaker: Speaker) {
  next = speaker;
}
export class Radio {
  readonly speaker = next!;
  onInterrupted?: () => void;
  async start() {
    await new Promise((resolve) => setTimeout(resolve, 200));
    this.speaker.start();
  }
  async stop() {
    this.speaker.stop();
  }
}
export class AcousticLink {
  constructor(private radio: Radio) {}
  set onFrame(call: Link['onFrame']) {
    this.radio.speaker.onFrame = call;
  }
  listen(_channels: number[]) {}
  send: Link['send'] = (...message) => this.radio.speaker.send(...message);
  airtimeMs: Link['airtimeMs'] = (...frame) => this.radio.speaker.airtimeMs(...frame);
  close() {
    this.radio.speaker.onFrame = null;
  }
}
