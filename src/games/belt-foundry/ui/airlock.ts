import { COMMAND_CYCLE, GOOD_INFO, MODULES, TICK_RATE, inspect, isShut, shutIn, units, type ShipId, type View } from '../shared';
import { esc } from './icons';
import { intended } from './plan';
import { contents } from './presentation';

export function stranded(v: View, id: ShipId) {
  const s = v.ships[id];
  return !v.result && !v.practice && s?.own && !s.derelict && s.activity !== 'foundation' && (!!s.emergency || isShut(s));
}

/** One quiet reminder per incident on the selected hull. Never replace another notice. */
export class AirlockHelp {
  private warned = new Set<ShipId>();
  private next = 0;
  private last?: { id: ShipId; tick: number; html: string };

  reminder(v: View, id: ShipId, available: boolean) {
    if (!stranded(v, id)) {
      this.warned.delete(id);
      if (this.last?.id === id) this.last = undefined;
      return;
    }
    if (!available || this.warned.has(id) || v.tick < this.next) return;
    this.warned.add(id);
    this.next = v.tick + 30 * TICK_RATE;
    const ship = v.ships[id];
    if (ship?.own && ship.emergency) return 'Command hatch active. One bot every 5s. See Systems.';
    return 'Airlock offline. Open Systems for repair options.';
  }

  /** Only inspect a damaged design while its panel is open, at most once per simulated second. */
  panel(v: View, id: ShipId) {
    const ship = v.ships[id];
    if (ship?.own && ship.emergency) {
      const seconds = Math.ceil((ship.emergency.ready - v.tick) / TICK_RATE);
      const next = seconds > 0 ? 'Next crossing in ' + seconds + 's.' : 'Ready.';
      return '<div class="rule airlock-help"><b class="gold">Emergency Command hatch</b><p>One bot every ' +
        COMMAND_CYCLE / TICK_RATE + 's, either direction. ' + next + ' Passengers need a normal airlock.</p></div>';
    }
    if (!stranded(v, id)) return '';
    const { last } = this;
    if (last?.id === id && v.tick >= last.tick && v.tick - last.tick < TICK_RATE) return last.html;
    const html = repairAdvice(v, id);
    this.last = { id, tick: v.tick, html };
    return html;
  }
}

function repairAdvice(v: View, id: ShipId) {
  const s = v.ships[id];
  const help = shutIn(v, id);
  if (!s?.own || !help) return '';
  const { lacks, planned, full, ways, beyond } = help;
  const way = ways[0];
  const tips: string[] = [];
  if (Object.keys(s.ghosts).length && inspect(intended(s), v.project).issues.some(i => i.code === 'detached'))
    tips.push('Remove disconnected plans in Edit Ship.');
  if (!planned) tips.push('Connect an airlock to a bot bay with corridors in Edit Ship.');
  else if (!units(lacks)) tips.push('Supplies covered. Check bot paths to the airlock.');
  else {
    tips.push('Needed aboard · ' + contents(lacks) + '.');
    if (full) tips.push('Free storage space first.');
    if (way?.kind === 'transfer') tips.push('Transfer supplies from ' + v.ships[way.ship].name + '.');
    else if (units(beyond) || !way) {
      const canSend = Object.values(v.ships).some(other => other.own && !other.derelict && other.activity !== 'foundation' && !isShut(other));
      tips.push(canSend
        ? 'Send supplies from another ship with a working airlock.'
        : 'Bots need a working airlock to collect depot purchases.');
    } else if (way.kind === 'make') tips.push('Make ' + GOOD_INFO[way.good].name.toLowerCase() + ' on board.');
    else tips.push('Recover parts from ' + MODULES[way.type].name + ' #' + way.module + ' in ' +
      (Object.keys(s.ghosts).length ? 'Edit plan.' : 'Edit Ship.'));
  }
  return '<div class="rule airlock-help"><b class="gold">Airlock offline</b><p>' + esc(tips.join(' ')) + '</p></div>';
}
