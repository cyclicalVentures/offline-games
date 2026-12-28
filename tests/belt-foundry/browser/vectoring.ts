import { MODULES, type RivalModuleView } from '../../../src/games/belt-foundry/shared';
import { room } from '../../../src/games/belt-foundry/ui/cutaway';
import { actuate } from '../../../src/games/belt-foundry/ui/motion';

const engines = ['thruster', 'mediumThruster', 'largeThruster'] as const;
const limits = { thruster: 25, mediumThruster: 15, largeThruster: 10 };
const moduleAt = (type: typeof engines[number], swing: number, rot: RivalModuleView['rot'] = 0, power = 1): RivalModuleView =>
  ({ type, rot, x: 0, y: 0, running: !!power, burn: [power, swing], health: 100 });

/** Observe the real canvas transformations for bell and exhaust, including all four room rotations. */
export function angles() {
  const c = document.createElement('canvas').getContext('2d')!;
  const drawn: number[] = [];
  const angle = () => {
    const { a, b } = c.getTransform();
    drawn.push(Math.atan2(b, a) * 180 / Math.PI);
  };
  const image = c.drawImage.bind(c);
  Object.defineProperty(c, 'drawImage', { value(...args: Parameters<typeof image>) {
    angle();
    image(...args);
  } });
  const fill = c.fill.bind(c);
  c.fill = () => {
    if (c.fillStyle === '#e1ffff' || c.fillStyle === '#234963') angle();
    fill();
  };
  let cases = 0, maxError = 0;
  for (const type of engines) for (const rot of [0, 1, 2, 3] as const)
    for (const s of [3, 6, 18, 58]) for (const swing of [-1, -0.125, 0, 0.53125, 1, null]) {
      drawn.length = 0;
      const m = moduleAt(type, swing ?? 0, rot, swing === null ? 0 : swing === 0 ? 1 / 16 : 1);
      // The same paused tick must draw the same paid angle every frame.
      for (let i = 0; i < 2; i++) actuate(c, m, s, 42, []);
      if (drawn.length !== (swing === null ? 2 : 4)) throw Error(JSON.stringify({ type, rot, s, swing, drawn }));
      for (const a of drawn) maxError = Math.max(maxError, Math.abs((a + 540 - rot * 90 - limits[type] * (swing ?? 0)) % 360 - 180));
      cases++;
    }
  return { cases, maxError };
}

export function sample() {
  const canvas = document.createElement('canvas');
  canvas.width = 1120;
  canvas.height = 480;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#081424';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.font = '500 16px system-ui';
  for (const [row, swing] of [-1, 0, 1].entries()) {
    c.fillStyle = '#a7e0eb';
    let x = 80;
    for (const type of engines) {
      const m = moduleAt(type, swing), { w, h, clear = 0 } = MODULES[type];
      const s = 44;
      c.fillText(`${swing > 0 ? '+' : ''}${swing * limits[type]}°`, x - 51, 85 + row * 160);
      c.save();
      c.translate(x, 80 + row * 160 - h * s / 2);
      room(c, m, s, m, false, true);
      actuate(c, m, s, 42, []);
      c.restore();
      x += (w + clear) * s + 72;
    }
  }
  return canvas.toDataURL();
}
