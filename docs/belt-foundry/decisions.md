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
| Beam arcs | **Not confirmed.** Both beams keep the 160 degrees that the one beam had |
| Shield arcs | **Not confirmed.** A shield has no arc. It covers everything on its ship within its radius, on all sides |
| Ship builder | The parts list is a file tree that folds: Combat, then Cannons, Beams and Shields, then Light and Heavy. The interceptor stands beside those folders. Costs and details are at the parts |
| What decides a fight | The layout of a ship and how well its bots can supply it, not only the number of guns. The signs on the rooms tell why |
| Combat | It uses the bots, power, storage, routes and repairs that exist. No new micromanagement |
| Publishing | Checked versions may go out through the normal update channel. One person signs and publishes exactly the reported commit |
| When bots get jobs | A bot that finishes, gives up or loses its job gets the next one at once, not at the next round. The host does this inside its normal ticks. How long bots take for things stays as it is unless he changes it |

## For 0.10.1

Later the same day. What came of it is in [candidate-0.10.1.md](candidate-0.10.1.md).

| Topic | Decision |
|---|---|
| People | One to four, with rivals, from one lobby. Mechanics and the size of the map stay |
| Pause | The host can stop the match for all, and only the host goes on. For a guest's pause everybody agrees, as before |
| Another app | The match waits. Whoever comes back has the same seat, and does not pair again while the connection lives. A dead one is found again by sound, with a card that tells both players what to do |
| Sound | Only between phones that know each other, only after a clear yes, with a sign while the microphone is on. Nothing is recorded, and nobody claims that it works in the background |
| Save and resume | "Make sure this all works with save and resume." No version goes out without it |
| Blueprints | That is what saved ship designs are called. Every phone keeps its own, also ones that cannot be built yet. There is a builder in the menu, without a match |
| Builder | Parts can be dragged and dropped |
| Move | Needs no second button to confirm |
| Upright phones | The game asks to be turned sideways |
| Panels | The most important comes first, what few players need last. No lists or windows of the browser |
| Resources | One page with what there is and the market. No page for ore alone. A small list in the corner of the map can be folded away. Recipes show what they cost in ore |
| Cards | Damage a shot and a second, power and crew. What cannot be paid is grey and says what is missing |
| Rooms | Walls and doors are easy to see, doors lie along the wall and never across it, modules are easy to tell apart, where bots can walk can be shown, and storage rooms look like the ones in Cosmoteer |
| Bots and Power | The builder shows both, what a ship has against about what is good to have. Advice only: "The meter should be recommendation we only need power and bots" |
| Rivals | They shall be formidable in combat by better decisions and better ships, not by bonuses, secrets or other rules. That comes in its own version |

## For the versions after 0.10.1

Each comes when it is checked, and every checked version can be downloaded.

| Topic | Decision |
|---|---|
| Carrying | "Don't explicitly reserve bots for hauling." The rule that keeps 35 percent of the bots free goes, and no other fixed number takes its place |
| Battery room | One optional room that keeps energy near the modules. Bots fill and empty it. "Make sure bots draw from it with priority", so a reactor is used only when no charged battery room can be reached. Filling it comes after supplying modules |
| Cannons and beams | "Since they use resources to shoot they should do more damage than beams." The smallest change that makes both cannons stronger than the beam of the same size, a shot and a second. Shields stay |
| Hits | "Projectile weapons should do bursts of damage while beam weapons should deal continuous damage (and the animations need to match)" |
| Pictures of shots | "Cannons need a satisfying shooting animation and shells need a satisfying hit animation. Damage can release poofs of smoke" |
| Beams | "The laser beams should pulse in width and intensity as an attack animation." Only the picture pulses, the damage goes on without gaps |
| Cost of heavy guns | "Heavy cannon/beam should be pretty expensive to make." The goal is about 3 to 3.5 times the light one, counted in ingredients. No made-up price and no technology lock |
| Shields | They cover only an arc, light 180° and heavy 120° to start with, turned with the module and the ship. The game and the builder show it, with overlaps and open sides |
| Ranges | "Projectiles should have slightly longer range than beams. Projectiles should have travel time." To start with: both cannons 55 cells, both beams 50, the interceptor 47, shields 6 and 12 as now. Whether 47 is too much for an interceptor that stops whole shots gets its own test |
| Coverage on the map | While flying, the selected own ship shows where its guns can fire, what its shields cover and how far it sees, as thin lines with one switch. A module that is empty or off looks different. While Move is dragged the lines lie around the ghost and turn with it. Nothing about ships of others |
| First ship | "Intro / starter ship should start with a small beam weapon as well." The same light beam for every seat and in practice, with a short target to try it on that can be skipped. Old saves keep the ships they have |
| Attack | "Should be able to select what to attack from the main ship controls not hidden in hamburger menu." Attack stands beside Move. Tap it, then a room of a rival ship, and nothing asks again. Auto, Defend, Hold and Cancel are in the same bar. |
| Third meter | "For the ship building meters we want thrust to weight ratio as well" |
| Doors | "Modules should only have doors to hallways." Corridors join each other openly, a room has doors to corridors only, never to the room beside it. The airlock is the one way outside. Bots do not walk through rooms on their way to another one. A room without a corridor is marked in the builder. Old ships stay as they are until their owner changes them |
| Room behind thrusters | The cells right behind a thruster have to stay free, more for a bigger thruster. 2 for a small one, 3 for a medium one and 4 for a large one, over the whole width of the nozzle |
| Thruster sizes | The other sizes come back: "Let's do it". Bigger ones push more for each cell they take, but steer worse, cost and use more, and need more room behind them. Ships in saved matches stay as they are. Values and comparison in [thrusters.md](thrusters.md) |
| A new ship | "I must have the material available for the required modules of the ship in order to place it down". The rest of it may come later. See [below](#a-new-ship-and-its-core) |
| What bots build first | "Bots should prioritize completing entire modules" and "Completing connected segments of the ship" |
| Painting | "Tap and drag corridor to lay corridor in a path. Same for any other component". Since 0.15.2 only after a hold: "It needs to wait for a hold". A plain drag moves the view |
| Several rooms | "Selection mode where I can select and bulk move", in the ship editor |
| Stores of others | They never show what is in them, or that they are empty. A plain cover with a question mark stands in their place. The other phones never got to know it, the picture only looked as if |
| Angled plating | The line around it follows its slope, on the map and in the builder. What hits it stays the same |
| Nozzles | The line around the hull stops on both sides of a nozzle |
| Recipes | Each names the machine that makes it. What it takes to mine an ore comes last |
| Bottom bar | When it is put away, the ship is drawn to the edge of the screen |
| Order of versions | "Let's just get out the first batch of changes" and "Skip unnecessary testing and do it after releasing", so 0.11.0 has the bots, the battery room and the third number, and these follow |

## A new ship and its core

Since 0.15.0.

**The core** is what a ship cannot work without: a command module, an airlock, quarters, a reactor, a thruster if the design has any, and the corridors that join them. A station has no thruster, so its core has none. Of several possible cores it is the cheapest one. It costs less than the whole ship: 62 of 74 steel for the Courier.

- **A design needs nothing.** It can be drawn, saved, loaded and left unfinished with empty stores.
- **To place it, the parts of the core have to be where bots can take them now**: aboard the ship that builds, in own ships beside it, or at the depot if that is in reach. One unit less, and the host says no and changes nothing. Nothing is bought by itself.
- **Placing it sets these parts aside, once.** They stay where they lie, but cannot be sold, sent away, thrown out or used for another room or another ship. Cancelling the new ship frees them.
- **Bots build the core first**, from the command module outwards, one whole room after the other. As soon as the core is done the ship works. Then come the other rooms as their parts arrive.
- **The same goes for rooms added to a ship.** The corridor that leads to a room comes before the room, and all parts for one room are fetched before the next one is begun, as far as they are there. A room that lacks parts does not hold up one that has them.
- **Rivals** follow the same rule in the same code.
- **Ships begun before 0.15.0** go on with what has been delivered to them. Nothing is taken out again, and nobody asks for the core afterwards. If the parts for it are there they are set aside from then on.

The list of parts in the builder has two tables, **To place it** and **The whole ship**, each with Needed, Available, Owned and Missing. Position opens that list as long as the core is short. The Construction panel of a new ship says how many rooms of the core are left.

A ship that works fetches for itself, from ships and a depot within its own reach. What lies on a ship farther away has to be brought closer.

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
- What matters most, the ageing of requests and all reservations are the same as before. Until 0.10.1 a fixed share of the bots was kept for carrying, 35 percent and at least two. Since 0.11.0 none is, see [candidate-0.11.0.md](candidate-0.11.0.md#bots-go-where-they-are-needed).

## Light and heavy

The light ones are the modules that were there before. An older save goes on with them.

| | Cells | Range | Arc in total | One shot | Seconds between shots | Operators | Materials |
|---|---|---|---|---|---|---|---|
| Light cannon | 2×1 | 45 | 360° | 40 damage, 1 steel, 5 energy | 2 | 1 | 16 steel, 4 motors |
| Heavy cannon | 3×2 | 70 | 225° | 150 damage, 3 steel, 15 energy | 4 | 2 | 40 steel, 8 trusses, 8 motors |
| Light beam | 2×1 | 38 | 160° | 24 damage, 25 energy | 1.5 | 1 | 8 steel, 4 control, 4 batteries |
| Heavy beam | 3×2 | 54 | 160° | 120 damage, 110 energy | 3 | 2 | 16 steel, 8 control, 12 batteries |

| | Cells | Covers | Stores | Energy for each damage | Operators | Materials |
|---|---|---|---|---|---|---|
| Light shield | 1×1 | 6 cells around it | 800 | 6 | 1 | 6 steel, 4 coolant, 4 batteries |
| Heavy shield | 2×2 | 12 cells around it | 2400 | 5 | 1 | 18 steel, 12 coolant, 10 batteries |

- The heavy ones have the same ratio to the light ones as in the 0.6 catalogue. 45 and 70 cells are the cannon ranges from that catalogue too. The one cannon until 0.9.4 reached 50 cells and turned 160 degrees.
- The number of operators follows other machines of that size. It was not decided.
- A light cannon fires from its middle and a heavy one from its front edge. Selecting or placing one draws its arc and range from the same numbers the gun uses.
- Rivals still build light ones only. They count a heavy gun with its full damage when they judge a fight, but a heavy shield only like a light one.

**Balance is not proven.** The matches between rivals only have light guns. How heavy ones do against people has to be played.

## The way to a module decides a fight

Measured in the simulation with `supply-line.test.ts`: one light cannon fires at one light shield. The cannon, one full reactor, ten bots and the ship are the same. Only corridors differ.

| Way from the reactor to the shield | First hit on the hull | Shots soaked up before | Packets brought before | The sign on the shield |
|---|---|---|---|---|
| Short, two corridors | after 54 s | 27 | 58 | Energy, on the way. The reactor is nearly empty, it is the limit |
| Eight corridors round, the short one was shot away | after 14 s | 7 | 11 | Energy, on the way. The reactor has plenty |
| Cut off, both were shot away | after 6 s | 3 | 0 | Broken way and energy, both red. The reactor is full |

- No free bot is overlooked meanwhile. With the short way more bots are free than there are packets to carry.
- The arithmetic of four bots that only carry gives 200 energy a second for 2 cells and 91 for 6. The game brings less, because a packet is only sent for when there is space for it.
- An empty shield did not say so before. It keeps 2 energy that is too little for one point of damage, and counted as charged. Now it shows it.

## Open questions for Kenneth

Nothing waits for these. The current choice stays until he says otherwise.

| Question | Now | Other choices |
|---|---|---|
| Beam arcs | 160° for both | 360° for light and 225° for heavy, like the cannons |
| Shield arcs | None, all sides | A shield that only covers the side it faces |
| Space in front of a light cannon | Its front must stay free, like for every gun, although it turns all the way round | Let it stand in the middle of a ship |
| Heavy modules for rivals | They build light ones | A heavy gun once somebody armed is about |
