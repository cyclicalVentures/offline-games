import { GOOD_INFO, GROUPS, GROUP_NAMES, MODULES, bomOf, buildableIn, type Family, type GameMode, type Good, type ModuleGroup, type ModuleType, type View } from '../shared';
import { paint, holdRow } from './dom';
import { badge, stamp, stockKinds } from './atlas';
import { lacking, type Funds } from './parts';
import { shortName } from './presentation';
import { effect, needsLine, span } from './stats';
export { span } from './stats';
import { esc, icon, tool, type Icon } from './icons';

const icons: Record<ModuleGroup, Icon> = {
  structure: 'layers',
  command: 'ship',
  bots: 'bot',
  power: 'power',
  propulsion: 'move',
  mining: 'mine',
  industry: 'build',
  storage: 'cargo',
  combat: 'shield',
  project: 'project',
  living: 'people',
};

/** A folder of the parts list. What it holds is worked out from the catalogue. */
interface Folder {
  key: string;
  name: string;
  icon?: Icon;
  folders: Folder[];
  parts: ModuleType[];
}
const sort = (mode: GameMode): readonly Folder[] => GROUPS.flatMap((group) => {
  const parts = buildableIn(mode).filter((t) => MODULES[t].group === group);
  if (!parts.length) return [];
  const all = [...new Set(parts.flatMap((t) => MODULES[t].family ?? []))] as Family[];
  // Keep the three thrusters beside the wheel, each one tap away.
  const flat = group === 'propulsion' || (all.length === 1 && parts.every((t) => MODULES[t].family));
  const families = flat ? [] : all;
  return {
    key: 'category:' + GROUP_NAMES[group],
    name: GROUP_NAMES[group],
    icon: icons[group],
    folders: families.map((name) => ({
      key: 'family:' + name,
      name,
      folders: [],
      parts: parts.filter((t) => MODULES[t].family === name),
    })),
    parts: families.length ? parts.filter((t) => !MODULES[t].family) : parts,
  };
});
const sorted: Readonly<Record<GameMode, readonly Folder[]>> = { warp: sort('warp'), colony: sort('colony') };
/** Each kind of match has its own list, and shows nothing that it does not know. */
export const foldersIn = (mode: GameMode) => sorted[mode];
export const folders = foldersIn('warp');
/** The folders to open to see a part, outermost first. */
export function pathTo(t: ModuleType, list: readonly Folder[] = folders): string[] {
  for (const f of list) {
    if (f.parts.includes(t)) return [f.key];
    const inside = pathTo(t, f.folders);
    if (inside.length) return [f.key, ...inside];
  }
  return [];
}

const thumbnails = new Map<ModuleType, string>();
export function thumbnail(t: ModuleType) {
  if (typeof document === 'undefined') return '';
  let url = thumbnails.get(t);
  if (!url) {
    const img = document.createElement('canvas');
    img.width = img.height = 96;
    const { w, h } = MODULES[t],
      a = 94 / Math.max(w, h);
    img.getContext('2d')!.drawImage(stamp(t, a), 48 - (a * w) / 2, 48 - (a * h) / 2, a * w, a * h);
    thumbnails.set(t, (url = img.toDataURL()));
  }
  return `<img width="42" height="42" draggable="false" alt="" src="${url}">`;
}

const amounts = (word: string, list: [Good, number][]) =>
  list.length ? `<i>${word}</i>${list.map(([g, n]) => `<span>${badge(g)}${n}</span>`).join('')}` : '';
const spoken = (word: string, list: [Good, number][]) =>
  list.length ? '. ' + word + ' ' + list.map(([g, n]) => n + ' ' + GOOD_INFO[g].name).join(', ') : '';
function shortage(t: ModuleType, cost: ReturnType<typeof bomOf>, spare?: Funds) {
  const { missing, bring } = spare ? lacking(cost, spare) : { missing: [], bring: [] };
  return {
    label: MODULES[t].name + spoken('Missing', missing) + spoken('Bring', bring),
    html: amounts('Missing', missing) + amounts('Bring', bring),
  };
}
/** A narrow list may break the line before a bracket, not inside it. */
const together = (text: string) => text.replace(/\(.*?\)/g, (part) => part.replaceAll(' ', '\u00a0'));
/** Inside a family its name is above it already, and the size is enough. Two kinds without a size have their names. */
function leaf(t: ModuleType, view: Pick<View, 'project'>, active: boolean, inFamily: boolean, spare?: Funds) {
  const { size, w, h } = MODULES[t];
  const cost = bomOf(t, view.project);
  const goods = stockKinds(cost)
    .map((g) => '<span>' + badge(g) + cost[g] + '</span>')
    .join(' ');
  const [does, reach] = [effect(t), span(t)];
  const lack = shortage(t, cost, spare);
  const label = (inFamily && size) || shortName(MODULES[t]);
  return `<div class="partrow${lack.html ? ' short' : ''}"><button type="button" data-part="${t}" data-do="part:${t}" aria-label="${esc(lack.label)}" class="${active ? 'active' : ''}">${thumbnail(t)}<b>${esc(label)}</b> <small>${w}×${h}</small>${does ? ` <small class="does">${together(does)}</small>` : ''}<span class="cost runs">${needsLine(t)}${reach ? `<span>${reach}</span>` : ''}</span><span class="cost">${goods}</span><span class="cost lacks">${lack.html}</span></button>
      ${tool('partInfo:' + t, 'About ' + MODULES[t].name, 'info', 'plain')}</div>`;
}
function branchBody(f: Folder, view: Pick<View, 'project'>, opened: ReadonlySet<string>, active?: ModuleType, spare?: Funds): string {
  const open = opened.has(f.key);
  const sizes = f.parts.map((t) => MODULES[t].size ?? (f.key.startsWith('family:') ? MODULES[t].name : '')).filter(Boolean);
  const inside = open
    ? f.folders.map((k) => branch(k, view, opened, active, spare)).join('') + f.parts.map((t) => leaf(t, view, t === active, f.key.startsWith('family:'), spare)).join('')
    : '';
  return `<button type="button" class="branch ${open ? 'active' : ''}" data-do="${f.key}" aria-expanded="${open}">${icon('next')}${
    f.icon ? icon(f.icon) : thumbnail(f.parts[0])
  }<span>${f.name}${sizes.length && !open ? `<small>${sizes.join(' · ')}</small>` : ''}</span></button>${open ? `<div class="twigs">${inside}</div>` : ''}`;
}
function branch(f: Folder, view: Pick<View, 'project'>, opened: ReadonlySet<string>, active?: ModuleType, spare?: Funds) {
  return `<div class="limb" data-key="${f.key}">${branchBody(f, view, opened, active, spare)}</div>`;
}
/** `spare` is what is left to build with. Without it, as outside of a match, nothing is marked as too dear. */
export const tree = (view: Pick<View, 'project'> & Partial<Pick<View, 'mode'>>, opened: ReadonlySet<string>, active?: ModuleType, spare?: Funds) =>
  foldersIn(view.mode ?? 'warp').map((f) => branch(f, view, opened, active, spare)).join('');

function anchor(root: HTMLElement) {
  const bounds = root.getBoundingClientRect();
  const first = root.querySelector('[data-held]') ??
    document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + 1)?.closest('.branch,.partrow');
  if (first && root.contains(first)) return holdRow(root, first);
}

/** Only opening a folder creates new part buttons. Ticks and selection
 * update the existing controls, keeping focus and pointer capture. */
export class PartsTree {
  private catalogue = '';
  private funds = '';
  private active?: ModuleType;
  private changed?: string;

  constructor(private root: HTMLElement, private opened: Set<string>) {}
  toggle(key: string) {
    if (!this.opened.delete(key)) this.opened.add(key);
    this.changed = key;
  }
  update(view: Pick<View, 'project'> & Partial<Pick<View, 'mode'>>, active?: ModuleType, spare?: Funds) {
    const { root, opened, changed } = this;
    const catalogue = (view.mode ?? 'warp') + '/' + view.project.variant;
    const funds = JSON.stringify(spare ?? null);
    this.changed = undefined;
    if (this.catalogue !== catalogue) {
      this.catalogue = catalogue;
      this.funds = funds;
      this.active = active;
      root.innerHTML = tree(view, opened, active, spare);
      return;
    }
    if (changed) {
      const limb = root.querySelector<HTMLElement>(`[data-key="${CSS.escape(changed)}"]`);
      const folder = foldersIn(view.mode ?? 'warp').flatMap(f => [f, ...f.folders]).find(f => f.key === changed);
      if (limb && folder) {
        const restore = holdRow(root, limb.firstElementChild!);
        paint(limb, branchBody(folder, view, opened, active, spare));
        restore?.();
      }
    }
    if (active !== this.active) {
      root.querySelector('[data-part].active')?.classList.remove('active');
      if (active) root.querySelector(`[data-part="${active}"]`)?.classList.add('active');
      this.active = active;
    }
    if (funds === this.funds) return;
    this.funds = funds;
    const restore = anchor(root);
    for (const button of root.querySelectorAll<HTMLElement>('[data-part]')) {
      const t = button.dataset.part as ModuleType;
      const lack = shortage(t, bomOf(t, view.project), spare);
      if (button.getAttribute('aria-label') === lack.label) continue;
      button.setAttribute('aria-label', lack.label);
      button.parentElement!.classList.toggle('short', !!lack.html);
      button.querySelector('.lacks')!.innerHTML = lack.html;
    }
    restore?.();
  }
}
