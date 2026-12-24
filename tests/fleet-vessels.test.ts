import { expect, it } from 'vitest';
import { FleetGame } from '../src/games/naval/fleet/game';
import {
  blankVessel,
  crewAt,
  ownVessels,
  type Hull,
  type Order,
  type Vessel,
  type VesselKind,
} from '../src/games/naval/fleet/model';
import { decodeOrder, encodeOrder, inputBytes } from '../src/games/naval/fleet/orders';
import { systemWorth } from '../src/games/naval/fleet/upgrades';
import { frame } from '../src/games/naval/fleet/visibility';
const make = (n = 2) => {
  const g = new FleetGame();
  g.start(
    Array.from({ length: n }, (_, slot) => ({ slot, name: 'C' + slot })),
    { seed: 2, hulls: Array(n).fill('trader') as Hull[] },
  );
  g.state.round = 5;
  for (const s of g.ships) {
    s.energy = 300;
    s.titanium = 300;
  }
  return g;
};
const add = (g: FleetGame, slot: number, kind: VesselKind, site: number) => {
  const v: Vessel = { id: slot * 6 + ownVessels(g.state, slot).length, slot, kind, site, damage: null, rubies: 0 };
  g.state.vessels.push(v);
  return v;
};
const play = (g: FleetGame, os: Order[]) => {
  expect(os.map((o, i) => g.preview(i, o).error)).toEqual(os.map(() => ''));
  expect(g.reveal(os)).toBe(true);
  return g.reports.at(-1)!;
};
const idle = (g: FleetGame) => g.ships.map((sh) => g.idle(sh.slot));
it('3,7,8,9. plays the submarine ambush example with local disclosure, a later escort shot, salvage, and crews coming home', () => {
  const g = make(3);
  const target = g.state.places[5];
  target.owner = 0;
  const sub = add(g, 0, 'sub', 5),
    escort = add(g, 1, 'patrol', 6),
    landing = ownVessels(g.state, 1)[0];
  landing.site = 6;
  landing.rubies = 3;
  g.state.places[6].owner = 1;
  g.ships[1].site = 6;
  const os = idle(g);
  os[0].vessels[1].weapons = true;
  os[1].path = [7];
  os[1].vessels[0] = { path: [5], capture: true, weapons: false, transfer: { with: 'flagship', count: 2 } };
  os[1].vessels[1] = { ...blankVessel(), path: [5], weapons: true };
  expect(g.visible(1, sub)).toBe(false);
  const log = play(g, os);
  expect(escort.rubies).toBe(3);
  expect(log.events.filter(e=>e.kind === 'take').map(e=>[e.amount,e.vessel])).toEqual([[3,sub.id],[3,escort.id]]);
  expect(log.events.filter((e) => e.kind === 'sink').map((e) => [e.turn, e.targetVessel])).toEqual([
    [1, landing.id],
    [2, sub.id],
  ]);
  expect(log.events.filter((e) => e.kind === 'salvage').map((e) => e.amount)).toEqual([10, 30]);
  expect(target.owner).toBe(0);
  expect(log.frames[0].vessels.find((v) => v.id === sub.id)!.viewers).toBe(1);
  expect(log.frames[1].vessels.find((v) => v.id === sub.id)!.viewers).toBe(3);
  expect(log.events.find((e) => e.kind === 'spot')!.viewers).toBe(3);
  expect(sub.site).toBe(g.ships[0].home);
  expect(landing.site).toBe(g.ships[1].home);
  expect(crewAt(g.state, 'vessel', landing.id)).toHaveLength(2);
  expect(escort.damage).toBeNull();
});
it('7. patrol priorities, First strike on a vessel, no patrol fire at flagships and no firing when unaffordable', () => {
  const g = make();
  g.ships[0].levels.sonar = 1;
  g.ships[0].site = 5;
  g.ships[1].site = 5;
  const p = add(g, 0, 'patrol', 5),
    sub = add(g, 1, 'sub', 5);
  ownVessels(g.state, 1)[0].site = 5;
  let os = idle(g);
  os[0].vessels[1].weapons = true;
  const log = play(g, os);
  expect(sub.damage).toBeTruthy();
  expect(log.events.some(e=>e.kind === 'sink' && e.targetVessel === sub.id)).toBe(true);
  expect(log.events.filter((e) => e.kind === 'return')).toHaveLength(0);
  expect(p.damage).toBeNull();
  g.ships[0].titanium = 9;
  os = idle(g);
  os[0].vessels[1].weapons = true;
  expect(play(g, os).events.some((e) => e.weapon === 'patrol')).toBe(false);
});
it('7,12. uses Quiet running, Torpedo factory and Wolfpack, targets the flagship with the most rubies aboard and honors Hold fire', () => {
  const g = make(3);
  const sh = g.ships[0];
  sh.levels.submarines = 3;
  const sub = add(g, 0, 'sub', 8);
  g.ships[1].site = g.ships[2].site = 6;
  g.ships[2].rubies = 5;
  g.ships[2].damage.guns = { worth: 30, due: 10 };
  const os = idle(g);
  os[0].vessels[1] = { ...blankVessel(), path: [5, 6], weapons: true };
  expect(g.preview(0, os[0]).cost).toBe(36);
  const r = play(g, os);
  expect(r.events.find((e) => e.weapon === 'torpedo')).toMatchObject({ turn: 1, target: 2, system: 'crane' });
  expect(sh.titanium).toBe(300 - 10 + 20 + 10);
  expect(sub.damage).toBeNull();
  expect(play(g, idle(g)).events.some((e) => e.weapon === 'torpedo')).toBe(false);
});
it('7. laser acts with working guns and a full crew, takes energy and never targets underwater vessels', () => {
  const g = make();
  g.ships[0].levels.gunnery = 3;
  g.ships[0].site = 5;
  add(g, 1, 'sub', 5);
  expect(play(g, idle(g)).events.some((e) => e.weapon === 'laser')).toBe(false);
  const patrol = add(g, 1, 'patrol', 5);
  const before = g.ships[0].energy;
  expect(play(g, idle(g)).events.find((e) => e.weapon === 'laser')).toMatchObject({
    turn: 1,
    targetVessel: patrol.id,
  });
  expect(g.ships[0].energy).toBe(before - 4);
  const bot = crewAt(g.state, 'flagship', 0)[0];
  bot.at = 'place';
  bot.idAt = 0;
  ownVessels(g.state, 1)[0].site = 5;
  expect(play(g, idle(g)).events.some((e) => e.weapon === 'laser')).toBe(false);
});
it('7. level-two armor stops two hits and hardened hulls stop one hit on each vessel per round', () => {
  const g = make(4);
  g.ships[0].levels.armor = 3;
  for (const sh of g.ships) sh.site = 5;
  let os = idle(g);
  for (const i of [1, 2, 3]) os[i].fire = { slot: 0, system: 'engine' };
  let r = play(g, os);
  expect(r.events.filter((e) => e.kind === 'armor' && e.target === 0)).toHaveLength(2);
  expect(g.ships[0].damage.engine).toBeTruthy();
  const a = ownVessels(g.state, 0)[0],
    b = add(g, 0, 'patrol', 5);
  a.site = 5;
  os = idle(g);
  for (const i of [1, 2, 3]) os[i].fixSystems = ['guns'];
  os[1].fire = { vessel: a.id };
  os[2].fire = { vessel: b.id };
  os[3].fire = { vessel: a.id };
  r = play(g, os);
  expect(r.events.filter((e) => e.kind === 'armor' && e.targetVessel !== undefined)).toHaveLength(2);
  expect(a.damage).toBeTruthy();
  expect(b.damage).toBeNull();
});
it('8. gates aim and map visibility on the working dome, patrol sonar and listening posts', () => {
  const g = make();
  const sh = g.ships[0],
    v = add(g, 1, 'sub', 5);
  sh.site = 3;
  const aim = () => g.preview(0, { ...g.idle(0), fire: { vessel: v.id } }).legal;
  expect(g.visible(0, v)).toBe(false);
  expect(aim()).toBe(false);
  sh.levels.sonar = 1;
  expect(aim()).toBe(false);
  sh.levels.sonar = 2;
  expect(aim()).toBe(true);
  sh.damage.sonar = { worth: 60, due: 8 };
  expect(aim()).toBe(false);
  const p = add(g, 0, 'patrol', 4);
  expect(aim()).toBe(true);
  p.site = 12;
  expect(aim()).toBe(false);
  sh.levels.sonar = 3;
  g.state.places[4].owner = 0;
  expect(aim()).toBe(true);
  g.state.places[4].owner = null;
  expect(frame(g.state).vessels.find((b) => b.id === v.id)!.viewers).toBe(2);
});
it('11,15. respects capture ties, defenders, assault boats, Garrison, cargo limits and transfer timing', () => {
  const g = make();
  const [a, b] = g.state.vessels;
  a.site = b.site = 5;
  let os = idle(g);
  os.forEach((o) => (o.vessels[0].capture = true));
  play(g, os);
  expect(g.state.places[5].owner).toBeNull();
  g.ships[0].levels.marines = 2;
  g.ships[1].levels.marines = 3;
  g.state.places[5].owner = 1;
  g.state.bots.push({ id: g.state.bots.length, name: 'X', at: 'place', idAt: 5 });
  os = idle(g);
  os[0].vessels[0].capture = true;
  expect(play(g, os).events.find((e) => e.kind === 'capture')?.turn).toBe(4);
  expect(g.state.places[5].owner).toBe(0);
  expect(crewAt(g.state, 'flagship', 1)).toHaveLength(5);
  expect(systemWorth(g.ships[1], 'crane')).toBe(50);
  g.ships[0].site = 5;
  os = idle(g);
  os[0].vessels[0].transfer = { with: 'flagship', count: 2 };
  play(g, os);
  os = idle(g);
  os[0].vessels[0].transfer = { with: 'flagship', count: 1 };
  expect(g.preview(0, os[0]).legal).toBe(false);
  os[0].vessels[0].transfer = { with: 'place', count: -2 };
  play(g, os);
  expect(crewAt(g.state, 'place', 5)).toHaveLength(2);
});
it('needs a spare bot and limits reef dives to one per captain per location', () => {
  const g = make();
  const v = g.state.vessels[0];
  g.ships[0].site = v.site = 9;
  const os = idle(g);
  os[0].vessels[0].mine = true;
  expect(g.preview(0, os[0]).legal).toBe(false);
  Object.assign(crewAt(g.state, 'flagship', 0)[0], {at:'vessel', idAt:v.id});
  expect(g.preview(0, {...os[0], mine:true}).legal).toBe(false);
  expect(decodeOrder(g,0,encodeOrder(g,0,os[0]))).toEqual(os[0]);
  play(g, os);
  expect(v.rubies).toBe(1);
});
it('salvages at home, lands bots, banks cargo, and can reuse a vacant fleet slot', () => {
  const g = make();
  const v = g.state.vessels[0];
  v.rubies = 3;
  Object.assign(crewAt(g.state,'flagship',0)[0],{at:'vessel',idAt:v.id});
  const escort = add(g,0,'patrol',0);
  const os = idle(g);
  os[0].vessels[0].scrap = true;
  v.site = 1;
  expect(g.preview(0,os[0]).legal).toBe(false);
  v.site = 0;
  expect(decodeOrder(g,0,encodeOrder(g,0,os[0]))).toEqual(os[0]);
  play(g, os);
  expect(g.ships[0]).toMatchObject({vault:3,titanium:335});
  expect(crewAt(g.state,'place',0)).toHaveLength(1);
  expect(ownVessels(g.state,0)).toEqual([escort]);
  escort.damage = {worth:60,due:10};
  const rebuild=idle(g);
  rebuild[0].fixVessels=[escort.id];
  rebuild[0].builds=['landing'];
  expect(decodeOrder(g,0,encodeOrder(g,0,rebuild[0]))).toEqual(rebuild[0]);
  play(g,rebuild);
  expect(ownVessels(g.state,0).map(b=>b.id)).toEqual([1,0]);
});
it('16. uses one byte per vessel through all six, validates reserved bits and protects sealed state', () => {
  const g = make();
  const sh = g.ships[0];
  sh.levels.submarines = 1;
  for (const kind of ['patrol', 'sub', 'patrol', 'landing', 'patrol'] as const) add(g, 0, kind, 5);
  const os = idle(g);
  os[0].path = [2];
  os[0].crane = 'capture';
  os[0].vessels[1] = { ...blankVessel(), path: [6, 8], weapons: true };
  os[0].vessels[2] = { ...blankVessel(), path: [4, 3], weapons: true };
  expect(inputBytes(g)).toBe(13);
  const data = encodeOrder(g, 0, os[0]);
  expect(decodeOrder(g, 0, data)).toEqual(os[0]);
  data[6] = 255;
  expect(decodeOrder(g, 0, data)).toBeNull();
  const hash = g.hash();
  expect(g.reveal([{ ...os[0], builds: ['patrol', 'patrol'] }, os[1]])).toBe(false);
  expect(g.hash()).toBe(hash);
});
