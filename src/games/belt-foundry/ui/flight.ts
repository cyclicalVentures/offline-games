import { helm } from './controls';
import { Camera, type Point, heading, line } from './gestures';
import { Scene, hull, miniature, cyan, amber } from './scene';
import { button, esc, icon, tool } from './icons';
import { meter, sprite } from './widgets';
import type { Display, Fleet } from './presentation';

type Field = Display['sites'];
export type Target = Point & { angle?: number };
export class Flight {
  cam = new Camera();
  scene?: Scene;
  scale = 1;
  ship = '';
  target = '';
  queue = false;
  group: string[] = [];
  mode: 'move' | 'pan' | 'formation' = 'pan';
  ghost?: [Point, Point];
  follow = false;
  obscured: { p: Point; w: number; h: number }[] = [];
  selected(ships: Fleet) {
    return ships.find((s) => s.key === this.ship) ?? ships[0];
  }
  fit(center: Point, w: number, h: number) {
    const c = this.cam;
    c.center = { ...center };
    c.rotated = c.width < c.height && w > h;
    this.scale = c.rotated
      ? Math.min((c.width - 54) / h, (c.height - 96) / w)
      : Math.min((c.width - 76) / w, c.height / h);
    c.min = this.scale * 0.1;
    c.max = this.scale * 18;
    c.scale = this.scale;
    this.follow = false;
  }
  destinations(a: Point, b: Point, ships: Fleet) {
    const from = this.cam.world(a),
      to = this.cam.world(b);
    if (this.mode === 'formation') {
      const points = line(from, to, this.group.length);
      return this.group.map((key, i) => ({ key, point: points[i] as Target }));
    }
    return [
      {
        key: this.selected(ships).key,
        point: {
          ...from,
          angle: heading(a, b) === undefined ? undefined : heading(a, b)! - this.cam.rotation,
        },
      },
    ];
  }
  poseHint() {
    const angle = this.ghost && heading(...this.ghost);
    if (angle !== undefined && this.mode === 'move')
      return (Math.round(((angle * 180) / Math.PI + 360) % 360) % 360) + '° · Release to set';
    return this.queue ? 'Add to route' : 'Replace route';
  }
  draw(
    ships: Fleet,
    sites: Field,
    station: Display['station'],
    routes: Map<string, Target[]>,
    decorate: (s: Scene) => void,
  ) {
    const selected = this.selected(ships);
    const scene = (this.scene = new Scene(this.cam, this.scale));
    for (const box of this.obscured) scene.reserve(box.p, box.w, box.h);
    decorate(scene);
    for (const site of sites)
      scene.rock(
        site.key,
        site,
        site.index,
        site.label + ' · ' + site.qty,
        site.key === this.target,
        1,
        !site.deposit.live,
      );
    scene.rock('depot', station, 6, 'Exchange', this.target === 'depot', 1.63);
    const draft = this.ghost ? this.destinations(...this.ghost, ships) : [];
    ships.forEach((ship) => {
      const shape = hull(ship.blocks);
      const active = selected === ship || this.group.includes(ship.key);
      const route = routes.get(ship.key) ?? [];
      const next = draft.find((d) => d.key === ship.key);
      const stops = next ? [...(this.queue ? route : []), next.point] : route;
      let prev: Point = ship;
      stops.forEach((point, i) => {
        const pending = next?.point === point;
        scene.line(prev, point, pending ? amber : cyan, true);
        if (active)
          scene.ghost(
            point,
            point.angle ?? Math.atan2(point.y - prev.y, point.x - prev.x),
            shape,
            i + 1,
            pending,
          );
        prev = point;
      });
      scene.vessel(
        ship.key,
        ship,
        ship.angle,
        shape,
        ship.name,
        active ? cyan : '#dadfff',
        active,
        ship.own.activity === 'moving',
      );
    });
    return scene.markup();
  }
  layout(ships: Fleet, sites: Field, routes: Map<string, Target[]>, guide: string) {
    const ship = this.selected(ships),
      site = sites.find((s) => s.key === this.target);
    const pilot = helm(ship.own);
    const stops = routes.get(ship.key)?.length ?? 0;
    const damage = Object.values(ship.own.modules).filter((m) => m.built && m.health < 100).length;
    const { stored, capacity } = ship.own.energy;
    const charge = Math.round((100 * stored) / Math.max(1, capacity));
    const systems = `<small class="systems" aria-label="${charge}% reactor storage, ${damage} damaged modules">${icon('power')}${charge}% ${damage ? icon('build') + damage : icon('shield')}</small>`;
    const used = Object.values(ship.hold).reduce((s, n) => s + n, 0);
    const depot = this.target === 'depot';
    const armed = this.mode !== 'pan';
    const hint =
      guide && !armed
        ? `<div class="tip">${sprite(7)}<button class="plain" data-do="guide">${esc(guide)}</button>${tool('skip', 'Dismiss tip', 'close', 'plain')}</div>`
        : '';
    const context = armed
      ? `
        <div class="grow cut"><strong>${this.mode === 'formation' ? 'Draw a formation line' : 'Tap to move · Drag to face'}</strong><br>
        <small>${stops} ${stops === 1 ? 'stop' : 'stops'} · <span data-pose>${this.poseHint()}</span></small></div>
        ${button('queue', this.queue ? 'Queue on' : 'Queue', 'route', this.queue ? 'active' : '')}
        ${tool('pop', 'Undo last stop', 'undo', '', !stops)}
        ${tool('clear', 'Clear route', 'clear', '', !stops)}
        ${button('browse', 'Done', 'check', 'go')}`
      : depot || site
        ? `
        <div class="line grow">${sprite(site?.index ?? 6)}<div class="cut">${site ? esc(site.label) + ' · ' + site.qty : 'Exchange depot'}<br><small>${esc(ship.name)}</small></div></div>
        ${depot ? button('approach', 'Approach', 'move', 'go', !pilot.flight) + button('cargo', 'Transfer', 'cargo') : button('mine', 'Mine', 'mine', 'hot')}
        ${tool('browse', 'Deselect', 'close')}`
        : `
        <button class="ship-data plain" data-do="fleet">${miniature(ship.blocks)}<span><b class="cut">${esc(ship.name)}</b>
        <small class="cut">${stops ? stops + (stops === 1 ? ' stop' : ' stops') : pilot.state || ship.own.activity}</small>${systems}</span></button>
        <button class="load plain" data-do="cargo" aria-label="Cargo">${icon('cargo')}<span>${used} / ${ship.cap}${meter(used, ship.cap, 'Cargo')}</span></button>
        <div class="grow"></div>
        ${!stops ? hint : ''}<div class="grow"></div>
        ${stops ? tool('route', 'Route details', 'route') : ''}
        ${button('jobs', 'Bots', 'bot')}
        ${pilot.flight ? button('move', 'Move', 'move', 'hot') : button('fleet', pilot.state, 'alert', 'hot')}`;
    return `<div data-key="map" class="mapview">
      <div class="space">
      <div data-surface="map" class="surface ${armed ? 'armed' : ''}" tabindex="0" role="application" aria-label="Belt map. Arrows pan, Enter selects a position."></div>
      <div class="vertical left">${button('fleet', 'Fleet', 'group', this.group.length ? 'active' : '')}${button('depot', 'Depot', 'depot')}${button('find', 'Ore', 'ore')}</div>
      <div class="vertical">${tool('center', 'Follow ship', 'focus', this.follow ? 'active' : '')}${tool('zoom', 'Zoom in', 'plus')}${tool('out', 'Zoom out', 'minus')}${tool('fit', 'Fit map', 'fit')}</div>
      ${stops || depot || site ? hint : ''}
      </div>
      <div class="orders">${context}</div></div>`;
  }
}
