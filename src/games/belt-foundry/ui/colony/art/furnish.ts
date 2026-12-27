import type { Pen } from '../../atlas';
import { drawColonyDetails, drawLift } from './details';
import { colonyRooms, isColonyRoom, type RoomArt } from './manifest';

type DeckRoom = RoomArt & { type: string; x: number; y: number; rot: number };

/** Mercury calls readout in the ship frame, after its complete stack pass.
 * Let it keep its pulses, stack counts, damage, charge meters and bot paths. */
export function furnish(c: Pen, m: DeckRoom, s: number, tick: number, suits?: readonly boolean[]) {
  const type = m.type;
  if (!isColonyRoom(type) || s < 6 || type === 'smallStorage' || type === 'largeStorage'
    || type === 'smallBattery' || type === 'latticeBattery') return;
  const [w, h] = colonyRooms[type];
  const angle = m.rot * Math.PI / 2;
  c.save();
  c.translate((m.x + (m.rot % 2 ? h : w) / 2) * s, (m.y + (m.rot % 2 ? w : h) / 2) * s);
  c.rotate(angle);
  c.translate(-w * s / 2, -h * s / 2);
  if (type === 'denseStorage') {
    c.scale(s / 100, s / 100);
    drawLift(c, m, tick, m.level);
  } else drawColonyDetails(c, type, s, tick, type === 'cabin' ? { living: m.living, suitsAway: suits } : m);
  c.restore();
}
