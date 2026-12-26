/** Imported explicitly by the Vite browser tests. Observe the real client without
 * changing its view or sending commands. All input goes through the player UI. */
import { Bridge } from '../src/games/belt-foundry/ui/bridge';
import type { Editor } from '../src/games/belt-foundry/ui/editor';
import { Workshop } from '../src/games/belt-foundry/ui/workshop';
import { LIFT } from '../src/games/belt-foundry/ui/manipulate';
import { signsOf } from '../src/games/belt-foundry/ui/signs';
import { CELL, MODULES, boxOf, centreOf, explain, toWorld, type Cell, type ModuleType } from '../src/games/belt-foundry/shared';

let game: Bridge;
const refresh = Bridge.prototype.refresh;
Bridge.prototype.refresh = function () {
  game = this;
  return refresh.call(this);
};
/** The builder without a match, while it is open. */
let home: Workshop | undefined;
const { edit } = Workshop.prototype as unknown as { edit(design: unknown): void };
Object.assign(Workshop.prototype, {
  edit(this: Workshop, design: unknown) {
    home = this;
    return edit.call(this, design);
  },
});
const editor = () => ((home && Reflect.get(home, 'editor')) ?? Reflect.get(game, 'editor')) as Editor;
function screen(surface: string, { x, y }: Cell) {
  const rect = document.querySelector('.bf [data-surface="' + surface + '"]')!.getBoundingClientRect();
  return { x: x + rect.left, y: y + rect.top };
}
const observe = {
  async profile(duration: number) {
    const { scene, session } = game;
    const draw = scene.draw;
    const times: number[] = [];
    const frames = new Set<number>();
    const start = performance.now();
    const tick = session.view!.tick;
    scene.draw = function (s, now) {
      const t = performance.now();
      draw.call(scene, s, now);
      times.push(performance.now() - t);
    };
    try {
      await new Promise<void>((resolve) => {
        const sample = (now: number) => {
          frames.add(times.length);
          if (now - start < duration) requestAnimationFrame(sample);
          else resolve();
        };
        requestAnimationFrame(sample);
      });
    } finally {
      scene.draw = draw;
    }
    const view = session.view!;
    const seconds = (performance.now() - start) / 1000;
    times.sort((a, b) => a - b);
    return {
      rasterScale: scene.el.width / scene.el.clientWidth,
      framesPerSecond: +((frames.size - 1) / seconds).toFixed(1),
      renderP95ms: +times[Math.floor(times.length * 0.95)].toFixed(2),
      ticksPerSecond: +((view.tick - tick) / seconds).toFixed(1),
      ships: Object.keys(view.ships).length,
      rooms: Object.values(view.ships).reduce((n, s) => n + Object.keys(s.modules).length, 0),
      rocks: Object.keys(view.rocks).length,
      bots: Object.keys(view.bots).length,
      corps: Object.keys(view.corps).length,
    };
  },
  /** Milliseconds for one picture, painted and all, with something and without it, turn and turn about. The middle of many. */
  compare(toggle: (on: boolean) => void, rounds = 15, each = 4) {
    const { scene, state } = game;
    const pen = scene.el.getContext('2d')!;
    const times: Record<'on' | 'off', number[]> = { on: [], off: [] };
    for (let i = 0; i < rounds * 2; i++) {
      toggle(!(i % 2));
      const start = performance.now();
      for (let k = 0; k < each; k++) {
        scene.draw(state, start);
        // Reading a point back waits until everything is painted.
        pen.getImageData(0, 0, 1, 1);
      }
      times[i % 2 ? 'off' : 'on'].push((performance.now() - start) / each);
    }
    toggle(true);
    const middle = (all: number[]) => +all.sort((a, b) => a - b)[all.length >> 1].toFixed(1);
    return { with: middle(times.on), without: middle(times.off) };
  },
  get view() {
    return game.view;
  },
  get paused() {
    return !!game.session.pause;
  },
  get ship() {
    return game.ship;
  },
  get cellSize() {
    return game.scene.cam.scale * CELL;
  },
  get pieces() {
    return editor().pieces;
  },
  get history() {
    const { undo, redo } = editor().plan;
    return [undo.length, redo.length];
  },
  /** What the draft still costs. */
  get bill() {
    return editor().plan.cost(game.view);
  },
  get draft() {
    return editor().plan.saved;
  },
  /** Where the finger would send the ship right now. */
  get goal() {
    return game.state.goal;
  },
  get camera() {
    return game.scene.cam.center;
  },
  grid(x: number, y: number) {
    return screen('builder', editor().cam.project({ x: x + 0.5, y: y + 0.5 }));
  },
  above(type: ModuleType, x: number, y: number) {
    const { cam } = editor();
    const { w, h } = MODULES[type];
    const at = screen('builder', cam.project({ x: x + w / 2, y: y + h / 2 }));
    return { x: at.x, y: at.y + LIFT + (h * cam.scale) / 2 };
  },
  room(type: ModuleType, damaged = false) {
    const s = game.ship!;
    const m = Object.values(s.modules).find((m) => m.type === type && (!damaged || m.health < 100))!;
    return screen('map', game.scene.cam.project(toWorld(s, s.pivot, centreOf(m))));
  },
  /** Every room of the own ship with what it lacks, and where it is on the screen. */
  get rooms() {
    const s = game.ship!;
    return Object.entries(s.modules).map(([id, m]) => {
      const { w, h } = boxOf(m);
      const centre = { x: m.x + w / 2, y: m.y + h / 2 };
      return {
        id: +id,
        type: m.type,
        state: m.status.state,
        signs: signsOf(m),
        reasons: m.status.blockers.map((b) => ({ ...b, ...explain(b) })),
        ...screen('map', game.scene.cam.project(toWorld(s, s.pivot, { x: centre.x * CELL, y: centre.y * CELL }))),
      };
    });
  },
  /** The nearest rival ship in sight, with every room where it is on the screen now, and pixels to a cell. */
  get rival() {
    const own = game.ship!;
    const [entry] = Object.entries(game.view.ships)
      .filter(([, s]) => !s.own)
      .sort(([, a], [, b]) => Math.hypot(a.x - own.x, a.y - own.y) - Math.hypot(b.x - own.x, b.y - own.y));
    if (!entry) return;
    const [id, s] = entry;
    const rooms = Object.entries(s.modules).map(([id, m]) => {
      const { x, y, w, h } = boxOf(m);
      return { id: +id, type: m.type, ...screen('map', game.scene.cam.project(toWorld(s, s.pivot, { x: (x + w / 2) * CELL, y: (y + h / 2) * CELL }))) };
    });
    return { id: +id, px: this.cellSize, rooms };
  },
  get focus() {
    const { focus } = game.state;
    return focus?.kind === 'ship' ? focus : undefined;
  },
  /** Where a place of the belt is on the screen. */
  place(p: Cell) {
    return screen('map', game.scene.cam.project(p));
  },
  /** Puts a place of the belt in the middle, at so many pixels a cell. */
  lookAtPlace({ x, y }: Cell, px: number) {
    const { cam } = game.scene;
    game.state.follow = false;
    cam.center = { x, y };
    cam.scale = px / CELL;
    game.scene.draw(game.state, performance.now());
  },
  /** Puts a ship in the middle, or the own one, at so many pixels a cell. */
  lookAt(id: number | undefined, px: number) {
    const s = id === undefined ? game.ship! : game.view.ships[id];
    const { cam } = game.scene;
    game.state.follow = false;
    cam.center = { x: s.x, y: s.y };
    cam.scale = px / CELL;
    game.scene.draw(game.state, performance.now());
  },
  lookAtRoom(id: number, px: number) {
    const s = game.ship!;
    this.lookAt(undefined, px);
    game.state.focus = { kind: 'ship', id: game.id, module: id };
    game.scene.cam.center = toWorld(s, s.pivot, centreOf(s.modules[id]));
    game.scene.draw(game.state, performance.now());
  },
  unfocus() {
    game.state.focus = undefined;
  },
  /** Everything drawn in rooms of some kinds, as text to compare. */
  picture(id: number, types: ModuleType[]) {
    const s = game.view.ships[id];
    const { el, cam } = game.scene;
    const k = el.width / el.clientWidth;
    return Object.values(s.modules)
      .filter((m) => types.includes(m.type))
      .map((m) => {
        const { w, h } = boxOf(m);
        const colors: number[] = [];
        for (let x = 0.1; x < w; x += 0.1)
          for (let y = 0.1; y < h; y += 0.1) {
            const at = cam.project(toWorld(s, s.pivot, { x: (m.x + x) * CELL, y: (m.y + y) * CELL }));
            colors.push(...el.getContext('2d')!.getImageData(Math.round(at.x * k), Math.round(at.y * k), 1, 1).data);
          }
        return colors.join();
      });
  },
  world(p: Cell) {
    return screen('map', game.scene.cam.project(p));
  },
};
declare global {
  interface Window {
    watchBelt: typeof observe;
  }
}
window.watchBelt = observe;
