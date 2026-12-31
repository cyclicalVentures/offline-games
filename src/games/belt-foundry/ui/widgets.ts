import { tool, esc } from './icons';
import { clamp } from './gestures';

export function meter(n: number, total: number, description: string) {
  return `<div class="meter" role="meter" aria-label="${esc(description)}" aria-valuenow="${n}" aria-valuemin="0" aria-valuemax="${total}"><i style="width:${clamp((n / Math.max(1, total)) * 100, 0, 100)}%"></i></div>`;
}
export function quantityField(name: string, label: string, value: number | '', min: number, max: number) {
  return `<input type="number" step="${min === 0.01 ? 0.01 : 1}" inputmode="none" readonly data-do="digits:${name}" aria-haspopup="dialog" placeholder="Unlimited" autocomplete="off" name="${name}" aria-label="${esc(label)}" min="${min}" max="${max}" value="${value}">`;
}
export function stepper(name: string, label: string, value: number, min = 1, max = 999999) {
  return `<div class="step">${tool('dec:' + name, 'Decrease ' + label, 'minus', '', value <= min)}
    ${quantityField(name, label, value, min, max)}
    ${tool('inc:' + name, 'Increase ' + label, 'plus', '', value >= max)}</div>`;
}
export function step(root: HTMLElement, key: string, name: string) {
  const input = root.querySelector<HTMLInputElement>('input[name="' + CSS.escape(name) + '"]');
  if (!input) return;
  if (key === 'inc') input.stepUp();
  else input.stepDown();
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
export function tabs(key: string, entries: Record<string, string>, selected: string) {
  return `<div class="tabs">${Object.entries(entries)
    .map(([k, v]) => `<button type="button" data-do="${esc(key + ':' + k)}" class="${selected === k ? 'active' : ''}" aria-pressed="${selected === k}"><span>${esc(v)}</span></button>`)
    .join('')}</div>`;
}
/** Settings that most players never need. They come last in a panel, after everything else. */
export const advanced = (html: string) =>
  html.trim() && `<details class="advanced"><summary>Advanced</summary><div class="stack">${html}</div></details>`;
/** A panel beside the map or over the builder: what matters first in the body, what to do in the foot. */
export interface SheetData {
  title: string;
  body: string;
  foot?: string;
  wide?: boolean;
  status?: string;
}
export const sheet = (data: SheetData, key: string) =>
  `<section data-key="${esc(key)}" class="sheet${data.wide ? ' wide' : ''}" aria-label="${esc(data.title)}"><header><h2>${esc(data.title)}</h2>${tool('close', 'Close', 'close', 'plain')}</header>${data.status ? `<small class="parts-result mint" role="status">${esc(data.status)}</small>` : ''}<div class="scroll stack">${data.body}</div>${data.foot ? '<footer class="actions">' + data.foot + '</footer>' : ''}</section>`;
export function sprite(index: number) {
  return `<i class="bf-ore" style="background-position:${((index % 4) * 100) / 3}% ${index >= 4 ? 100 : 0}%"></i>`;
}
