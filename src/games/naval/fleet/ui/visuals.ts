import type { Build, Hull, Path, PlaceKind } from '../model';
import { FLEET } from '../upgrades';
import sea from '../../art/sea.webp';
import sites from '../../art/sites.webp';
import cutaway from '../../art/ship.webp';
import cover from '../../art/keyart.webp';

export const art = { sea, sites, cutaway, cover };
export const colors = ['#74bcf4', '#f3be58', '#ff8c72', '#7ed4aa'];
export const emblems = ['anchor', 'star', 'bolt', 'wheel'] as const;
export const escape = (text: unknown) =>
  String(text ?? '').replace(
    /[&<>"']/g,
    (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!,
  );
export const title = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const paths = {
  anchor:
    '<circle cx="12" cy="5" r="2.4"/><path d="M12 7.5v13M7.5 10h9M3 14c1.3 4.8 5.2 6.6 9 6.6s7.7-1.8 9-6.6m-18 0 .2 4m-.2-4 3.7 1m14.3-1-.2 4m.2-4-3.7 1"/>',
  bolt: '<path d="m13 2-9 12h7l-1 8 10-14h-7z" fill="currentColor" stroke-linejoin="round"/>',
  titanium:
    '<path d="m3 12 3-5h13l3 7-5 4H2z" fill="currentColor" stroke="none"/><path d="m3.5 12 12 .4 3.5-5M15.5 12.5 17 17" stroke="var(--metal-ink,#496168)" stroke-width="1.6"/>',
  ruby: '<path d="m5 5 13-.4 4 6.2L12 21 2 11z" fill="currentColor"/><path d="m3 11 18-.3M8 6l-2 5 6 9 5-9-2-5" stroke="#842d42" stroke-width="1.1"/>',
  star: '<path d="m12 2.7 2.8 5.8 6.3.9-4.5 4.5 1.1 6.3-5.7-3-5.7 3 1.1-6.3-4.5-4.5 6.3-.9z" fill="currentColor" stroke-width="1"/>',
  crown:
    '<path d="m2.5 7 5.2 2.9L12 3l4.2 6.9L21.5 7l-2.3 10h-14z" fill="currentColor" stroke-width="1"/><path d="M5.7 20h12.6"/>',
  flag: '<path d="M5 21V4m0 1c5.4-4.3 8.8 4.1 15-1v10c-5.6 4-9.8-3.8-15 .5"/>',
  lamp: '<path d="M8 19 9.3 9h5.4L16 19m-10 2h12M8 9h8M9 9V5h6v4m-7-4 4-3 4 3M2 7l4 1m16-1-4 1"/>',
  engine:
    '<path d="M7 7h7l2 3h3v7H8l-3-4H3V9h4zM7 5h6M20 9h2v8h-2M2 8v7"/><circle cx="12.5" cy="12" r="2.6"/>',
  hold: '<path d="m3 8 9-4 9 4v11l-9 3-9-3zm0 0 9 4 9-4m-9 4v10m-4-12 9-4"/>',
  crane: '<path d="M3 21h9M6 20V6l13-3v3L8 10m8-3v6m0 0c3 0 4.2 1.3 4.1 3.3a3 3 0 0 1-6 .2"/>',
  guns: '<path d="m5 14 9-5 3 3-7 6H5zm7-4 7-5 2 2-6 5M5 18h12v3H4z"/>',
  target:
    '<circle cx="12" cy="12" r="7"/><path d="M12 2v6m10 4h-6m-4 10v-6M2 12h6"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  sonar:
    '<circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M8.5 7.7a5.5 5.5 0 0 0 0 8.6m7-8.6a5.5 5.5 0 0 1 0 8.6M5 4a10 10 0 0 0 0 16M19 4a10 10 0 0 1 0 16"/>',
  repair:
    '<path d="M20.7 3.4a5.5 5.5 0 0 1-7.5 6.8l-8.6 9.6a2.1 2.1 0 0 1-3-3l9.5-8.6a5.5 5.5 0 0 1 7-6.8l-3.7 3.5.7 2.2 2.2.8z" fill="currentColor" stroke-width=".8"/>',
  refit:
    '<path d="M3 19h18M6 16V4m6 12V7m6 9V4M3.5 9h5m1 4h5m1-5h5"/><circle cx="6" cy="9" r="1.8" fill="currentColor"/><circle cx="12" cy="13" r="1.8" fill="currentColor"/>',
  armor: '<path d="m12 2 8 3.4v6.1c0 4.3-3.2 7.5-8 10-4.8-2.5-8-5.7-8-10V5.4z"/><path d="M12 5v12"/>',
  industry: '<path d="M3 21V11l6-4v5l6-4v4h5V3h2v18zm3-5h2m3 0h2m3 0h2"/>',
  sub: '<path d="M6 12h10c3 0 5.5 2 5.5 4S19 20 16 20H7c-3 0-5-2-5-4s1.5-4 4-4zm4 0V8h5v4m-1-4V4h4"/><circle cx="8" cy="16" r="1"/>',
  route:
    '<circle cx="4.5" cy="17.5" r="2.5"/><circle cx="19.5" cy="5.5" r="2.5"/><path d="M7 17.5h6a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h6"/>',
  bot: '<rect x="4" y="6" width="16" height="12" rx="3"/><path d="M12 3v3m-6 14h3m6 0h3"/><circle cx="8.7" cy="11.8" r="1.6" fill="currentColor" stroke="none"/><circle cx="15.3" cy="11.8" r="1.6" fill="currentColor" stroke="none"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8zm-9.5 9 9.5 5 9.5-5m-19 4 9.5 5 9.5-5"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  back: '<path d="m14.5 5-7 7 7 7"/>',
  next: '<path d="m9.5 5 7 7-7 7"/>',
  close: '<path d="m5 5 14 14m0-14L5 19"/>',
  check: '<path d="m3.5 12 5.8 6 11-13"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  minus: '<path d="M4 12h16"/>',
  expand: '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  sound: '<path d="M3 10h4l5-4v12l-5-4H3zm13-2a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute: '<path d="M3 10h4l5-4v12l-5-4H3zm13-1 6 6m0-6-6 6"/>',
  radio:
    '<path d="M12 12v8M7 21h10m-10-6a7 7 0 0 1 0-9m10 9a7 7 0 0 0 0-9M4 18a11 11 0 0 1 0-15m16 15a11 11 0 0 0 0-15"/><circle cx="12" cy="10" r="2" fill="currentColor"/>',
  hand: '<path d="M8 14V6a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 1 1 3 0v5-2a1.5 1.5 0 0 1 3 0v6c0 4-2.8 7-6.4 7-3 0-4.3-.7-6.1-3l-4.7-5.7a1.5 1.5 0 0 1 2.1-2.1z"/>',
  book: '<path d="M2 5c4-1 7-.4 10 2 3-2.4 6-3 10-2v14c-4-1.4-7.7-.6-10 2-2.3-2.6-6-3.4-10-2zm10 2v14"/>',
  people:
    '<circle cx="9" cy="8" r="3"/><path d="M2 20v-2c0-3 3-5 7-5s7 2 7 5v2m0-15c4-.6 5 5 1 6m1 3c2.6.1 4 2.2 4 5"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  fast: '<path d="m2 6 8 6-8 6zm9 0 8 6-8 6z" fill="currentColor"/>',
  skip: '<path d="m3 5 12 7-12 7z" fill="currentColor"/><path d="M19 5v14"/>',
  wave: '<path d="M2 8q3-4 6 0t6 0 6 0M2 15q3-4 6 0t6 0 6 0"/>',
  wheel:
    '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v8m0 4v8M2 12h8m4 0h8M5 5l5 5m4 4 5 5M5 19l5-5m4-4 5-5"/>',
  pin: '<path d="M12 22s7-8.3 7-13.3a7 7 0 0 0-14 0C5 13.7 12 22 12 22z"/><circle cx="12" cy="8.7" r="2.5"/>',
  deck: '<path d="M2 15h20l-4 6H7zm4-2V8h9v5m-7-5V4h4v4m5 5V9h3"/>',
  cards: '<rect x="8" y="3" width="12" height="16" rx="2"/><path d="m5 5-2 1 2 14 9 1m-3-10 3-4 3 4-3 4z"/>',
  trophy:
    '<path d="M7 3h10v5c0 4-2.2 6-5 6s-5-2-5-6zm0 2H3c0 5 1.5 7 5.3 7M17 5h4c0 5-1.5 7-5.3 7M12 14v5m-5 2h10m-8-2h6"/>',
} as const;
export type Icon = keyof typeof paths;
export const pathIcons: Record<Path, Icon> = {
  gunnery: 'guns',
  engineering: 'engine',
  armor: 'armor',
  marines: 'crane',
  industry: 'industry',
  sonar: 'sonar',
  submarines: 'sub',
};
const liveries = colors.map((color, slot) =>
  `<filter id="fl-paint-${slot}" color-interpolation-filters="sRGB">
    <feColorMatrix type="saturate" values=".18" result="grey"/>
    <feFlood flood-color="${color}"/>
    <feComposite in2="SourceGraphic" operator="in"/>
    <feBlend in2="grey" mode="multiply" result="paint"/>
    <feComposite in="paint" in2="grey" operator="arithmetic" k2="1.22" k3=".23"/>
  </filter>`).join('');
export const symbols = () =>
  `<svg class="fl-symbols" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>${liveries}${Object.entries(paths)
    .map(
      ([name, path]) =>
        `<symbol id="fl-i-${name}" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${path}</symbol>`,
    )
    .join('')}</defs></svg>`;
export const icon = (name: Icon, cls = '') =>
  `<svg class="fl-icon fl-i-${name} ${cls}" aria-hidden="true" viewBox="0 0 24 24"><use href="#fl-i-${name}"/></svg>`;
export const flag = (slot: number, crown = false) =>
  `<span class="fl-flag" style="--flag:${colors[slot]}" aria-label="${emblems[slot]} flag"><svg aria-hidden="true" viewBox="0 0 32 28"><path d="M3 2v24" fill="none" stroke="#f6e0a6" stroke-width="2.1" stroke-linecap="round"/><path d="M4 3C12 .4 19.5 7.2 29 3.5l-3.5 7.1 3 6.7c-10 3.2-17-3.3-24.5-.2z" fill="var(--flag)" stroke="#102f35" stroke-width="1"/><use href="#fl-i-${emblems[slot]}" x="6" y="3" width="19" height="17" color="#0d313b" stroke-width="2.4"/></svg>${crown ? icon('crown', 'fl-crown') : ''}</span>`;
export const hullLines: Record<Hull, string> = {
  gunboat: 'Armor takes the first hit each round.',
  cutter: 'With a full crew, sail two spaces and still act 2nd.',
  tug: 'Your crew lands sooner at staffed rival outposts.',
  trader: 'Your bots bring in extra titanium and energy ashore.',
};
export const pieceOrder = [
  'gunboat',
  'cutter',
  'tug',
  'trader',
  'landing',
  'patrol',
  'sub',
  'rov',
  'bot',
] as const;
export type Piece = (typeof pieceOrder)[number];
export const piece = (item: Piece, cls = '') =>
  `<span aria-hidden="true" class="fl-piece fl-piece-${item} ${cls}"></span>`;
export const buildName = (name: Build) => (name === 'bot' ? 'Bot' : FLEET[name].name);
const kindIcon: Record<PlaceKind, Icon> = {
  home: 'anchor',
  scrapyard: 'titanium',
  power: 'bolt',
  reef: 'ruby',
  lighthouse: 'lamp',
};
export const placeIcon = (kind: PlaceKind) => kindIcon[kind];
export function resource(type: 'energy' | 'titanium' | 'rubies', value: number | string) {
  const name = ({ energy: 'bolt', titanium: 'titanium', rubies: 'ruby' } as const)[type];
  return `<span class="fl-resource fl-res-${name}" aria-label="${escape(value)} ${type}" title="${escape(value)} ${type}">${icon(name)}<b>${escape(value)}</b></span>`;
}
export const iconButton = (action: string, name: Icon, label: string, extra = '') =>
  `<button type="button" class="fl-square" data-action="${action}" aria-label="${escape(label)}" title="${escape(label)}" ${extra}>${icon(name)}</button>`;
export const backButton = (action: string, label = 'Back') =>
  `<button class="fl-back" type="button" data-action="${action}">${icon('back')}${escape(label)}</button>`;
