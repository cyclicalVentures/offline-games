let asleep = false;
// For as long as the page lives. A link can end while the page sleeps, and the next one has to know that it woke up.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => (asleep = true));
  window.addEventListener('pageshow', () => (asleep = false));
  // Some phones wake a page without telling it so.
  document.addEventListener('visibilitychange', () => (asleep &&= document.hidden));
}
export const browserPage = {
  get hidden() {
    return document.hidden || asleep;
  },
  watch(change: () => void) {
    const life = new AbortController();
    const { signal } = life;
    document.addEventListener('visibilitychange', change, { signal });
    window.addEventListener('pagehide', change, { signal });
    window.addEventListener('pageshow', change, { signal });
    return () => life.abort();
  },
};
