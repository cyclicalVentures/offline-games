// One numeric order for the launcher, peer receiver and service worker.
// Legacy phones still require a suffix on the wire and in the cache key.
export function numericVersion(version) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[\w.-]{1,64})?$/.exec(version);
  const parts = match?.slice(1).map(Number);
  return parts?.every(Number.isSafeInteger) ? parts : undefined;
}
export function compareVersion(a, b) {
  const left = numericVersion(a),
    right = numericVersion(b);
  if (!left || !right) return NaN;
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}
export function canAdvance(current, next) {
  return (
    !!current &&
    Number.isSafeInteger(current.built) &&
    Number.isSafeInteger(next.built) &&
    next.built > current.built &&
    compareVersion(next.version, current.version) > 0 &&
    numericVersion(next.version)[0] === numericVersion(current.version)[0]
  );
}
export function versionLabel(version, built) {
  const parts = numericVersion(version);
  if (!parts) return 'Development';
  const core = parts.join('.');
  // New IDs carry the full UTC date. An old MMDD stamp alone has no year.
  const stamp = /-b(\d{4})(\d\d)(\d\d)\.(\d\d)(\d\d)(?:\.|$)/.exec(version);
  const date = stamp
    ? stamp[1] + '-' + stamp[2] + '-' + stamp[3] + ' ' + stamp[4] + ':' + stamp[5]
    : Number.isSafeInteger(built) && built > 0 && built <= 8640000000000000
      ? new Date(built).toISOString().slice(0, 16).replace('T', ' ')
      : '';
  return date ? core + ' (' + date + ' UTC)' : core;
}
