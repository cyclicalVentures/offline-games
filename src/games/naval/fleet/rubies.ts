import {
  allViewers,
  crewAt,
  hasMiner,
  rubyYield,
  siteOwner,
  type Order,
  ownVessels,
  rubyText,
  type FleetEvent,
  type Report,
  type State,
} from './model';
import { vesselNoun } from './upgrades';
import { frame, viewers } from './visibility';

export function takeRubies(s: State, slot: number, previous: number | null, amount: number) {
  if (previous === null || previous === slot) return;
  s.ships[slot].account.taken += amount;
  s.ships[previous].account.lost += amount;
}

// One bot stays at a land mine. A reef dive is a one-round job aboard ship.
export function deployMiners(s: State, orders: Order[], report: Report) {
  for (const bot of s.bots) if (bot.job === 'rov') delete bot.job;
  for (const sh of s.ships) {
    const slot = sh.slot, order = orders[slot];
    const carriers = [sh, ...ownVessels(s, slot)];
    carriers.forEach((unit, i) => {
      if (!(i === 0 ? order.mine : order.vessels[i - 1].mine)) return;
      const place = s.places[unit.site];
      const vessel = 'kind' in unit ? unit.id : undefined;
      if ('kind' in unit && unit.damage) return;
      const bot = (vessel === undefined ? crewAt(s, 'flagship', slot) : crewAt(s, 'vessel', vessel)).at(-1);
      if (!bot) return;
      if (place.kind === 'reef') {
        bot.job = 'rov';
        unit.rubies++;
        sh.account.mined++;
        report.events.push({ kind: 'mine', turn: 5, viewers: allViewers(s), slot, vessel, site: unit.site,
          amount: 1, resource: 'rubies', text: sh.name + ' mines 1 ruby at ' + place.name + '.' });
      } else if (siteOwner(s, place) === slot && !hasMiner(s, place.id)) {
        bot.at = 'place';
        bot.idAt = place.id;
        bot.job = 'miner';
        report.events.push({ kind: 'deploy', turn: 5, viewers: allViewers(s), slot, vessel, site: unit.site,
          text: sh.name + ' assigns ' + bot.name + ' to mine at ' + place.name + '.' });
      } else {
        report.events.push({ kind: 'failed', turn: 5, viewers: 1 << slot, slot, site: unit.site,
          text: 'You need control of ' + place.name + ' to assign a miner. Your bot stayed aboard.' });
      }
    });
  }
}

export function settleRubies(s: State, report: Report, revealed: Map<number, number>) {
  function record(e: Omit<FleetEvent, 'turn' | 'viewers'>, mask = allViewers(s)) {
    report.events.push({ ...e, turn: 5, viewers: mask });
  }
  for (const p of s.places) {
    const owner = siteOwner(s, p);
    if (owner === null || p.pile === null || !hasMiner(s, p.id)) continue;
    const amount = rubyYield(p);
    p.pile! += amount;
    s.ships[owner].account.mined += amount;
    record({
      kind: 'mine',
      resource: 'rubies',
      slot: owner,
      site: p.id,
      amount,
      text: p.name + ' adds ' + rubyText(amount) + ' to the pile.',
    });
  }
  report.production = frame(s, revealed);
  for (const ship of s.ships) {
    // The flagship loads first, then vessels in launch order.
    for (const unit of [ship, ...ownVessels(s, ship.slot)]) {
      const p = s.places[unit.site];
      if (!p.pile || (p.kind === 'lighthouse' ? s.keeper : p.owner) !== ship.slot) continue;
      if ('kind' in unit && unit.damage) continue;
      const amount = p.pile;
      if (!amount) continue;
      unit.rubies += amount;
      p.pile -= amount;
      record(
        {
          kind: 'load',
          slot: ship.slot,
          site: p.id,
          amount,
          ...('kind' in unit ? { vessel: unit.id } : {}),
          text:
            ship.name +
            '’s ' +
            ('kind' in unit ? vesselNoun(unit.kind) : 'flagship') +
            ' loads ' +
            rubyText(amount) +
            ' at ' +
            p.name +
            '.',
        },
        'kind' in unit ? viewers(s, unit, revealed) : allViewers(s),
      );
    }
  }
  report.loaded = frame(s, revealed);
  for (const ship of s.ships) {
    for (const unit of [ship, ...ownVessels(s, ship.slot)]) {
      if (!unit.rubies || unit.site !== ship.home) continue;
      const amount = unit.rubies;
      unit.rubies = 0;
      ship.vault += amount;
      ship.account.delivered += amount;
      record(
        {
          kind: 'dock',
          slot: ship.slot,
          site: ship.home,
          amount,
          ...('kind' in unit ? { vessel: unit.id } : {}),
          text: ship.name + ' brings ' + rubyText(amount) + ' home.',
        },
        'kind' in unit ? viewers(s, unit, revealed) : allViewers(s),
      );
    }
  }
  report.docked = frame(s, revealed);
}
