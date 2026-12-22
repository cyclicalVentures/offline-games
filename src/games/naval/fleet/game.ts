import type { Player } from '../../contract';
import { fnv1a } from '../../state-hash';
import {
  allViewers,
  blankVessel,
  crewAt,
  FLEET_RULES,
  HULLS,
  isOutpost,
  LENGTHS,
  orderTurn,
  ownVessels,
  PATHS,
  SYSTEMS,
  type Bot,
  type FleetEvent,
  type FleetRules,
  type Options,
  type Order,
  type Report,
  type Ship,
  type State,
  type Vessel,
} from './model';
import { currentCard, deal } from './cards';
import { first, battle, type Finish } from './combat';
import { makeMap, isStrait, regions, routesFrom, vesselLegs } from './map';
import { generator, plan, production } from './planning';
import { buildPrice, FLEET, HULL_PATH, UPGRADES, upgradePrice, vesselNoun } from './upgrades';
import { canSee, frame, observe, viewers } from './visibility';
import { firstMate } from './mate';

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
  cache: 0,
  deck: [],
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
  const id = s.bots.length;
  s.bots.push({
    id,
    name: names[id % names.length] + (id >= names.length ? ' ' + (1 + Math.floor(id / names.length)) : ''),
    at,
    idAt,
  });
}
function launch(s: State, slot: number, kind: Vessel['kind']) {
  s.vessels.push({
    id: slot * 6 + ownVessels(s, slot).length,
    slot,
    site: s.ships[slot].home,
    kind,
    damage: null,
  });
}
function openVoyage(players: Player[], opts: Options, voyage: number, previous: number[][]): State {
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
  s.deck = deal(
    (seed ^ Math.imul(voyage, 0x9e3779b1)) >>> 0,
    LENGTHS[length].rounds - LENGTHS[length].ceasefire - 1,
  );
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
      titanium: 100,
      energy: 60,
      rubies: 0,
      points: 0,
      cards: 0,
      regions: 0,
      hits: 0,
      received: 0,
      subHits: 0,
      raids: 0,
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
  constructor(readonly rules: FleetRules = FLEET_RULES) {}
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
      crane: false,
      fire: null,
      crew: 0,
      vessels: ownVessels(this.state, slot).map(blankVessel),
      fixSystems: [],
      fixVessels: [],
      builds: [],
      upgrade: null,
    };
  }
  routes(slot: number, vesselId?: number) {
    const s = this.state,
      ship = s.ships[slot],
      v = s.vessels.find((v) => v.id === vesselId && v.slot === slot);
    if (!ship || (vesselId !== undefined && !v)) return [];
    return routesFrom(s, slot, v?.site ?? ship.site, v ? vesselLegs(s, v) : 2);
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
  card(offset = 0) {
    // The first scoring card is face up throughout the ceasefire.
    const next =
      offset === 1 ? Math.max(1, LENGTHS[this.state.length].ceasefire + 1 - this.state.round) : offset;
    return currentCard(this.state, next);
  }
  ports(slot: number) {
    return this.state.places.filter((p) => isOutpost(p) && p.owner === slot).length;
  }
  score(slot: number) {
    return this.ships[slot].points + this.state.previous.reduce((n, p) => n + p[slot], 0);
  }
  standings() {
    return this.ships
      .map((sh) => sh.slot)
      .sort(
        (a, b) =>
          this.score(b) - this.score(a) || (this.state.campaign ? 0 : this.ports(b) - this.ports(a)) || a - b,
      );
  }
  winners() {
    if (!this.done) return [];
    const ranks = this.standings(),
      best = ranks[0];
    return ranks.filter(
      (i) =>
        this.score(i) === this.score(best) && (this.state.campaign || this.ports(i) === this.ports(best)),
    );
  }
  checkpoint() {
    return structuredClone(this.state);
  }
  hash() {
    return fnv1a(new TextEncoder().encode(JSON.stringify(this.state)));
  }
  reveal(orders: Order[]) {
    const s = this.state;
    if (s.done || !s.ships.length || orders.length !== s.ships.length) return false;
    const planned = orders.map((o, slot) => plan(s, slot, o));
    if (planned.some((p) => !p.preview.legal)) return false;
    const report: Report = {
      round: s.round,
      voyage: s.voyage,
      card: this.card(),
      events: [],
      frames: [],
      before: frame(s),
      scored: [],
      scores: [],
      regionPoints: s.ships.map(() => 0),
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
      this.rules,
    );
    const raids: Finish[] = [],
      upgraded: number[] = [];
    for (const site of s.places.filter(isOutpost)) {
      const earliest = first(action.captures.filter((c) => c.site === site.id)),
        claim = earliest[0];
      if (!claim) continue;
      if (new Set(earliest.map((c) => c.slot)).size > 1) {
        record({
          kind: 'failed',
          turn: claim.time,
          site: site.id,
          text: 'Capture failed at ' + site.name + '. Rival crews arrived together.',
        });
        continue;
      }
      const old = site.owner;
      if (old !== null) {
        raids.push(claim);
        s.ships[claim.slot].raids++;
        for (const b of crewAt(s, 'place', site.id)) {
          b.at = 'flagship';
          b.idAt = old;
        }
      }
      site.owner = claim.slot;
      record({
        kind: 'capture',
        turn: claim.time,
        slot: claim.slot,
        site: site.id,
        previousOwner: old,
        text: s.ships[claim.slot].name + ' captures ' + site.name + '.',
      });
    }
    const lamps = first(action.lamps),
      share = lamps.length ? Math.floor(s.cache / lamps.length) : 0;
    if (share)
      for (const l of lamps) {
        s.ships[l.slot].rubies += share;
        s.cache -= share;
        record({
          kind: 'ruby',
          slot: l.slot,
          turn: 5,
          site: l.site,
          amount: share,
          text:
            s.ships[l.slot].name +
            ' takes ' +
            share +
            (share === 1 ? ' ruby' : ' rubies') +
            ' at the lighthouse.',
        });
      }
    for (const sh of s.ships) {
      for (const place of s.places.filter((p) => p.owner === sh.slot && isOutpost(p))) {
        const resource = place.kind === 'scrapyard' ? 'titanium' : 'energy',
          amount = crewAt(s, 'place', place.id).length * production(s, sh.slot, place.id);
        sh[resource] += amount;
        if (amount)
          record({
            kind: 'income',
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
        slot: sh.slot,
        turn: 5,
        site: sh.site,
        amount: charge,
        text: sh.name + '’s generator makes ' + charge + ' energy.',
      });
      for (const v of ownVessels(s, sh.slot))
        if (v.kind === 'rov' && !v.damage && s.places[v.site].kind === 'reef') {
          sh.rubies++;
          record(
            {
              kind: 'mine',
              slot: sh.slot,
              vessel: v.id,
              turn: 5,
              site: v.site,
              amount: 1,
              text: sh.name + ' mines 1 ruby.',
            },
            viewers(s, v, action.revealed),
          );
        }
    }
    for (const sh of s.ships) {
      const amount = action.salvage[sh.slot];
      if (amount) {
        sh.titanium += amount;
        record({
          kind: 'salvage',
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
      for (const item of orders[sh.slot].builds) {
        const price = buildPrice(item);
        if (
          sh.titanium < price.titanium ||
          sh.rubies < price.rubies ||
          (item !== 'bot' && ownVessels(s, sh.slot).length >= 6)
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
        sh.rubies -= price.rubies;
        if (item === 'bot')
          addBot(s, sh.site === sh.home ? 'flagship' : 'place', sh.site === sh.home ? sh.slot : sh.home);
        else launch(s, sh.slot, item);
        const built = s.vessels.at(-1)!;
        record(
          {
            kind: 'build',
            turn: 5,
            slot: sh.slot,
            site: sh.home,
            ...(item === 'bot' ? {} : { vessel: built.id }),
            text:
              item === 'bot'
                ? sh.name + ' builds a bot.'
                : sh.name + (item === 'rov' ? ' launches an ' : ' launches a ') + vesselNoun(item) + '.',
          },
          item === 'bot' ? allViewers(s) : viewers(s, built),
        );
      }
      const path = orders[sh.slot].upgrade;
      if (!path) continue;
      const next = sh.levels[path] + 1,
        price = upgradePrice(next);
      if (s.places[sh.site].owner !== sh.slot || sh.titanium < price.titanium || sh.rubies < price.rubies) {
        record(
          {
            kind: 'failed',
            turn: 5,
            slot: sh.slot,
            site: sh.site,
            text: sh.name + '’s refit must wait.',
          },
          1 << sh.slot,
        );
        continue;
      }
      sh.titanium -= price.titanium;
      sh.rubies -= price.rubies;
      sh.levels[path] = next;
      upgraded.push(sh.slot);
      record({
        kind: 'upgrade',
        slot: sh.slot,
        turn: 5,
        site: sh.site,
        text: sh.name + ' fits ' + UPGRADES[path][next - 1][0] + '.',
      });
    }
    const held = s.ships.map((sh) => regions(s, sh.slot).filter((r) => r.owned === r.total));
    const card = report.card;
    if (card) {
      const race =
        card.id === 'raid'
          ? raids
          : card.id === 'ambush'
            ? action.sinks
            : card.id === 'strike'
              ? action.strikes
              : action.cardLamps;
      const scorers =
        card.id === 'refit'
          ? upgraded
          : card.id === 'region'
            ? s.ships.filter((sh) => held[sh.slot].length).map((sh) => sh.slot)
            : card.id === 'strait'
              ? s.ships
                  .filter((sh) =>
                    s.edges.some(
                      ([a, b]) =>
                        isStrait(a, b) && s.places[a].owner === sh.slot && s.places[b].owner === sh.slot,
                    ),
                  )
                  .map((sh) => sh.slot)
              : first(race).map((x) => x.slot);
      report.scored = [...new Set(scorers)].sort((a, b) => a - b);
      for (const slot of report.scored) {
        const sh = s.ships[slot];
        sh.points += card.points;
        sh.cards += card.points;
        record({
          kind: 'card',
          turn: 5,
          slot,
          amount: card.points,
          text: sh.name + ' scores ' + card.points + ' for ' + card.name + '.',
        });
      }
    }
    for (const sh of s.ships)
      for (const r of held[sh.slot]) {
        sh.points += 10;
        sh.regions += 10;
        report.regionPoints[sh.slot] += 10;
        record({
          kind: 'region',
          turn: 5,
          slot: sh.slot,
          amount: 10,
          text: sh.name + ' holds ' + r.name + '. +10 points.',
        });
      }
    report.scores = s.ships.map((sh) => sh.points);
    s.history.push([...report.scores]);
    report.frames.push(frame(s));
    this.reports.push(report);
    observe(s);
    if (s.round === LENGTHS[s.length].rounds) {
      if (!s.campaign || s.voyage === 3) s.done = true;
      else
        this.state = openVoyage(
          s.ships,
          { seed: s.seed, length: s.length, campaign: true, hulls: s.ships.map((sh) => sh.hull) },
          s.voyage + 1,
          [...s.previous, report.scores],
        );
    } else {
      s.round++;
      if (s.round === LENGTHS[s.length].ceasefire + 1) s.cache = 2;
    }
    return true;
  }
}
