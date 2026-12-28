import { MODULES, strangersIn, type GameMode, type ModuleType, type Placed } from '../shared';
import { begun, designs, freeName, newId, type Design } from './designs';

// The examples are editor input, never starting ships, saves or build orders.
// One straight hallway makes the doors easy to follow and leaves room to extend.
function hull(top: ModuleType[], bottom: ModuleType[]): Placed[] {
  const rooms: Placed[] = [];
  function row(types: ModuleType[], above: boolean) {
    let x = 0;
    for (const type of types) {
      const { w, h } = MODULES[type];
      rooms.push({ type, x, y: above ? -h : 1, rot: 0 });
      x += w;
    }
    return x;
  }
  const length = Math.max(row(top, true), row([bottom[0], 'reactionWheel', ...bottom.slice(1)], false));
  for (let x = -1; x < length; ++x) rooms.push({ type: 'corridor', x, y: 0, rot: 0 });
  for (const y of [-1, 1]) {
    rooms.push({ type: 'corridor', x: -1, y, rot: 0 });
    rooms.push({ type: 'thruster', x: -3, y, rot: 2 });
  }
  rooms.push({ type: 'airlock', x: -2, y: 0, rot: 2 });
  rooms.push({ type: 'thruster', x: length, y: 0, rot: 0 });
  return rooms;
}

const examples = [
  {
    key: 'miner',
    name: 'Miner',
    note: 'One forward drill. Keep space for ore in the small hold.',
    pieces: hull(['quarters', 'drill'], ['reactor', 'smallStorage', 'command']),
  },
  {
    key: 'freighter',
    name: 'Freighter',
    note: 'Two large holds. Heavy loads take longer to stop.',
    pieces: hull(['quarters', 'largeStorage'], ['reactor', 'command', 'largeStorage']),
  },
  {
    key: 'factory',
    name: 'Factory ship',
    note: 'Choose one basic recipe. Bring the inputs from elsewhere.',
    pieces: hull(['quarters', 'fab1', 'command'], ['reactor', 'largeStorage']),
  },
  {
    key: 'escort',
    name: 'Escort',
    note: 'A light beam and a front shield. Keep the bow toward danger.',
    pieces: hull(['quarters', 'command', 'beam'], ['reactor', 'smallStorage', 'shield']),
  },
  {
    key: 'shuttle',
    name: 'Passenger shuttle',
    note: 'Two beds. Check fares and stock food and water before boarding.',
    pieces: hull(
      ['quarters', 'cabin', 'bathroom', 'cafeteria'],
      ['reactor', 'oxygen', 'largeStorage', 'command'],
    ),
  },
];

for (const ship of examples) {
  ship.pieces.forEach(Object.freeze);
  Object.freeze(ship.pieces);
  Object.freeze(ship);
}

/** No mode means the standalone blueprint library. Filter on load as well as display. */
export function examplesFor(mode?: GameMode) {
  return examples.filter((d) => !mode || !strangersIn(mode, d.pieces).length);
}

export function exampleDraft(key: string, mode?: GameMode): Design | undefined {
  const from = examplesFor(mode).find((d) => d.key === key);
  if (!from) return;
  const names = [...designs(), ...begun()].map((d) => d.name);
  return {
    id: newId(),
    name: freeName(from.name, names),
    pieces: from.pieces.map((m) => ({ ...m })),
    updated: 0,
  };
}
