/** Keep focus, native input selection, pointer capture, scroll and open details
 * when a new projection arrives. Actions are delegated on the stable parent. */
function patch(old: Node, next: Node) {
  if (old.isEqualNode(next)) return;
  if (
    old.nodeName !== next.nodeName ||
    (old instanceof Element &&
      next instanceof Element &&
      ['data-key', 'data-do', 'name'].some((a) => old.getAttribute(a) !== next.getAttribute(a)))
  ) {
    old.parentNode!.replaceChild(next, old);
    return;
  }
  if (!(old instanceof Element) || !(next instanceof Element)) {
    old.nodeValue = next.nodeValue;
    return;
  }
  if (old.hasAttribute('data-surface')) return;
  for (const k of old.getAttributeNames()) {
    if (!next.hasAttribute(k) && !(k === 'open' && old.tagName === 'DETAILS')) old.removeAttribute(k);
  }
  for (const k of next.getAttributeNames()) {
    if (old.getAttribute(k) !== next.getAttribute(k)) old.setAttribute(k, next.getAttribute(k)!);
  }
  if (old instanceof HTMLInputElement && next instanceof HTMLInputElement) {
    if (old !== document.activeElement && old.value !== next.value) old.value = next.value;
    return;
  }
  children(old, next);
}
function children(old: Node, next: Node) {
  let prev = old.firstChild;
  for (const child of [...next.childNodes]) {
    if (!prev) old.appendChild(child);
    else {
      const following = prev.nextSibling;
      patch(prev, child);
      prev = following;
    }
  }
  while (prev) {
    const following = prev.nextSibling;
    old.removeChild(prev);
    prev = following;
  }
}
export function paint(target: HTMLElement, html: string) {
  const temp = document.createElement('template');
  temp.innerHTML = html;
  children(target, temp.content);
}
