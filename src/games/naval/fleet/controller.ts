import { TableController } from '../../../play/table-controller';
import type { OpenRoom, SaveStore } from '../../../play/room';
import {
  CAPTAINS,
  HULLS,
  PREVIEW_RULES,
  type FleetRules,
  type Order,
  type Options,
  type Hull,
} from './model';
import { FleetGame } from './game';
import { FleetAdapter, FLEET_RULES, FLEET_GAME_ID, encodeConfig, encodeOrder } from './orders';
export class FleetController extends TableController<Order, Options, Hull, FleetGame> {
  readonly hasPreviewTable: boolean;

  constructor(open: OpenRoom, store?: SaveStore, rules: FleetRules = FLEET_RULES) {
    const game = new FleetGame(rules);
    super(
      game,
      new FleetAdapter(game),
      {
        names: CAPTAINS,
        hulls: HULLS,
        id: rules === PREVIEW_RULES ? 44 : FLEET_GAME_ID,
        save: 'last-light.fleet.local.' + rules,
        hostSave: 'last-light.fleet.hosted.' + rules,
        config: (options, n) => encodeConfig(options, n, rules),
        encode: (slot, o) => encodeOrder(game, slot, o),
      },
      open,
      store,
    );
    try {
      this.hasPreviewTable =
        rules !== PREVIEW_RULES &&
        Boolean(
          store?.getItem('last-light.fleet.local.' + PREVIEW_RULES) ||
            store?.getItem('last-light.fleet.hosted.' + PREVIEW_RULES),
        );
    } catch {
      this.hasPreviewTable = false;
    }
  }
}
