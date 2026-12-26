import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Link } from '../src/net/link';
import { pairingAir } from '../src/transport/wifi/acoustic';

afterEach(() => vi.useRealTimers());
/** The two channels of one phone, without a speaker. */
function twoChannels() {
  const sent: number[] = [];
  let listening: number[] = [];
  const state = { arriving: -1, loud: -1 };
  const link = {
    onFrame: null as Link['onFrame'],
    listen: (channels: number[]) => void (listening = channels),
    send: async (_: Uint8Array, channel: number) => void sent.push(channel),
    arriving: (channel: number) => state.arriving === channel,
    loud: (channel: number) => state.loud === channel,
  };
  return { link, sent, state, listening: () => listening };
}
const word = new Uint8Array([1]);

describe('the channel for pairing by sound', () => {
  it('is the common one alone when nothing else was saved', async () => {
    const { link, sent, listening } = twoChannels();
    const air = pairingAir(link, 1);
    air.listen([0]);
    for (let i = 0; i < 4; i++) await air.send(word, 0);
    expect(listening()).toEqual([0]);
    expect(sent).toEqual([0, 0, 0, 0]);
  });
  it('takes turns between the common and the saved one until somebody is heard, then stays there', async () => {
    vi.useFakeTimers();
    const { link, sent, listening } = twoChannels();
    const air = pairingAir(link, 2);
    const heard: number[] = [];
    air.onFrame = (_, channel) => heard.push(channel);
    air.listen([0]);
    expect(listening()).toEqual([0, 1]);
    for (let i = 0; i < 4; i++) await air.send(word, 0);
    expect(sent.splice(0)).toEqual([0, 1, 0, 1]);
    link.onFrame!(word, 1);
    expect(heard).toEqual([0]);
    for (let i = 0; i < 3; i++) await air.send(word, 0);
    expect(sent.splice(0)).toEqual([1, 1, 1]);
    link.onFrame!(word, 0);
    await air.send(word, 0);
    expect(sent.splice(0)).toEqual([0]);
    vi.advanceTimersByTime(31000);
    for (let i = 0; i < 2; i++) await air.send(word, 0);
    expect(sent.sort()).toEqual([0, 1]);
  });
  it('notices a message on either channel and can be closed', () => {
    const { link, state, listening } = twoChannels();
    const air = pairingAir(link, 2);
    air.listen([0]);
    expect([air.arriving(0), air.loud(0)]).toEqual([false, false]);
    state.arriving = state.loud = 1;
    expect([air.arriving(0), air.loud(0)]).toEqual([true, true]);
    air.listen([]);
    expect(listening()).toEqual([]);
  });
});
