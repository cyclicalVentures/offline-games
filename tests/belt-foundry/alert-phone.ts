/** Browser fixture. Host projections come from the duel, with the existing
 * session double recording every command the player UI tries to send. */
import { TICK_RATE, PoseBuffer, type GameMode, type View } from '../../src/games/belt-foundry/shared';
import { Bridge } from '../../src/games/belt-foundry/ui/bridge';
import { designs } from '../../src/games/belt-foundry/ui/designs';
import type { Editor } from '../../src/games/belt-foundry/ui/editor';
import { openSession } from '../belt-foundry-ui-session';
import { duel } from './alert-duel';

export async function mount(mode: GameMode, seat: number) {
  const fight = duel(mode, seat);
  const spy = await openSession({ mode: seat ? 'guest' : 'host', name: 'Pilot' });
  await spy.start();
  const session = {
    ...spy, seat, view: fight.view(), match: fight.state.match, poses: new PoseBuffer(),
    get pause() { return spy.pause && { ...spy.pause, reason: 'host' as const }; },
  };
  session.poses.sync(session.view, performance.now());
  const bridge = new Bridge(document.querySelector('.bf .stage')!, new AbortController().signal, () => {}, session);
  const show = (view: View) => {
    session.view = structuredClone(view);
    session.poses.sync(session.view, performance.now());
    bridge.refresh();
  };
  const grid = () => Reflect.get(bridge, 'editor') as Editor;
  return {
    fire: () => show(fight.fire()),
    hostPause: (on: boolean) => on ? spy.askPause() : spy.resume(),
    hostPaused: () => !!spy.pause,
    remaining: () => session.view.colony ? Math.ceil((session.view.colony.clock.ends - session.view.tick) / TICK_RATE) : null,
    sink: () => show(fight.sink()),
    selectCommand: () => grid().choose(grid().pieces.find(p => p.type === 'command')),
    pieces: () => grid().pieces,
    selected: () => bridge.id,
    saved: () => designs(),
    sent: () => Reflect.get(window, 'intentLog') as unknown[],
  };
}
declare global {
  interface Window {
    fight: Awaited<ReturnType<typeof mount>>;
  }
}
