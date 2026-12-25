/** Imported explicitly by the Vite browser tests. Observe the real client without
 * changing its view or sending commands. All input goes through the player UI. */
import { Bridge } from '../src/games/belt-foundry/ui/bridge';
import type { Editor } from '../src/games/belt-foundry/ui/editor';
import { CELL, centreOf, toWorld, type Cell, type ModuleType } from '../src/games/belt-foundry/shared';

let game: Bridge;
const refresh = Bridge.prototype.refresh;
Bridge.prototype.refresh = function () {
  game = this;
  return refresh.call(this);
};
const editor = () => Reflect.get(game, 'editor') as Editor;
function screen(surface: string, { x, y }: Cell) {
  const rect = game.el.querySelector('[data-surface="' + surface + '"]')!.getBoundingClientRect();
  return { x: x + rect.left, y: y + rect.top };
}
const observe = {
  get view() {
    return game.view;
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
  get draft() {
    return editor().plan.saved;
  },
  get camera() {
    return game.scene.cam.center;
  },
  grid(x: number, y: number) {
    return screen('builder', editor().cam.project({ x: x + 0.5, y: y + 0.5 }));
  },
  room(type: ModuleType) {
    const s = game.ship!;
    const m = Object.values(s.modules).find((m) => m.type === type)!;
    return screen('map', game.scene.cam.project(toWorld(s, s.pivot, centreOf(m))));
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
