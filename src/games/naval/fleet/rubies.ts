import {
  allViewers,
  isIsland,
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

export function settleRubies(s: State, report: Report, revealed: Map<number, number>) {
  function record(e: Omit<FleetEvent, 'turn' | 'viewers'>, mask = allViewers(s)) {
    report.events.push({ ...e, turn: 5, viewers: mask });
  }
  for (const ship of s.ships) {
    for (const v of ownVessels(s, ship.slot)) {
      if (v.kind !== 'rov' || v.damage || v.rubies >= 3 || s.places[v.site].kind !== 'reef') continue;
      v.rubies++;
      ship.account.mined++;
      record(
        {
          kind: 'mine',
          slot: ship.slot,
          site: v.site,
          vessel: v.id,
          amount: 1,
          text: ship.name + '’s ROV mines 1 ruby.',
        },
        viewers(s, v, revealed),
      );
    }
  }
  for (const p of s.places) {
    const lighthouse = p.kind === 'lighthouse';
    const owner = lighthouse ? s.keeper : p.owner;
    if (owner === null || (!lighthouse && !isIsland(p))) continue;
    const amount = lighthouse ? 2 : 1;
    p.pile! += amount;
    s.ships[owner].account.mined += amount;
    record({
      kind: 'mine',
      slot: owner,
      site: p.id,
      amount,
      text: p.name + ' adds ' + rubyText(amount) + ' to the pile.',
    });
  }
  report.production = frame(s, revealed);
  for (const ship of s.ships) {
    // The flagship loads first, then vessels in launch order. Only an ROV has a hold limit.
    for (const unit of [ship, ...ownVessels(s, ship.slot)]) {
      const p = s.places[unit.site];
      if (!p.pile || (p.kind === 'lighthouse' ? s.keeper : p.owner) !== ship.slot) continue;
      if ('kind' in unit && unit.damage) continue;
      const amount = 'kind' in unit && unit.kind === 'rov' ? Math.min(3 - unit.rubies, p.pile) : p.pile;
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
