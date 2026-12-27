/** Isolated drawing tests for rare state combinations. Never inject these
 * samples into a player session, launcher capture or save. */
import {
  GOODS,
  MODULE_TYPES,
  MODULES,
  type EventView,
  type BotView,
  type OwnShipView,
  type OwnModuleView,
  type Blocker,
  type ModuleType,
} from '../src/games/belt-foundry/shared';
import { room, readout } from '../src/games/belt-foundry/ui/cutaway';
import { drawSigns } from '../src/games/belt-foundry/ui/signs';
import { crewPose, drawBot } from '../src/games/belt-foundry/ui/crew-art';
import { actuate } from '../src/games/belt-foundry/ui/motion';
import { effects } from '../src/games/belt-foundry/ui/effects';
import { Camera } from '../src/games/belt-foundry/ui/gestures';
import { sample } from './belt-foundry-fixture';

export function pixelChecks() {
  const el = document.createElement('canvas');
  el.width = 342;
  el.height = 230;
  const c = el.getContext('2d', { willReadFrequently: true })!;
  const failures: string[] = [];
  let comparisons = 0;
  function check(ok: boolean, why: string) {
    comparisons++;
    if (!ok) failures.push(why);
  }
  const clear = () => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, el.width, el.height);
    c.translate(20, 20);
  };
  const shot = () => el.toDataURL();
  const actor: BotView = {
    place: {
      ship: 1,
      start: 0,
      path: [
        [0.5, 0.5],
        [1.5, 0.5],
      ],
    },
    task: 'collect',
    step: 'toTarget',
    carrying: { good: 'iron', n: 5 },
    good: 'iron',
    from: { pile: 7 },
    to: null,
    home: { ship: 1, module: 55 },
    act: null,
  };
  const atDoor = crewPose(sample, actor, 0.2)!;
  const progress = { done: 0.06, at: 0, pace: 0.021 };
  const machine = (type: ModuleType): OwnModuleView => {
    const d = MODULES[type];
    const m: OwnModuleView = {
      type,
      on: true,
      health: 100,
      x: 0,
      y: 0,
      rot: 0,
      priority: 'medium',
      status: { state: 'running', blockers: [] },
    };
    if (d.drill) m.drill = { rock: 10, x: 0, y: 0, cut: progress };
    if (d.fab) m.fab = { good: 'steel', set: 'steel', tier: d.fab.tier, changing: null, have: 0, limit: 10, batch: progress, rate: 0, bestRate: 60 };
    if (d.thrust) m.burn = [3, 1];
    if (d.weapon) m.aim = 0;
    if (type === 'greenhouse') m.living = { opened: 0.5 };
    if (d.storage)
      m.storage = {
        size: 20,
        stacks: [['steel', 20], null, ['wire', 5]],
        allow: null,
        incoming: {},
        held: {},
      };
    if (d.posts) m.staff = { have: d.posts.length, need: d.posts.length, coming: 0 };
    if (d.energy || d.reactor) m.energy = { stored: 55, capacity: 100, incoming: 0 };
    return m;
  };
  const frame = (m: OwnModuleView, t: number, hit = 0, door = false, s = 54) => {
    clear();
    room(c, m, s, m);
    actuate(c, m, s, t, door ? [atDoor] : [], hit);
    readout(c, m, s, 0, t);
    drawSigns(c, [m], s, 0, t);
    return shot();
  };
  const shapes = new Set<string>();
  /** Nothing moves in these by itself, only what bots and people do there. */
  const calm: readonly ModuleType[] = ['wedge', 'plating', 'quarters', 'corridor', 'airlock', 'storage', 'batteryRoom', 'cabin', 'cafeteria', 'bathroom', 'recHall', 'smallStorage', 'largeStorage', 'denseStorage', 'smallBattery', 'latticeBattery'];
  for (const type of MODULE_TYPES) {
    const m = machine(type);
    const now = frame(m, 4);
    shapes.add(now);
    check(now === frame(m, 4), type + ' same tick');
    const still: OwnModuleView = {
      ...m,
      on: false,
      status: { state: 'blocked', blockers: [{ code: 'off' }] },
    };
    if (still.drill) still.drill = { ...still.drill, cut: { ...progress, pace: 0 } };
    if (still.fab) still.fab = { ...still.fab, batch: { ...progress, pace: 0 } };
    check(frame(still, 4) === frame(still, 10), type + ' off');
    const passive = calm.includes(type);
    if (passive) {
      check(now === frame(m, 10), type + ' passive');
      if (type === 'airlock' || type === 'corridor') check(now !== frame(m, 4, 0, true), type + ' passage');
    } else {
      check(now !== frame(m, 10, MODULES[type].weapon ? 1 : 0), type + ' actual work');
      check(now !== frame(still, 4), type + ' shutdown');
    }
    check(
      new Set([100, 88, 65, 43, 27, 12].map((health) => frame({ ...m, health }, 4))).size === 6,
      type + ' six wear stages',
    );
    for (const rot of [0, 1, 2, 3] as const) {
      const turned = frame({ ...m, rot }, 5, 0, false, 26);
      if (!passive) {
        check(turned !== frame({ ...still, rot }, 5, 0, false, 26), type + ' stopped turn ' + rot);
        check(
          turned !== frame({ ...m, rot }, 11, MODULES[type].weapon ? 1 : 0, false, 26),
          type + ' work turn ' + rot,
        );
      }
      if (m.fab) {
        // The bins and the product lie along the longer way of the room and turn with it.
        // Measure only readout paint and remove energy bars from the sample.
        clear();
        readout(c, { ...m, energy: undefined, rot }, 54, 0, 5);
        const pixels = c.getImageData(0, 0, el.width, el.height).data;
        const row = new Set<number>(),
          col = new Set<number>();
        for (let i = 3; i < pixels.length; i += 4)
          if (pixels[i]) {
            const k = (i - 3) / 4;
            col.add(k % el.width);
            row.add(Math.floor(k / el.width));
          }
        check(rot % 2 ? row.size > col.size : col.size > row.size, type + ' bins and product turned ' + rot);
      }
    }
  }
  // Lifetimes and kinds are observable without altering a game. A missing
  // module emits no debris unless the host supplied a destroyed event.
  const cam = new Camera();
  cam.width = 280;
  cam.height = 190;
  cam.scale = 0.04;
  const module = machine('reactor');
  const ship = {
    ...(sample.ships[1] as OwnShipView),
    x: 0,
    y: 0,
    heading: 0,
    pivot: { x: 1000, y: 1000 },
    modules: { 1: module },
  };
  const eventSample = (what: EventView['what'], tick: number) => {
    clear();
    const e: EventView = {
      what,
      ship: 1,
      module: 1,
      x: 0,
      y: 0,
      rot: 0,
      type: 'reactor',
      at: { x: 0, y: 0 },
      tick: 10,
    };
    if (what === 'moved') e.was = { x: -2, y: 0, rot: 0 };
    effects(c, cam, { ...sample, ships: { 1: ship }, events: { 1: e }, shots: {} }, tick, () => ship);
    return shot();
  };
  clear();
  const blank = shot();
  const events = new Set<string>();
  for (const what of ['destroyed', 'brokeOff', 'removed', 'built', 'moved', 'repaired'] as const) {
    const seen = eventSample(what, 12);
    check(seen !== blank && seen !== eventSample(what, 14), what + ' visible progression');
    check(blank === eventSample(what, 19) && blank === eventSample(what, 9), what + ' expiry');
    events.add(seen);
  }
  check(events.size === 6, 'distinguish destruction from disassembly and moves');
  // The battery room has another name in a colony match, and the same picture.
  check(shapes.size === MODULE_TYPES.length - 1, 'unique machine imagery');
  const reasons: Blocker[] = [
    { code: 'off' },
    { code: 'unreachable' },
    { code: 'damaged', health: 24 },
    { code: 'noOperator', have: 0, need: 1, bot: 'waiting' },
    { code: 'noEnergy', stored: 0, need: 1, supply: 'none' },
    { code: 'noMaterial', have: 0, need: 1, supply: 'noRoute', good: 'steel' },
    { code: 'noCommand' },
    { code: 'stockTarget', good: 'steel', limit: 5, have: 5 },
    { code: 'noTarget' },
    { code: 'noRecipe' },
    { code: 'rockInWay', rock: 7 },
    { code: 'shipInWay', ship: 8 },
    { code: 'outputFull', good: 'wire', room: false },
  ];
  const gun = machine('cannon');
  const blocked = new Set(
    reasons.map((reason) =>
      frame(
        {
          ...gun,
          health: reason.code === 'damaged' ? 24 : 100,
          status: { state: 'blocked', blockers: [reason] },
        },
        1,
      ),
    ),
  );
  check(blocked.size === reasons.length, 'distinct blocker signals ' + blocked.size + '/' + reasons.length);
  function hands(carrying: BotView['carrying'], time: number, s: number) {
    clear();
    const pose = crewPose(sample, { ...actor, carrying }, time)!;
    drawBot(c, pose, 130, 90, s);
    return shot();
  }
  for (const size of [22, 38, 84]) {
    const silhouettes = new Set<string>([hands(null, 1, size), hands('energy', 1, size)]);
    for (const good of GOODS) {
      const full = hands({ good, n: 5 }, 1, size);
      silhouettes.add(full);
      check(full !== hands({ good, n: 1 }, 1, size), good + ' load size ' + size);
      check(full !== hands({ good, n: 5 }, 2, size), good + ' gait ' + size);
    }
    check(silhouettes.size === GOODS.length + 2, 'cargo identities ' + size);
  }
  check(hands(null, 0.5, 12) === hands(null, 2, 12), 'distant gait stays quiet');
  return { comparisons, modules: shapes.size, goods: GOODS.length, failures };
}
