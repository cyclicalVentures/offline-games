import type { Pose } from './layout';
import { TICK_RATE, turnBetween, wrapHeading, type RockId, type ShipId, type Tick } from './units';
import type { PoseFrame, View } from './view';

interface Track {
  sighting: number;
  samples: (Pose & { tick: Tick })[];
}
const MS = 1000 / TICK_RATE;
const KEEP = 6;

/**
 * Joins the two streams a guest receives. The reliable view alone decides which
 * ships and rocks exist and which sighting is current. Position samples only
 * move those, so a late sample cannot bring back a ship that has left your
 * sight, cross a reconnection or pull a ship backwards.
 */
export class PoseBuffer {
  private epoch = 0;
  private latest = -1;
  private tracks = new Map<ShipId | RockId, Track>();
  /** Milliseconds between local time and match time, following the quickest arrivals. */
  private offset = 0;

  /** Starts over for a new connection. */
  reset(epoch: number) {
    this.epoch = epoch;
    this.latest = -1;
    this.tracks.clear();
  }

  /** Call with every new view. Its poses count as samples too. */
  sync({ tick, ships, rocks }: Pick<View, 'tick' | 'ships' | 'rocks'>, now: number) {
    for (const id of this.tracks.keys()) if (!ships[id] && !rocks[id]) this.tracks.delete(id);
    for (const bodies of [ships, rocks])
      for (const [key, body] of Object.entries(bodies)) {
        const id = Number(key);
        if (this.tracks.get(id)?.sighting !== body.sighting)
          this.tracks.set(id, { sighting: body.sighting, samples: [] });
        this.add(id, body.sighting, body.at, body);
      }
    this.follow(tick, now);
  }

  /** Returns false for a frame from another connection or one that arrived out of order. */
  accept(frame: PoseFrame, now: number): boolean {
    if (frame.epoch !== this.epoch || frame.tick <= this.latest) return false;
    this.latest = frame.tick;
    for (const [id, sighting, x, y, heading] of frame.poses)
      this.add(id, sighting, frame.tick, { x, y, heading });
    this.follow(frame.tick, now);
    return true;
  }

  private add(id: ShipId | RockId, sighting: number, tick: Tick, { x, y, heading }: Pose) {
    const track = this.tracks.get(id);
    if (!track || track.sighting !== sighting) return;
    const last = track.samples.at(-1);
    if (last && tick <= last.tick) return;
    track.samples.push({ x, y, heading, tick });
    if (track.samples.length > KEEP) track.samples.shift();
  }

  private follow(tick: Tick, now: number) {
    const sample = now - tick * MS;
    // A pause or a long stall shifts match time. Otherwise drift slowly
    // towards late arrivals and at once towards early ones.
    if (Math.abs(sample - this.offset) > 5 * MS) this.offset = sample;
    else this.offset = Math.min(sample, this.offset + (sample - this.offset) * 0.05);
  }

  /** Match time to draw at `now`, one and a half ticks behind the newest arrival. */
  time(now: number): number {
    return (now - this.offset) / MS - 1.5;
  }

  /** Where to draw a ship or a rock, or null if there is none. */
  at(id: ShipId | RockId, now: number): Pose | null {
    const samples = this.tracks.get(id)?.samples;
    if (!samples?.length) return null;
    const t = this.time(now);
    let i = samples.length - 1;
    while (i > 0 && samples[i].tick > t) i--;
    const a = samples[i],
      b = samples[i + 1];
    if (!b || t <= a.tick) return { x: a.x, y: a.y, heading: a.heading };
    const part = (t - a.tick) / (b.tick - a.tick);
    return {
      x: a.x + (b.x - a.x) * part,
      y: a.y + (b.y - a.y) * part,
      heading: wrapHeading(a.heading + turnBetween(a.heading, b.heading) * part),
    };
  }
}
