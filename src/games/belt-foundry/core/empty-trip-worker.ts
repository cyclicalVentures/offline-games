import type { TripRequest } from '../shared/empty-trip';
import { emptyTrip } from './empty-trip';

// Only the layout and its room price list cross this boundary. No live match, store or network.
self.onmessage = ({ data }: MessageEvent<TripRequest>) => {
  self.postMessage(emptyTrip(data.modules, performance.now() + 6000, data.prices));
};
