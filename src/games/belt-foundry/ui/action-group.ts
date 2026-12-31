import { esc } from './icons';

/** Native sibling buttons share a single outline and keep their own label,
 * focus, disabled state and delegated action. Never nest a tap target. */
export function splitAction(label: string, primary: string, ...attached: string[]) {
  if (!attached.some(Boolean)) return primary;
  return `<div class="split-action" role="group" aria-label="${esc(label)}">${primary}${attached.join('')}</div>`;
}
