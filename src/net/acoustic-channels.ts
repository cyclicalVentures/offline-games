import type { Link } from './link';

/** Channel zero is the saved table carrier. The first two seats get widely spaced
 * uplinks so small tables can use 600 baud. The other seats fill the gaps. */
export function gameCarriers(tableHz: number): number[] {
  const offsets = [2, -2, 4, -4, 1, -1, 3, -3, 5, -5];
  const uplinks = offsets.map(step => tableHz + step * 600)
    .filter(hz => hz >= 16_500 && hz <= 19_900);
  return [tableHz, ...uplinks.slice(0, 5)];
}

/** Reserve a shared carrier outside the first three guest lanes. Prefer the
 * lowest available frequency there for phones with weak high-end response. */
export function recoveryFor(carriers: readonly number[]): number | undefined {
  if (carriers.length < 2) return;
  const spare = carriers.slice(Math.min(4, carriers.length - 1));
  return carriers.indexOf(Math.min(...spare));
}

/** At 0.5 roll-off two 300-baud signals occupy 450 Hz each. Allow the
 * 900 Hz-wide 600-baud profile only when neighboring carriers leave room. */
export function uplinkBaudLimit(carriers: readonly number[], channel: number, guests: number): number {
  return carriers.slice(0, guests + 1).some((hz, i) =>
    i !== channel && Math.abs(hz - carriers[channel]) < 1200) ? 300 : 600;
}

/** Channel IDs are shared even if a phone cannot use one of the candidate frequencies. */
export function sharedChannels(link: Link): number[] {
  const alternate = link.recoveryChannel;
  return alternate && link.supportsChannel?.(alternate) !== false ? [0, alternate] : [0];
}

/** Start on the last proven path. Try the other shared frequency after the first miss. */
export function retryChannel(choices: readonly number[], attempt: number): number {
  const paths = [...new Set(choices)];
  return paths[(attempt - 1) % paths.length];
}
