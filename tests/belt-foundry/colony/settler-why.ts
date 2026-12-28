/**
 * node --import tsx tests/belt-foundry/colony/settler-why.ts seed=1 seat=1 minutes=30 from=12 to=30 set=...
 *
 * `seat=0,1,2,3` asks several. What one rival thinks of a trip with people at every full minute, next to what it does instead. It asks the same planner
 * with a copy of its mind, so asking changes nothing in the match.
 */
import { step } from '../../../src/games/belt-foundry/core/step';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { apply as does, earns, goOn, model, options, outlook, plan, provisions, root, trip } from '../../../src/games/belt-foundry/core/rivals/colony/plan';
import { FRESH } from '../../../src/games/belt-foundry/core/rivals/colony/people';
import { GOODS, stackSize } from '../../../src/games/belt-foundry/shared';
import { program } from '../../../src/games/belt-foundry/core/rivals/colony/program';
import { read } from '../../../src/games/belt-foundry/core/rivals/colony/read';
import { colonySurvey } from '../../../src/games/belt-foundry/core/rivals/colony/survey';
import type { ColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import { colonyMatch } from './fixture';
import { apply } from './reserve-knobs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split(/=(.*)/s)));
const { seed = '1', minutes = '30', seat = '0', from = '10', to = minutes, set = '', seats = '4', every = '1' } = args;
apply(set);
const state = colonyMatch({ seed: Number(seed), minutes: Number(minutes) as 30, players: Array.from({ length: Number(seats) }, (_, i) => ({ name: 'Company ' + (i + 1), human: false })) });
const cr = (cents: number) => Math.round(cents / 100);
const name = (a: { do: string }) => Object.entries(a).map(([, v]) => (typeof v === 'object' ? Object.entries(v as object).map(([g, n]) => g + n).join('/') : v)).join(' ');
while (!state.result) {
  step(state);
  if (state.tick % (600 * Number(every)) || state.tick < Number(from) * 600 || state.tick > Number(to) * 600) continue;
  for (const me of seat.split(',').map(Number)) ask(me);
}
function ask(me: number) {
  const mind = structuredClone(state.corps[me].mind) as ColonyMind;
  const view = viewFor(state, me);
  const s = colonySurvey(view, mind);
  if (!s) return;
  const left = (view.colony!.clock.ends - view.tick) / 10;
  const facts = read(view, mind, s.ship, s, left);
  const m = model(facts, program(facts));
  const c = mind.colony;
  const best = plan(m, c.pace);
  // The best row that begins with taking people aboard, gone on with to the end.
  const trips = options(m, root(m)).filter((a) => a.do === 'board').map((a) => {
    const on = does(m, root(m), a);
    const off = on && does(m, on, { do: 'land' });
    const p = off && { gain: off.cash - off.used, t: off.t };
    return `${name(a)}: ${on ? 'aboard after ' + Math.round(on.t) + ' s' : 'cannot board'}${p ? `, there after ${Math.round(p.t)} s with ${cr(p.gain)} cr, health ${Math.round(on!.party.health)}` : on ? ', cannot land' : ''}`;
  });
  const care = facts.ship.care;
  // Why it cannot take anybody aboard, in the order in which the planner asks.
  const why = facts.colony && facts.stations.map((at, i) => {
    const n = { ...root(m), x: at.x, y: at.y };
    const way = trip(m, n, facts.colony!);
    const people = Math.min(care.beds, care.air, at.waiting);
    const need = people && provisions(m, n, { n: people, ...FRESH }, way * 1.2 + 12, true, at.lying);
    const used = n.have.reduce((sum, k, g) => sum + Math.ceil(k / stackSize(GOODS[g])), 0);
    return `${i}: way ${Math.round(way)} s, ${people} people, provisions ${need ? need.food + ' food ' + need.water + ' water' : need}, slots ${used}/${facts.ship.size}, on sale ${facts.asks.water.reduce((k, [, q]) => k + q, 0)} water ${facts.asks.food.reduce((k, [, q]) => k + q, 0)} food`;
  });
  console.log(
    `seat ${me} ${(state.tick / 600).toFixed(0)}' ${name(c.job?.act ?? { do: '-' })}/${c.job?.stage ?? ''} cash ${cr(facts.cash)} pace ${cr(c.pace * 60)}/min beds ${care.beds} air ${care.air} hold ${facts.ship.slots}/${facts.ship.size} bots ${Object.values(view.bots).length} fares ${facts.colony?.fares.slice(0, 2).map(([p, n]) => cr(p) + 'x' + Math.round(n))} waiting ${facts.stations.map((x) => x.waiting)} shy ${c.shy > state.tick} party ${facts.party.n}`,
    `\n    chosen ${c.chosen.filter((n) => !s.done.has(n))} ghosts ${Object.keys(s.ship.ghosts).length} lacks ${JSON.stringify(s.lacks)} later ${Object.entries(c.later).filter(([, t]) => t > state.tick).map(([n]) => n)}`,
    `\n    best ${best ? best.acts.map(name).join(' > ') + ` gain ${cr(best.gain)} in ${Math.round(best.seconds)} s, score ${cr(best.score)}` : 'nothing'}`,
    `\n    ${trips.join('\n    ') || 'no trip with people to think of'}`,
    `\n    ${why?.join(' | ')} thrust ${Math.round(facts.ship.handling.ahead)} mass ${Math.round(facts.ship.handling.mass)}`,
    `\n    yard ${Object.entries(c.yard).map(([k, v]) => k + ' ' + cr(v))}`,
  );
}
void [earns, goOn, outlook];
