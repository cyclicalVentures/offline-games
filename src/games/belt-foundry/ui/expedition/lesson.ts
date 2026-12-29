import { CELL, distance, type Command, type OwnShipView, type View } from '../../shared';
import { GENERATOR, PROVISIONS } from '../../shared/colony-practice';
import { button, esc, icon, tool } from '../icons';
import { intended } from '../plan';
import { credits, passengerEstimate } from './offers';

interface Step {
  title: string;
  text: string;
  status: string;
  label?: string;
  action?: 'prepare' | 'check' | 'exit';
  command?: Command;
}

const formula = 'Fare = base × (health% + ½ happiness%).';
const load = PROVISIONS.food + PROVISIONS.water;

/** Only the introduction and the open tip live here. Every milestone comes from the current host view,
 * including on a cold resume or while an order is in progress. */
export class ColonyLesson {
  private intro = true;
  private tip = 0;
  private key?: string;

  step(v: View, ship: number, s: OwnShipView): Step {
    if (!this.key) {
      this.key = 'belt-foundry.shuttle.' + JSON.stringify([v.match, v.seat]);
      try {
        const tip = localStorage.getItem(this.key);
        if (tip && /^[0-3]$/.test(tip)) {
          this.intro = false;
          this.tip = +tip;
        }
      } catch { /* Guidance remains available without storage. */ }
    }
    const { station, waiting, town, people } = v.colony!;
    const delivered = town.brought[v.seat];
    const { air, berths, free, taken, health, happiness, food, water } = s.life!;
    const rooms = Object.values(s.modules);
    const aboard = Object.values(people).filter((p) => p.ship === ship && p.state === 'aboard');
    const paid = credits(v.me.cash);
    if (delivered === 2 && v.me.cash > 0) return {
      title: 'Two settlers delivered',
      text: 'In a match, use Transfer → Goods → Sell at the colony. Unsold cargo earns nothing. Most cash at the deadline wins.',
      status: 'Fares paid · +' + paid, label: 'Finish', action: 'exit',
    };
    if (Object.values(v.feed).some((notice) => notice.code === 'personDied')) return {
      title: 'Passenger lost',
      text: 'Start another trip and leave promptly once everyone boards. Pause if you need more time to read.',
      status: `${delivered} / 2 delivered · ${paid} paid`, label: 'Exit', action: 'exit',
    };
    if (!rooms.some((m) => m.type === GENERATOR.type)) {
      if (this.intro) return {
        title: 'Your first Colony trip',
        text: 'Most cash at the deadline wins. Earn it by bringing healthy, happy settlers and selling goods. Leave the warp drive behind.',
        status: 'Solo · 2–3 min · No time limit', label: 'Prepare ship', action: 'prepare',
      };
      return {
        title: '1 · Fit life support',
        text: 'One cabin has two beds. Fill the gap beside Command with a small oxygen generator. Water and power make air for two.',
        status: '8 steel · 6 wire · 2 wafers', label: 'Fit oxygen',
        command: { type: 'refit', ship, modules: [...intended(s).map((m) => ({ ...m, id: m.id ?? null })), { ...GENERATOR, id: null }] },
      };
    }
    const transfer = Object.values(v.me.transfers).find((t) => t.to === ship);
    if (transfer) return {
      title: '2 · Bots at work',
      text: 'Stay at the exchange while bots carry supplies through the airlock. They also move food, water and power between rooms.',
      status: `${transfer.moved} / ${load} units aboard`,
    };
    if (v.me.depot.stations[0].stock.food) return {
      title: '2 · Collect supplies',
      text: 'Market purchases wait at the depot. Use Transfer → Goods → Receive to collect them. This depot has your supplies ready.',
      status: `Depot 1 · ${PROVISIONS.food} food · ${PROVISIONS.water} water`, label: 'Load both',
      command: { type: 'transfer', from: 'depot', to: ship, goods: { ...PROVISIONS } },
    };
    const arrived = s.near.station === station && !s.route.length && s.still;
    if (arrived) {
      if (Object.values(people).some((p) => p.state === 'leaving')) return {
        title: '5 · Crossing to the colony',
        text: 'Watch the airlock. The colony pays as each passenger arrives. The fare can change between arrivals.',
        status: `${delivered} / 2 arrived · ${paid} paid`,
      };
      const quote = passengerEstimate(town.quotes.fares, aboard);
      if (!aboard.length) return {
        title: 'Trip ended', text: 'No more passengers aboard. Start another practice trip and check air, food and water before departure.',
        status: `${delivered} / 2 delivered · ${paid} paid`, label: 'Exit', action: 'exit',
      };
      return {
        title: '5 · Deliver passengers',
        text: formula + ' Use Transfer → Passengers at the colony. Payment depends on the final fare at arrival.',
        status: quote ? 'Estimate · ' + credits(quote.total) : 'Waiting for a fare',
        label: quote && `Deliver ${aboard.length}`,
        command: quote && { type: 'disembark', ship, people: null, least: null },
      };
    }
    if (s.route.length || !s.still || s.near.station !== 0) {
      const remaining = Math.round(distance(s.x, s.y, v.map.stations[station].x, v.map.stations[station].y) / CELL);
      const condition = `Health ${health}% · Happiness ${happiness}%`;
      const lowest = (need: number) => Math.min(...aboard.map((p) => p.needs[need]));
      const checks = [
        ['Air supply', `Air for ${air.people} · ${air.reserve}s in reserve. Bots keep the generator running. Emergency suits buy just 30 seconds.`, 'Check meals', condition],
        ['Meals', 'One cafeteria meal takes 2 food and 1 water. Hunger and thirst hurt health. Check that supplies will last the trip.', 'Check comfort', `Food ≈ ${food} min · Water ≈ ${water} min`],
        ['Comfort', 'Bathrooms need water for hygiene. A rec hall boosts happiness on longer trips. Check the lowest levels on board.', 'Check fares', `Hygiene ${lowest(3)}% · Recreation ${lowest(4)}%`],
        ['Fares', formula + ' At 100% health and 70% happiness a passenger earns 135% of the base fare.', 'Check air', condition],
      ];
      const [name, text, label, reading] = checks[this.tip];
      return { title: '4 · ' + name, text, status: `${remaining} cells · ${reading}`, label, action: 'check' };
    }
    if (taken) {
      if (aboard.length < 2) return {
        title: '3 · Boarding', text: 'Each passenger needs a bed with a clear path from the airlock. Wait for both to reach the ship.',
        status: `${aboard.length} / 2 aboard · ${taken} beds reserved`,
      };
      return {
        title: '4 · Set course',
        text: 'Tap the colony and choose Approach in a match. This lesson plots a shorter trip. Check meals and comfort along the way.',
        status: `2 aboard · Health ${health}% · Happiness ${happiness}%`, label: 'Approach colony',
        command: { type: 'visitDepot', ship, station, queue: false },
      };
    }
    const kitchen = rooms.find((m) => m.type === 'cafeteria')?.input?.stock;
    const ready = air.people >= 2 && (kitchen?.food ?? 0) >= 4 && (kitchen?.water ?? 0) >= 2;
    if (!ready) return {
      title: '2 · Supply the rooms',
      text: 'Bots take water to the generator and stock the cafeteria. Two meals need 4 food and 2 water at the counter.',
      status: `Air for ${air.people} · Counter · ${kitchen?.food ?? 0} food · ${kitchen?.water ?? 0} water`,
    };
    // Let the tank fill before the two berths use the generator's full output.
    if (air.reserve < air.capacity / 2) return {
      title: '2 · Build an air reserve',
      text: 'Let the tank fill halfway before boarding. Once both beds are taken, the generator just keeps up with demand.',
      status: `Air reserve · ${air.reserve} / ${air.capacity}s`,
    };
    const canBoard = waiting[0].count >= 2 && free >= 2;
    return {
      title: '3 · Welcome passengers',
      text: 'At an exchange, choose Transfer → Passengers. Take only as many as you have beds, oxygen and supplies for.',
      status: `${waiting[0].count} waiting · ${berths} beds · Air for ${air.people}`,
      label: canBoard ? 'Board 2' : undefined,
      command: canBoard ? { type: 'board', ship, count: 2 } : undefined,
    };
  }

  /** A delayed tap must never confirm the next order. */
  act(key: string, v: View, ship: number, s: OwnShipView) {
    const { command, action } = this.step(v, ship, s);
    if (key !== (command?.type ?? action)) return;
    if (key === 'prepare') this.intro = false;
    if (key === 'check') this.tip = (this.tip + 1) % 4;
    if (action && this.key) {
      try { localStorage.setItem(this.key, String(this.tip)); } catch {}
    }
    if (command?.type === key) return command;
  }

  html(v: View, ship: number, s: OwnShipView, busy: boolean, paused: boolean) {
    const { title, text, status, label, command, action } = this.step(v, ship, s);
    const key = action === 'exit' ? 'exit' : 'course:' + (command?.type ?? action);
    return {
      hud: `${paused ? button('hold', 'Paused', 'pause', 'warn') : tool('pause', 'Pause', 'pause', 'plain')}
        <strong>Colony practice</strong><span class="grow"></span><b class="mint">${icon('cash')} ${credits(v.me.cash)}</b>
        ${tool('save', 'Save now', 'save', 'plain')}${button('exit', 'Save & exit', 'back')}`,
      coach: `<section class="coach"><div><b>${esc(title)}</b> ${esc(text)}</div></section>`,
      orders: `<span>${esc(status)}</span>${label ? button(key, label, undefined, 'go', action !== 'exit' && (busy || paused)) : ''}`,
    };
  }
}
