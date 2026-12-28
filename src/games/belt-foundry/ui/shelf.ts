import { CELL, LAYOUT_WORDS, MAX_NAME, boundsOf, hasBotBay, inspect, type GameMode, type Placed } from '../shared';
import { exampleDraft, examplesFor } from './examples';
import { contents } from './presentation';
import { incompatible } from './expedition/planning';
import type { Editor } from './editor';
import { cleanName, designs, dropDesign, freeName, newId, readDesign, writeDesign, type Design } from './designs';
import { doors, rim, skinFor, underbody } from './hull-skin';
import { frost } from './atlas';
import { room } from './cutaway';
import { button, esc, icon, tool } from './icons';
import { renew, validate } from './plan';

const pictures = new Map<string, string>();
/** A small picture of the whole hull. Where only a few are seen at once, a finer one also shows the rooms of a large ship. */
export function picture(key: string, pieces: Placed[], fine = 1) {
  if (typeof document === 'undefined' || !pieces.length) return '';
  key = fine + key;
  let url = pictures.get(key);
  if (!url) {
    const canvas = document.createElement('canvas');
    canvas.width = 176 * fine;
    canvas.height = 116 * fine;
    const c = canvas.getContext('2d')!;
    const { x, y, w, h } = boundsOf(pieces);
    const s = Math.min(168 / (w + 1), 108 / (h + 1), 26) * fine;
    c.translate(88 * fine - (x + w / 2) * s, 58 * fine - (y + h / 2) * s);
    const skin = skinFor(pieces);
    underbody(c, skin, s, frost);
    for (const p of pieces) room(c, p, s);
    doors(c, skin, s);
    rim(c, skin, s);
    if (pictures.size > 60) pictures.clear();
    pictures.set(key, (url = canvas.toDataURL()));
  }
  return `<img width="88" height="58" draggable="false" alt="" src="${url}">`;
}
/** What it is, and what is left to do before it can be built. */
export function summary(pieces: Placed[]) {
  const { report, problem } = validate(pieces, 'design');
  const reason = report.bots ? problem : LAYOUT_WORDS.noQuarters;
  const size = pieces.length + (pieces.length === 1 ? ' room' : ' rooms');
  return `<small>${report.mobile ? 'Ship' : 'Station'} · ${size}</small>${reason ? `<small class="coral">Not finished. ${esc(reason)}</small>` : ''}`;
}
/** Only copies enter the editor. No save, delete or build actions on an original. */
export function exampleCards(mode?: GameMode) {
  const ships = examplesFor(mode);
  return `<h3>${mode ? 'Built-in ships' : 'Example ships'} · ${ships.length}</h3><small>Tap to edit a copy. Building costs the materials shown.</small>` +
    ships.map(({ key, name, note, pieces }) => {
      const { bom, bots, output, handling } = inspect(pieces);
      return `<div class="design example" data-key="example-${key}">
        <button type="button" class="plain" data-do="example:${key}">
          ${picture('example/' + key, pieces)}
          <span><b>${esc(name)}${key === 'shuttle' ? ' · Colony only' : ''}</b>
          <small>${esc(note)}</small>
          <small class="sky">${bots} bots · ${output} energy/s · ${(handling.speed / CELL).toFixed(1)} cells/s max empty</small>
          <small class="gold">Cost · ${esc(contents(bom))}</small></span>
        </button></div>`;
    }).join('');
}

// Keep every starter in view above the saved designs, even on a short phone.
// The cost of editing a ship depends on which rooms can be reused. Parts
// calculates that bill once the player has previewed a layout on the grid.
function starters(mode: GameMode) {
  return `<div class="row"><h3>Built-in ships</h3><small>Tap to preview</small></div>
    <div class="starter-ships">${examplesFor(mode).map(({ key, name, pieces }) =>
      `<button type="button" data-do="example:${key}">${picture('example/' + key, pieces)}<span>${esc(name)}</span></button>`
    ).join('')}</div>`;
}

const exampleMode = (e: Editor, home: boolean) =>
  !home && (e.kind === 'ship' || e.kind === 'refit') ? e.mode : undefined;

/** One design in a list. The first tap on the bin asks, the second one deletes. */
export function card(d: Omit<Design, 'updated'> & { updated?: number }, asking: boolean, note = '') {
  return asking
    ? `<div class="design" data-key="ask-${d.id}"><b class="grow">Delete “${esc(d.name)}” from this phone?</b>
      ${button('keepDesign', 'Keep')}${button('eraseDesign:' + d.id, 'Delete', 'clear', 'danger')}</div>`
    : `<div class="design" data-key="${d.id}"><button type="button" class="plain" data-do="openDesign:${d.id}" aria-label="Open ${esc(d.name)}">
      ${picture(d.id + '/' + (d.updated ?? JSON.stringify(d.pieces)), d.pieces)}<span><b class="cut">${esc(d.name)}</b>${summary(d.pieces)}${note ? `<small class="gold">${esc(note)}</small>` : ''}</span></button>
      ${d.updated ? tool('copyDesign:' + d.id, 'Copy ' + d.name, 'copy', 'plain', !hasBotBay(d.pieces)) : ''}${tool('dropDesign:' + d.id, 'Delete ' + d.name, 'clear', 'plain')}</div>`;
}
/** Runs what a design card offers. Says what happened, or nothing if the key belongs to somebody else. */
export function cardAction(key: string, id: string, ask: (id: string) => void) {
  switch (key) {
    case 'dropDesign':
      ask(id);
      return '';
    case 'keepDesign':
      ask('');
      return '';
    case 'eraseDesign':
      dropDesign(id);
      ask('');
      return 'Deleted.';
    case 'copyDesign': {
      const from = readDesign(id);
      if (!from) return 'This blueprint is gone.';
      const names = designs().map((d) => d.name);
      return `Copied as “${writeDesign({ ...from, id: newId(), name: freeName(from.name, names) }).name}”.`;
    }
  }
}

/** The designs next to the builder: keep what is on the grid, or put a kept one there. */
export class Shelf {
  private name = '';
  private asking = '';
  private problem = '';
  open(e: Editor) {
    this.name = e.plan.name;
    this.asking = this.problem = '';
  }
  input(field: string, value: string) {
    if (field === 'designName') this.name = value;
  }
  /** `home` is the workshop outside of a match. */
  html(e: Editor, home: boolean) {
    const all = designs();
    const mine = all.find((d) => d.id === e.plan.design);
    const { report, problem } = validate(renew(e.pieces), 'design');
    const missingBay = !report.bots;
    const saved = all
      .filter((d) => !home || d !== mine)
      .map((d) => card(d, this.asking === d.id, incompatible(home ? undefined : e.mode, d.pieces)))
      .join('');
    const mode = exampleMode(e, home);
    const editing = mode && e.kind === 'refit';
    const heading = home ? 'Saved on this phone' : 'My designs';
    const list = saved && !editing ? `<h3>${heading}</h3>${saved}` : saved;
    return `${editing ? starters(mode) + `<h3>My designs · ${all.length}</h3>` : ''}
      <div class="${editing && !mine ? 'blueprint-save' : 'stack'}">
      <label class="design-name">Name<input name="designName" maxlength="${MAX_NAME}" autocomplete="off" value="${esc(this.name)}"></label>
      <div class="actions">${
        home
          ? button('saveDesign', 'Save blueprint', 'save', 'go', missingBay) + (mine ? button('saveNew', 'Save a copy', 'copy', '', missingBay) : '')
          : button('saveNew', 'Save blueprint', 'save', 'go', missingBay) +
            (mine ? button('saveDesign', 'Replace “' + mine.name + '”', 'copy', '', missingBay) : '')
      }</div></div>
      <div role="alert">${esc(this.problem || (missingBay ? LAYOUT_WORDS.noQuarters : ''))}</div>
      ${!missingBay && problem ? `<small>Not finished. ${esc(problem)} You can still save it.</small>` : ''}
      ${list || (mode ? '' : '<p>No other blueprint saved yet.</p>')}
      ${mode && !editing ? exampleCards(mode) : ''}
      <small>Blueprints stay on this phone. Each match has its own set of rooms.</small>`;
  }
  /** Returns what to tell the player. Undefined means that the key is not for the shelf. */
  act(key: string, arg: string, e: Editor, home: boolean): { note: string; close?: boolean; open?: Design } | undefined {
    this.problem = '';
    try {
      if (key === 'saveDesign' || key === 'saveNew') {
        const all = designs();
        const mine = key === 'saveDesign' ? all.find((d) => d.id === e.plan.design) : undefined;
        const others = all.filter((d) => d !== mine).map((d) => d.name);
        const id = mine?.id ?? (home && key === 'saveDesign' && e.plan.design ? e.plan.design : newId());
        // Replacing one from a match keeps its name. The ship in the builder may be called something else.
        const wanted = mine && !home ? mine.name : cleanName(this.name) || e.plan.name;
        const saved = writeDesign({ id, name: freeName(wanted, others), pieces: e.pieces });
        e.keep(saved);
        this.name = e.plan.name;
        return { note: `Saved “${saved.name}” on this phone.`, close: true };
      }
      if (key === 'example') {
        const mode = exampleMode(e, home);
        const copy = mode && exampleDraft(arg, mode);
        return copy ? { note: '', close: true, open: copy } : { note: 'Unavailable in this match.' };
      }
      if (key === 'openDesign') {
        const design = readDesign(arg);
        if (design) {
          const reason = incompatible(home ? undefined : e.mode, design.pieces);
          if (reason) {
            this.problem = reason;
            return { note: reason };
          }
        }
        return design ? { note: '', close: true, open: design } : { note: 'This blueprint is gone.' };
      }
      const note = cardAction(key, arg, (id) => (this.asking = id));
      return note === undefined ? undefined : { note };
    } catch (err) {
      this.problem = err instanceof Error ? err.message : 'Could not save.';
      return { note: '' };
    }
  }
}
export const designIcon = () => icon('design');
