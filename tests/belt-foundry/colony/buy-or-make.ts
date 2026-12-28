import { problems } from '../../../src/games/belt-foundry/core/audit';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { newColonyMind } from '../../../src/games/belt-foundry/core/rivals/colony/mind';
import { model, root } from '../../../src/games/belt-foundry/core/rivals/colony/plan';
import { program } from '../../../src/games/belt-foundry/core/rivals/colony/program';
import { read } from '../../../src/games/belt-foundry/core/rivals/colony/read';
import { colonySurvey } from '../../../src/games/belt-foundry/core/rivals/colony/survey';
import { manifest } from '../../../src/games/belt-foundry/core/rivals/colony/voyage';
import { shop } from '../../../src/games/belt-foundry/core/rivals/colony/yard';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { RECIPES, freeAt, quote, type Command, type FabGood, type Good, type OwnShipView, type Stock } from '../../../src/games/belt-foundry/shared';
import { colonyMatch } from './fixture';
import { along, shipAt } from './people-ships';

/**
 * A study, not a test: the same company in the same state gets the same goods once by buying them and once by making them, with real orders, bots
 * and machines. Then it says what the planner of the rivals would do, once for rooms that it builds and once for a trip to a colony that wants them.
 *   node --import tsx tests/belt-foundry/colony/buy-or-make.ts [water|steel|motor]
 */
interface Case {
  name: string;
  good: FabGood;
  n: number;
  /** What is aboard, what its machine is set up for, how many batches of that it has to finish first, and cents. */
  cargo?: Stock;
  set?: FabGood;
  queue?: number;
  cash?: number;
}
const PARTS: Stock = { steel: 16, wire: 16, control: 8 };
const CASES: Case[] = [
  { name: 'water, nothing aboard', good: 'water', n: 20 },
  { name: 'water, ice aboard', good: 'water', n: 20, cargo: { ice: 5 } },
  { name: 'steel, nothing aboard', good: 'steel', n: 36 },
  { name: 'steel, ore aboard', good: 'steel', n: 36, cargo: { iron: 36, carbon: 12 } },
  { name: 'motor, nothing aboard', good: 'motor', n: 16 },
  { name: 'motor, parts aboard', good: 'motor', n: 16, cargo: PARTS },
  { name: 'motor, parts aboard, machine set up for control', good: 'motor', n: 16, cargo: PARTS, set: 'control' },
  { name: 'motor, machine busy with 3 batches of control', good: 'motor', n: 16, cargo: { wire: 12, wafer: 12, polymer: 6 }, set: 'control', queue: 3 },
  { name: 'motor, only 450 credits', good: 'motor', n: 16, cash: 45_000 },
];
/** Minute 12 of a match that nobody played. */
const START = 7200;
const LONGEST = 4800;
const credits = (cents: number) => Math.round(cents / 100);
const entries = (goods: Stock) => Object.entries(goods) as [Good, number][];

const base = colonyMatch({ seed: 7, minutes: 30, seats: 1, humans: 1 });
while (base.tick < START) step(base);
const saved = JSON.stringify(base);

function begin({ good, cargo = {}, set, queue = 0, cash = 200_000 }: Case) {
  const state = JSON.parse(saved) as State;
  // Money comes from the colony, so that no cent appears from nowhere.
  const more = cash - state.accounts[0].cash;
  state.accounts[0].cash += more;
  state.accounts[state.colony!.town.account].cash -= more;
  const { id } = shipAt(state, 0, along(['command', 'quarters', 'reactor', 'reactor', RECIPES[good].tier === 2 ? 'fab2' : 'fab1', 'smallStorage', 'smallStorage']), cargo);
  step(state);
  const machine = Number(Object.entries(viewFor(state, 0).ships[id].modules).find(([, m]) => m.fab)![0]);
  if (set) {
    order(state, { type: 'setRecipe', ship: id, module: machine, good: set, limit: Math.max(1, queue) * RECIPES[set].output });
    for (let i = 0; i < 2; i++) step(state);
  }
  return { state, id, machine };
}
function order(state: State, command: Command) {
  const answer = perform(state, 0, command);
  if (!answer.ok) throw Error(`${command.type}: ${answer.code}`);
}
const aboard = (state: State, id: number, good: Good) => (viewFor(state, 0).ships[id] as OwnShipView).cargo.stock[good] ?? 0;

/** What it paid, and seconds until everything was aboard. */
function play(c: Case, makes: boolean): string {
  const { good, n, cargo = {}, set, queue = 0 } = c;
  const { state, id, machine } = begin(c);
  const { market } = viewFor(state, 0);
  const { inputs, output } = RECIPES[good];
  const busy = set && queue ? RECIPES[set].output * queue : 0;
  const has = (g: Good) => (busy ? (g === set ? busy : 0) : (cargo[g] ?? 0));
  const inputsFor = (batches: number): Stock => Object.fromEntries(entries(inputs).map(([g, k]) => [g, Math.max(0, k * batches - has(g))]).filter(([, k]) => k));
  const price = (goods: Stock) => entries(goods).reduce((sum, [g, k]) => ((q) => (q.left ? Infinity : sum + q.cash))(quote(market[g], 'buy', 0, k)), 0);
  let batches = Math.ceil(n / output);
  while (batches > 1 && price(inputsFor(batches)) > state.accounts[0].cash) batches--;
  const all = makes ? Math.min(n, batches * output) : n;
  const buys: Stock = makes ? inputsFor(batches) : { [good]: n };
  const cash = state.accounts[0].cash,
    since = state.tick;
  for (const [g, qty] of entries(buys)) order(state, { type: 'placeOrder', kind: 'market', side: 'buy', good: g, station: 0, qty, limit: null, stop: null, maxSpend: null });
  let waits = makes;
  while (state.tick < since + LONGEST && aboard(state, id, good) < all) {
    if (waits && (!busy || aboard(state, id, set!) >= busy)) {
      order(state, { type: 'setRecipe', ship: id, module: machine, good, limit: all });
      waits = false;
    }
    for (let i = 0; i < 20; i++) step(state);
    const view = viewFor(state, 0);
    if (Object.values(view.me.transfers).some((t) => t.state === 'moving' && t.from === 'depot')) continue;
    const free = freeAt(view, 0);
    const goods = Object.fromEntries(entries(buys).map(([g]) => [g, free[g] ?? 0]).filter(([, k]) => k)) as Stock;
    if (Object.keys(goods).length) order(state, { type: 'transfer', from: 'depot', to: id, goods });
  }
  const wrong = problems(state);
  if (wrong.length) throw Error(wrong.join('; '));
  const got = aboard(state, id, good);
  const paid = `${credits(cash - state.accounts[0].cash)} credits`;
  return got < all ? `only ${got} of ${n} for ${paid}` : `${all < n ? `${all} of ${n} for ` : ''}${paid} in ${Math.round((state.tick - since) / 10)} s`;
}
/** What the rivals would do in that state. */
function plans(c: Case) {
  const { state, id } = begin(c);
  const view = viewFor(state, 0);
  const mind = newColonyMind('search');
  mind.ship = id;
  Object.assign(mind.colony, { chosen: [], site: 0 });
  const s = colonySurvey(view, mind)!;
  const seen = read(view, mind, s.ship, s, 1080);
  // Somebody at the colony pays three times what the exchange asks.
  const price = quote(view.market[c.good], 'buy', 0, 3).worst! * 3;
  const facts = { ...seen, colony: { ...seen.colony!, needs: undefined, bids: { [c.good]: [[price, c.n]] } } } as typeof seen;
  const m = model(facts, program(facts));
  const { goods, makes } = manifest(m, root(m), 0, 0, 3);
  const [first] = s.steps;
  const orders = shop({ ...s, steps: [{ ...first, step: { ...first.step, name: 'a room' }, bill: { [c.good]: c.n } }] });
  const own = entries(c.cargo ?? {}).reduce((sum, [g, k]) => sum + quote(view.market[g], 'sell', 0, k).cash, 0);
  return {
    own: own ? `, with goods aboard that would sell for ${credits(own)} credits` : '',
    rooms: orders.flatMap((o) => (o.type === 'placeOrder' ? [`${o.qty} ${o.good} for ${credits(o.maxSpend!)} credits`] : [])).join(', ') || 'nothing',
    trip: `${entries(goods).map(([g, k]) => `${k} ${g}`).join(', ') || 'nothing'}${makes.length ? `, and makes ${makes.map((k) => `${k.n} ${k.good}`).join(', ')}` : ''}`,
  };
}

const wanted = process.argv[2] ?? '';
for (const c of CASES.filter(({ name }) => name.startsWith(wanted))) {
  const { own, rooms, trip } = plans(c);
  console.log(`${c.name}: ${c.n} needed\n  bought: ${play(c, false)}\n  made:   ${play(c, true)}${own}\n  planner, for a room: buys ${rooms}\n  planner, for a trip: buys ${trip}`);
}
