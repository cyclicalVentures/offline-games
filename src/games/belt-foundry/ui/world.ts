import { toRadians, type BeltSession, type View } from '../shared';
import { cyan, hull, red, Scene, xy } from './scene';
import { displayTime, piece, position } from './presentation';
import type { Flight } from './flight';

export function fitBelt(f: Flight, v: View, overview: boolean) {
  const z = v.map.zones[v.seat];
  const radius = overview || !z ? v.map.radius : z.radius;
  const home = !overview && !!z;
  const width = home ? radius * 1.94 : radius * 2.2;
  const height = home ? radius * 1.74 : radius * 2.2;
  f.fit(home ? z : { x: 0, y: 0 }, width, height);
  if (!home) f.scale *= 4;
  else if (f.cam.rotated) f.cam.center.x -= radius * 0.08;
  const k = Math.min(f.cam.width, f.cam.height);
  f.cam.min = k / (v.map.radius * 3);
  f.cam.max = k / 8500;
}
export function world(scene: Scene, v: View, session?: BeltSession, source?: number) {
  const { depot, zones, fog, radius } = v.map;
  for (const [id, z] of Object.entries(zones)) {
    const own = +id === v.seat;
    scene.zone(z, z.radius, own ? cyan : red, own ? 'Protected' : (v.corps[+id]?.name ?? 'Protected'));
  }
  scene.zone(depot, depot.radius + depot.reach, '#7bf6bc', 'Bot range');
  if (!session) return;
  scene.zone({ x: 0, y: 0 }, radius, '#7797bb', 'Belt edge');
  const tick = session.pause ? v.tick : session.poses.time(performance.now());
  const cam = scene.cam;
  // Paint the unexplored area in row runs, without reconstructing hidden entities.
  let path = '';
  const size = fog.tile * cam.scale;
  for (const [y, row] of fog.seen.entries()) {
    for (const run of row.matchAll(/0+/g)) {
      const a = cam.project({ x: run.index! * fog.tile - radius, y: y * fog.tile - radius });
      const length = run[0].length * size;
      path +=
        'M' +
        xy(a) +
        (cam.rotated
          ? 'v' + length + 'h-' + size + 'v-' + length
          : 'h' + length + 'v' + size + 'h-' + length) +
        'Z';
    }
  }
  scene.shade(path);
  for (const [id, contact] of Object.entries(v.contacts)) {
    if (!v.ships[+id]) scene.stale(contact, contact.name + ' · ' + displayTime(contact.seen));
  }
  const pilot = source === undefined ? undefined : v.ships[source];
  const order = pilot?.own ? pilot.route[0] : undefined;
  for (const [id, ship] of Object.entries(v.ships)) {
    if (ship.own) continue;
    const pose = session.poses.at(+id, performance.now()) ?? ship;
    const target =
      order?.kind === 'attack' && order.target === +id && order.module !== undefined
        ? ship.modules[order.module]
        : undefined;
    scene.vessel(
      'r' + id,
      pose,
      toRadians(pose.heading),
      hull(Object.values(ship.modules).map(piece), target && target.health > 0 ? piece(target) : undefined),
      ship.name,
      red,
      false,
      false,
    );
  }
  for (const bot of Object.values(v.me.outside))
    if ('space' in bot.at) scene.bot(position(bot.at, tick), bot.stranded);
  for (const shot of Object.values(v.shots)) {
    const age = tick - shot.fired;
    const k = Math.max(0, Math.min(1, age / Math.max(1, shot.lands - shot.fired)));
    if (tick > shot.lands + 3) continue;
    const start = Math.max(0, k - 0.22);
    const at = (n: number) => ({
      x: shot.from.x + (shot.to.x - shot.from.x) * n,
      y: shot.from.y + (shot.to.y - shot.from.y) * n,
    });
    scene.line(
      at(shot.lands === shot.fired ? 0 : start),
      at(shot.lands === shot.fired ? 1 : k),
      shot.result === 'shielded' ? '#6ceaff' : red,
    );
  }
}
