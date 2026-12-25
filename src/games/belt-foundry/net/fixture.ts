import type { MatchOptions } from '../shared';
import { ManualClock } from './clock';
import { HostSession } from './host';
import { MemoryStore } from './store';

/**
 * A real match on a clock you turn by hand. The same options and commands give
 * the same match every time, so interface tests can rely on exact numbers.
 */
export async function openFixture(options: Partial<MatchOptions> = {}) {
  const clock = new ManualClock();
  const session = new HostSession('fixture', 'Kenneth', new MemoryStore(), clock);
  session.configure({ seed: 7, ...options });
  await session.start();
  return {
    session,
    /** Runs the match for this many ticks, ten to a second. */
    advance: (ticks: number) => clock.advance(ticks * 100),
    now: () => clock.now(),
  };
}
