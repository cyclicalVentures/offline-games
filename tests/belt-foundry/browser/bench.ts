/** Puts the real sessions on a page so a script can play with them. Never part of the game. */
import * as net from '../../../src/games/belt-foundry/net';
import type { BeltSession } from '../../../src/games/belt-foundry/shared';

const belt = {
  ...net,
  session: null as BeltSession | null,
  views: 0,
  /** Milliseconds from an order to its answer. */
  answers: [] as number[],
  async open(options: Parameters<typeof net.openSession>[0]) {
    const session = await net.openSession(options);
    session.subscribe((change) => change === 'view' && belt.views++);
    belt.session = session;
  },
};
Object.assign(window, { belt });
export type Belt = typeof belt;
