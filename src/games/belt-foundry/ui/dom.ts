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
    if (!old.hasAttribute('data-filter') && old !== document.activeElement && old.value !== next.value) old.value = next.value;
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

/** Preserve the position of a visible row in its own scrollport through a
 * synchronous update. Keep only the extra room needed to fold the last
 * section without a jump. Scrolling back up gives that space back. */
function trimEnd(this: HTMLElement) {
  const extra = parseFloat(this.style.getPropertyValue('--fold-space')) || 0;
  const left = Math.min(extra, Math.ceil(extra + this.scrollTop + this.clientHeight - this.scrollHeight));
  if (left > 0) this.style.setProperty('--fold-space', left + 'px');
  else {
    this.style.removeProperty('--fold-space');
    this.removeEventListener('scroll', trimEnd);
  }
}

export function holdRow(scroll: HTMLElement, row: Element) {
  const rect = row.getBoundingClientRect();
  const bounds = scroll.getBoundingClientRect();
  if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) return;
  return () => {
    if (!scroll.contains(row)) return;
    const delta = row.getBoundingClientRect().top - rect.top;
    const target = scroll.scrollTop + delta;
    const gap = Math.ceil(target + scroll.clientHeight - scroll.scrollHeight);
    const extra = parseFloat(scroll.style.getPropertyValue('--fold-space')) || 0;
    if (gap > 0) {
      scroll.style.setProperty('--fold-space', extra + gap + 'px');
      scroll.addEventListener('scroll', trimEnd);
    }
    if (delta) scroll.scrollTop = target;
    if (extra && gap < 0) trimEnd.call(scroll);
  };
}
