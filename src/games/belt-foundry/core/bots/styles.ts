import type { ModuleType } from '../../shared';

/**
 * What kind of company a rival is. A style only weighs the same choices
 * differently: nobody gets extra goods, sight, speed or thinking time from it.
 */
export interface Style {
  /** What a credit from a sale counts for, next to one it saves. Zero makes nothing for others. */
  sells: number;
  /** How good a purchase has to be, next to the best one it saw lately. */
  thrift: number;
  /** Modules it wants beyond what the project calls for: how many, and the seconds of delay each is worth. */
  likes: Partial<Record<ModuleType, [count: number, seconds: number]>>;
  /** Stands and fights when it is at least this many times as strong as whoever fires at it. */
  nerve: number;
  /** Looks for weaker ships to rob. */
  raids: boolean;
}

export const STYLE_NAMES = [
  'specialist',
  'integrated',
  'trader',
  'aggressive',
  'defensive',
  'mixed',
] as const;
export type StyleName = (typeof STYLE_NAMES)[number];

export const STYLES: Readonly<Record<StyleName, Style>> = {
  /** Builds up one kind of industry early and lives off what it sells from there. */
  specialist: {
    sells: 1.5,
    thrift: 1,
    likes: { largeElectronics: [1, 90], largeMechanical: [1, 90] },
    nerve: 1.5,
    raids: false,
  },
  /** Makes everything itself and trades only when that is a bargain. */
  integrated: { sells: 0.5, thrift: 1.3, likes: {}, nerve: 1.2, raids: false },
  /** Buys and sells whenever it pays, and keeps the room to do so. */
  trader: {
    sells: 2,
    thrift: 0.8,
    likes: { largeHold: [1, 60], thruster: [2, 40] },
    nerve: 1.5,
    raids: false,
  },
  /** Arms early and takes parts from weaker ships. */
  aggressive: {
    sells: 0.8,
    thrift: 1,
    likes: { lightCannon: [2, 120], heavyCannon: [1, 60] },
    nerve: 0.8,
    raids: true,
  },
  /** Spends early on protection. */
  defensive: {
    sells: 1,
    thrift: 1,
    likes: { lightShield: [1, 120], lightCannon: [1, 100], interceptor: [1, 40] },
    nerve: 1,
    raids: false,
  },
  mixed: { sells: 1, thrift: 1, likes: {}, nerve: 1.2, raids: false },
};
