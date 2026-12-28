import type { Placed } from '../shared';
import { emptyTrip } from './empty-trip';

// Only the module layout crosses this boundary. No live match, store or network.
self.onmessage = ({ data }: MessageEvent<Placed[]>) => {
  self.postMessage(emptyTrip(data, performance.now() + 6000));
};
