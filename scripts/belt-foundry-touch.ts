/** Real touch input for both engines. Playwright itself only offers a tap.
 *
 * Chromium takes touch points over its DevTools protocol and scrolls, cancels and
 * captures like a phone. WebKit's own automation protocol has the same command,
 * `Input.dispatchTouchEvent`. The events are then made by WebKit itself, with the
 * implicit capture of a touch, but the Linux build has no finger scrolling: it never
 * takes a touch over and so never sends `pointercancel`. `claims` below adds that part. */
import type { Page } from 'playwright-core';
import type { Cell } from '../src/games/belt-foundry/shared';
import { HOLD } from '../src/games/belt-foundry/ui/manipulate';

type Kind = 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel';
type Dot = Cell & { id: number };
interface Wire {
  send(name: string, params: unknown): Promise<unknown>;
}

export interface Fingers {
  /** Puts fingers down, all at once. */
  down(...at: Cell[]): Promise<void>;
  /** Slides every finger to its new place in small steps. */
  slide(to: Cell | Cell[], steps?: number): Promise<void>;
  /** Puts a finger down and leaves it there until it paints. */
  rest(at: Cell): Promise<void>;
  /** Rests first, and paints from there. */
  paint(...way: Cell[]): Promise<void>;
  /** One more finger comes down while the others stay. */
  join(at: Cell): Promise<void>;
  /** One finger goes up, by its number, the others stay. */
  lift(id: number): Promise<void>;
  up(): Promise<void>;
  /** The browser or the phone takes the touch away: a call, a system gesture, scrolling. */
  lose(): Promise<void>;
  drag(...way: Cell[]): Promise<void>;
}
export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What a phone does with a finger that starts on something it may scroll. Once the finger moved
 * about ten points it decides, once for the whole touch: if it moved more up or down than sideways
 * and `touch-action` allows that, the page gets `pointercancel` and the list scrolls. This follows
 * the documented behaviour and Chromium. A real iPhone may take slanted drags over more eagerly. */
async function claims(p: Page, from: Cell, to: Cell) {
  return p.evaluate(
    ([from, to]) => {
      if (Math.abs(to.y - from.y) <= Math.abs(to.x - from.x)) return false;
      for (let e = document.elementFromPoint(from.x, from.y); e; e = e.parentElement) {
        const { touchAction, overflowY } = getComputedStyle(e);
        if (touchAction === 'none' || touchAction === 'pan-x') return false;
        if (/auto|scroll/.test(overflowY) && e.scrollHeight > e.clientHeight + 1) return true;
      }
      return false;
    },
    [from, to] as const,
  );
}

export async function fingers(p: Page): Promise<Fingers> {
  const chromium = p.context().browser()!.browserType().name() === 'chromium';
  let wire: Wire;
  if (chromium) wire = (await p.context().newCDPSession(p)) as unknown as Wire;
  else {
    // The page object of the client leads to the one that holds the connection.
    const inside = p as unknown as { _connection: { toImpl(p: Page): { delegate: { _pageProxySession: Wire } } } };
    wire = inside._connection.toImpl(p).delegate._pageProxySession;
  }
  let dots: Dot[] = [];
  let start: Cell[] = [];
  let decided = false;
  let scrolling = false;
  const send = (type: Kind, points: Dot[]) =>
    wire.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: chromium ? points : points.map((d) => ({ id: d.id, x: Math.round(d.x), y: Math.round(d.y) })),
    });
  const hand: Fingers = {
    async down(...at) {
      dots = at.map((c, id) => ({ x: c.x, y: c.y, id }));
      start = at;
      decided = chromium || at.length > 1;
      scrolling = false;
      await send('touchStart', dots);
    },
    async slide(to, steps = 10) {
      const goal = Array.isArray(to) ? to : [to];
      const from = dots;
      for (let i = 1; i <= steps; i++) {
        dots = from.map((d, k) => ({ id: d.id, x: d.x + ((goal[k].x - d.x) * i) / steps, y: d.y + ((goal[k].y - d.y) * i) / steps }));
        if (!decided && Math.hypot(dots[0].x - start[0].x, dots[0].y - start[0].y) >= 10) {
          decided = true;
          scrolling = await claims(p, start[0], dots[0]);
          if (scrolling) await send('touchCancel', dots);
        }
        if (scrolling)
          await p.evaluate(
            ([at, by]) => {
              for (let e = document.elementFromPoint(at.x, at.y); e; e = e.parentElement)
                if (/auto|scroll/.test(getComputedStyle(e).overflowY)) return e.scrollBy(0, by);
            },
            [start[0], -(goal[0].y - from[0].y) / steps] as const,
          );
        else await send('touchMove', dots);
        await wait(12);
      }
    },
    async join(at) {
      const finger = { ...at, id: Math.max(...dots.map((d) => d.id)) + 1 };
      dots = [...dots, finger];
      decided = true;
      await send('touchStart', chromium ? dots : [finger]);
    },
    async lift(id) {
      const gone = dots.filter((d) => d.id === id);
      dots = dots.filter((d) => d.id !== id);
      await send('touchEnd', chromium ? dots : gone);
    },
    async rest(at) {
      await hand.down(at);
      await wait(HOLD + 150);
    },
    async paint(first, ...way) {
      await hand.rest(first);
      for (const next of way) await hand.slide(next);
      await hand.up();
    },
    async up() {
      if (!scrolling) await send('touchEnd', chromium ? [] : dots);
      dots = [];
      // Give the browser time to end the touch before the next one.
      await wait(350);
    },
    async lose() {
      if (!scrolling) await send('touchCancel', chromium ? [] : dots);
      dots = [];
      await wait(120);
    },
    async drag(first, ...way) {
      await hand.down(first);
      for (const next of way) await hand.slide(next);
      await hand.up();
    },
  };
  return hand;
}
