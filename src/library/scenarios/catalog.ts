export const scenarios = {
  'twin-isles': {
    name: 'Twin Isles',
    family: 'Seafarers',
    hint: 'Sail to two gold islands. Earn 2 extra points for your first settlement on each.',
    target: 13,
  },
};
export type Scenario = keyof typeof scenarios;
export const isScenario = (key: unknown): key is Scenario =>
  typeof key === 'string' && Object.hasOwn(scenarios, key);
