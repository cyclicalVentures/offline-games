# What Kenneth decided

Decisions made after the 0.9 redesign, all on 2026-12-25. A later one replaces an earlier one. Anything not confirmed is marked.

| Topic | Decision |
|---|---|
| Frame of reference | All graphics are seen straight from above, in one frame. No mixed perspectives |
| Shots and rock | Nobody shoots through an asteroid. Drilled holes let shots through |
| What a shot hits | The first thing on its line takes the damage: a module in front, another ship or rock, whatever it was aimed at |
| Own deck | A ship's own deck does not block its own guns, for now |
| Damage | A damaged module works at full strength until it is disabled or destroyed. No gradual penalty. Wear is still drawn |
| Destroyed modules | They are really gone. Bots lose the way through them, logistics change, and the ship can do less |
| Bots | It is always clear what a bot carries and does, and it looks natural. Every action, state and damage level has its own look |
| Shortages | Every affected module shows it right on itself, small and clear: no energy, which good is missing, no operator, route blocked. A tap gives the exact reason and says if a delivery is on the way. Healthy rooms stay uncluttered |
| Heavy variants | The heavy cannon, beam and shield come back. The old catalogue values are the start. No further technology tiers |
| Cannon arcs | Light: all around, 360 degrees, with less range. Heavy: 225 degrees in total, centred on its front, with more range. Selecting or placing a gun shows its arc |
| Beam and shield arcs | **Not confirmed** |
| Ship builder | Components are organised in a view like a file tree |
| Combat | It uses the bots, power, storage, routes and repairs that exist. No new micromanagement |
| Publishing | Nothing goes public without his separate approval |
| When bots get jobs | A bot that finishes, gives up or loses its job gets the next one at once, not at the next round. The host does this inside its normal ticks. How long bots take for things stays as it is unless he changes it |

## How long bots take

The match runs at 10 ticks a second. These numbers are unchanged since 0.9.0.

| What | Time |
|---|---|
| Walk one cell | 3 ticks, 0.3 s |
| Pick something up | 4 ticks, 0.4 s |
| Put it down, load a module or a reactor packet | 4 ticks, 0.4 s |
| Step in through an airlock | 2 ticks, 0.2 s |
| Fly outside | 9 cells a second on top of the speed of the ship it follows, aimed again every 1.5 s, up to 45 cells from the airlock |
| Load | 5 units of one good, or one packet of 100 energy |
| Repair | 2 ticks for each point of strength, at least 2 s and at most 40 points (8 s) before it looks for the next job |
| Operate a module | Until the module has nothing to do. It checks its post every 2 s |

## How jobs are handed out

- Until 0.9.4 every ship handed out jobs every 3 ticks, whether anything had changed or not. A bot that was done waited for that, and often set off for its bunk first.
- Now a ship does it in the very tick in which something makes new work: a bot is free, a store has space for another packet, a reactor has one ready, a batch is done, something is damaged, ordered or floats beside it. The bot sets off in the same tick. See `core/looks.ts`.
- If nothing changed, nothing is worked out again. Every ship still looks once a second anyway, in case something was missed.
- What matters most, the ageing of requests, the share of bots kept for carrying and all reservations are the same as before.
