/** Local vector symbols. The same tools are used in map commands and inspection. */
import { glyphs } from './colony/art/glyphs';

const paths = {
  ...glyphs,
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 10v7M12 6v2"/>',
  keypad:
    '<rect x="3" y="2" width="18" height="20" rx="3"/><path d="M7 7h.2M12 7h.2M17 7h.2M7 12h.2M12 12h.2M17 12h.2M7 17h.2M12 17h.2M17 17h.2" stroke-width="2.6" stroke-linecap="round"/>',
  map: '<circle cx="12" cy="12" r="9" fill="#12385c" stroke="#8dcafe"/><circle cx="12" cy="12" r="5" stroke="#4ca7d6"/><circle cx="12" cy="12" r="1.5" fill="#ffd86b" stroke="#ffd86b"/><circle cx="18" cy="5" r="2.4" fill="#46eacd" stroke="#8cf4ef"/>',
  build:
    '<path d="m4 16 9-8c-1-4 3-7 7-6l-4 4 2 2 4-3c1 5-3 8-7 7l-8 9q-5 2-3-5Z" fill="#ffc252" stroke="#ffdf84"/><path d="m6 18 .5-.5" stroke="#7d4323"/>',
  cart: '<path d="M2 4h3l3 12h11l3-9H6"/><circle cx="10" cy="20" r="1.3" fill="currentColor"/><circle cx="18" cy="20" r="1.3" fill="currentColor"/>',
  trade: '<path d="M3 8h17l-5-5m5 13H3l5 5" stroke-width="3" stroke="var(--trade, #70efcc)"/>',
  project:
    '<path d="M4 4h16v5q0 6-8 9-8-3-8-9zm0 2H1q0 7 5 7m14-7h3q0 7-5 7M12 17v4m-5 0h10" fill="#ef9221" stroke="#ffdd6b"/><path d="m12 5 1.5 3 3 .4-2.2 2 .5 3-2.8-1.3-2.8 1.3.5-3-2.2-2 3-.4Z" fill="#fffbb6" stroke="none"/>',
  cash: '<circle cx="12" cy="12" r="10" fill="#ec8b1c" stroke="#ffdc61"/><circle cx="12" cy="11" r="7" fill="#ffc231" stroke="#dd7715"/><path d="M15 8h-5l-2 3 2 3h5" stroke="#9c490e"/>',
  bot: '<path d="M6 14H3V4h3m12 10h3V4h-3" stroke="#ffb54e"/><rect x="5" y="6" width="14" height="15" rx="5" fill="#ffebc7"/><rect x="6" y="6" width="12" height="8" rx="3" fill="#0f2442" stroke="none"/><path d="M10 10h.2m4 0h.2" stroke="#6cf7ff"/><path d="M10 18h4" stroke="#e68218"/>',
  cargo:
    '<rect x="3" y="3" width="18" height="18" rx="2" fill="#d88931" stroke="#ffdc8e"/><path d="M8 4v16m8-16v16M4 12h16" stroke="#734222"/><rect x="9" y="9" width="6" height="6" rx="1" stroke="#553724" fill="#ffe18d"/>',
  ore: '<path d="M2 15 6 5l8-3 7 6 1 8-7 6-9-1Z" stroke="#ffcd70" fill="#a34e29"/><path d="M6 15 8 8l5-2 5 4-1 6-6 2Z" fill="#ff9125" stroke="#fc9636"/><path d="M8 12l2-3 3-.6M14 15h1" stroke="#fff28f"/>',
  mine: '<path d="M3 8C8 1 19 4 21 16l-6-5L5 22l-3-3L13 9Z" fill="#f6c26d"/>',
  power: '<path d="M14 2 4 14h7l-1 8 10-13h-7Z" fill="#ffcf32" stroke="#fff097"/>',
  shield:
    '<path d="m12 2 9 3v6q0 6-9 11-9-5-9-11V5Z" fill="#2184d2" stroke="#7ee2ff"/><path d="m8 11 3 3 5-6"/>',
  ship: '<path d="M22 12 3 3l4 9-4 9Z" fill="#308dff"/><path d="M9 12h5"/>',
  move: '<path d="M21 3 3 10l8 3 3 8Z" fill="currentColor"/>',
  aim: '<circle cx="12" cy="12" r="7" stroke="#ff8a75"/><path d="M12 1v7m0 8v7M1 12h7m8 0h7" stroke="#ffd0c4"/><circle cx="12" cy="12" r="1.6" fill="#ff8a75" stroke="none"/>',
  coverage: '<path d="M1 12Q12-4 23 12 12 28 1 12Z" fill="#112d47" stroke="#b2efff"/><circle cx="12" cy="12" r="4.3" fill="#49ccff" stroke="#81f8dc"/><circle cx="12" cy="12" r="1.6" fill="#091d30" stroke="none"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>',
  collect: '<path d="M4 4v9a8 8 0 0 0 16 0V4h-5v9a3 3 0 0 1-6 0V4Z" fill="#367396"/><path d="M4 8h5m6 0h5" stroke="#ffcd70"/>',
  paths: '<path d="M12 3v5m0 8v5M3 3h18v18H3Z"/><path d="M6 12h12" stroke-width="2.6" stroke-dasharray="2.6 2.1" stroke="#8fe0ff" stroke-linecap="butt"/>',
  connect: '<path d="M2 14h8v8H2zM14 2h8v8h-8z"/><path d="M6 14V6h8" stroke="#8fe0ff" stroke-width="3"/>',
  route:
    '<circle cx="5" cy="18" r="3"/><circle cx="19" cy="5" r="3"/><path d="M8 18h9a3 3 0 000-6H7a3.5 3.5 0 010-7h9"/>',
  group:
    '<path d="M2 3l10 5-10 4 2-4zm0 11 10 4-10 4 2-4Z" fill="#47acf7" stroke="#a4eaff" stroke-width="1.5"/><path d="m10 6 13 6-13 6 3-6Z" stroke="#ffe686" fill="#f59721" stroke-width="1.5"/>',
  alert:
    '<path d="M12 2 1 21h22Z" fill="#ffb53c" stroke="#ffe575"/><path d="M12 9v4m0 4h0" stroke="#522516" stroke-width="3"/>',
  bell: '<path d="M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 21h4" stroke="#8df6db" fill="#219f97"/><path d="M9 9q0-3 3-3" stroke="white"/>',
  link: '<path d="M2 9q10-9 20 0M6 13q6-6 12 0m-9 4q3-3 6 0m-3 3h0" stroke-width="2.8"/>',
  depot:
    '<path d="M8 2h8l6 6v8l-6 6H8l-6-6V8Z" stroke="#ffdc86" fill="#d87f28"/><path d="M3 12h18M12 3v18" stroke="#14304b"/><circle cx="12" cy="12" r="5" fill="#163348" stroke="#ffe3a1"/><path d="M9 12h6" stroke="#92eeff"/>',
  menu: '<path d="M4 5h16M4 12h16M4 19h16" stroke-width="2.8"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  plus: '<path d="M4 12h16M12 4v16"/>',
  minus: '<path d="M4 12h16"/>',
  focus:
    '<circle cx="12" cy="12" r="7.5" stroke="#6deffd"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/><circle cx="12" cy="12" r="2" fill="#ffba45" stroke="#ffdc86"/>',
  fit: '<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>',
  select:
    '<path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5" stroke-dasharray="none"/><rect x="7" y="7" width="10" height="10" rx="1.5" fill="#ffc861" stroke="#ffe6b0"/>',
  undo: '<path d="M3 9h11a6 6 0 0 1 0 12H9M8 4 3 9l5 5"/>',
  redo: '<path d="M21 9H10a6 6 0 0 0 0 12h5M16 4l5 5-5 5"/>',
  rotate: '<path d="M20 9a8 8 0 1 0 0 6M14 9h6V3"/>',
  layers: '<path d="M3 3h13v13H3Zm6 17h12V8"/>',
  copy: '<rect x="3" y="3" width="12" height="12" rx="2"/><path d="M9 19v2h12V9h-2"/>',
  design:
    '<path d="M3 4h18v16H3Z" fill="#1d5a96" stroke="#8fd4ff"/><path d="M7 9h6v6H7Zm6 1h4v4h-4" stroke="#fff"/>',
  save: '<path d="M3 3h14l4 4v14H3ZM8 3v6h8V3m-9 18v-7h10v7"/>',
  check: '<path d="m3 13 6 6L21 5" stroke-width="3"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  first: '<path d="M3 13h18M3 20h18" opacity=".6"/><path d="M12 5h9M6 2v6M3 5h6" stroke="#f6c26d" stroke-width="2.6"/>',
  last: '<path d="M3 4h18M3 11h18" opacity=".6"/><path d="M12 19h9M6 16v6M3 19h6" stroke="#f6c26d" stroke-width="2.6"/>',
  inspect: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M10 7v6m-3-3h6"/>',
  play: '<path d="m6 3 15 9-15 9Z" fill="currentColor"/>',
  pause: '<path d="M8 4v16m8-16v16" stroke-width="4"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9 9a3 3 0 1 1 5 2l-2 2v1m0 3h0"/>',
  clear: '<path d="M3 6h18M9 3h6M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  jobs: '<path d="M4 5h16M4 12h16M4 19h16"/><path d="M8 3v4m8 3v4m-6 3v4" stroke-width="4"/>',
  automation: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3M12 8l4 4-4 4-4-4Z"/>',
  raise: '<path d="m5 12 7-7 7 7M12 5v15"/>',
  lower: '<path d="m5 12 7 7 7-7M12 19V4"/>',
  chart: '<path d="M3 3v18h18M6 15l5-6 4 2 6-7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
};
export type Icon = keyof typeof paths;
export function icon(name: Icon) {
  return `<svg class="bf-icon" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" fill="none">${paths[name]}</svg>`;
}
export const esc = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
export function button(
  key: string,
  label: string,
  glyph?: Icon,
  style = '',
  disabled = false,
  brief = false,
) {
  return `<button type="button" data-do="${esc(key)}" class="${style}" aria-label="${esc(label)}" ${brief ? 'title="' + esc(label) + '"' : ''} ${disabled ? 'disabled' : ''}>${glyph ? icon(glyph) : ''}${brief ? '' : '<span>' + esc(label) + '</span>'}</button>`;
}
export const tool = (key: string, label: string, glyph: Icon, style = '', disabled = false) =>
  button(key, label, glyph, style, disabled, true);
export const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
export const clock = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
