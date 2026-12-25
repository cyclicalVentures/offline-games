/** Local vector symbols. The same tools are used in map commands and inspection. */
const paths = {
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 10v7M12 6v2"/>',
  keypad:
    '<rect x="3" y="2" width="18" height="20" rx="3"/><path d="M7 7h.2M12 7h.2M17 7h.2M7 12h.2M12 12h.2M17 12h.2M7 17h.2M12 17h.2M17 17h.2" stroke-width="2.6" stroke-linecap="round"/>',
  map: '<circle cx="12" cy="12" r="7" fill="#398af0"/><path d="M3 11C-5 23 25 9 21 6l-2-.4" stroke="#97f6ff"/><path d="M8 9q2-3 5-2" stroke="white"/>',
  build:
    '<path d="m4 16 9-8c-1-4 3-7 7-6l-4 4 2 2 4-3c1 5-3 8-7 7l-8 9q-5 2-3-5Z" fill="#ffc252" stroke="#ffdf84"/><path d="m6 18 .5-.5" stroke="#7d4323"/>',
  trade: '<path d="M3 8h17l-5-5m5 13H3l5 5" stroke-width="3" stroke="var(--trade, #70efcc)"/>',
  project:
    '<path d="M4 4h16v5q0 6-8 9-8-3-8-9zm0 2H1q0 7 5 7m14-7h3q0 7-5 7M12 17v4m-5 0h10" fill="#ef9221" stroke="#ffdd6b"/><path d="m12 5 1.5 3 3 .4-2.2 2 .5 3-2.8-1.3-2.8 1.3.5-3-2.2-2 3-.4Z" fill="#fffbb6" stroke="none"/>',
  cash: '<circle cx="12" cy="12" r="10" fill="#ec8b1c" stroke="#ffdc61"/><circle cx="12" cy="11" r="7" fill="#ffc231" stroke="#dd7715"/><path d="M15 8h-5l-2 3 2 3h5" stroke="#9c490e"/>',
  bot: '<path d="M12 3v4M6 21h3m6 0h3"/><rect x="3" y="6" width="18" height="12" rx="4" fill="#acd3ff"/><rect x="5" y="9" width="14" height="7" rx="3" fill="#0f2442" stroke="none"/><path stroke="#5ffbe6" d="M9 12v1m6-1v1"/>',
  cargo:
    '<path d="m2 7 10-5 10 5v10l-10 5-10-5Z" fill="#e79a37" stroke="#ffda83"/><path d="m3 7 9 5 9-5m-9 5v9M7 5l10 5v5" stroke="#694329"/>',
  ore: '<path d="M2 15 6 5l7-3 7 6 2 8-7 6-9-1Z" stroke="#ffe5ad" fill="#c86819" stroke-width="1.6"/><path d="m6 5 6 5-6 11-4-6Zm6 5 8-2-5 14Z" stroke="#ffbd47" fill="#ff9523" stroke-width="1.4"/><path d="m6 5 7-3-1 8Z" fill="#ffec88" stroke="none"/>',
  mine: '<path d="M3 8C8 1 19 4 21 16l-6-5L5 22l-3-3L13 9Z" fill="#f6c26d"/>',
  power: '<path d="M14 2 4 14h7l-1 8 10-13h-7Z" fill="#ffcf32" stroke="#fff097"/>',
  shield:
    '<path d="m12 2 9 3v6q0 6-9 11-9-5-9-11V5Z" fill="#2184d2" stroke="#7ee2ff"/><path d="m8 11 3 3 5-6"/>',
  ship: '<path d="M22 12 3 3l4 9-4 9Z" fill="#308dff"/><path d="M9 12h5"/>',
  move: '<path d="M21 3 3 10l8 3 3 8Z" fill="currentColor"/>',
  route:
    '<circle cx="5" cy="18" r="3"/><circle cx="19" cy="5" r="3"/><path d="M8 18h9a3 3 0 000-6H7a3.5 3.5 0 010-7h9"/>',
  group:
    '<path d="M2 3l10 5-10 4 2-4zm0 11 10 4-10 4 2-4Z" fill="#47acf7" stroke="#a4eaff" stroke-width="1.5"/><path d="m10 6 13 6-13 6 3-6Z" stroke="#ffe686" fill="#f59721" stroke-width="1.5"/>',
  alert:
    '<path d="M12 2 1 21h22Z" fill="#ffb53c" stroke="#ffe575"/><path d="M12 9v4m0 4h0" stroke="#522516" stroke-width="3"/>',
  bell: '<path d="M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 21h4" stroke="#8df6db" fill="#219f97"/><path d="M9 9q0-3 3-3" stroke="white"/>',
  link: '<path d="M2 9q10-9 20 0M6 13q6-6 12 0m-9 4q3-3 6 0m-3 3h0" stroke-width="2.8"/>',
  depot:
    '<path d="M3 20V9l9-6 9 6v11Z" fill="#df7623" stroke="#ffd065"/><path d="M7 21V11h10v10" fill="#102949" stroke="#ffecbc"/><path d="M10 15h4m-4 4h4" stroke="#7eefff"/>',
  menu: '<path d="M4 5h16M4 12h16M4 19h16" stroke-width="2.8"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  plus: '<path d="M4 12h16M12 4v16"/>',
  minus: '<path d="M4 12h16"/>',
  focus:
    '<circle cx="12" cy="12" r="7.5" stroke="#6deffd"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/><circle cx="12" cy="12" r="2" fill="#ffba45" stroke="#ffdc86"/>',
  fit: '<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>',
  undo: '<path d="M3 9h11a6 6 0 0 1 0 12H9M8 4 3 9l5 5"/>',
  redo: '<path d="M21 9H10a6 6 0 0 0 0 12h5M16 4l5 5-5 5"/>',
  rotate: '<path d="M20 9a8 8 0 1 0 0 6M14 9h6V3"/>',
  layers: '<path d="m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  save: '<path d="M3 3h14l4 4v14H3ZM8 3v6h8V3m-9 18v-7h10v7"/>',
  check: '<path d="m3 13 6 6L21 5" stroke-width="3"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  inspect: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M10 7v6m-3-3h6"/>',
  play: '<path d="m6 3 15 9-15 9Z" fill="currentColor"/>',
  pause: '<path d="M8 4v16m8-16v16" stroke-width="4"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9 9a3 3 0 1 1 5 2l-2 2v1m0 3h0"/>',
  clear: '<path d="M3 6h18M9 3h6M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  jobs: '<path d="M4 5h16M4 12h16M4 19h16"/><path d="M8 3v4m8 3v4m-6 3v4" stroke-width="4"/>',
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
