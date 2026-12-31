import { clamp, type Rotor } from '../shared';
import type { Part, State } from './state';

/** Keep the index with the physical wheel, outside canonical simulation
 * state. A snapshot never changes beneath a network delta or a save. */
const rotors = new WeakMap<Part, Rotor>();
export const rotorOf = (wheel: Part) => rotors.get(wheel);

export function spinRotor(wheel: Part, at: number, powered: boolean, torque: number) {
  const before = rotorOf(wheel);
  const old = before?.speed ?? 0;
  // Display scale in radians/tick. A braking impulse changes speed, never
  // phase. Bearing drag settles a coasting wheel. No feedback into flight.
  const speed = !powered ? 0 : torque ? clamp(old - torque * 0.042, -0.36, 0.36)
    : Math.abs(old) < 0.003 ? 0 : old * 0.82;
  if (!speed && !old && !before?.torque && !before?.travel.some(Boolean)) return;
  const step = powered ? (old + speed) / 2 : 0;
  rotors.set(wheel, { at, torque, speed, angle: ((before?.angle ?? 0) + step) % (2 * Math.PI),
    travel: [step, before?.travel[0] ?? 0, before?.travel[1] ?? 0] });
}

export function saveRotors(state: State) {
  const out: Record<number, Rotor> = {};
  for (const ship of state.hulls) for (const p of ship.parts) {
    const rotor = rotorOf(p);
    if (rotor) out[p.id] = rotor;
  }
  return out;
}

export function restoreRotors(state: State, saved: Record<number, Rotor>) {
  for (const ship of state.hulls) for (const p of ship.parts)
    if (p.type === 'reactionWheel' && saved[p.id]) rotors.set(p, saved[p.id]);
}
