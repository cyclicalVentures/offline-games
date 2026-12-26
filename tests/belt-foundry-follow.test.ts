/** When the map goes along with the ship by itself, and when it lets go. Without a browser: the camera and what a player does to it. */
import { describe, expect, it } from 'vitest';
import { sample } from './belt-foundry-fixture';
import { CELL, PRACTICE_TARGET, STARTER, TURN, pivotOf, toHull, type ModuleType, type OwnShipView, type Placed, type Pose } from '../src/games/belt-foundry/shared';
import { GUARD } from '../src/games/belt-foundry/core/rivals/guard';
import { UNARMED } from './belt-foundry/unarmed';
import { Camera, distance, type Point } from '../src/games/belt-foundry/ui/gestures';
import { Tracking, frameOf, subjectOf, wholeScale, partsOf } from '../src/games/belt-foundry/ui/tracking';

const base = Object.values(sample.ships).find((s): s is OwnShipView => s.own)!;
const hull = (modules: readonly Placed[]): OwnShipView => ({
  ...base,
  ghosts: {},
  pivot: pivotOf(modules),
  modules: Object.fromEntries(modules.map((m, i) => [i + 1, { ...Object.values(base.modules)[0], ...m }])),
});
const row = (cells: [number, number][]): Placed[] => cells.map(([x, y]) => ({ type: 'corridor' as ModuleType, rot: 0, x, y }));
const span = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Compact, long and narrow, a corner, a cross, one single room, and every ship the game brings along. */
const ships: [string, OwnShipView][] = [
  ['compact', hull(row(span(6).flatMap((x) => span(5).map((y): [number, number] => [x, y]))))],
  ['long', hull(row(span(34).flatMap((x) => span(3).map((y): [number, number] => [x, y]))))],
  ['corner', hull(row([...span(18).map((x): [number, number] => [x, 0]), ...span(17).map((y): [number, number] => [0, y + 1])]))],
  ['cross', hull(row([...span(21).map((x): [number, number] => [x, 10]), ...span(21).map((y): [number, number] => [10, y])]))],
  ['small', hull(row([[0, 0], [1, 0], [0, 1]]))],
  ...[STARTER, PRACTICE_TARGET, GUARD, UNARMED].map((b): [string, OwnShipView] => [b.name, hull(b.modules)]),
];
/** Free part of the map: a small phone, a large one with controls below, and the same beside an open panel. */
const screens = [[568, 200], [956, 330], [600, 330]] as const;

/** What a player does, picture by picture. */
class Player {
  cam = new Camera();
  tracking = new Tracking(this.cam);
  state = { follow: false };
  pose: Pose = { x: 12345, y: -6789, heading: 0 };
  now = 1000;
  steady = false;
  /** What the ship does in the time of one picture. */
  fly = () => {};
  constructor(readonly ship: OwnShipView, [wide, high]: readonly [number, number] = screens[1], heading = 0) {
    Object.assign(this.cam, { width: wide, height: high, min: 1e-6, max: 1e6 });
    this.pose.heading = heading;
    this.at(0.5);
  }
  get subject() {
    return subjectOf(this.ship, this.pose);
  }
  get whole() {
    return wholeScale(this.cam, partsOf(this.ship), this.pose.heading);
  }
  /** The ship at this size, 1 is all of it, so many pixels beside the middle. Nothing follows it. */
  at(size: number, beside: Point = { x: 0, y: 0 }) {
    const { cam, subject } = this;
    this.tracking.release(this.state);
    cam.scale = size * this.whole;
    cam.center = { x: subject.middle.x - beside.x / cam.scale, y: subject.middle.y - beside.y / cam.scale };
    this.draw();
    return this;
  }
  draw(ms = 30) {
    this.now += ms;
    this.tracking.step(this.state.follow ? this.subject.middle : undefined, this.now);
  }
  /** Two fingers, in steps, to this size. */
  pinch(size: number, move: Point = { x: 0, y: 0 }, at = this.cam.middle) {
    const factor = ((size * this.whole) / this.cam.scale) ** 0.1;
    for (let i = 0; i < 10; i++) {
      this.cam.zoom(factor, { x: at.x + (move.x * i) / 10, y: at.y + (move.y * i) / 10 }, { x: at.x + (move.x * (i + 1)) / 10, y: at.y + (move.y * (i + 1)) / 10 });
      this.tracking.resizing(this.state, this.subject, !this.steady);
      this.fly();
      this.draw(16);
    }
    this.tracking.settle(this.state, this.subject, Math.hypot(move.x, move.y));
    return this;
  }
  /** One finger. */
  push(x: number, y = 0) {
    this.cam.zoom(1, { x: 0, y: 0 }, { x, y });
    this.tracking.release(this.state);
    this.draw();
    return this;
  }
  /** The free part changes, as when a panel opens. */
  screen(wide: number, high = this.cam.height) {
    const { cam } = this;
    cam.cover(cam.width - wide, cam.height - high);
    this.tracking.covered(this.state, this.subject, !this.steady);
    this.draw();
    return this;
  }
  wait(ms = 600) {
    for (let t = 0; t < ms; t += 30) this.draw();
    return this;
  }
  /** Pixels from the middle of the ship to the middle of the free part. */
  get off() {
    const { cam } = this;
    return distance(cam.project(this.subject.middle), cam.middle);
  }
  get on() {
    return this.state.follow;
  }
}

describe('the map goes along with a ship that fills the screen', () => {
  it.each(ships)('%s: zooming in takes hold of it on every screen and in every direction, zooming out lets go', (_, ship) => {
    for (const screen of screens)
      for (const heading of [0, TURN / 8, TURN / 4, Math.round(TURN * 0.7)]) {
        const p = new Player(ship, screen, heading);
        expect(p.at(1).subject && frameOf(p.cam, p.subject)).toMatchObject({ size: expect.closeTo(1, 9), seen: 1 });
        p.at(0.4).pinch(0.8);
        expect(p.on, 'not yet as large as the screen').toBe(false);
        p.pinch(1);
        expect(p.on).toBe(true);
        p.pinch(0.75).wait();
        expect(p.on, 'a little smaller is still large').toBe(true);
        expect(p.off).toBeLessThan(1e-6);
        p.pinch(0.65);
        expect(p.on).toBe(false);
        // A ship that flies away then does so.
        const before = p.cam.center;
        p.pose.x += 50 * CELL;
        p.wait();
        expect(p.cam.center).toEqual(before);
      }
  });

  it('is as large as "Center" makes it: one press on the minus lets go, and the plus after that takes hold again', () => {
    for (const [name, ship] of ships) {
      const p = new Player(ship);
      const press = (factor: number) => {
        const { seen } = frameOf(p.cam, p.subject);
        p.cam.zoom(factor);
        p.tracking.resizing(p.state, p.subject, true, seen);
        p.tracking.settle(p.state, p.subject, 0, p.subject.middle);
        p.wait(60);
        return p.on;
      };
      p.at(1);
      p.state.follow = true;
      p.tracking.jump();
      p.wait(60);
      // Both arms of the corner leave the screen one step closer up. Its middle is empty.
      expect([press(1 / 1.6), press(1.6), press(1.6), press(1 / 1.6), press(1 / 1.6)], name).toEqual([false, true, name !== 'corner', true, false]);
    }
  });

  it('a ship that flies and turns stands still on the screen', () => {
    for (const [, ship] of ships) {
      const p = new Player(ship).at(0.8).pinch(1).wait();
      for (let i = 0; i < 200; i++) {
        p.pose = { x: p.pose.x + 1.7 * CELL, y: p.pose.y - 0.9 * CELL, heading: (p.pose.heading + 7) % TURN };
        p.draw(i % 3 ? 30 : 47);
        expect(p.off).toBeLessThan(1e-6);
      }
      expect(p.on, 'turning alone changes nothing').toBe(true);
    }
  });

  it('comes to the middle smoothly, without jumping there and without going past it, also while the ship flies', () => {
    const p = new Player(ships[0][1]).at(0.8, { x: 90, y: -40 }).pinch(1);
    expect(p.on).toBe(true);
    const way = [p.off];
    expect(way[0]).toBeGreaterThan(80);
    for (let i = 0; i < 25; i++) {
      p.pose.x += 2 * CELL;
      p.draw();
      way.push(p.off);
    }
    for (let i = 1; i < way.length; i++) {
      expect(way[i]).toBeLessThanOrEqual(way[i - 1] + 1e-9);
      expect(way[i - 1] - way[i], 'no jump').toBeLessThan(way[0] * 0.35);
    }
    expect(way.at(-1)).toBeLessThan(1e-6);
    expect(p.tracking.gliding).toBe(false);
  });

  it('does not lose a fast ship under slow fingers', () => {
    const p = new Player(ships[0][1]).at(0.85);
    p.fly = () => void (p.pose.x += 0.6 * CELL);
    p.pinch(1.5);
    expect(p.on).toBe(true);
    // Until they let go of the map the ship stays where it was between them.
    expect(p.off).toBeGreaterThan(5);
    p.fly = () => {};
    p.wait();
    expect(p.off).toBeLessThan(1e-6);
  });

  it('trembling fingers at the edge do not make it take hold and let go again and again', () => {
    for (const size of [0.7, 0.8, 0.9]) {
      const p = new Player(ships[0][1]).at(size);
      let changes = 0;
      for (let i = 0; i < 40; i++) {
        const was = p.on;
        p.pinch(size * (i % 2 ? 1.06 : 0.95));
        if (p.on !== was) changes++;
      }
      expect(changes, String(size)).toBeLessThanOrEqual(1);
    }
  });
});

describe('the map lets go', () => {
  const held = (size = 1) => new Player(ships[0][1]).at(size * 0.8).pinch(size).wait();
  it('at once when it is pushed, and does not come back by itself', () => {
    const p = held();
    expect(p.on).toBe(true);
    p.push(30);
    expect(p.on).toBe(false);
    const { center } = p.cam;
    p.wait(3000).screen(600).screen(956);
    p.tracking.back(p.state, p.subject);
    p.wait();
    expect(p.on).toBe(false);
    expect(distance(p.cam.center, center) * p.cam.scale).toBeLessThan(1e-6);
    // Making it smaller is no wish to have it back, making it larger is.
    p.pinch(0.92);
    expect(p.on).toBe(false);
    p.pinch(1.1);
    expect(p.on).toBe(true);
  });
  it('when two fingers push without changing the size', () => {
    expect(held().pinch(1.01, { x: 80, y: 0 }).on).toBe(false);
    expect(held().pinch(1.1, { x: 90, y: 0 }).on, 'fingers never keep their distance exactly').toBe(false);
    expect(held().pinch(1.01, { x: 5, y: 0 }).on).toBe(true);
    expect(held().pinch(1.6, { x: 60, y: 0 }).on, 'fingers never stay in one place either').toBe(true);
  });
  it('when the window shows little of the ship and much space, and takes hold again on the way back', () => {
    // The middle of a corner is empty.
    const corner = ships.find(([name]) => name === 'corner')![1];
    const p = new Player(corner).at(0.8).pinch(1).wait();
    expect(p.on).toBe(true);
    p.pinch(2.5);
    expect(p.on).toBe(false);
    p.pinch(1.05);
    expect(p.on).toBe(true);
    // Not if the player pushed the map meanwhile.
    p.wait().pinch(2.5).push(10).pinch(1.05);
    expect(p.on).toBe(false);
  });
  it('but not close up: it holds the place the player zoomed to, while the ship flies and turns', () => {
    for (const [name, ship] of ships.filter(([name]) => !['corner', 'cross', 'small'].includes(name)))
      for (const beside of [{ x: 0, y: 0 }, { x: 60, y: -30 }]) {
        const p = new Player(ship).at(0.8).pinch(1).wait();
        const { middle } = p.cam;
        p.pinch(4, { x: 0, y: 0 }, { x: middle.x + beside.x, y: middle.y + beside.y });
        expect(p.on, name).toBe(true);
        const place = () => toHull(p.pose, ship.pivot, p.cam.center);
        p.wait(); // It may lie just outside of the hull.
        const before = place();
        for (let i = 0; i < 100; i++) {
          p.pose = { x: p.pose.x - 0.8 * CELL, y: p.pose.y + 0.5 * CELL, heading: (p.pose.heading + 11) % TURN };
          p.draw();
          expect(distance(place(), before) * p.cam.scale).toBeLessThan(0.01);
        }
        // Wide enough again, the ship itself belongs in the middle.
        p.pinch(1).wait();
        expect(p.off).toBeLessThan(1e-6);
        p.pinch(4).push(20);
        expect(p.on, 'a push lets go there as well').toBe(false);
      }
  });
  it('never takes hold of a ship that is mostly out of sight', () => {
    const p = new Player(ships[0][1]);
    p.at(0.6, { x: 430, y: 0 }).pinch(1);
    expect(frameOf(p.cam, p.subject).seen).toBeLessThan(0.5);
    expect(p.on).toBe(false);
  });
  it('while something else is selected, and takes hold again when the ship is', () => {
    const p = held();
    p.tracking.suspend(p.state, 'selection');
    p.wait(90).screen(600).screen(956);
    expect(p.on).toBe(false);
    p.tracking.back(p.state, p.subject);
    expect(p.on).toBe(true);
    p.tracking.suspend(p.state, 'selection');
    p.push(40);
    p.tracking.back(p.state, p.subject);
    expect(p.on).toBe(false);
  });
  it('while an order is given, and brings the ship back after that, even if it flew out of the window', () => {
    const p = held();
    const order = (meanwhile: () => void) => {
      p.tracking.suspend(p.state, 'order');
      p.steady = true;
      const { center } = p.cam;
      p.fly = () => {};
      p.pose.x += 60 * CELL;
      p.wait(300);
      expect(p.on).toBe(false);
      expect(p.cam.center, 'nothing moves under the finger').toEqual(center);
      meanwhile();
      p.steady = false;
      p.tracking.back(p.state, p.subject);
      p.wait(1200);
      return p.on;
    };
    expect(order(() => {})).toBe(true);
    expect(p.off).toBeLessThan(1e-6);
    expect(order(() => p.pinch(0.5)), 'made small meanwhile').toBe(false);
    p.at(0.8).pinch(1).wait();
    expect(order(() => p.push(50)), 'pushed meanwhile').toBe(false);
  });
  it('also when the ship turned meanwhile and looks smaller for that', () => {
    const wrong: string[] = [];
    for (const wide of screens)
      for (const [name, ship] of ships)
        for (const before of [0, TURN / 8, TURN / 4])
          for (let heading = 0; heading < TURN; heading += TURN / 24)
            for (const why of ['order', 'selection'] as const) {
              const p = new Player(ship, wide, before).at(0.8).pinch(1).wait();
              p.tracking.suspend(p.state, why);
              p.pose.heading = heading;
              p.wait(90);
              const { size, seen } = frameOf(p.cam, p.subject);
              p.tracking.back(p.state, p.subject);
              // Selected again, it has to be in sight. An order brings it back from anywhere.
              if (!p.on && (why === 'order' || seen > 0.6)) wrong.push(`${name} from ${(before / TURN) * 360} to ${Math.round((heading / TURN) * 360)} degrees on ${wide}, ${why}: ${size.toFixed(2)}`);
            }
    expect(wrong).toEqual([]);
  });
  it('but not if the player made it small meanwhile, or something else did', () => {
    for (const why of ['order', 'selection'] as const) {
      const p = held();
      p.tracking.suspend(p.state, why);
      p.steady = true;
      p.pinch(0.5);
      p.steady = false;
      p.tracking.back(p.state, p.subject);
      expect(p.state.follow, why).toBe(false);
      // The way to an attack shows both ships, much smaller.
      const q = held();
      q.tracking.suspend(q.state, why);
      q.cam.scale *= 0.4;
      q.tracking.back(q.state, q.subject);
      expect(q.state.follow, why).toBe(false);
    }
  });
  it('and never takes hold while the player points at a place or a target', () => {
    const p = new Player(ships[0][1]).at(0.8);
    p.steady = true;
    p.pinch(1.1);
    expect(p.on).toBe(false);
    p.steady = false;
    p.pinch(1.2);
    expect(p.on).toBe(true);
  });
});

describe('a panel beside the map', () => {
  it('leaves the ship in the middle of what is free, and it glides there', () => {
    const p = new Player(ships[0][1]).at(0.8).pinch(1).wait();
    p.cam.cover(356, 0);
    p.tracking.covered(p.state, p.subject, true);
    expect(p.on).toBe(true);
    const start = p.off;
    expect(start).toBeCloseTo(178, 6);
    p.draw();
    expect(p.off).toBeGreaterThan(start * 0.5);
    p.wait();
    expect(p.off).toBeLessThan(1e-6);
    p.screen(956).wait();
    expect(p.on).toBe(true);
    expect(p.off).toBeLessThan(1e-6);
  });
  it('that leaves too little of the ship lets go, and closing it takes hold again', () => {
    const long = new Player(ships[1][1]).at(1).pinch(1.3).wait();
    expect(long.on).toBe(true);
    long.screen(330);
    expect(long.on).toBe(false);
    long.screen(956).wait();
    expect(long.on).toBe(true);
    expect(long.off).toBeLessThan(1e-6);
  });
});
