/** Bevels and distinct equipment silhouettes stay legible even on a very small hull.
 * One 48-unit tile space shared by the palette, dry fit, worker deck and flight view. */
const lens = (
  r: number,
  c: string,
) => `<circle cx="24" cy="23" r="${r + 3}" fill="#0e1b35" stroke="#eaf7ff" stroke-width="2"/>
<circle cx="24" cy="23" r="${r}" fill="${c}"/><path d="M15 21Q17 13 26 14" stroke="white" stroke-width="3" fill="none"/>`;
const bolt = '<path d="M27 9 13 26h9l-2 11 14-18h-9Z" fill="#ffea51" stroke="#973b13" stroke-width="1.5"/>';
const rings =
  '<circle cx="24" cy="23" r="14" fill="none" stroke="#b5fdff" stroke-width="6" stroke-dasharray="16 6"/>';
const caseArt: Record<string, [string, string]> = {
  walkway: [
    '#4d647e',
    '<path fill="#2b3955" d="M0 10h48v28H0z"/><path d="M0 12h48M0 36h48" stroke="#fbce5d" stroke-width="4" stroke-dasharray="5 4"/><path d="M3 24h42" stroke="#86aabc" stroke-dasharray="6 4" stroke-width="2"/>',
  ],
  armor: [
    '#9faec4',
    '<path d="M5 35 35 5h8L9 39Z" fill="#dfe6f6"/><path d="M10 10h5m17 23h5" stroke="#425879" stroke-width="4"/>',
  ],
  lock: [
    '#ffc557',
    '<path fill="#192947" d="M7 4h34v39H7z"/><path d="M10 6v34m27-34v34" stroke="#ffd341" stroke-width="5" stroke-dasharray="6 4"/><path d="M16 8h16v13H16zm0 17h16v13H16z" fill="#829bb6"/><path d="M17 23h14" stroke="cyan" stroke-width="3"/>',
  ],
  cabin: [
    '#3095ff',
    '<path fill="#e9f9ff" d="M7 8h26l10 10v12l-8 9H7l7-15z"/><path d="m16 10 15 1 8 9v8l-7 8H16l4-12z" fill="#06366c"/><path d="m20 13 10 1 6 7H22zm2 13h14l-6 7H20z" fill="#42e9ff"/><path d="M6 20h6v8H6Z" fill="#fdba39"/>',
  ],
  bay: [
    '#e8f4ff',
    '<rect x="8" y="9" width="32" height="28" rx="9" fill="#1766df"/><rect x="10" y="13" width="28" height="17" rx="7" fill="#0f2142"/><path d="M18 18v7m12-7v7" stroke="#60fffd" stroke-width="5"/><path d="M20 33h8" stroke="#fff" stroke-width="3"/>',
  ],
  reactor: ['#36c1b6', lens(13, '#22e5ff') + bolt],
  capacitor: [
    '#82ca54',
    '<path d="M9 10h30v26H9Z" fill="#1b3745" stroke="#dffff3" stroke-width="2"/>' + bolt,
  ],
  engine: [
    '#1675e6',
    '<path d="M5 7h23l10 8v16l-10 8H5Z" fill="#cedaea"/><path d="M3 12h19l8 6v10l-8 6H3Z" fill="#293653"/><path d="M3 13v20m6-20v20" stroke="#5addff" stroke-width="4"/><path d="M32 15v15" stroke="#1960ab" stroke-width="6"/>',
  ],
  drill: [
    '#ff9e23',
    '<path d="M6 8h12v30H6Z" fill="#293248"/><path d="M14 7 43 23 14 39Z" fill="#e2f6ff" stroke="#924b23" stroke-width="2"/><path d="m16 39 6-27m1 23 5-19m2 15 4-12" stroke="#58759e" stroke-width="5"/>',
  ],
  hold: [
    '#ffab23',
    '<path d="M7 9h34v27H7Z" stroke="#96461b" stroke-width="3" fill="#f58418"/><path d="M8 9h32m-29 5v17m13-17v17m13-17v17" stroke="#ffd159" stroke-width="4"/><path d="M17 6v34M31 6v34" stroke="#573646" stroke-width="4"/>',
  ],
  radar: [
    '#9a71eb',
    '<path d="M10 38h28l-9-9H18Z" fill="#203863"/><path d="M10 10Q3 39 37 34Z" fill="#b3fcff" stroke="#2856ad" stroke-width="2"/><path d="m21 24 9-10m-2-6q8 1 9 9" fill="none" stroke="#fff" stroke-width="4"/>',
  ],
  factory: [
    '#4977ce',
    '<path d="M7 36V20l12-7v7l10-7v7h3V8h7v28Z" fill="#193151"/><path d="M10 28h26" stroke="#ffca44" stroke-width="6" stroke-dasharray="6 4"/>',
  ],
  gear: [
    '#48b5ee',
    lens(10, '#73aff4') +
      '<circle cx="24" cy="23" r="13" fill="none" stroke="#f1fcff" stroke-width="9" stroke-dasharray="5 5"/>',
  ],
  circuits: [
    '#3ac681',
    '<path d="M12 12h24v23H12Z" stroke="#153760" stroke-width="4" fill="#235672"/><path d="M15 7h18M15 39h18M7 13v20m34-20v20" stroke="#faf9a3" stroke-width="6" stroke-dasharray="3 3"/><path fill="#83ffde" d="M18 17h12v12H18Z"/>',
  ],
  chemical: [
    '#36bdc3',
    '<path d="M16 8h16m-12 1v10L8 36h32L28 19V9" fill="#0d4164" stroke="#d2ffff" stroke-width="3"/><path d="M20 24h8l6 9H14Z" fill="#87eb6d"/>',
  ],
  cannon: [
    '#df535a',
    lens(11, '#6a7397') + '<path d="M22 18h22v10H22Z" fill="#c9dae9" stroke="#2e344d" stroke-width="3"/>',
  ],
  beam: ['#e95777', lens(10, '#ff96cf') + '<path d="M18 14 40 23 18 32Z" fill="#fff"/>'],
  shield: [
    '#5792ed',
    '<path d="M24 6 40 12Q39 30 24 39 9 30 8 12Z" fill="#1ac9ff" stroke="white" stroke-width="3"/><path d="M24 9 12 14Q14 28 24 35Z" fill="#0451ad"/>',
  ],
  core: ['#ff8c23', lens(13, '#ed6038') + rings + bolt],
  manifold: ['#8954de', lens(13, '#370e75') + rings + '<path d="M24 8 34 24 24 38 14 24Z" fill="#fc94ff"/>'],
  gnc: ['#1e98cd', lens(13, '#193b75') + '<path fill="#65fbdf" d="m34 10-22 14 10 1 3 11Z"/>'],
};
export function tileDefs() {
  return `<svg aria-hidden="true" width="0" height="0" style="position:absolute"><defs>
  <linearGradient id="bf-bevel" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".42"/><stop offset=".2" stop-color="#fff" stop-opacity=".05"/><stop offset=".9" stop-color="#101d45" stop-opacity=".24"/></linearGradient>
  ${Object.entries(caseArt)
    .map(
      ([k, [c, shape]]) => `<g id="bf-${k}">
  <rect x=".4" y=".4" width="47.2" height="47.2" rx="7" fill="#081429"/>
  <rect x="2" y="2" width="44" height="43" rx="6" fill="${c}"/>
  <rect x="2" y="2" width="44" height="43" rx="6" fill="url(#bf-bevel)"/>
  <path d="M4 9Q4 4 10 4h28" stroke="#fff" stroke-width="2" opacity=".68" fill="none"/>
  <path d="M4 39h40l-3 5H7Z" fill="#16214c" opacity=".4"/>${shape}</g>`,
    )
    .join('')}</defs></svg>`;
}
export function tile(key: string, x: number, y: number, w: number, h: number, angle = 0) {
  const turn = angle % 180 !== 0;
  return `<g transform="translate(${x + w / 2} ${y + h / 2}) rotate(${angle}) scale(${(turn ? h : w) / 48} ${(turn ? w : h) / 48})"><use href="#bf-${key in caseArt ? key : 'factory'}" x="-24" y="-24"/></g>`;
}
export const badge = (key: string) =>
  `<svg viewBox="0 0 48 48" class="bf-badge" aria-hidden="true">${tile(key, 0, 0, 48, 48)}</svg>`;
