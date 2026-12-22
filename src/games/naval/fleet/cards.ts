import { LENGTHS, type State, type CardId, type Card } from './model';
export const CARDS: Record<CardId, [string, string]> = {
  beacon: ['Light the beacon', 'Be first to light the lamp.'],
  lens: ['New lens', 'Be first to light the lamp with 1 ruby.'],
  strike: ['First strike', 'Land the first hit on a rival flagship or vessel.'],
  raid: ['Raid', 'Be first to capture a rival outpost.'],
  ambush: ['Ambush', 'Be first to sink a rival vessel.'],
  strait: ['Hold the strait', 'Own both ends of a gold strait.'],
  refit: ['Upgrade the flagship', 'Install an upgrade this round.'],
  region: ['Secure a region', 'Hold every outpost in a region outside your bay.'],
  last: ['Last light', 'Be first to light the lamp with 10 titanium and 10 spare energy.'],
};
export function deal(seed: number, count: number): CardId[] {
  let random = seed >>> 0;
  const deck: CardId[] = [];
  while (deck.length < count) {
    const pack: CardId[] = [
      'beacon',
      'beacon',
      'lens',
      'lens',
      'strike',
      'strike',
      'raid',
      'raid',
      'ambush',
      'strait',
      'refit',
      'region',
    ];
    for (let i = pack.length - 1; i > 0; i--) {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((random / 4294967296) * (i + 1));
      [pack[i], pack[j]] = [pack[j], pack[i]];
    }
    deck.push(...pack);
  }
  return [...deck.slice(0, count), 'last'];
}
export function currentCard(s: State, offset = 0): Card | null {
  const round = s.round + offset,
    id = s.deck[round - LENGTHS[s.length].ceasefire - 1];
  return id ? { id, name: CARDS[id][0], text: CARDS[id][1], points: round * (id === 'last' ? 5 : 10) } : null;
}
