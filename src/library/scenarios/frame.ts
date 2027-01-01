import map from './map.js?raw';
import tradersSetup from './traders-setup.js?raw';
import rules from './rules.js?raw';
import expeditionCharts from './expedition-charts.js?raw';
import explorers from './explorers.js?raw';
import cargo from './cargo.js?raw';
import coast from './coast.js?raw';
import watch from './watch.js?raw';
import voyage from './expedition.js?raw';
import store from './store.js?raw';
import bindings from './bindings.js?raw';
import view from './view.js?raw';
import styles from './view.css?raw';

// Loaded only for a scenario. These modules run inside the opaque game frame.
export const scenarioFrame = { code: [map, tradersSetup, rules, expeditionCharts, explorers, cargo, coast, watch, voyage, store, bindings, view].join('\n'), styles };
