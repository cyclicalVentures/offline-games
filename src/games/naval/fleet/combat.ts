import {
  allViewers,
  ceasefire,
  isOutpost,
  siteOwner,
  ownVessels,
  rubyText,
  type FleetEvent,
  type Order,
  type Preview,
  type Report,
  type State,
  type Target,
  type Vessel,
} from './model';
import { takeRubies } from './rubies';
import { captureDelay, vesselOrder } from './planning';
import { inRange } from './map';
import { bill, FLEET, repairTime, roomExists, systemWorth, vesselNoun } from './upgrades';
import { canSee, frame, present, viewers } from './visibility';

export interface Finish {
  slot: number;
  site: number;
  time: number;
}
export interface Battle {
  captures: Finish[];
  lamps: Finish[];
  salvage: number[];
  revealed: Map<number, number>;
}
type Shot = { slot: number; source?: number; target: Target; weapon: NonNullable<FleetEvent['weapon']> };
export function first<T extends { time: number }>(xs: T[]): T[] {
  const min = Math.min(...xs.map((x) => x.time));
  return xs.filter((x) => x.time === min);
}
export function battle(s: State, orders: Order[], plans: Preview[], report: Report): Battle {
  const result: Battle = {
    captures: [],
    lamps: [],
    salvage: s.ships.map(() => 0),
    revealed: new Map(),
  };
  const gunsUsed = new Set<number>(),
    plates = s.ships.map((sh) => Math.min(2, sh.levels.armor)),
    hulls = new Set<number>();
  const boat = (id: number) => s.vessels.find((v) => v.id === id)!;
  const name = (slot: number) => s.ships[slot].name;
  const targetSlot = (t: Target) => ('slot' in t ? t.slot : boat(t.vessel).slot);
  const siteOf = (t: Target) => ('slot' in t ? s.ships[t.slot].site : boat(t.vessel).site);
  const sourceSite = (a: Shot) =>
    a.weapon === 'shore'
      ? s.ships[a.slot].home
      : a.source === undefined
        ? s.ships[a.slot].site
        : boat(a.source).site;
  const clockwise = (a: number, b: number) => (a - b + s.ships.length) % s.ships.length;
  const event = (e: Omit<FleetEvent, 'viewers'>, mask = allViewers(s)) =>
    report.events.push({ ...e, viewers: mask });
  const targetLabel = (t: Target) =>
    'slot' in t
      ? name(t.slot) + '’s ' + t.system
      : name(boat(t.vessel).slot) + '’s ' + vesselNoun(boat(t.vessel).kind);
  function targets(slot: number, site: number, priority: Vessel['kind'][]) {
    return s.vessels
      .filter(
        (v) =>
          v.slot !== slot &&
          !v.damage &&
          v.site === site &&
          v.site !== s.ships[v.slot].home &&
          priority.includes(v.kind) &&
          canSee(s, slot, v, result.revealed),
      )
      .sort(
        (a, b) =>
          priority.indexOf(a.kind) - priority.indexOf(b.kind) ||
          clockwise(a.slot, slot) - clockwise(b.slot, slot) ||
          a.id - b.id,
      );
  }
  let sequence = 0;
  function shoot(shots: Shot[], turn: number, reaction: boolean) {
    const landed: (Shot & { shotId: number })[] = [];
    // Every shooter in a volley acts from the same board. Armor gives clockwise priority.
    for (const shot of shots) {
      const shotId = ++sequence;
      const t = shot.target,
        owner = targetSlot(t),
        site = siteOf(t),
        from = sourceSite(shot);
      const mask =
        ('vessel' in t ? viewers(s, boat(t.vessel), result.revealed) : allViewers(s)) &
        (shot.source === undefined ? allViewers(s) : viewers(s, boat(shot.source), result.revealed));
      const sight = 'slot' in t || canSee(s, shot.slot, boat(t.vessel), result.revealed);
      const range =
        shot.source === undefined && shot.weapon !== 'laser' && s.ships[shot.slot].levels.gunnery >= 2
          ? 1
          : 0;
      const contact = sight && site !== s.ships[owner].home && inRange(s, from, site, range);
      const working =
        'slot' in t
          ? roomExists(s.ships[owner], t.system) && !s.ships[owner].damage[t.system]
          : !boat(t.vessel).damage;
      const details = {
        shotId,
        turn,
        slot: shot.slot,
        target: owner,
        site,
        from,
        weapon: shot.weapon,
        vessel: shot.source,
        ...('vessel' in t ? { targetVessel: t.vessel } : { system: t.system }),
      };
      if (shot.weapon === 'shore') {
        event({
          ...details,
          kind: 'shore',
          text: name(shot.slot) + '’s shore guns fire on ' + targetLabel(t) + '.',
        });
        if (working) landed.push({ ...shot, shotId });
        continue;
      }
      if (!contact || !working) {
        event(
          {
            ...details,
            site: sight ? site : undefined,
            kind: 'miss',
            text: name(shot.slot) + ' fires and misses.',
          },
          (1 << shot.slot) | (mask & ~(1 << owner)),
        );
        continue;
      }
      event(
        {
          ...details,
          kind: reaction ? 'return' : 'shot',
          text:
            name(shot.slot) +
            (reaction
              ? ' returns fire at '
              : shot.weapon === 'torpedo'
                ? ' fires a torpedo at '
                : shot.weapon === 'laser'
                  ? ' fires a laser at '
                  : ' fires on ') +
            targetLabel(t) +
            '.',
        },
        mask | (1 << shot.slot) | (1 << owner),
      );
      landed.push({ ...shot, shotId });
      s.ships[shot.slot].hits++;
      s.ships[owner].received++;
      if (shot.weapon === 'torpedo') s.ships[shot.slot].subHits++;
    }
    // Reserve from the holds as they stood at the start of this simultaneous volley.
    // Only a sinking transfers cargo. System damage pays titanium at settlement.
    const credits: { hold: { rubies: number }; amount: number }[] = [];
    for (const shot of [...landed].sort(
      (a, b) =>
        targetSlot(a.target) - targetSlot(b.target) ||
        clockwise(a.slot, targetSlot(a.target)) - clockwise(b.slot, targetSlot(b.target)) ||
        (a.source ?? -1) - (b.source ?? -1),
    )) {
      const t = shot.target,
        owner = targetSlot(t),
        ship = s.ships[owner],
        site = siteOf(t);
      const audience = 'slot' in t ? allViewers(s) : viewers(s, boat(t.vessel), result.revealed);
      const details = {
        shotId: shot.shotId,
        turn,
        slot: shot.slot,
        target: owner,
        site,
        ...('vessel' in t ? { targetVessel: t.vessel } : { system: t.system }),
      };
      let worth = 0;
      if ('slot' in t) {
        if (ship.damage[t.system]) continue;
        if (plates[owner] > 0) {
          plates[owner]--;
          event({ ...details, kind: 'armor', text: name(owner) + '’s armor takes the hit.' });
          continue;
        }
        worth = systemWorth(ship, t.system);
        ship.damage[t.system] = { worth, due: s.round + repairTime(ship, worth) };
        event({
          ...details,
          kind: 'hit',
          text:
            'Direct hit. ' +
            name(owner) +
            '’s ' +
            t.system +
            (t.system === 'guns' ? ' are down.' : ' is down.'),
        });
      } else {
        const v = boat(t.vessel);
        if (v.damage) continue;
        if (ship.levels.armor === 3 && !hulls.has(v.id)) {
          hulls.add(v.id);
          event(
            { ...details, kind: 'armor', text: targetLabel(t) + ' takes the hit. Its armor holds.' },
            audience,
          );
          continue;
        }
        worth = FLEET[v.kind].titanium;
        v.damage = { worth, due: s.round + repairTime(ship, worth) };
        event({ ...details, kind: 'sink', text: 'Direct hit. ' + targetLabel(t) + ' is sunk.' }, audience);
      }
      result.salvage[shot.slot] += bill(worth);
      if ('slot' in t) continue;
      const victim = boat(t.vessel);
      const amount = victim.rubies;
      if (!amount) continue;
      victim.rubies -= amount;
      credits.push({ hold: shot.source === undefined ? s.ships[shot.slot] : boat(shot.source), amount });
      takeRubies(s, shot.slot, owner, amount);
      const mask =
        audience &
        (shot.source === undefined ? allViewers(s) : viewers(s, boat(shot.source), result.revealed));
      event(
        {
          ...details,
          kind: 'take',
          from: sourceSite(shot),
          vessel: shot.source,
          amount,
          text: name(shot.slot) + ' takes ' + rubyText(amount) + ' from ' + name(owner) + '.',
        },
        mask,
      );
    }
    for (const { hold, amount } of credits) hold.rubies += amount;
    return landed;
  }
  if (!ceasefire(s)) {
    const shore: Shot[] = [];
    for (const sh of s.ships) {
      const port = s.places[sh.site];
      if (port.kind !== 'home' || port.owner === sh.slot) continue;
      const shot: Shot = { slot: port.owner!, target: { slot: sh.slot, system: 'crane' }, weapon: 'shore' };
      shore.push(shot, shot);
    }
    if (shore.length) {
      shoot(shore, -1, false);
      report.shore = frame(s);
    }
  }
  function volley(turn: number, defense: boolean) {
    const shots: Shot[] = [];
    for (const sh of s.ships) {
      const o = orders[sh.slot],
        p = plans[sh.slot];
      const ownsSite = siteOwner(s, s.places[sh.site]) === sh.slot;
      if (!sh.damage.guns && p.gunTurn === turn) {
        if (
          o.fire &&
          (ownsSite && siteOf(o.fire) === sh.site) === defense &&
          !gunsUsed.has(sh.slot) &&
          sh.titanium >= 10
        ) {
          sh.titanium -= 10;
          gunsUsed.add(sh.slot);
          shots.push({ slot: sh.slot, target: o.fire, weapon: 'guns' });
        }
        if (ownsSite === defense && sh.levels.gunnery === 3 && p.aboard >= 4 && sh.energy >= 20) {
          const target = targets(sh.slot, sh.site, ['landing', 'patrol'])[0];
          if (target) {
            sh.energy -= 20;
            shots.push({ slot: sh.slot, target: { vessel: target.id }, weapon: 'laser' });
          }
        }
      }
      for (const [i, v] of ownVessels(s, sh.slot).entries()) {
        const a = o.vessels[i];
        if (v.damage || !a.weapons) continue;
        if ((siteOwner(s, s.places[v.site]) === v.slot) !== defense) continue;
        let target: Target | undefined,
          price = 10;
        if (v.kind === 'patrol' && turn === 1 + a.path.length) {
          const t = targets(sh.slot, v.site, ['sub', 'landing', 'patrol'])[0];
          if (t) target = { vessel: t.id };
        }
        if (v.kind === 'sub' && turn === (sh.levels.submarines === 3 || !a.path.length ? 1 : 2)) {
          price = sh.levels.submarines >= 2 ? 10 : 20;
          const rival = s.ships
            .filter(
              (r) =>
                r.slot !== sh.slot &&
                r.site === v.site &&
                r.site !== r.home &&
                (!r.damage.guns || !r.damage.crane),
            )
            .sort(
              (a, b) => b.rubies - a.rubies || clockwise(a.slot, sh.slot) - clockwise(b.slot, sh.slot),
            )[0];
          if (rival) target = { slot: rival.slot, system: rival.damage.guns ? 'crane' : 'guns' };
          else {
            const t = targets(sh.slot, v.site, ['landing', 'patrol', 'sub'])[0];
            if (t) target = { vessel: t.id };
          }
        }
        if (!target || sh.titanium < price) continue;
        sh.titanium -= price;
        shots.push({
          slot: sh.slot,
          source: v.id,
          target,
          weapon: v.kind === 'sub' ? 'torpedo' : 'patrol',
        });
      }
    }
    // An attacking sub gives away its position locally for later turns and return fire.
    for (const a of shots)
      if (a.weapon === 'torpedo') {
        const v = boat(a.source!);
        result.revealed.set(v.id, present(s, v.site));
        event(
          {
            kind: 'spot',
            turn,
            slot: a.slot,
            vessel: v.id,
            site: v.site,
            text: name(a.slot) + '’s submarine is spotted at ' + s.places[v.site].name + '.',
          },
          present(s, v.site),
        );
      }
    return shoot(shots, turn, false);
  }
  for (let turn = 1; turn <= 4; turn++) {
    if (!ceasefire(s)) {
      // Resolve local defenders first within the same turn. Select targets and
      // charge weapons only when their volley starts, after earlier damage.
      const landed = [...volley(turn, true), ...volley(turn, false)];
      const retaliation: Shot[] = [];
      for (const sh of s.ships) {
        if (sh.damage.guns || gunsUsed.has(sh.slot) || sh.titanium < 10) continue;
        const incoming = landed.filter(
          (a) =>
            'slot' in a.target &&
            a.target.slot === sh.slot &&
            !(a.source === undefined ? s.ships[a.slot].damage.guns : boat(a.source).damage) &&
            sourceSite(a) !== s.ships[a.slot].home &&
            inRange(s, sh.site, sourceSite(a), Number(sh.levels.gunnery >= 2)),
        );
        if (!incoming.length) continue;
        sh.titanium -= 10;
        gunsUsed.add(sh.slot);
        for (const a of incoming)
          retaliation.push({
            slot: sh.slot,
            target: a.source === undefined ? { slot: a.slot, system: 'guns' } : { vessel: a.source },
            weapon: 'return',
          });
      }
      shoot(retaliation, turn, true);
    }
    const raids = new Map<number, number[]>();
    for (const sh of s.ships) {
      const site = s.places[sh.site],
        o = orders[sh.slot],
        p = plans[sh.slot],
        timing = { slot: sh.slot, time: turn, site: site.id };
      if (o.crane === 'off' || sh.damage.crane) continue;
      const delay = o.crane === 'capture' ? captureDelay(s, sh.slot, site.id, false) : 0;
      if (p.turn + delay !== turn) continue;
      if (o.crane === 'lamp') result.lamps.push(timing);
      if (o.crane === 'capture' && isOutpost(site) && site.owner !== sh.slot) result.captures.push(timing);
      if (o.crane === 'raid') {
        const list = raids.get(site.owner!) ?? [];
        list.push(sh.slot);
        raids.set(site.owner!, list);
      }
    }
    for (const [owner, captains] of raids) {
      const victim = s.ships[owner],
        amount = Math.min(2, Math.floor(victim.vault / captains.length));
      for (const slot of captains) {
        victim.vault -= amount;
        s.ships[slot].rubies += amount;
        takeRubies(s, slot, owner, amount);
        event({
          kind: 'raid',
          slot,
          target: owner,
          site: victim.home,
          amount,
          turn,
          text: amount
            ? name(slot) + ' raids ' + name(owner) + '’s vault for ' + rubyText(amount) + '.'
            : name(slot) + ' comes away from the vault empty.',
        });
      }
    }
    for (const v of s.vessels) {
      if (v.kind !== 'landing' || v.damage || !vesselOrder(s, v, orders[v.slot]).capture) continue;
      const sh = s.ships[v.slot],
        place = s.places[v.site],
        when = (sh.levels.marines >= 2 ? 2 : 3) + captureDelay(s, v.slot, v.site, true);
      if (
        turn === when &&
        isOutpost(place) &&
        place.owner !== v.slot &&
        (!ceasefire(s) || place.owner === null)
      )
        result.captures.push({ slot: v.slot, site: v.site, time: turn });
    }
    report.frames.push(frame(s, result.revealed));
  }
  return result;
}
