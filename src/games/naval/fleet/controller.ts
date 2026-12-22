import { TableController } from '../../../play/table-controller';
import type { OpenRoom, SaveStore } from '../../../play/room';
import { CAPTAINS, HULLS, type Order, type Options, type Hull } from './model';
import { FleetGame } from './game';
import { FleetAdapter, FLEET_RULES, FLEET_GAME_ID, encodeConfig, encodeOrder } from './orders';
// The first public fleet build opens flagship refits, repairs and the starting landing craft.
class PlaytestFleet extends FleetGame {
  override preview(slot:number, order:Order) {
    const result=super.preview(slot,order);
    if(result.legal && (order.builds.some(b=>b!=='bot'&&b!=='landing') ||
       order.upgrade==='sonar' || order.upgrade==='submarines' ||
       (order.upgrade==='gunnery'&&this.ships[slot].levels.gunnery===2))) {
      return {...result,legal:false,error:'This order opens in the next fleet playtest.'};
    }
    return result;
  }
}

export class FleetController extends TableController<Order, Options, Hull, FleetGame> {
  constructor(open: OpenRoom, store?: SaveStore) {
    const game = new PlaytestFleet();
    super(
      game,
      new FleetAdapter(game),
      {
        names: CAPTAINS,
        hulls: HULLS,
        id: FLEET_GAME_ID,
        save: 'last-light.fleet.local.' + FLEET_RULES,
        hostSave: 'last-light.fleet.hosted.' + FLEET_RULES,
        config: encodeConfig,
        encode: (slot, o) => encodeOrder(game, slot, o),
      },
      open,
      store,
    );
  }
}
