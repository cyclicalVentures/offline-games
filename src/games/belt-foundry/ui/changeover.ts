/** Another recipe takes a fabricator some time to get ready for. */
import { TICK_RATE, changeTime, type MadeGood, type OwnModuleView, type Tick } from '../shared';

type Fab = NonNullable<OwnModuleView['fab']>;
/** Until when it gets ready for another recipe. It makes nothing before that. */
export const changingUntil = (m: OwnModuleView): Tick | undefined => m.fab?.changing?.until;
/** Seconds that a change to this good would take now. */
export const changeSeconds = (fab: Fab, good: MadeGood | null) => Math.ceil(changeTime(fab, good) / TICK_RATE);
