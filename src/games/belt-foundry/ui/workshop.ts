import { MODULES, type ModuleType } from '../shared';
import { begun, designs, freeName, newId, readDesign, readDraft, sameRooms, type Design } from './designs';
import { paint } from './dom';
import { Editor } from './editor';
import { button, esc, tool } from './icons';
import { switchCoverage } from './coverage';
import { switchPaths } from './paths';
import { Shelf, card, cardAction, exampleCards } from './shelf';
import { exampleDraft } from './examples';
import { sheet, type SheetData } from './widgets';

/** Designing without a match. It needs no connection and no other player. */
export class Workshop {
  private editor?: Editor;
  private shelf = new Shelf();
  private panel = '';
  private info?: ModuleType;
  private asking = '';
  private note = '';
  private dismiss = 0;
  private life = new AbortController();
  constructor(
    private el: HTMLElement,
    private exit: () => void,
  ) {
    const { signal } = this.life;
    el.onclick = el.oninput = null;
    el.addEventListener(
      'click',
      (e) => {
        const b = (e.target as Element).closest<HTMLElement>('[data-do]');
        if (!b || b.closest(':disabled,[inert]')) return;
        // The builder follows the finger on the parts list itself.
        if (b.hasAttribute('data-part') && (e as MouseEvent).detail > 0) return;
        this.run(b.dataset.do!);
      },
      { signal },
    );
    el.addEventListener(
      'input',
      (e) => {
        const { name, value } = e.target as HTMLInputElement;
        this.shelf.input(name, value);
      },
      { signal },
    );
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        this.run(this.panel ? 'close' : this.editor?.connecting ? 'cancelCorridors' : this.editor ? 'leaveGrid' : 'home');
      },
      { signal },
    );
    this.list();
  }
  close() {
    this.life.abort();
    clearTimeout(this.dismiss);
    this.editor?.close();
    this.editor = undefined;
  }
  /** Everything on this phone. What was begun and never saved comes first, so that nobody loses it. */
  private list() {
    const saved = designs();
    const changed = (d: Design) => {
      const draft = readDraft(d.id);
      return draft && (draft.name !== d.name || !sameRooms(d.pieces, draft.pieces));
    };
    const cards = [
      ...begun().map((d) => card(d, this.asking === d.id, 'Not saved yet')),
      ...saved.map((d) => card(d, this.asking === d.id, changed(d) ? 'Has changes that are not saved' : '')),
    ];
    paint(
      this.el,
      `<main class="menu-bg setup"><section class="window pad stack designs">
      <div class="row"><h2>My blueprints</h2>${tool('home', 'Back', 'close')}</div>
      <div class="stack scroll">${cards.join('')}${exampleCards()}</div>
      <div role="status">${esc(this.note)}</div>
      <div class="actions">${button('newDesign', 'New blueprint', 'plus', 'hot')}</div></section></main>`,
    );
  }
  private edit(design: Pick<Design, 'id' | 'name'> & Partial<Design>) {
    this.editor?.close();
    this.panel = this.asking = this.note = '';
    this.el.innerHTML = `<main class="console studio"><div class="workshop"></div><div class="panels"></div><div class="toast" role="status"></div></main>`;
    this.editor = new Editor(this.el.querySelector<HTMLElement>('.workshop')!, undefined, -1, 'design', false, undefined, design);
  }
  private leave() {
    this.editor?.close();
    this.editor = undefined;
    this.panel = this.note = '';
    this.el.replaceChildren();
    this.list();
  }
  private toast(text: string) {
    const out = this.el.querySelector('.toast');
    if (!out) {
      this.note = text;
      return this.list();
    }
    clearTimeout(this.dismiss);
    out.textContent = text;
    this.dismiss = window.setTimeout(() => (out.textContent = ''), 4100);
  }
  private sheet(e: Editor): SheetData | undefined {
    if (this.panel === 'designs') return { title: 'My blueprints', body: this.shelf.html(e, true), wide: true };
    if (this.panel === 'materials') return { title: 'Parts for this blueprint', body: e.panel(), wide: true };
    if (this.panel === 'capacity') return { title: 'Bots, power and thrust', body: e.capacity(), wide: true };
    if (this.panel === 'partInfo' && this.info)
      return {
        title: MODULES[this.info].name,
        body: e.panel(this.info),
        foot: e.chooseButton(this.info),
        wide: true,
      };
  }
  private render() {
    const e = this.editor;
    if (!e) return this.list();
    const data = this.sheet(e);
    paint(this.el.querySelector('.panels')!, data ? sheet(data, this.panel) : '');
  }
  private run(action: string) {
    const [key, arg] = action.split(':');
    const e = this.editor;
    if (key === 'home') return this.exit();
    if (!e) {
      this.note = '';
      if (key === 'newDesign') {
        const names = [...designs(), ...begun()].map((d) => d.name);
        this.edit({ id: newId(), name: freeName('Blueprint', names) });
        // An untouched design is worth keeping too: its place in the list is the way back to it.
        this.editor!.plan.save();
      } else if (key === 'example') {
        const copy = exampleDraft(arg);
        if (copy) this.edit(copy);
      } else if (key === 'openDesign') {
        const design = readDesign(arg) ?? begun().find((d) => d.id === arg);
        if (design) this.edit(design);
        else this.list();
      } else {
        try {
          this.note = cardAction(key, arg, (id) => (this.asking = id)) ?? '';
        } catch (err) {
          this.note = err instanceof Error ? err.message : 'Could not save.';
        }
        this.list();
      }
      return;
    }
    const known = this.shelf.act(key, arg, e, true);
    if (known) {
      if (known.open) return this.edit(known.open);
      if (known.close) this.panel = '';
      if (known.note) this.toast(known.note);
    } else if (key === 'close') this.panel = '';
    else if (key === 'leaveGrid') return this.leave();
    else if (key === 'designs' || (key === 'apply' && !readDesign(e.plan.design!))) {
      // The first time it needs a name.
      this.shelf.open(e);
      this.panel = 'designs';
    } else if (key === 'apply') {
      this.shelf.open(e);
      const done = this.shelf.act('saveDesign', '', e, true)!;
      if (done.close) this.toast(done.note);
      else this.panel = 'designs';
    } else if (key === 'materials' || key === 'capacity') this.panel = key;
    else if (key === 'partInfo') {
      this.info = arg as ModuleType;
      this.panel = key;
    } else if (key === 'use') {
      this.panel = '';
      e.pickPart(arg as ModuleType, false);
    } else if (key === 'paths') {
      switchPaths();
      e.refresh();
    } else if (key === 'coverage') {
      switchCoverage();
      e.refresh();
    } else {
      if (key === 'resetPlan') this.panel = '';
      e.act(key, arg);
    }
    this.render();
  }
}
