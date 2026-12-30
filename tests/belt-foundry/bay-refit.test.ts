import { afterEach, describe, expect, it, vi } from 'vitest';
import { COURIER, inspect, payloadHash, type Command, type OwnShipView, type Stock } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { toStock } from '../../src/games/belt-foundry/core/bag';
import { withBays58 } from '../../src/games/belt-foundry/core/bay-refit';
import { cargoOf, planOf } from '../../src/games/belt-foundry/core/hull';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { walks } from '../../src/games/belt-foundry/core/moves';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { Bridge } from '../../src/games/belt-foundry/ui/bridge';
import { Editor, initial } from '../../src/games/belt-foundry/ui/editor';
import { Plan } from '../../src/games/belt-foundry/ui/plan';
import { bayAdvice } from '../../src/games/belt-foundry/ui/parts';
import { shortages } from '../../src/games/belt-foundry/ui/procurement';
import { Scene, at } from './scene';

const extra = { steel: 14, wire: 3, polymer: 4, motor: 2, control: 4 };
const add = (...args: Parameters<typeof at>) => ({ ...at(...args), id: null });
afterEach(() => vi.unstubAllGlobals());

describe.each(['warp', 'colony'] as const)('%s Courier bot bay', mode => {
  function yard(stock: Stock = {}) {
    const scene = new Scene({ mode });
    const state = scene.state;
    const ship = scene.ship(COURIER.modules, { dy: 95, cargo: stock });
    const bay = scene.part(ship, 'smallBotBay');
    const crew = () => state.corps[0].bots.filter(b => b.home === ship.id);
    const refit: Command = { type: 'refit', ship: ship.id,
      modules: [...scene.design(ship).filter(p => p.id !== bay.id), add('quarters', -6, 1)] };
    return { scene, state, ship, bay, crew, refit };
  }

  it('uses the editor Delete and Apply path with both seats, including a cabin in the old berth', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
    const table = openTable();
    let s!: State;
    await table.start({ seed: 7, rivals: 0, mode }, state => { s = state; });
    await table.advance(15);
    for (const client of [table.host, table.guest]) {
      const view = client.view!;
      const [key, live] = Object.entries(view.ships).find(([, s]) => s.own && s.courier)!;
      if (!live.own) throw Error('No Courier');
      const id = +key;
      const plan = new Plan(view, id, 'refit', initial('refit', live, mode));
      // Use the editor and Apply handlers with drawing and the modal stubbed.
      const editor: Editor = Object.assign(Object.create(Editor.prototype), {
        view, id, plan, kind: 'refit', select: false, group: new Set(), show() {}, refresh() {},
      });
      const bay = plan.pieces.find(p => p.type === 'smallBotBay')!;
      editor.choose(bay);
      editor.act('erase', '');
      plan.edit([...plan.pieces, at(mode === 'colony' ? 'cabin' : 'smallStorage', -2, -2), at('quarters', -6, 1)]);
      expect(inspect(plan.pieces).issues).toEqual([]);
      const send = vi.spyOn(client, 'send');
      let confirm: (() => void) | undefined;
      const leaveGrid = vi.fn();
      const bridge = Object.assign(Object.create(Bridge.prototype), {
        view, editor, session: client, state: { ship: id }, signal: new AbortController().signal,
        render() {}, refresh() {}, toast() {}, leaveGrid,
        sure(question: { text: string }, accept: () => void) {
          expect(question.text).toContain('Bots keep working');
          confirm = accept;
        },
      });
      bridge.apply();
      expect(send).not.toHaveBeenCalled();
      confirm!();
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0][0].type).toBe('refit');
      await table.advance(15);
      expect(await send.mock.results[0].value).toMatchObject({
        ok: true, made: { type: 'refit', ghosts: [expect.any(Number), expect.any(Number)] },
      });
      expect(leaveGrid).toHaveBeenCalledOnce();
      send.mockRestore();
      const edited = client.view!.ships[id] as OwnShipView;
      expect(edited.crew.bots).toBe(4);
      expect(edited.modules[bay.id!].leaving).toBe(true);
      expect(bayAdvice(edited)).toContain('stays in service');
      expect(client.view!.me.cash).toBe(view.me.cash);
      expect(shortages(client.view!, id)).toContainEqual({ good: 'control', incoming: 0, need: 4 });
      const cancel = client.send({ type: 'cancelRefit', ship: id });
      await table.advance(10);
      expect((await cancel).ok).toBe(true);
      const after = client.view!.ships[id] as OwnShipView;
      expect(after.crew.bots).toBe(4);
      expect(after.modules[bay.id!].leaving).toBeUndefined();
      expect(after.ghosts).toEqual({});
    }
    expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
  }, 30000);

  it('keeps the original bay, bots and their tasks on erase and re-place', () => {
    const { scene, ship, crew, bay } = yard();
    scene.run(30);
    const before = crew().map(b => [b.id, b.bed, b.job?.task]);
    const answer = scene.refit(ship, d => [...d.filter(p => p.id !== bay.id), add('smallBotBay', -5, 1)]);
    expect(answer).toMatchObject({ ok: true, made: { ghosts: [] } });
    expect(bay).toMatchObject({ x: -5, y: 1, leaving: false });
    expect(crew().map(b => [b.id, b.bed, b.job?.task])).toEqual(before);
    expect(scene.stock(ship, 'steel')).toBe(0);
    scene.check();
  });

  it('waits for the last corridor, even if the new bay already touches the hull', () => {
    const { scene, ship, crew, bay } = yard({ steel: 2 });
    const ids = crew().map(b => b.id);
    const answer = scene.refit(ship, d => [...d.map(p => p.id === bay.id ? { ...p, x: 0, y: -4 } : p),
      add('corridor', -1, -3), add('corridor', -2, -3)]);
    expect(answer.ok).toBe(true);
    scene.run(30);
    expect([bay.x, bay.y]).toEqual([-2, -2]);
    expect(walks(ship, bay, planOf(ship).commands)).toBe(true);
    scene.give(ship, { steel: 2 });
    scene.until(() => !ship.ghosts.length, 20);
    expect([bay.x, bay.y]).toEqual([0, -4]);
    expect(walks(ship, bay, planOf(ship).commands)).toBe(true);
    expect(crew().map(b => b.id)).toEqual(ids);
    expect(scene.stock(ship, 'steel')).toBe(0);
  });

  it('builds a corridor in the old bay footprint in the same step as the move', () => {
    const { scene, ship, bay, crew } = yard();
    const ids = crew().map(b => b.id);
    const answer = scene.refit(ship, d => [...d.map(p => p.id === bay.id ? { ...p, x: -1, y: -4 } : p),
      add('corridor', -1, -2)]);
    expect(answer.ok).toBe(true);
    scene.run(30);
    expect([bay.x, bay.y, ship.ghosts.length]).toEqual([-2, -2, 1]);
    expect(crew().map(b => b.id)).toEqual(ids);
    scene.give(ship, { steel: 2 });
    scene.until(() => !ship.ghosts.length, 20);
    expect([bay.x, bay.y]).toEqual([-1, -4]);
    expect(walks(ship, bay, planOf(ship).commands)).toBe(true);
    expect(crew().map(b => b.id)).toEqual(ids);
    expect(scene.stock(ship, 'steel')).toBe(0);
    scene.check();
  });

  it('protects the last crew even in the single-room fallback of a multiple bay refit', () => {
    const { scene, ship, crew } = yard({ steel: 10, polymer: 2, wire: 3, motor: 2, control: 2 });
    expect(scene.add(ship, at('smallBotBay', -5, 1)).ok).toBe(true);
    expect(crew()).toHaveLength(8);
    const answer = scene.refit(ship, d => [...d.filter(p => p.type !== 'smallBotBay'), add('quarters', -6, 1)]);
    expect(answer.ok).toBe(true);
    scene.run(30);
    expect(crew()).toHaveLength(8);
    expect(planOf(ship).quarters.some(q => walks(ship, q, planOf(ship).commands))).toBe(true);
    scene.give(ship, { steel: 4, polymer: 2, control: 2 });
    scene.until(() => !ship.ghosts.length, 20);
    expect(crew()).toHaveLength(10);
    expect(planOf(ship).quarters).toHaveLength(1);
    expect(scene.stock(ship, 'steel')).toBe(0);
  });

  it('debits the old bay only at the swap, waits for a real incoming load and survives a mid-haul resume', () => {
    const { scene, ship, state, crew, refit, bay } = yard({ ...extra, control: 0 });
    const donor = scene.ship(COURIER.modules, { dy: 116, cargo: { control: 4 } });
    scene.ok(refit);
    expect(scene.own(ship).shortfall).toEqual({ control: 4 });
    scene.until(() => state.corps[0].bots.some(b => b.at.on === 'space' && b.n && b.job?.task === 'build'), 350);
    expect(crew()).toHaveLength(4);
    expect(ship.parts).toContain(bay);
    expect(toStock(bay.made)).toEqual({ steel: 10, polymer: 2, wire: 3, motor: 2, control: 2 });
    const saved = JSON.parse(JSON.stringify(state));
    const ticks = scene.until(() => !ship.ghosts.length, 500);
    for (let i = 0; i < ticks; i++) step(saved);
    expect(hashOf(saved)).toEqual(hashOf(state));
    const [home] = planOf(ship).quarters;
    expect(home.type).toBe('quarters');
    expect(crew()).toHaveLength(10);
    expect(crew().every(b => b.bed === home.id)).toBe(true);
    expect(scene.stock(donor, 'control')).toBe(0);
    expect(scene.own(ship).cargo.stock).toEqual({});
    expect(state.piles).toEqual([]);
  });

  it('does not reclaim bay materials on cancellation or consume them twice on retry', () => {
    const { scene, ship, crew, refit, bay } = yard({ ...extra, control: 3 });
    scene.ok(refit);
    scene.run(20);
    expect(crew()).toHaveLength(4);
    expect(scene.stock(ship, 'control')).toBe(3);
    scene.ok({ type: 'cancelRefit', ship: ship.id });
    expect(crew().every(b => b.bed === bay.id)).toBe(true);
    expect(scene.stock(ship, 'steel')).toBe(14);
    expect(scene.stock(ship, 'control')).toBe(3);
    scene.give(ship, { control: 1 });
    scene.ok(refit);
    expect(crew()).toHaveLength(10);
    expect(scene.own(ship).cargo.stock).toEqual({});
    scene.check();
  });

  it('replays 28.58 without rewriting history and lets a nearby crew rescue the old stall', async () => {
    const { scene, state, ship, refit, crew } = yard();
    const donor = scene.ship(COURIER.modules, { dy: 116, cargo: extra });
    scene.ok({ type: 'setSharing', ship: donor.id, on: false });
    const store = new MemoryStore(), match = state.match;
    const host = new Authority(state, [{ last: 0, receipts: [] }],
      { match, phase: 'playing', tick: 0, title: '', mode: 'solo', names: ['Pilot'], updated: 0, devices: [] }, store);
    await host.flush(true);
    const request = { match, seat: 0, seq: 1, id: 'bay', command: refit, hash: payloadHash(refit) };
    const sending = withBays58(() => host.submit(0, request));
    withBays58(() => { for (let i = 0; i < 20; i++) host.tick(); });
    await host.flush();
    const receipt = await sending;
    expect(receipt.ok).toBe(true);
    expect(crew()).toHaveLength(0);
    expect(bayAdvice(scene.own(ship))).toContain('crew');
    const row = (await store.load(match))!;
    row.checkpoint!.rules = '28.58';
    await store.commit(match, { checkpoint: row.checkpoint! });
    expect(goesBack(row)).toBe(0);
    const back = await Authority.restore(store, match);
    expect(hashOf(back.state)).toBe(hashOf(state));
    expect(await back.submit(0, request)).toEqual(receipt);
    await back.flush();
    expect((await store.load(match))!.checkpoint!.rules).toBe(RULES);
    const share: Command = { type: 'setSharing', ship: donor.id, on: true };
    const sharing = back.submit(0, { match, seat: 0, seq: 2, id: 'help', command: share, hash: payloadHash(share) });
    const target = back.state.hulls.find(h => h.id === ship.id)!;
    const helper = back.state.hulls.find(h => h.id === donor.id)!;
    const bots = back.state.corps[0].bots;
    let carrying = false;
    for (let i = 0; i < 900 && target.ghosts.length; i++) {
      back.tick();
      if (bots.some(b => b.home === donor.id && b.n && b.at.on === 'space')) carrying = true;
    }
    await back.flush();
    expect((await sharing).ok).toBe(true);
    expect(carrying).toBe(true);
    expect(target.ghosts).toHaveLength(0);
    expect(back.state.corps[0].bots.filter(b => b.home === ship.id)).toHaveLength(10);
    expect(toStock(cargoOf(helper))).toEqual({});
    expect([...problems(back.state), ...tallyProblems(back.state)]).toEqual([]);
  });
});
