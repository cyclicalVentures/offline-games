import { GOODS, type Good, type Stock, type View } from '../../../src/games/belt-foundry/shared';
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
  // The trip that its planner has in mind, from the nearest exchange: what it brings and how long it takes until the ship is back.
  const near = facts.stations.map((at, i) => ({ i, t: trip(m, n, at) })).sort((a, b) => a.t - b.t)[0].i;
  const goods = Object.fromEntries((Object.entries(cargo ?? {}) as [Good, number][]).filter(([g]) => g === 'water' || g === 'ice')) as Stock;
  const carries = Object.keys(goods).length > 0;
  const loaded = carries ? apply(m, n, { do: 'load', station: near, goods }) : null;
  const there = loaded && apply(m, loaded, { do: 'land' });
  const back = there && trip(m, there, facts.stations[near]);
  const trips = there && { goods, cash: Math.round(there.cash / 100), seconds: Math.round(there.t + back!), perMinute: Math.round((there.cash / 100 / (there.t + back!)) * 60) };
  const sold = asks.reduce((k, [, q]) => k + q, 0);
  const ice = facts.asks.ice.reduce((k, [, q]) => k + q, 0);
  const plans = best?.acts.some((a) => (a.do === 'load' && (a.goods.water || a.goods.ice)) || (a.do === 'land' && n.have[W] > 9));
  const reason =
    plans ? 'plans to bring it'
    : carries && !trips ? 'would come too late or cannot pay for the load'
    : carries ? 'thought of it, something else pays more'
    : !facts.buys ? 'gave up buying for a while'
    : facts.cash < 5000 ? 'has no money for a load'
    : facts.ship.size - n.have.reduce((sum, h, i) => sum + Math.ceil(h / (i === W || GOODS[i] === 'food' ? 5 : 20)), 0) - 1 < 1 ? 'no free slot'
    : !sold && !ice ? 'neither water nor ice on offer at the exchange'
    : !facts.colony?.needs && !bid.length ? 'the colony asks for none now'
    : cargo ? 'other goods fill the holds better'
    : 'the colony will not pay 15 % above the exchange by then';
  return { reason, act: best?.acts.map((a) => a.do).join('>') ?? 'nothing', gain: best && Math.round(best.gain / 100), seconds: best && Math.round(best.seconds), bestPerMinute: best && Math.round((best.gain / 100 / best.seconds) * 60), pace: Math.round(mind.colony.pace * 6) / 10, bid: (bid[0]?.[0] ?? 0) / 100, wants: bid.reduce((a, [, q]) => a + q, 0), ask: (asks[0]?.[0] ?? 0) / 100, sold, ice, trip: trips };
}
