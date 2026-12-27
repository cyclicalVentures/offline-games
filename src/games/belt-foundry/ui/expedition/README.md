# Colony screen boundary

The starting point is Mercury’s handoff at `3c807408`. The open items in the handoff notes are historical.
Astra UI owns the player controls, rendering and styles in `ui/` outside the art directory.
The art matches Astra art’s `6f34927` in `ui/colony/art/`. Keep the individual imports for atlas
initialization and use the existing figure, hull, cargo and animation passes.

Mercury owns data adapters and E2E tests. Keep adapters outside screen components. The interface is
`BeltSession` from `shared/session.ts`, including lobby options, `View`, receipts and `send(Command)`.
Screens take only these projections, including `View.colony`, `OwnShipView.life`, `OwnModuleView.living`,
`storage.lift` and `report.colony`. An absent projection means unavailable. Only the owner projection
supplies passenger details. Use `strangers` for visible figures only.

The host validates range, berth assignment, prices, quantities and the outcome. A successful receipt
acknowledges an order. Only the feed and the next view confirm actual transfers or payment.
After a host extension the session must publish a playing view with no result. The UI neither advances
a clock nor opens a second game.

## Entry points for integration tests

| Where | Player actions and checks |
| --- | --- |
| New match | Choose `mode:colony` and `minutes:30`, `minutes:40` or `minutes:50`. A paired guest sees the host’s choice. |
| Map | The clock and Leaderboard & guide open `race`. Public `colony.scores` gives cash in cents including reserved credits. Only the owner sees the hold. `passengers` appears only with a berth. Tap a person or choose `person:<id>` for details. |
| Resources | `floor:transfer` and the ship’s `transfer` open the same page. Pick `transferShip`, `transferWith` and `transferGood` with the existing game picker. |
| Orders | `floor:colony` opens the remote overview from Resources. `manifest:goods` and `manifest:passengers` choose the transfer tab. `sendTransfer` checks current range, stock, fares and selection. |
| Storage | In either mode, open `category:Storage` for the rooms from `buildableIn(mode)`. On an installed room, `first` sends `setFirst`. An idle lift has no queue projection. The room definition still supplies all five levels. |
| Cash result | The host or solo player taps `extend`. Wait for a later tick with the same match ID and an extra twenty minutes on the clock. |

The builder and cargo list use the catalog’s short names in narrow spaces. The practice tour
identifies the front braking nozzle only when the ship has one. With the shared storage contract
from `9543c42`, an existing 3×2 room retains its ID, footprint and cargo on refit. The modernized
blueprint is for new construction. A deliberate replacement still requires a separate build order.

For a connected run, include the human and economy projections, shared storage catalog, Warp `setFirst`
handler, nozzle physics and the session extension fix from integration. Builder handling comes from
`handlingOf` on the full layout. The UI never adds thrust.
The UI branch alone retains the host from the handoff. No game state or persistence lives in these components.
