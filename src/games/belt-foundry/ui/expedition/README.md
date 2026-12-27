# Colony screen boundary

The starting point is Mercury’s handoff at `3c807408`. The open items in the handoff notes are historical.
Astra UI owns the player controls, rendering and styles in `ui/` outside the art directory. The first set of
originals is Astra art’s `6d72e0a`, imported unchanged in `ui/colony/art/`. Keep the individual imports for atlas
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
