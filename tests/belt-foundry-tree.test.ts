import { describe, expect, it } from 'vitest';
import { COLONY_MODULES, GROUP_NAMES, MODULES, buildableIn, type Blocker, type ModuleType, type OwnModuleView } from '../src/games/belt-foundry/shared';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { viewFor } from '../src/games/belt-foundry/core/seat';
import { coral, brass, frost, mint } from '../src/games/belt-foundry/ui/atlas';
import { shortName } from '../src/games/belt-foundry/ui/presentation';
import { hopeOf, signsOf } from '../src/games/belt-foundry/ui/signs';
import { folders, foldersIn, pathTo, span, tree } from '../src/games/belt-foundry/ui/tree';

const view = viewFor(newMatch({ match: 'tree', seed: 1, practice: false, players: [{ name: 'A', human: true }] }), 0);
const BUILDABLE = buildableIn('warp');
const parts = (html: string) => [...html.matchAll(/data-part="(\w+)"/g)].map((m) => m[1]);
const branches = (html: string) => [...html.matchAll(/data-do="((?:category|family):[^"]+)"/g)].map((m) => m[1]);

describe('the parts tree', () => {
  it('has a folder for each category, and every part that can be built in exactly one place', () => {
    expect(folders.map((f) => f.name)).toEqual(['structure', 'command', 'bots', 'power', 'propulsion', 'mining', 'industry', 'storage', 'combat', 'project'].map((g) => GROUP_NAMES[g as keyof typeof GROUP_NAMES]));
    const all = folders.flatMap((f) => [...f.parts, ...f.folders.flatMap((k) => k.parts)]);
    expect([...all].sort()).toEqual([...BUILDABLE].sort());
  });

  it('has rooms for people and no warp drive in a colony match', () => {
    const all = foldersIn('colony').flatMap((f) => [...f.parts, ...f.folders.flatMap((k) => k.parts)]);
    expect([...all].sort()).toEqual([...buildableIn('colony')].sort());
    expect(all).toEqual(expect.arrayContaining([...COLONY_MODULES]));
    for (const t of ['warpCore', 'manifold', 'warpGnc', 'storage', 'batteryRoom'] as const) expect(all).not.toContain(t);
    for (const t of COLONY_MODULES) expect(BUILDABLE).not.toContain(t);
    const colony = foldersIn('colony').map((f) => f.key);
    expect(colony).toContain('category:Passengers');
    expect(branches(tree({ ...view, mode: 'colony' }, new Set()))).toEqual(colony);
    expect(pathTo('bigOxygen', foldersIn('colony'))).toEqual(['category:Passengers', 'family:Oxygen']);
  });

  it('sorts combat into cannons, beams and shields, with the interceptor beside them', () => {
    const combat = folders.find((f) => f.name === 'Combat')!;
    expect(combat.folders.map((f) => [f.name, f.parts])).toEqual([
      ['Cannons', ['cannon', 'heavyCannon']],
      ['Beams', ['beam', 'heavyBeam']],
      ['Shields', ['shield', 'heavyShield']],
    ]);
    expect(combat.parts).toEqual(['interceptor']);
    expect(pathTo('heavyBeam')).toEqual(['category:Combat', 'family:Beams']);
    expect(pathTo('interceptor')).toEqual(['category:Combat']);
  });

  it('shows only what is in open folders', () => {
    expect(parts(tree(view, new Set()))).toEqual([]);
    expect(branches(tree(view, new Set()))).toHaveLength(folders.length);
    const combat = tree(view, new Set(['category:Combat']));
    expect(parts(combat)).toEqual(['interceptor']);
    expect(branches(combat)).toEqual(expect.arrayContaining(['family:Cannons', 'family:Beams', 'family:Shields']));
    // A closed folder of two sizes says so.
    expect(combat).toContain('Light · Heavy');
    expect(parts(tree(view, new Set(['category:Combat', 'family:Beams'])))).toEqual(['beam', 'heavyBeam', 'interceptor']);
    // An open family inside a closed category stays out of sight.
    expect(parts(tree(view, new Set(['family:Beams'])))).toEqual([]);
  });

  it('writes a name or a size on every part in every folder', () => {
    const every = new Set(folders.flatMap((f) => [f.key, ...f.folders.map((k) => k.key)]));
    const html = tree(view, every);
    const names = [...html.matchAll(/data-part="(\w+)".*?<b>(.*?)<\/b>/gs)].map(([, type, name]) => [type, name]);
    expect(names).toHaveLength(BUILDABLE.length);
    for (const [type, name] of names) {
      const t = type as ModuleType;
      const d = MODULES[t];
      expect(name, type).toBe(pathTo(t).length > 1 && d.size ? d.size : shortName(d));
    }
    expect(names).toEqual(expect.arrayContaining([['reactor', 'Reactor'], ['bigReactor', 'Power core']]));
    expect(tree(view, new Set(['category:Power']))).toContain('Reactor · Power core');
  });

  it.each(['warp', 'colony'] as const)('lists the wheel and all three thrusters directly under Propulsion in %s', (mode) => {
    const open = tree({ ...view, mode }, new Set(['category:Propulsion']));
    expect(parts(open)).toEqual(['reactionWheel', 'thruster', 'mediumThruster', 'largeThruster']);
    expect(pathTo('reactionWheel', foldersIn(mode))).toEqual(['category:Propulsion']);
    expect(parts(tree({ ...view, mode }, new Set(['category:Command'])))).toEqual(['command', 'radar', 'automationCore']);
    expect(branches(open).filter((b) => b.startsWith('family:'))).toEqual([]);
    expect(['thruster', 'mediumThruster', 'largeThruster'].map((t) => span(t as ModuleType))).toEqual(['2 cells free behind', '3 cells free behind', '4 cells free behind']);
  });

  it('tells range, arc and what a shield covers from the catalogue, and names every part in full', () => {
    const spans: Partial<Record<ModuleType, string>> = {
      cannon: '55 cells · 360°',
      heavyCannon: '55 cells · 225°',
      beam: '50 cells · 160°',
      heavyBeam: '50 cells · 160°',
      shield: 'front 180° · 6 cells',
      heavyShield: 'front 120° · 12 cells',
      storage: '',
    };
    for (const [t, text] of Object.entries(spans)) expect(span(t as ModuleType)).toBe(text);
    const open = tree(view, new Set(folders.flatMap((f) => [f.key, ...f.folders.map((k) => k.key)])));
    expect(parts(open)).toHaveLength(BUILDABLE.length);
    for (const t of BUILDABLE) expect(open).toContain(`aria-label="${MODULES[t].name}"`);
  });
});

describe('signs on rooms', () => {
  const room = (state: OwnModuleView['status']['state'], ...blockers: Blocker[]) => ({ status: { state, blockers } }) as OwnModuleView;
  const energy = (supply: 'coming' | 'waiting' | 'noRoute' | 'none'): Blocker => ({ code: 'noEnergy', stored: 0, need: 1, supply });

  it('stay away from rooms that work or have nothing to do', () => {
    expect(signsOf(room('running'))).toEqual([]);
    expect(signsOf(room('ready', { code: 'noTarget' }))).toEqual([]);
    // At its limit a fabricator has nothing to do either, but you want to know that it was you who stopped it.
    expect(signsOf(room('ready', { code: 'stockTarget', good: 'steel', have: 20, limit: 20 }))).toEqual([{ mark: 'limit', color: mint, note: '20/20' }]);
  });

  it('tell by their color whether help is coming, waits for a bot, or there is none', () => {
    expect(signsOf(room('blocked', energy('coming')))).toEqual([{ mark: 'energy', color: frost }]);
    expect(signsOf(room('blocked', energy('waiting')))).toEqual([{ mark: 'energy', color: brass }]);
    expect(signsOf(room('blocked', energy('none')))).toEqual([{ mark: 'energy', color: coral }]);
    const operator: Blocker = { code: 'noOperator', have: 0, need: 2, bot: 'coming' };
    expect(signsOf(room('blocked', operator))).toEqual([{ mark: 'bot', color: frost }]);
    expect(hopeOf({ ...operator, bot: 'waiting' })).toBe('waiting');
    expect(hopeOf({ code: 'unreachable' })).toBe('none');
  });

  it('name each missing good once, most important reason first, and a way that is cut off', () => {
    const wants = (good: 'iron' | 'carbon', supply: 'coming' | 'noRoute' | 'none'): Blocker => ({ code: 'noMaterial', good, have: 0, need: 4, supply });
    expect(signsOf(room('blocked', wants('iron', 'coming'), wants('carbon', 'none'), wants('iron', 'coming'))).map((s) => s.mark)).toEqual([
      { good: 'iron' },
      { good: 'carbon' },
    ]);
    expect(signsOf(room('blocked', wants('iron', 'noRoute'))).map((s) => s.mark)).toEqual([{ good: 'iron' }, 'path']);
    // Only one broken way, however many things cannot get through.
    expect(signsOf(room('blocked', { code: 'unreachable' }, energy('noRoute'))).map((s) => s.mark)).toEqual(['path', 'energy']);
  });
});
