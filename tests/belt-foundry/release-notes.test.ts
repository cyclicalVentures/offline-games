import { afterEach, expect, it, vi } from 'vitest';
import { checkBeltNotes } from '../../scripts/check-belt-notes';
import { releases } from '../../src/games/belt-foundry/release-notes';
import { MatchNotes } from '../../src/games/belt-foundry/ui/release-notes';

afterEach(() => vi.unstubAllGlobals());

function store(value?: string) {
  const records = new Map<string, string>();
  if (value) records.set('belt-foundry.notes.5.played', value);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, text: string) => records.set(key, text),
  });
  return records;
}
const shown = (player = 5, version = '0.22.31') =>
  [...new MatchNotes(version, player).html.matchAll(/data-version="([^"]+)"/g)].map(x => x[1]);

it('has one entry per public release, including the early minor versions and excluding held builds', () => {
  checkBeltNotes(releases[0].version);
  const shipped = ['0.8.1', '0.10.0', '0.10.1', '0.10.2', '0.11.0', '0.12.0', '0.13.0', '0.14.0',
    ...Array.from({length:7}, (_, i) => '0.15.' + i), '0.16.0', '0.16.1',
    '0.17.0', '0.18.0', '0.19.0', '0.20.0', '0.21.0',
    ...Array.from({length:32}, (_, i) => i).filter(i => ![9, 12, 16].includes(i)).map(i => '0.22.' + i)];
  store();
  expect(shown()).toEqual(shipped.reverse());
});

it('shows the new ship, docking and bot instructions once after .33', () => {
  store('0.22.33');
  expect(shown(5, '0.22.34')).toEqual(['0.22.34']);
  const notes = new MatchNotes('0.22.34', 5);
  for (const text of ['follow any visible ship', 'final heading', 'reserved for construction', 'operate a ready fabricator'])
    expect(notes.html).toContain(text);
  notes.started();
  expect(shown(5, '0.22.34')).toEqual([]);
});

it('explains the upload action on the first new match after .32', () => {
  store('0.22.32');
  expect(shown(5, '0.22.33')).toEqual(['0.22.33']);
  expect(new MatchNotes('0.22.33', 5).html).toContain('In Debug, select a log and tap Upload.');
});

it('shows each version since play once, in numeric order without a build label', () => {
  store('0.22.8-b20261228.0058');
  expect(shown(5, '0.22.17')).toEqual(['0.22.17','0.22.15','0.22.14','0.22.13','0.22.11','0.22.10']);
  expect(new MatchNotes('0.22.17', 5).html).not.toContain('b2026');
  store('0.22.30');
  expect(shown()).toEqual(['0.22.31']);
});

it('keeps acknowledgement separate from play and scopes both to the local player', () => {
  const records = store('0.22.28');
  const notes = new MatchNotes('0.22.30',5);
  expect(records.size).toBe(1);
  notes.dismiss();
  expect(shown(5,'0.22.30')).toEqual([]);
  expect(shown()).toEqual(['0.22.31','0.22.30','0.22.29']);
  new MatchNotes('0.22.30',5).started();
  expect(shown()).toEqual(['0.22.31']);
  expect(shown(15)).toHaveLength(51);
  expect([...records.keys()]).toEqual(['belt-foundry.notes.5.played','belt-foundry.notes.5.dismissed']);
});

it('does not mark an unversioned page, roll back play, or show notes for the same version', () => {
  store('0.22.31');
  vi.stubGlobal('document', {querySelector: () => ({content:'development'})});
  expect(MatchNotes.open()).toBeUndefined();
  new MatchNotes('0.22.28',5).started();
  expect(shown()).toEqual([]);
  expect(shown(5,'0.22.30')).toEqual([]);
});

it('describes missing history without guessing from an installation', () => {
  store('<invalid>');
  expect(new MatchNotes('0.22.31',5).html).toContain('Previous version unknown');
  store('0.6.1');
  expect(new MatchNotes('0.22.31',5).html).toContain('Notes before 0.8.1 are unavailable');
});

it('keeps working in this tab when the browser denies storage', () => {
  const blocked = () => { throw Error('Denied'); };
  vi.stubGlobal('localStorage', {getItem:blocked, setItem:blocked});
  new MatchNotes('0.22.31',333).started();
  expect(shown(333)).toEqual([]);
  const notes = new MatchNotes('0.22.31',334);
  notes.dismiss();
  expect(shown(334)).toEqual([]);
});

it('blocks missing, duplicate, empty, vague, overlong and hash entries before signing', () => {
  expect(() => checkBeltNotes('13.2.1')).toThrow(/Add/);
  for (const changes of [[],['TODO.'],['Bug fixes.'],['Add a new 12abcdef.'],['You can ' + 'stop '.repeat(22) + 'now.']])
    expect(() => checkBeltNotes('1.0.0',[{version:'1.0.0',changes}])).toThrow(/short/);
  const item = {version:'1.0.0',changes:['You can send cargo to another ship.']};
  expect(() => checkBeltNotes('1.0.0',[item,item])).toThrow(/unique/);
});
