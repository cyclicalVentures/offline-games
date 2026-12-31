export const scenarios = {
  'twin-isles': {
    name: 'Twin Isles',
    family: 'Seafarers',
    hint: 'Sail to two gold islands. Earn 2 extra points for your first settlement on each.',
    target: 13,
  },
  watch: {
    name: 'City Watch',
    family: 'Cities & Knights',
    hint: 'Train a garrison, improve cities and fight off raids. Custom rules with stationary knights and six progress effects.',
    target: 13,
  },
  harbors: {
    name: 'Harbors',
    family: 'Traders & Barbarians',
    hint: 'Port settlements count 1, port cities 2. Reach 3 first for a 2-point bonus. A higher total takes it.',
    target: 11,
  },
  friendly: {
    name: 'Friendly Robber',
    family: 'Traders & Barbarians',
    hint: 'The robber avoids players with only 2 visible points. If every move is blocked, use the desert.',
    target: 10,
  },
  voyage: {
    name: 'Fog Run',
    family: 'Explorers & Pirates',
    hint: 'Sail through fog. Earn 2 extra points for your first settlement on each island and 1 for each shoal delivered home.',
    target: 12,
  },
};
export type Scenario = keyof typeof scenarios;
export const isScenario = (key: unknown): key is Scenario =>
  typeof key === 'string' && Object.hasOwn(scenarios, key);
