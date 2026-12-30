import { afterEach, describe, expect, it, vi } from 'vitest';
import { sample } from './belt-foundry-fixture';
import { CELL, pivotOf, type BeltSession, type RivalShipView } from '../src/games/belt-foundry/shared';
import { Belt, type SceneState } from '../src/games/belt-foundry/ui/belt';
import { placeOf } from '../src/games/belt-foundry/ui/freight';
import { wholeScale } from '../src/games/belt-foundry/ui/tracking';

afterEach(() => vi.unstubAllGlobals());

function map() {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const view = structuredClone(sample);
  const room = { type: 'command', x: 0, y: 0, rot: 0, running: true, health: 100 } as const;
  const other: RivalShipView = {
    ...view.ships[1], own: false, owner: 1, name: 'Contact', sighting: 7, x: 0, y: 0,
    modules: { 42: room }, pivot: pivotOf([room]),
  };
  view.ships[2] = other;
  // The last seat view trails the moving picture.
  const pose = { x: CELL, y: CELL, heading: 0 };
  const at = vi.fn((id: number) => id === 2 ? pose : undefined);
  const session = { view, poses: { at, time: () => view.tick } } as unknown as BeltSession;
  const scene = new Belt({ clientWidth: 844, clientHeight: 290 } as HTMLCanvasElement, session);
  const { cam } = scene;
  const state: SceneState = { ship: 1, follow: false, queue: false };
  const frame = () => scene['look'](state, performance.now());
  cam.scale = 0.6 * wholeScale(cam, [room], 0);
  cam.center = { x: pose.x, y: pose.y };
  frame();
  function select() {
    state.focus = { kind: 'ship', id: 2, module: 42 };
    scene.inspect(state, state.focus);
  }
  return { view, other, pose, at, scene, cam, state, frame, select };
}

describe('selected hull camera', () => {
  it.each(['map', 'attack', 'another owned ship'])('acquires a centered moving hull on zoom without a tap in %s', mode => {
    const { state, scene, view, cam, pose, other, frame } = map();
    if (mode === 'attack') state.aiming = state.steady = true;
    if (mode === 'another owned ship') {
      const pilot = view.ships[1];
      if (!pilot.own) throw Error('Expected an owned ship');
      view.ships[2] = { ...pilot, modules: { 42: { ...Object.values(pilot.modules)[0], ...other.modules[42] } },
        ghosts: {}, pivot: other.pivot, sighting: 7 };
    }
    scene.zoom(1.1, state);
    expect(state.follow).toBe(false);
    frame();
    scene.zoom(1.6, state);
    frame();
    expect(state.follow).toBe(true);
    pose.x += 3 * CELL;
    frame();
    expect(cam.center).toEqual({ x: pose.x, y: pose.y });
    expect(state.ship).toBe(1);
    expect(state.focus).toBeUndefined();
    scene.pushed(state);
    const here = { ...cam.center };
    pose.y += CELL;
    scene.back(state);
    frame();
    expect(state.follow).toBe(false);
    expect(cam.center).toEqual(here);
  });

  it.each(['pan', 'zoom out', 'tap away', 'fog', 'new sighting'])('releases an automatic pinch lock on %s', why => {
    const { state, scene, view, other, cam, pose, frame, at } = map();
    cam.zoom(1.7);
    scene.resizing(state);
    scene.settle(state);
    frame();
    expect(state.follow).toBe(true);
    if (why === 'pan') scene.pushed(state);
    else if (why === 'zoom out') scene.zoom(0.5, state);
    else if (why === 'tap away') scene.inspect(state);
    else if (why === 'fog') delete view.ships[2];
    else other.sighting++;
    const here = { ...cam.center };
    at.mockClear();
    pose.x += CELL;
    frame();
    expect(state.follow).toBe(false);
    expect(cam.center).toEqual(here);
    expect(at).not.toHaveBeenCalledWith(2, expect.anything());
  });

  it('leaves orders, distant contacts and hidden poses alone', () => {
    for (const reason of ['order', 'away', 'hidden']) {
      const { state, scene, view, cam, at, frame } = map();
      if (reason === 'order') state.steady = true;
      if (reason === 'away') cam.center.x += 3 * CELL;
      if (reason === 'hidden') delete view.ships[2];
      scene.zoom(1.7, state);
      frame();
      expect(state.follow).toBe(false);
      if (reason === 'hidden') expect(at).not.toHaveBeenCalledWith(2, expect.anything());
    }
  });

  it('uses the displayed pose, keeps the pilot and lets go on zoom out', () => {
    const { state, cam, pose, select, scene, frame } = map();
    select();
    expect(state.follow).toBe(false);
    scene.zoom(1.7, state);
    frame();
    expect(state.follow).toBe(true);
    pose.x += 4 * CELL;
    frame();
    expect(cam.center).toEqual({ x: pose.x, y: pose.y });
    expect(state.ship).toBe(1);
    scene.zoom(0.5, state);
    expect(state.follow).toBe(false);
    const here = { ...cam.center };
    pose.x += CELL;
    frame();
    expect(cam.center).toEqual(here);
  });

  it('locks on close selection but a pan survives room taps and panel changes', () => {
    const { state, cam, pose, select, scene, frame } = map();
    cam.scale *= 1.7;
    select();
    frame();
    expect(state.follow).toBe(true);
    scene.pushed(state);
    cam.center.x += CELL;
    const here = { ...cam.center };
    select();
    scene.resize(state);
    scene.back(state);
    pose.x += 3 * CELL;
    frame();
    expect(state.follow).toBe(false);
    expect(cam.center).toEqual(here);
  });

  it.each(['lost', 'new sighting', 'changed ownership'])('discards the old target on %s before reading motion', change => {
    const { view, other, state, pose, at, select, scene, cam, frame } = map();
    select();
    scene.zoom(1.7, state);
    frame();
    expect(state.follow).toBe(true);
    const here = { ...cam.center };
    if (change === 'lost') delete view.ships[2];
    else if (change === 'new sighting') other.sighting++;
    else view.ships[2] = { ...view.ships[1], sighting: other.sighting };
    at.mockClear();
    pose.x += 40 * CELL;
    frame();
    expect(state.follow).toBe(false);
    expect(state.focus).toBeUndefined();
    view.ships[2] = other;
    scene.checkTarget(state);
    frame();
    expect(at).not.toHaveBeenCalled();
    expect(cam.center).toEqual(here);
  });

  it('does not restore a contact as the camera lock on a reopened match', () => {
    const { select, scene, state } = map();
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem });
    select();
    scene.zoom(1.7, state);
    expect(state.follow).toBe(true);
    scene.save(state.ship, state.follow);
    expect(JSON.parse(setItem.mock.calls[0][1])).toMatchObject({ id: 1, follow: false });
  });

  it('follows a public freighter along the drawn arc only for the lifetime of the trip', () => {
    const { view, state, scene, cam, frame } = map();
    view.map.stations.push({ ...view.map.stations[0], x: 150 * CELL });
    const trip = { left: 0, due: 100, from: 0, to: 1 };
    view.freighters = { 2: trip };
    state.focus = { kind: 'freighter', id: 2 };
    cam.scale = 32 / CELL;
    scene.inspect(state, state.focus);
    frame();
    expect(state.follow).toBe(true);
    view.tick = 50;
    frame();
    const { x, y } = placeOf(trip, view.map, view.tick);
    expect(cam.center).toEqual({ x, y });
    delete view.freighters[2];
    scene.checkTarget(state);
    expect(state.follow).toBe(false);
    expect(state.focus).toBeUndefined();
  });
});
