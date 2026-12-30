import map from './map.js?raw';
import rules from './rules.js?raw';
import view from './view.js?raw';
import styles from './view.css?raw';

// Loaded only for a scenario. These modules run inside the opaque game frame.
export const scenarioFrame = { code: [map, rules, view].join('\n'), styles };
