import { GOODS, type View } from '../../../src/games/belt-foundry/shared';
import type { ColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import { apply, cargoFor, model, plan, root, trip } from '../../../src/games/belt-foundry/core/rivals/colony/plan';
import { program } from '../../../src/games/belt-foundry/core/rivals/colony/program';
import { read } from '../../../src/games/belt-foundry/core/rivals/colony/read';
import { colonySurvey } from '../../../src/games/belt-foundry/core/rivals/colony/survey';

const W = GOODS.indexOf('water');
/** Why a rival does or does not carry water at this moment, in the words of its own planner. */
export function why(view: View, mind: ColonyMind, ends: number) {
  const s = colonySurvey(view, mind);
  if (!s) return null;
  const left = (ends - view.tick) / 10;
  const facts = read(view, mind, s.ship, s, left);
  const m = model(facts, program(facts));
  const n = root(m);
  const best = plan(m, mind.colony.pace);
  const bid = facts.colony?.bids.water ?? [];
  const asks = facts.asks.water;
  const cargo = cargoFor(m, n);
  // A trip with nothing but as much water as goes in, at the prices of now.
  const room = Math.max(0, facts.ship.size - 1) * 5;
  const sold = asks.reduce((k, [, q]) => k + q, 0);
  const near = facts.stations.map((at, i) => ({ i, t: trip(m, n, at) })).sort((a, b) => a.t - b.t)[0].i;
  const empty = { ...n, have: GOODS.map(() => 0) };
  let k = Math.min(room, sold);
  let trips = null as null | { units: number; cash: number; seconds: number };
  for (; k >= 5; k -= 5) {
    const loaded = apply(m, empty, { do: 'load', station: near, goods: { water: k } });
    const there = loaded && apply(m, loaded, { do: 'land' });
    if (there) {
      trips = { units: k, cash: Math.round(there.cash / 100), seconds: Math.round(there.t) };
      break;
    }
  }
  const reason =
    !facts.buys ? 'gave up buying for a while'
    : !asks.length ? 'none on offer at the exchange'
    : cargo?.water ? (best?.acts.some((a) => a.do === 'load' && a.goods.water) ? 'plans to carry it' : 'thought of it, something else pays more')
    : !bid.length ? 'the colony asks for none now'
    : bid[0][0] <= asks[0][0] * 1.15 ? 'bid not 15 % above the exchange'
    : facts.ship.size - n.have.reduce((sum, h, i) => sum + Math.ceil(h / (i === W || GOODS[i] === 'food' ? 5 : 20)), 0) - 1 < 1 ? 'no free slot'
    : cargo ? 'other goods fill the holds better'
    : 'other';
  return { reason, act: best?.acts.map((a) => a.do).join('>') ?? 'nothing', gain: best && Math.round(best.gain / 100), seconds: best && Math.round(best.seconds), pace: Math.round(mind.colony.pace * 6) / 10, bid: (bid[0]?.[0] ?? 0) / 100, wants: bid.reduce((a, [, q]) => a + q, 0), ask: (asks[0]?.[0] ?? 0) / 100, sold, room, trip: trips };
}
