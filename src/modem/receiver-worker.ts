import { CarrierFrames } from './carrier-frames';
import type { Demodulator, FrameResult } from './demodulator';
import type { ModemParams } from './params';
import { RateReceiver } from './rate-receiver';

export interface CaptureBlock { samples: Float32Array; endFrame: number; queued: number; dropped: number }
export type WorkerCommand =
  | {type: 'input'; port: MessagePort}
  | {type: 'configure'; revision: number; reset: boolean; rate: number; carriers: number[]; params: ModemParams; threshold: number; eqHalfTaps: number}
  | {type: 'blank'; until: number};
export type ChannelReading = Pick<Demodulator, 'receiveState' | 'busy' | 'corrPeak' | 'bandPower' | 'noiseFloor'>;
export type ReceiverReport =
  | {type: 'ready'}
  | {type: 'frame'; revision: number; frame: FrameResult; hz: number}
  | {type: 'meter'; revision: number; level: number; channels: [number, ChannelReading][]; blockMs: number; peakWorkMs: number; peakQueueMs: number; dropped: number};

const receivers = new Map<number, RateReceiver>();
const receptions = new CarrierFrames();
let rate = 48000, revision = 0, blankUntil = 0, level = 0, lastMeter = -Infinity, lastStates = '';
let peakQueueMs = 0, peakWorkMs = 0, streamMs = 0;
let lastDropped = 0;
const report = (value: ReceiverReport) => self.postMessage(value);
const deliver = (frame: FrameResult, hz: number) => report({type:'frame', revision, frame, hz});

function receive({samples, endFrame, queued, dropped}: CaptureBlock) {
  if (dropped !== lastDropped) {
    for (const receiver of receivers.values()) receiver.resetFrame();
    receptions.clear();
    lastDropped = dropped;
  }
  if (!receivers.size || endFrame - samples.length < blankUntil) return;
  const start = performance.now();
  // Outstanding transferred buffers measure backlog without comparing clocks.
  peakQueueMs = Math.max(peakQueueMs, queued * samples.length * 1000 / rate);
  streamMs = endFrame * 1000 / rate;
  let energy = 0;
  for (let i = 0; i < samples.length; i++) energy += samples[i] * samples[i];
  level = Math.max(Math.sqrt(energy / samples.length), level * 0.95);
  for (const receiver of receivers.values()) receiver.push(samples);
  for (const {frame, hz} of receptions.take(streamMs)) deliver(frame, hz);
  peakWorkMs = Math.max(peakWorkMs, performance.now() - start);
  const channels: [number, ChannelReading][] = [];
  let states = '';
  for (const [hz, receiver] of receivers) {
    const {receiveState, corrPeak, bandPower, noiseFloor} = receiver.active;
    const busy = receiver.busy || receptions.occupied(hz);
    channels.push([hz, {receiveState, corrPeak, bandPower, noiseFloor, busy}]);
    states += receiveState + Number(busy);
  }
  if (states !== lastStates || streamMs - lastMeter >= 100) {
    lastStates = states;
    lastMeter = streamMs;
    report({type:'meter', revision, channels, level, blockMs: samples.length * 1000 / rate, peakWorkMs, peakQueueMs, dropped});
  }
}

self.onmessage = ({data}: MessageEvent<WorkerCommand>) => {
  if (data.type === 'input') {
    const port = data.port;
    port.onmessage = ({data:block}: MessageEvent<CaptureBlock>) => {
      try { receive(block); }
      finally { port.postMessage(block.samples, [block.samples.buffer]); }
    };
    report({type:'ready'});
  } else if (data.type === 'blank') {
    blankUntil = data.until;
    receptions.clear();
    for (const receiver of receivers.values()) receiver.resetFrame();
  } else {
    rate = data.rate;
    revision = data.revision;
    if (data.reset) { receivers.clear(); receptions.clear(); }
    for (const hz of receivers.keys()) if (!data.carriers.includes(hz)) receivers.delete(hz);
    for (const hz of data.carriers) {
      if (receivers.has(hz)) continue;
      const receiver = new RateReceiver(rate, {...data.params, carrierHz:hz}, {threshold:data.threshold, eqHalfTaps:data.eqHalfTaps});
      receiver.onFrame = frame => {
        if (frame.ok && receivers.size > 1) receptions.add(frame, hz, streamMs);
        else deliver(frame, hz);
      };
      receivers.set(hz, receiver);
    }
    lastMeter = -Infinity;
  }
};
