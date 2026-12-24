// Safari can release the screen lock on backgrounding. Only request a new
// one if this room is still open and visible when the request settles.
export function keepScreenAwake(signal: AbortSignal) {
  if (!navigator.wakeLock || signal.aborted) return;
  let lock: WakeLockSentinel | undefined;
  let pending = false;
  async function acquire() {
    if (document.hidden || pending || signal.aborted || (lock && !lock.released)) return;
    pending = true;
    try {
      const next = await navigator.wakeLock.request('screen');
      if (signal.aborted || document.hidden) await next.release();
      else lock = next;
    } catch {
      // The phone can decline a screen lock in low power mode.
    } finally {
      pending = false;
    }
  }
  document.addEventListener('visibilitychange', acquire, { signal });
  window.addEventListener('pageshow', acquire, { signal });
  signal.addEventListener('abort', () => void lock?.release().catch(() => {}), { once: true });
  void acquire();
}
