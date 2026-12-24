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
import { FleetAdapter, FLEET_GAME_ID, encodeConfig, encodeOrder } from './orders';
import { fleetSaves, hostedKey, localKey } from './saves';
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
        save: localKey,
        hostSave: hostedKey,
        config: encodeConfig,
        encode: (slot, o) => encodeOrder(game, slot, o),
      },
      open,
      fleetSaves(store),
    );
  }
}
