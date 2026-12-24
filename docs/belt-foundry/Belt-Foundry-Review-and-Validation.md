# Belt Foundry — review companion

Status: design for review; implementation has not begun. See [the reviewed v0.1 game design](Belt-Foundry-Game-Design-v0.1.md) for the full specification, agreed decisions, and independent review log.

## Review order

1. Sections 1–3: match loop, continuous 2D map, destructive combat, megaproject victory and 30–45 minute balancing target (no hard time limit).
2. Sections 4–6: ships as factories; physical crew logistics, priorities, cargo transfer, capped depot storage and construction from resources.
3. Sections 7–8: realistic order book, market participants, recipe table and opening economy. All numbers are provisional until simulated and playtested.
4. Sections 9–11: AI competitors, mobile-first landscape UI and offline multiplayer/save behavior.
5. Sections 12–13: staged implementation and independent review, validation and open balance decisions.

## Additional quantitative regression: finite-resource feasibility

The match has no clock-based ending. With finite materials, destruction and irreversible project consumption, a match may nevertheless become impossible to finish. A warning can use an optimistic necessary condition, not a claim of actual solvability.

Expand each available good into its raw-equivalent vector in the order (iron, copper, silica, ice), following the recipe DAG in section 7.

| Good | Raw-equivalent vector |
| --- | --- |
| Alloy | (2, 0, 0, 0) |
| Wire | (0, 2, 0, 0) |
| Wafer | (0, 0, 2, 0) |
| Coolant | (0, 0, 0, 2) |
| Structural truss | (6, 0, 0, 0) |
| Control assembly | (0, 2, 2, 0) |
| Reactor core | (2, 2, 2, 4) |
| Navigation array | (0, 2, 6, 0) |

Verified arithmetic for the standard project: 30 trusses, 15 controls, 10 cores and 8 navigation arrays require (200, 66, 98, 40), or 404 raw units. A remaining requirement of 10 trusses, 4 cores and 2 navigation arrays expands to (68, 12, 20, 16).

On a meaningful stock change, compute an optimistic upper bound on the total remaining supply, including still-existing stock, remaining deposits, maximal recoverable salvage and finite import reserves. Count a physical item once: seller escrow still occupies real stock, a buy reservation is not yet stock, and a recipe's consumed inputs must not also be counted as potential outputs. Permanently installed project components and irreversible losses are excluded. For each contender, subtract only that contender's installed materials from its requirement.

If every contender is short in at least one raw-equivalent component even against this optimistic bound, completion is impossible under current finite rules. Offer the mutually agreed draw/concession flow described in the spec; never terminate the match solely for elapsed time. Passing this test does not establish solvability, since goods may not be reversible, reachable, affordable or processable.

Regression fixtures:
- Supply of 100 alloy, 33 wire, 49 wafer and 19 coolant expands to (200, 66, 98, 38). A full project remains short by two ice-equivalent units.
- With a finite two-unit ice import reserve remaining, the optimistic test must not declare that project impossible.
- With those last two ice units irreversibly lost and all reserves depleted, the warning becomes valid if every contender is similarly blocked.
- Save/reload and duplicate commands must never mint stock or change the feasibility result for the same committed state.

This is supplementary design-time arithmetic, not a prototype, implementation change, or measured balance result.
