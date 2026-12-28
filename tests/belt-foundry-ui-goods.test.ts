import { describe, expect, it } from 'vitest';
import {
  GOOD_INFO,
  MADE,
  MODULES,
  buildableIn,
  goodsIn,
  RAW,
  RECIPES,
  bomOf,
  expand,
  isRaw,
  leftovers,
  rawIn,
  times,
  type Good,
  type FabGood,
  type MadeGood,
  type ModuleDef,
  type Stock,
} from '../src/games/belt-foundry/shared';
import { MAP, RARE } from '../src/games/belt-foundry/core/rules';
import { discover } from '../src/games/belt-foundry/core/sight';
import { ABOUT, GROUPS, goodPage, goodsList, groupsIn, inventory, recipesWith, roomsWith, shotWith, sources, whereabouts } from '../src/games/belt-foundry/ui/goods';
import { Scene } from './belt-foundry/scene';

describe('ore in a made good', () => {
  it('is what the recipes say, worked out by hand', () => {
    expect(rawIn('iron')).toEqual({ iron: [1, 1] });
    // 6 iron and 2 carbon make 6.
    expect(rawIn('steel')).toEqual({ iron: [1, 1], carbon: [1, 3] });
    // 4 copper make 8.
    expect(rawIn('wire')).toEqual({ copper: [1, 2] });
    // 4 wire, 4 wafer and 2 polymer make 4.
    expect(rawIn('control')).toEqual({ copper: [1, 2], silica: [5, 6], carbon: [2, 3] });
    // 2 steel, 8 wire and 2 wafer make 4.
    expect(rawIn('motor')).toEqual({ iron: [1, 2], copper: [1, 1], silica: [1, 3], carbon: [1, 3] });
    // 3 steel, 4 polymer and 2 coolant make 4.
    expect(rawIn('battery')).toEqual({ iron: [3, 4], silica: [1, 3], ice: [1, 3], carbon: [11, 12] });
    // 4 wire, 6 wafer, 4 control and 2 motor make 4.
    const radar = rawIn('radar')!;
    expect(times(radar.copper!, 4)).toBe(6);
    expect(times(radar.silica!, 4)).toBe(8);
    expect(times(radar.carbon!, 4)).toBeCloseTo(16 / 3, 12);
    expect(times(radar.iron!, 4)).toBe(1);
    expect(rawIn('nav')!.stellium).toEqual([2, 1]);
  });
  it('takes whole batches when nothing is there, and says what they leave', () => {
    const plan = expand({ control: 4 });
    expect(plan.raw).toEqual({ copper: 4, silica: 6, carbon: 6 });
    expect(leftovers({ control: 4 }, plan)).toEqual({ wire: 4, polymer: 4, wafer: 2 });
    // One is as dear as a batch, and leaves the other three.
    expect(leftovers({ control: 1 }, expand({ control: 1 }))).toEqual({ wire: 4, polymer: 4, wafer: 2, control: 3 });
  });
  it('is the same both ways: what whole batches take is in the goods and in what is left', () => {
    const ore = (stock: Stock) =>
      RAW.map((raw) => GOODS.reduce((sum, g) => sum + (stock[g] ? times(rawIn(g)![raw] ?? [0, 1], stock[g]!) : 0), 0));
    for (const g of MADE)
      for (const n of [1, RECIPES[g].output, 7, 100]) {
        const plan = expand({ [g]: n });
        const [bill, left] = [ore({ [g]: n }), ore(leftovers({ [g]: n }, plan))];
        RAW.forEach((raw, i) => expect(bill[i] + left[i], g + n + raw).toBeCloseTo(plan.raw[raw] ?? 0, 9));
      }
  });
  it('is not guessed when recipes run in a circle or an ingredient has none', () => {
    expect(
      rawIn('wire', {
        wire: { inputs: { steel: 1 }, output: 1 },
        steel: { inputs: { wire: 1, iron: 1 }, output: 2 },
      }),
    ).toBeNull();
    expect(rawIn('wire', { wire: { inputs: { polymer: 1 }, output: 1 } })).toBeNull();
    expect(rawIn('wire', { wire: { inputs: { copper: 1 }, output: 0 } })).toBeNull();
    // Every good has one recipe at most, and it is filed under what it makes.
    for (const g of MADE) expect(RECIPES[g].good).toBe(g);
  });
});

const GOODS = goodsIn('warp'),
  BUILDABLE = buildableIn('warp');
describe('the pages about resources', () => {
  const c = new Scene({ empty: false, players: 2 });
  const view = () => c.view(0);
  const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

  it('list every good once, in the same place whatever the player has, and grey out what is not there', () => {
    const shown = GROUPS.flatMap((x) => x.goods);
    expect(shown).toHaveLength(GOODS.length);
    expect(new Set(shown)).toEqual(new Set(GOODS));
    const v = view();
    const html = goodsList(v);
    for (const g of GOODS) {
      const [, look, label] = html.match(new RegExp(`data-do="resource:${g}" class="(.*?)" aria-label="(.*?)"`))!;
      const n = v.me.owned[g] ?? 0;
      expect(look).toBe(n ? '' : 'none');
      expect(label).toBe(`${GOOD_INFO[g].name}, ${n ? n + ' owned' : 'none'}`);
    }
    expect(html).not.toContain('disabled');
  });
  it('know water, food and what the colony makes only in a colony match', () => {
    const more = goodsIn('colony').filter((g) => !GOODS.includes(g));
    expect(more).toEqual(['water', 'food', 'cultures', 'lattice']);
    const v = view();
    for (const g of more) expect(goodsList(v)).not.toContain(`resource:${g}"`);
    // Ice has one use more there, and none of it shows in a warp race.
    expect(recipesWith('ice').map((r) => r.good)).toEqual(['coolant']);
    expect(goodPage(v, 'ice', 1)).not.toContain('Water');
    const there = { ...v, mode: 'colony' as const };
    expect(groupsIn('colony').flatMap((x) => x.goods).sort()).toEqual([...goodsIn('colony')].sort());
    expect(groupsIn('colony').find((x) => x.name === 'Fabricator I')!.goods).toContain('water');
    for (const g of more) expect(goodsList({ ...there, me: { ...v.me, owned: {} } })).toContain(`resource:${g}"`);
    expect(recipesWith('ice', 'colony').map((r) => r.good).sort()).toEqual(['coolant', 'water']);
    const page = (g: Good) => text(goodPage({ ...there, market: { ...v.market, [g]: v.market.steel, water: v.market.ice } }, g, 1));
    expect(page('water')).toContain('Used up in Cafeteria');
    expect(page('food')).toContain('Greenhouse · in a minute');
    for (const g of ['cultures', 'lattice'] as const) {
      expect(page(g)).toContain('Made by the colony');
      expect(page(g)).not.toContain('Recipe');
    }
    expect(page('lattice')).toContain('Advanced battery room 4');
  });
  it('say how to get each good and everything it is for', () => {
    const v = view();
    for (const g of GOODS) {
      const page = goodPage(v, g, 1);
      expect(page).toContain(ABOUT[g]);
      expect(page.includes('<h3>Recipe</h3>')).toBe(!isRaw(g));
      expect(page.includes('<h3>Mined</h3>')).toBe(isRaw(g));
      for (const r of recipesWith(g)) expect(page).toContain(`data-do="resource:${r.good}"`);
      // Every recipe names the simplest room that makes it, from the catalogue, and what needs it.
      const least = (tier: number) => Object.values(MODULES as Record<string, ModuleDef>).filter((m) => m.fab && m.fab.tier >= tier).sort((a, b) => a.fab!.tier - b.fab!.tier)[0].name;
      if (!isRaw(g)) expect(text(page)).toMatch(new RegExp(`${least(RECIPES[g as FabGood].tier)}( or higher)? · ${RECIPES[g as FabGood].seconds} seconds`));
      for (const r of recipesWith(g)) {
        const row = page.slice(page.indexOf(`data-do="resource:${r.good}" aria-label`));
        expect([g, r.good, row.slice(0, row.indexOf('</button>')).includes(`<small>${least(r.tier)}</small>`)]).toEqual([g, r.good, true]);
      }
      // The recipe first, then what it is for, and last the ore it all comes down to.
      const order = ['<h3>Recipe</h3>', '<h3>Used to make</h3>', '<h3>Rooms built with it</h3>', '<h3>Ore it takes</h3>'].map((h) => page.indexOf(h)).filter((at) => at >= 0);
      expect(order).toEqual([...order].sort((a, b) => a - b));
      if (!isRaw(g)) expect(page.slice(page.indexOf('<h3>Ore it takes</h3>') + 4)).not.toContain('<h3>');
      // Rooms of a former size stand in older matches only, at their former price.
      for (const t of BUILDABLE)
        if (bomOf(t, v.project)[g]) expect(text(page)).toContain(`${MODULES[t].name} ${bomOf(t, v.project)[g]}`);
    }
    const control = text(goodPage(v, 'control', 4));
    expect(control).toContain('Fabricator II or higher · 10 seconds for one batch');
    expect(control).toContain('1 on average 0.5 0.83 0.67');
    expect(control).toContain('4 on average 2 3.33 2.67');
    expect(control).toContain('4 from scratch 4 6 6');
    expect(control).toContain('4 from scratch also leaves');
  });
  it('count every unit once, wherever it is, and nothing of anybody else', () => {
    for (let i = 0; i < 12; i++) {
      c.run(50);
      const v = view();
      for (const g of GOODS)
        expect(whereabouts(v, g).reduce((sum, p) => sum + p.n, 0), g).toBe(v.me.owned[g] ?? 0);
    }
    c.hull(1).name = 'Rival';
    expect(JSON.stringify(whereabouts(view(), 'steel'))).not.toContain('Rival');
  });
  it('hold only what is true in this version', () => {
    const near = (g: Good) => MAP.home.some(({ ore }) => ore[g as 'iron']);
    for (const g of RAW) expect(near(g), g).toBe(g !== 'stellium');
    expect(MAP.home.filter(({ ore }) => ore.ice)).toHaveLength(1);
    // More ice lies farther away, and the best of three ores in the middle.
    const ice = MAP.fields.find(({ ore }) => (ore.ice ?? 0) >= 5)!;
    expect(ice.rocks).toBeGreaterThan(1);
    const { reach, fields, rare } = MAP.middle!;
    for (const { ore, share } of fields) {
      expect(ore).toMatchObject({ stellium: expect.any(Number), copper: expect.any(Number), silica: expect.any(Number) });
      for (const other of MAP.fields) expect(share).toBeGreaterThan(other.share);
    }
    expect(rare).toBeGreaterThan(0.5);
    expect(reach).toBeLessThanOrEqual(MAP.quasar!.reach);
    const v = view();
    // Said where a map has a quasar, and only there.
    v.map.quasar = { x: 0, y: 0, ...MAP.quasar! };
    expect(goodPage(v, 'stellium', 1)).toContain('No known rock has it. Most of it lies around the quasar.');
    delete v.map.quasar;
    expect(goodPage(v, 'stellium', 1)).toContain('No known rock has it. Fly farther out to find some.');
    expect(RARE.share).toBeLessThan(0.2);
    expect(recipesWith('stellium').map((r) => r.good)).toEqual(['core', 'nav', 'powerAssembly']);
    const rooms = (g: MadeGood) => roomsWith(g, view().project).map((r) => r.type);
    expect(rooms('nav')).toEqual(['warpGnc']);
    expect(rooms('core')).toEqual(['warpCore', 'manifold']);
    expect(rooms('powerAssembly').sort()).toEqual(['bigReactor', 'heavyBeam', 'heavyCannon', 'heavyShield', 'largeThruster', 'manifold']);
    expect(rooms('steel').length).toBeGreaterThan(BUILDABLE.length * 0.75);
    expect(shotWith('steel')).toEqual(['cannon', 'heavyCannon', 'interceptor']);
    for (const [g, by] of [
      ['motor', ['exchanger', 'radar']],
      ['coolant', ['exchanger', 'battery']],
      ['control', ['radar', 'core', 'nav', 'powerAssembly']],
      ['wire', ['control', 'motor', 'radar', 'powerAssembly']],
      ['wafer', ['control', 'motor', 'radar']],
      ['radar', ['nav']],
    ] as const)
      expect(recipesWith(g).map((r) => r.good)).toEqual(by);
    expect(rooms('motor')).toContain('cannon');
    expect(rooms('coolant')).toContain('shield');
    expect(rooms('battery')).toEqual(expect.arrayContaining(['beam', 'shield']));
  });
  it('list the rocks with an ore, nearest first, and never how much is out of sight', () => {
    const wide = new Scene({ empty: false });
    wide.run(1);
    // Every rock of a start is in sight from the beginning, so one is announced that nobody has looked at.
    const { rocks, corps } = wide.state;
    discover(wide.state, corps[0], rocks.find((r) => r.roams && !corps[0].finds.some((f) => f.rock === r.id))!, false);
    const v = wide.view();
    const ship = Object.values(v.ships).find((s) => s.own)!;
    let hidden = 0;
    for (const g of RAW) {
      const found = sources(v, g, ship);
      expect(found.map(({ id }) => id).sort()).toEqual(
        Object.entries(v.rocks).filter(([, r]) => r.ores.includes(g)).map(([id]) => +id).sort(),
      );
      found.slice(1).forEach(({ far }, i) => expect(far).toBeGreaterThanOrEqual(found[i].far));
      const page = goodPage(v, g, 1, ship);
      for (const { id, rock } of found.slice(0, 5)) {
        const label = page.match(new RegExp(`data-do="site:${id}" aria-label="(.*?)"`))![1];
        if (rock.live) expect(label).toContain(`, ${rock.stock![g]} units, `);
        else {
          hidden++;
          expect(rock.stock).toBeNull();
          expect(label).toContain('amount unknown');
        }
      }
      if (!found.length) expect(page).toContain('No known rock has it.');
    }
    expect(hidden).toBeGreaterThan(0);
  });
  it('lead to the market in a match, but not in the lesson', () => {
    const page = (v: ReturnType<typeof view>) => inventory(v, 'steel', { craft: 1, opened: true, map: true });
    const lesson = new Scene({ practice: true });
    expect(page(view())).toContain('data-do="exchange:steel"');
    expect(page(lesson.view())).not.toContain('exchange:');
    expect(page(lesson.view())).not.toContain('data-do="depot"');
  });
});
