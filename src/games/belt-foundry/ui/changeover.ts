/** Another recipe takes a fabricator some time to get ready for. The names of the rule are only known here. */
import * as shared from '../shared';
import { TICK_RATE, type MadeGood, type OwnModuleView, type Tick } from '../shared';

type Fab = NonNullable<OwnModuleView['fab']>;
type Rule = { changeTime?: (fab: Fab, good: MadeGood | null) => number };
/** Until when it gets ready for another recipe. It makes nothing before that. */
export const changingUntil = (m: OwnModuleView): Tick | undefined => (m.fab as { changing?: { until: Tick } | null } | undefined)?.changing?.until;
/** Seconds that a change to this good would take now. */
export const changeSeconds = (fab: Fab, good: MadeGood | null) => Math.ceil(((shared as Rule).changeTime?.(fab, good) ?? 0) / TICK_RATE);
