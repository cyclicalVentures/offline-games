import { TableController } from '../../../play/table-controller';
import type { OpenRoom, SaveStore } from '../../../play/room';
import {
  CAPTAINS,
  HULLS,
  type Order,
  type Options,
  type Hull,
} from './model';
import { FleetGame } from './game';
import { FleetAdapter, FLEET_RULES, FLEET_GAME_ID, encodeConfig, encodeOrder } from './orders';
export class FleetController extends TableController<Order, Options, Hull, FleetGame> {
  constructor(open: OpenRoom, store?: SaveStore) {
    const game = new FleetGame();
    super(
      game,
      new FleetAdapter(game),
      {
        names: CAPTAINS,
        hulls: HULLS,
        id: FLEET_GAME_ID,
        save: 'last-light.fleet.local.' + FLEET_RULES,
        hostSave: 'last-light.fleet.hosted.' + FLEET_GAME_ID + '.' + FLEET_RULES,
        config: encodeConfig,
        encode: (slot, o) => encodeOrder(game, slot, o),
      },
      open,
      store,
    );
  }
}
