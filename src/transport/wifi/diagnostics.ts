const key = 'offline-games.wifi.events';
// Fixed event strings only. Never log SDP, identity keys, hand data or player names.
export function diagnostics(): string[] {
  try {
    const events = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(events) ? events.filter((s) => typeof s === 'string') : [];
  } catch {
    return [];
  }
}
export function recordWifi(event: string) {
  try {
    localStorage.setItem(
      key,
      JSON.stringify([...diagnostics().slice(-39), new Date().toISOString().slice(11, 19) + ' ' + event]),
    );
  } catch {
    /* Optional diagnostics. */
  }
}
