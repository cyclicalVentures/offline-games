import type { Player } from '../../contract';
import { fnv1a } from '../../state-hash';
import {
  allViewers,
  blankVessel,
  crewAt,
  HOME_BERTHS,
  FLAGSHIP_BERTHS,
  HULLS,
  isOutpost,
  isIsland,
  rubyText,
  LENGTHS,
  orderTurn,
  ownVessels,
  PATHS,
  SYSTEMS,
  type Bot,
  type FleetEvent,
  type Options,
  type Order,
  type Report,
  type Ship,
  type State,
  type Vessel,
} from './model';
import { deployMiners, settleRubies, takeRubies } from './rubies';
import { first, battle } from './combat';
import { makeMap, routesFrom, vesselLegs } from './map';
import { generator, plan, production } from './planning';
import { buildPrice, FLEET, HULL_PATH, scrapValue, UPGRADES, upgradePrice, vesselNoun } from './upgrades';
import { canSee, frame, observe, viewers } from './visibility';
import { defaultOrders, firstMate } from './mate';

const empty = (): State => ({
  seed: 0,
  length: 'standard',
  round: 1,
  voyage: 1,
  campaign: false,
  done: false,
  ships: [],
  vessels: [],
  bots: [],
  places: [],
  edges: [],
  keeper: null,
  history: [],
  previous: [],
  readings: [],
});
const names = [
  'Pip',
  'Mica',
  'Rivet',
  'Tack',
  'Bolt',
  'Spar',
  'Kip',
  'Clank',
  'Spool',
  'Finn',
  'Patch',
  'Axle',
  'Pearl',
  'Sprocket',
  'Puck',
  'Crank',
];
function addBot(s: State, at: Bot['at'], idAt: number) {
  const id = (s.bots.at(-1)?.id ?? -1) + 1;
  s.bots.push({
    id,
    name: names[id % names.length] + (id >= names.length ? ' ' + (1 + Math.floor(id / names.length)) : ''),
    at,
    idAt,
  });
}
function launch(s: State, slot: number, kind: Vessel['kind']) {
  let id = slot * 6;
  while (s.vessels.some(v => v.id === id)) id++;
  s.vessels.push({
    id,
    slot,
    site: s.ships[slot].home,
    kind,
    rubies: 0,
    damage: null,
  });
}
function openVoyage(players: Player[], opts: Options, voyage: number, previous: State['previous']): State {
  const length = opts.length ?? 'standard',
    seed = opts.seed ?? 1,
    s: State = {
      ...empty(),
      ...makeMap(players.length, voyage),
      seed,
      length,
      voyage,
      previous,
      campaign: !!opts.campaign,
    };
  for (const p of players) {
    const hull = opts.hulls?.[p.slot] ?? 'gunboat',
      levels = Object.fromEntries(
        PATHS.map((key) => [key, Number(HULL_PATH[hull] === key)]),
      ) as Ship['levels'];
    const home = s.places.find((x) => x.kind === 'home' && x.owner === p.slot)!.id;
    s.ships.push({
      slot: p.slot,
      name: p.name,
      hull,
      home,
      site: home,
      levels,
      damage: {},
      titanium: 60,
      energy: 50,
      rubies: 0,
      vault: 0,
      account: { taken: 0, lost: 0, spent: 0, mined: 0, delivered: 0 },
      hits: 0,
      received: 0,
      subHits: 0,
    });
    for (let i = 0; i < 4; i++) addBot(s, 'flagship', p.slot);
    launch(s, p.slot, 'landing');
  }
  for (const p of s.places)
    for (let i = 0; i < ([0, 2, 2, 1][p.id % 10] ?? 0); i++) if (isOutpost(p)) addBot(s, 'place', p.id);
  s.readings = players.map(() => players.map(() => null));
  s.history = [players.map(() => 0)];
  observe(s);
  return s;
}
export class FleetGame {
  state: State = empty();
  reports: Report[] = [];
  get ships() {
    return this.state.ships;
  }
  get done() {
    return this.state.done;
  }
  get turn() {
    return orderTurn(this.state);
  }
  reset() {
    this.state = empty();
    this.reports = [];
  }
  start(players: Player[], opts: Options = {}) {
    if (
      players.length < 2 ||
      players.length > 4 ||
      players.some((p, i) => p.slot !== i) ||
      !(opts.length === undefined || opts.length in LENGTHS) ||
      opts.hulls?.some((h) => !HULLS.includes(h))
    )
      throw new Error('Choose two to four captains and a game length.');
    this.reset();
    this.state = openVoyage(players, opts, 1, []);
  }
  renamePlayer(slot: number, name: string) {
    const s = this.state;
    if (s.ships[slot]) s.ships[slot].name = name;
    for (const row of s.readings) if (row[slot]) row[slot]!.ship.name = name;
  }
  idle(slot: number): Order {
    return {
      turn: this.turn,
      path: [],
      crane: 'off',
      fire: null,
      crew: 0,
      vessels: ownVessels(this.state, slot).map(blankVessel),
      fixSystems: [],
      fixVessels: [],
      builds: [],
      upgrade: null,
    };
  }
  draft(slot: number) {
    return defaultOrders(this, slot);
  }
  routes(slot: number, vesselId?: number) {
    const s = this.state,
      ship = s.ships[slot],
      v = s.vessels.find((v) => v.id === vesselId && v.slot === slot);
    if (!ship || (vesselId !== undefined && !v)) return [];
    return routesFrom(s, slot, v?.site ?? ship.site, v ? vesselLegs(s, v) : 2, !v);
  }
  preview(slot: number, o: Order) {
    return plan(this.state, slot, o).preview;
  }
  suggest(slot: number) {
    return firstMate(this, slot);
  }
  visible(slot: number, v: Vessel) {
    return canSee(this.state, slot, v);
  }
  reading(viewer: number, slot: number) {
    return this.state.readings[viewer]?.[slot] ?? null;
  }
  ports(slot: number) {
    return this.state.places.filter((p) => isOutpost(p) && p.owner === slot).length;
  }
  private voyageRank(a: number, b: number) {
    return this.ships[b].vault - this.ships[a].vault || this.ports(b) - this.ports(a);
  }
  private voyageWinners() {
    const ranks = this.ships.map((sh) => sh.slot).sort((a, b) => this.voyageRank(a, b));
    return ranks.filter((slot) => this.voyageRank(slot, ranks[0]) === 0);
  }
  campaignRecord(slot: number) {
    return {
      wins:
        this.state.previous.filter((v) => v.winners.includes(slot)).length +
        Number(this.done && this.voyageWinners().includes(slot)),
      delivered: this.state.previous.reduce(
        (sum, v) => sum + v.delivered[slot],
        this.ships[slot].account.delivered,
      ),
    };
  }
  private rank(a: number, b: number) {
    if (!this.done || !this.state.campaign) return this.voyageRank(a, b);
    const left = this.campaignRecord(a),
      right = this.campaignRecord(b);
    return right.wins - left.wins || right.delivered - left.delivered;
  }
  standings() {
    return this.ships.map((sh) => sh.slot).sort((a, b) => this.rank(a, b) || a - b);
  }
  winners() {
    if (!this.done) return [];
    const ranks = this.standings();
    return ranks.filter((i) => this.rank(i, ranks[0]) === 0);
  }
  checkpoint() {
    return structuredClone(this.state);
  }
  hash() {
    return fnv1a(new TextEncoder().encode(JSON.stringify(this.state)));
  }
  reveal(orders: Order[], archivedResult = false) {
    const s = this.state;
    if (s.done || !s.ships.length || orders.length !== s.ships.length) return false;
    const planned = orders.map((o, slot) => plan(s, slot, o));
    if (planned.some((p) => !p.preview.legal)) return false;
    const report: Report = {
      round: s.round,
      voyage: s.voyage,
      endOfVoyage: false,
      events: [],
      frames: [],
      before: frame(s),
    };
    const record = (e: Omit<FleetEvent, 'viewers'>, mask = allViewers(s)) =>
      report.events.push({ ...e, viewers: mask });
    if (s.round === LENGTHS[s.length].ceasefire + 1)
      record({ kind: 'lamp', turn: 0, text: 'Ceasefire over. Guns free.' });
    // A captain can only move their own bots. Select changes against the common pre-reveal board.
    const moved = new Map<number, Bot>();
    for (const sh of s.ships) {
      const o = orders[sh.slot],
        p = planned[sh.slot];
      sh.titanium -= p.repairCost;
      sh.energy -= p.preview.cost;
      for (const key of o.fixSystems) {
        delete sh.damage[key];
        record({
          kind: 'fix',
          turn: 0,
          slot: sh.slot,
          system: key,
          site: sh.site,
          text: sh.name + ' fixes the ' + key + '.',
        });
      }
      for (const id of o.fixVessels) {
        const v = s.vessels.find((v) => v.id === id)!;
        v.damage = null;
        record(
          {
            kind: 'fix',
            turn: 0,
            slot: sh.slot,
            vessel: id,
            site: v.site,
            text: sh.name + '’s ' + vesselNoun(v.kind) + ' is back in service.',
          },
          viewers(s, v),
        );
      }
      p.bots.forEach((b, id) => {
        if (s.bots[id].at !== b.at || s.bots[id].idAt !== b.idAt) moved.set(id, b);
      });
    }
    for (const [id, b] of moved) s.bots[id] = b;
    const sails: { slot: number; from: number; site: number; path: number[]; vessel?: number }[] = [];
    for (const sh of s.ships) {
      const o = orders[sh.slot];
      if (o.path.length) {
        const from = sh.site;
        sh.site = o.path.at(-1)!;
        sails.push({ slot: sh.slot, from, site: sh.site, path: [...o.path] });
      }
      for (const [i, v] of ownVessels(s, sh.slot).entries()) {
        const path = o.vessels[i].path;
        if (!path.length) continue;
        const from = v.site;
        v.site = path.at(-1)!;
        sails.push({ slot: sh.slot, vessel: v.id, from, site: v.site, path: [...path] });
      }
    }
    for (const move of sails) {
      const v = s.vessels.find((v) => v.id === move.vessel);
      const visibleNow = v ? viewers(s, v) : allViewers(s);
      const visibleBefore = v ? report.before.vessels.find((x) => x.id === v.id)!.viewers : allViewers(s);
      const both = visibleNow & visibleBefore,
        arrivals = visibleNow & ~visibleBefore;
      if (both)
        record(
          {
            kind: 'sail',
            turn: 0,
            ...move,
            text:
              s.ships[move.slot].name +
              (v ? '’s ' + vesselNoun(v.kind) : '’s flagship') +
              ' sails to ' +
              s.places[move.site].name +
              '.',
          },
          both,
        );
      if (arrivals && v)
        record(
          {
            kind: 'spot',
            turn: 0,
            slot: v.slot,
            vessel: v.id,
            site: v.site,
            text: FLEET[v.kind].name + ' spotted at ' + s.places[v.site].name + '.',
          },
          arrivals,
        );
    }
    report.frames.push(frame(s));
    const action = battle(
      s,
      orders,
      planned.map((p) => p.preview),
      report,
    );
    function evacuate(site: number, slot: number) {
      const ship = s.ships[slot];
      for (const b of crewAt(s, 'place', site)) {
        delete b.job;
        if (crewAt(s, 'flagship', slot).length < FLAGSHIP_BERTHS) {
          b.at = 'flagship';
          b.idAt = slot;
        } else if (crewAt(s, 'place', ship.home).length < HOME_BERTHS) {
          b.idAt = ship.home;
        } else {
          s.bots.splice(s.bots.indexOf(b), 1);
          ship.titanium += 15;
          record({ kind: 'salvage', amount: 15, resource: 'titanium', slot, turn: 5,
            text: ship.name + ' recovers 15 titanium from a bot. All berths are full.' });
        }
      }
    }
    for (const site of s.places.filter(isOutpost)) {
      const earliest = first(action.captures.filter((c) => c.site === site.id)),
        claim = earliest[0];
      if (!claim) continue;
      if (new Set(earliest.map((c) => c.slot)).size > 1) {
        record({
          kind: 'failed',
          turn: claim.time,
          site: site.id,
          text: 'Capture failed at ' + site.name + '. ' + [...new Set(earliest.map(c=>s.ships[c.slot].name))].join(' and ') + ' finished together. The flag stays put.',
        });
        continue;
      }
      const old = site.owner;
      if (old !== null) {
        if (isIsland(site)) takeRubies(s, claim.slot, old, site.pile!);
        evacuate(site.id, old);
      }
      site.owner = claim.slot;
      record({
        kind: 'capture',
        turn: claim.time,
        slot: claim.slot,
        site: site.id,
        previousOwner: old,
        amount: site.pile ?? 0,
        text: s.ships[claim.slot].name + ' captures ' + site.name + '.',
      });
    }
    const lamps = first(action.lamps);
    if (lamps.length === 1) {
      const { slot, site, time } = lamps[0],
        amount = s.places[site].pile!;
      takeRubies(s, slot, s.keeper, amount);
      if (s.keeper !== null && s.keeper !== slot) evacuate(site, s.keeper);
      record({
        kind: 'lamp',
        turn: time,
        slot,
        site,
        previousOwner: s.keeper,
        amount,
        text:
          s.ships[slot].name + ' lights the lamp' + (amount ? ' and takes ' + rubyText(amount) : '') + '.',
      });
      s.keeper = slot;
    } else if (lamps.length) {
      record({
        kind: 'failed',
        turn: lamps[0].time,
        site: lamps[0].site,
        text: 'Two crews reached the lamp together. The keeper stays the same.',
      });
    }
    deployMiners(s, orders, report);
    for (const sh of s.ships) {
      for (const place of s.places.filter((p) => p.owner === sh.slot && isOutpost(p))) {
        const resource = place.kind === 'scrapyard' ? 'titanium' : 'energy',
          amount = crewAt(s, 'place', place.id).filter(b => b.job !== 'miner').length * production(s, sh.slot, place.id);
        sh[resource] += amount;
        if (amount)
          record({
            kind: 'income',
            resource,
            slot: sh.slot,
            turn: 5,
            site: place.id,
            amount,
            text: place.name + ' makes ' + amount + ' ' + resource + '.',
          });
      }
      const charge = generator(s, sh.slot);
      sh.energy += charge;
      record({
        kind: 'income',
        resource: 'energy',
        slot: sh.slot,
        turn: 5,
        site: sh.site,
        amount: charge,
        text: sh.name + '’s generator makes ' + charge + ' energy.',
      });
    }
    settleRubies(s, report, action.revealed);
    for (const sh of s.ships) {
      ownVessels(s, sh.slot).forEach((v, i) => {
        if (!orders[sh.slot].vessels[i].scrap) return;
        const amount = scrapValue(v.kind);
        sh.titanium += amount;
        s.vessels.splice(s.vessels.indexOf(v), 1);
        record({ kind: 'salvage', turn: 5, slot: sh.slot, amount, site: sh.home, resource: 'titanium',
          text: sh.name + ' scraps a ' + vesselNoun(v.kind) + ' for ' + amount + ' titanium.' }, viewers(s, v));
      });
      const amount = action.salvage[sh.slot];
      if (amount) {
        sh.titanium += amount;
        record({
          kind: 'salvage',
          resource: 'titanium',
          turn: 5,
          slot: sh.slot,
          amount,
          text: sh.name + ' salvages ' + amount + ' titanium.',
        });
      }
    }
    for (const sh of s.ships) {
      for (const key of SYSTEMS) {
        const d = sh.damage[key];
        if (d && (sh.site === sh.home || d.due <= s.round)) {
          delete sh.damage[key];
          record({
            kind: 'repair',
            turn: 5,
            slot: sh.slot,
            site: sh.site,
            system: key,
            text: sh.name + '’s crew fixes the ' + key + '.',
          });
        }
      }
      for (const v of ownVessels(s, sh.slot))
        if (v.damage) {
          v.site = sh.home;
          if (v.damage.due <= s.round) {
            v.damage = null;
            record(
              {
                kind: 'repair',
                slot: sh.slot,
                turn: 5,
                vessel: v.id,
                site: v.site,
                text: sh.name + '’s ' + vesselNoun(v.kind) + ' is ready to sail.',
              },
              viewers(s, v),
            );
          }
        }
    }
    for (const sh of s.ships) {
      for (const item of orders[sh.slot].builds) {
        const price = buildPrice(item);
        const board = sh.site === sh.home && crewAt(s, 'flagship', sh.slot).length < FLAGSHIP_BERTHS;
        if (
          sh.titanium < price.titanium ||
          sh.vault < price.rubies ||
          (item === 'bot' ? !board && crewAt(s, 'place', sh.home).length >= HOME_BERTHS : ownVessels(s, sh.slot).length >= 6)
        ) {
          record(
            {
              kind: 'failed',
              turn: 5,
              slot: sh.slot,
              site: sh.home,
              text: sh.name + '’s home port is short of cargo. Build cancelled.',
            },
            1 << sh.slot,
          );
          continue;
        }
        sh.titanium -= price.titanium;
        sh.vault -= price.rubies;
        sh.account.spent += price.rubies;
        if (item === 'bot')
          addBot(s, board ? 'flagship' : 'place', board ? sh.slot : sh.home);
        else launch(s, sh.slot, item);
        const built = s.vessels.at(-1)!;
        record(
          {
            kind: 'build',
            rubyCost: price.rubies,
            turn: 5,
            slot: sh.slot,
            site: sh.home,
            ...(item === 'bot' ? {} : { vessel: built.id }),
            text:
              item === 'bot'
              ? sh.name + (board ? ' welcomes a new bot aboard.' : ' builds a bot at ' + s.places[sh.home].name + '. It waits there.')
              : sh.name + ' launches a ' + vesselNoun(item) + '.',
          },
          item === 'bot' ? allViewers(s) : viewers(s, built),
        );
      }
      const path = orders[sh.slot].upgrade;
      if (!path) continue;
      const next = sh.levels[path] + 1,
        price = upgradePrice(next);
      if (s.places[sh.site].owner !== sh.slot || sh.titanium < price.titanium || sh.vault < price.rubies) {
        record(
          {
            kind: 'failed',
            turn: 5,
            slot: sh.slot,
            site: sh.site,
            text: sh.name + '’s upgrade must wait.',
          },
          1 << sh.slot,
        );
        continue;
      }
      sh.titanium -= price.titanium;
      sh.vault -= price.rubies;
      sh.account.spent += price.rubies;
      sh.levels[path] = next;
      record({
        kind: 'upgrade',
        rubyCost: price.rubies,
        slot: sh.slot,
        turn: 5,
        site: sh.site,
        text: sh.name + ' fits ' + UPGRADES[path][next - 1][0] + '.',
      });
    }
    const length = LENGTHS[s.length];
    s.history.push(s.ships.map((sh) => sh.vault));
    // Only a migrated replay can carry a result already awarded by older rules.
    report.endOfVoyage = archivedResult || s.ships.some((sh) => sh.vault >= length.target);
    if (report.endOfVoyage) {
      const winners = this.voyageWinners();
      const names = winners.map((i) => s.ships[i].name).join(' and ');
      record({
        kind: 'win',
        turn: 5,
        text:
          names +
          (winners.length === 1 ? ' wins with ' : ' share the win with ') +
          rubyText(s.ships[winners[0]].vault) +
          ' home.',
      });
    }
    report.frames.push(frame(s, action.revealed));
    this.reports.push(report);
    observe(s);
    if (!report.endOfVoyage) s.round++;
    else if (!s.campaign || s.voyage === 3) s.done = true;
    else {
      this.state = openVoyage(
        s.ships,
        { seed: s.seed, length: s.length, campaign: true, hulls: s.ships.map((sh) => sh.hull) },
        s.voyage + 1,
        [
          ...s.previous,
          {
            rounds: s.round,
            winners: this.voyageWinners(),
            delivered: s.ships.map((sh) => sh.account.delivered),
          },
        ],
      );
    }
    return true;
  }
}
