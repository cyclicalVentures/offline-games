import {expect, it} from 'vitest';
import {Demodulator, type FrameResult} from '../src/modem/demodulator';
import {modulate} from '../src/modem/modulator';
import {DEFAULT_PARAMS, profileBaud, type WireMode} from '../src/modem/params';
import {addNoise, concat, gauss, multipath, rng, silence} from './channel';

const data = Uint8Array.from({length:18}, (_,i) => i*13+5);
function decode(wave:Float32Array, rate:number, mode:WireMode, seed:number, snr:number) {
  const channel = multipath(wave, rate, [[0.0024,0.29],[0.007,0.21]]);
  const audio = concat(silence(rate,0.21), addNoise(channel,snr,seed), silence(rate,0.25));
  const receiver = new Demodulator(rate,{...DEFAULT_PARAMS,baud:profileBaud(mode)});
  let frame: FrameResult | undefined;
  receiver.onFrame = f => { if (f.ok) { expect(f.payload).toEqual(data); frame = f; } };
  receiver.push(audio);
  return frame;
}

it.each([44100,48000])('acquires slow bursts on either side of a frequency alias at %i Hz', rate => {
  const snr = rate === 48000 ? -3 : 0;
  for (const mode of ['bpsk-75','bpsk-150'] as const) {
    for (const sign of [-1,1]) for (const fraction of [0.04,0.065,0.085,0.115]) {
      const offset = sign * fraction * profileBaud(mode);
      const wave = modulate(data,rate,{...DEFAULT_PARAMS,carrierHz:DEFAULT_PARAMS.carrierHz + offset},mode);
      for (let seed = 1; seed <= 3; seed++) {
        const received = decode(wave,rate,mode,seed,snr);
        expect(received,mode+' at '+offset+' Hz offset').toBeDefined();
        expect(Math.abs(received!.freqOffsetHz-offset)).toBeLessThan(2);
      }
    }
  }
}, 30000);

it.each([44100,48000])('recovers exact packets through three in-band noise bursts at %i Hz', rate => {
  const first = rate === 48000, delivered = [0,0];
  let recovered = 0;
  for (const [index,mode] of (['qpsk','8psk-600'] as const).entries()) {
    for (let i = 1; i <= 24; i++) {
      const seed = first ? i : 100+i, rand = rng(seed);
      const wave = modulate(data,rate,DEFAULT_PARAMS,mode).map(x => 0.09*x);
      for (let j = 0; j < 3; j++) {
        const at = Math.floor(wave.length * (first ? 0.59+0.32*rand() : 0.70+0.21*rand()));
        const n = Math.floor((0.003+0.005*rand())*rate);
        const tone = DEFAULT_PARAMS.carrierHz+(rand()-0.5)*150, phase = rand()*2*Math.PI;
        for (let k = 0; k < n && at+k < wave.length; k++)
          wave[at+k] += (first ? 0.45 : 0.32)*Math.sin(Math.PI*k/n)**2*Math.sin(2*Math.PI*tone*k/rate+phase);
      }
      const frame = decode(wave,rate,mode,seed,first ? -3 : 0);
      if (frame) delivered[index]++;
      if (frame?.decodingPasses === 2) recovered++;
    }
  }
  // The original receiver delivered 2 and 4 of the 48 captures, respectively.
  expect(delivered[0]).toBeGreaterThanOrEqual(first ? 24 : 22);
  expect(delivered[1]).toBeGreaterThanOrEqual(first ? 3 : 16);
  expect(recovered).toBeGreaterThanOrEqual(first ? 25 : 34);
}, 30000);

it('keeps clean frames on the first pass and never joins the two halves of an interrupted frame', () => {
  const wave = modulate(data,48000,DEFAULT_PARAMS,'qpsk');
  expect(decode(wave,48000,'qpsk',1,14)?.decodingPasses).toBe(1);
  const receiver = new Demodulator(48000,DEFAULT_PARAMS);
  const results: FrameResult[] = [];
  receiver.onFrame = f => { if (f.ok) results.push(f); };
  const middle = Math.floor(wave.length*0.8);
  receiver.push(wave.subarray(0,middle));
  receiver.resetFrame();
  receiver.push(wave.subarray(middle));
  const rand = rng(118);
  receiver.push(Float32Array.from({length:96000}, () => 0.1*gauss(rand)));
  expect(results).toHaveLength(0);
  receiver.push(concat(silence(48000,0.2),wave,silence(48000,0.2)));
  expect(results.map(f=>f.payload)).toEqual([data]);
});
