import { TableController } from '../../play/table-controller';
import type { OpenRoom, SaveStore } from '../../play/room';
import { CAPTAINS, HULLS, type Order, type MatchOptions, type Hull } from './model';
import { NavalGame } from './game';
import { NavalAdapter, NAVAL_RULES, NAVAL_GAME_ID, encodeConfig, encodeOrder } from './orders';
export type { GameState } from '../../play/table-controller';
export class GameController extends TableController<Order, MatchOptions, Hull, NavalGame> {
  constructor(open: OpenRoom, store?: SaveStore) {
    const game = new NavalGame();
    super(
      game,
      new NavalAdapter(game),
      {
        names: CAPTAINS,
        hulls: HULLS,
        id: NAVAL_GAME_ID,
        save: 'last-light.local.' + NAVAL_RULES,
        hostSave: 'last-light.hosted.' + NAVAL_RULES,
        config: encodeConfig,
        encode: (_slot, o) => encodeOrder(o, game.chartId),
      },
      open,
      store,
    );
  }
}
