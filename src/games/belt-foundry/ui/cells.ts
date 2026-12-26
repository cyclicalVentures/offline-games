import { CELL_SPOTS, MODULES, PACKET, type OwnModuleView } from '../shared';
import { box, lettering, print, type Pen } from './atlas';
import { fmt } from './icons';

const packetsEach = (m: Pick<OwnModuleView, 'type'>) => MODULES[m.type].battery!.store / PACKET / CELL_SPOTS.length;
/** How many packets each cell of a battery room holds, from the first one to the last. */
export function chargeOf(m: Pick<OwnModuleView, 'type' | 'energy'>): number[] {
  const each = packetsEach(m);
  const packets = Math.floor((m.energy?.stored ?? 0) / PACKET);
  return CELL_SPOTS.map((_, i) => Math.max(0, Math.min(each, packets - i * each)));
}
/** One light for every packet that is really there. The pen is on the room, turned with it. `turn` is how far the ship is turned. */
export function drawCells(c: Pen, m: OwnModuleView, s: number, turn: number) {
  const charge = chargeOf(m),
    each = packetsEach(m),
    high = 0.39 / each;
  CELL_SPOTS.forEach(({ x, y }, i) => {
    for (let k = 0; k < charge[i]; k++) {
      // They fill up from the terminals, which face the way through the middle.
      const row = y < 1 ? each - 1 - k : k;
      box(c, (x - 0.1) * s, (y - 0.18 + row * high) * s, 0.2 * s, high * 0.7 * s, charge[i] === each ? '#ffd44f' : '#ffb03a', s * 0.02);
    }
  });
  if (s < 38) return;
  c.save();
  c.translate(s, s);
  c.rotate(-turn - (m.rot * Math.PI) / 2);
  print(c, 0, 0, fmt(m.energy?.stored ?? 0), '#fff1c4', s >= 70 ? lettering.grid : lettering.compact);
  c.restore();
}
