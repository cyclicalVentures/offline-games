import { addressKind } from './format';

type Stat = Record<string, unknown>;
const counter = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : -1;
function endpoint(candidate?: Stat) {
  const observed = candidate?.address || candidate?.ip;
  const kind = addressKind(observed);
  const { candidateType, protocol, port } = candidate ?? {};
  return [kind === 'hidden' ? null : observed, counter(port) > 0 && Number(port) <= 65535 ? port : 0,
    ['host','relay','srflx','prflx'].includes(String(candidateType)) ? candidateType : 'unknown',
    protocol === 'tcp' || protocol === 'udp' ? protocol : 'unknown', kind];
}

// No additional peer connections, candidate gathering or address lookups.
// A single nominated successful pair is the fallback on older browsers.
export function selectedPair(report: Pick<RTCStatsReport,'forEach'|'get'>, backlog: number) {
  let selected: string | undefined;
  const nominated: Stat[] = [];
  report.forEach((s: Stat) => {
    if (s.type === 'transport' && typeof s.selectedCandidatePairId === 'string') selected = s.selectedCandidatePairId;
    if (s.type === 'candidate-pair' && s.nominated === true && s.state === 'succeeded') nominated.push(s);
  });
  const pair: Stat | undefined = selected ? report.get(selected) : nominated.length === 1 ? nominated[0] : undefined;
  if (!pair || pair.type !== 'candidate-pair' || (pair.state && pair.state !== 'succeeded')) return;
  const get = (id: unknown) => typeof id === 'string' ? report.get(id) : undefined;
  const rtt = typeof pair.currentRoundTripTime === 'number' ? counter(Math.round(pair.currentRoundTripTime * 1000)) : -1;
  return [endpoint(get(pair.localCandidateId)), endpoint(get(pair.remoteCandidateId)),
    [rtt, counter(pair.bytesSent), counter(pair.bytesReceived), counter(pair.packetsSent), counter(pair.packetsReceived), counter(backlog)]];
}

// Browser family and major version only. Never retain the full UA, model,
// hardware identifiers, locale, screen dimensions or other connections.
export function deviceInfo(ua: string, installed: boolean) {
  const browser = /(?:Edg|EdgiOS|EdgA)\/(\d+)/.exec(ua) ? 'Edge' :
    /(?:Firefox|FxiOS)\//.test(ua) ? 'Firefox' : /(?:Chrome|CriOS)\//.test(ua) ? 'Chrome' :
    /Version\/\d+.*Safari/.test(ua) ? 'Safari' : 'Other';
  const major = (re: RegExp) => Math.min(9999, Number(re.exec(ua)?.[1]) || 0);
  const version = browser === 'Edge' ? major(/Edg(?:iOS|A)?\/(\d+)/) : major(/(?:Firefox|FxiOS|Chrome|CriOS|Version)\/(\d+)/);
  const os = /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' :
    /Windows NT/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Other';
  const device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' :
    os === 'Android' ? 'Android' : os === 'Other' || os === 'iOS' ? 'Unknown' : 'Desktop';
  return [browser, version, os, major(/(?:OS |Android |Windows NT |Mac OS X )(\d+)/), device, installed];
}
