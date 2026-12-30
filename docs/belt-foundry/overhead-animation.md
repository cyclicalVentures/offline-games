# Reading the belt from above

One orthographic camera. Each sprite is drawn in deck, rock or world coordinates. A machine's positive x axis points to its front before applying its quarter turn and the ship heading. Quantities and inspection text stay upright. All motion samples use the same fractional host tick, frozen at the paused view. A far view keeps the outlines, direction and larger effects, omitting tiny moving parts.

## Crew

Read each row together with the phase and load tables. A bot has no individual hit points in this ruleset. Its authoritative position is botAt(place, tick). It can share a point with another bot. Draw occupied posts and resting crew first, loaded movers last. Keep the actual path and endpoints.

| Task | Source | Destination and visual action |
| --- | --- | --- |
| null | none | Return toward quarters, settle in the assigned bunk facing the aisle. Keep any interrupted load clamped. |
| operate | none | Face the equipment at the post. Hold the controls while stopped, alternate hands on a working console. |
| energy | reactor | Grip one luminous yellow power pack. Insert at a consumer. |
| supply | stock or output | Bring an actual ingredient to the intake or steel to a gun. |
| store | production output or redirected load | Open the jaws at storage. Show the stack when it appears in stacks. |
| sort | rejected stock | Move the same physical item between bays. |
| collect | visible loose goods | Reach outside, grip ore or salvage, fly to an airlock, then unload into storage. |
| transfer | ship or depot | Carry through airlocks and across space. Inside the depot the bot disappears. |
| build | ship or depot | Present materials to the planned footprint. The module appears on host installation. |
| repair | stock if needed | Fetch with empty jaws, carry, then work a tool against the damaged room. Stop immediately on cancellation, healing or reassignment. |

| Projected phase | Pose |
| --- | --- |
| resting | Folded treads, quiet eyes and a berth light. Finish a remaining walk first. |
| home | Returning tread cycle, or waiting when stuck. |
| toSource | Empty ready arms along the path. The assigned good stays in its source. |
| working at source | Open, reach and close tongs. No cargo until carrying changes. |
| toTarget | Gripped cargo in front, or empty approach to staff or mend. Loaded stance spreads the arms. |
| working at target | Extend to deposit while still carrying. Held goods disappear immediately on delivery. A worker on a console or repair job uses its own pose. |
| outside | Thruster pair during travel. Hold position at arrival. Hidden inside the depot. |
| rerouted or interrupted | Follow the current path and retained load. No completion animation carried across jobs. |
| lost | Remove absent crew immediately. Only confirmed losses can leave transient debris. |
| rival | Chassis, opposing trim, travel and EVA. The loaded flag closes the hands around an opaque crate. Jobs and contents stay private. |

For working poses, use act.do only during the active interval from act.start up to act.end. An open-ended post lasts until the bot moves or loses that act. Elapsed or cancelled actions cannot move items, continue welding or finish later. The assignment field good is never a held sprite. The carrying field supplies the type and amount. A larger load fills the clamps, reaching full size at CARRY. Power is a single packet. The storage, market and physical cargo share silhouettes.

| Type | Top view | Type | Top view |
| --- | --- | --- | --- |
| iron | rust chunk with a chipped seam | steel | parallel silver ingots |
| copper | orange split nugget | wire | copper coil with a tail |
| silica | pale green prongs | coolant | blue canister with a cap |
| ice | cyan shard with a frost line | polymer | cluster of green pellets |
| carbon | charcoal lump with fractures | wafer | purple gridded disc |
| stellium | pink crystal cluster | control | green pinned chip |
| truss | cross-braced rail | motor | orange case and shaft |
| exchanger | cyan fins | battery | lime cell marked + |
| radar | scanner ring | core | pink hexagonal housing |
| nav | violet pointer | energy | bright yellow cell with a bolt |
| powerAssembly | two red drums with a cream band on one foot | water | blue drop with a light rim |
| food | cream bowl with greens in it | cultures | teal flask with pink in it |
| lattice | indigo diamond with bright nodes | niu | blue diamond on a gold socket |

## Installed modules

Every type inherits the damage, disconnection and editing rows below wherever the host reports those conditions. The running state of a passive room describes availability. Passive structure never gets a fictitious motor. The same stays true of a fully charged machine that has no work to do.

| Type | Available, idle or passive | Actual action and gate |
| --- | --- | --- |
| corridor | Connected floor, occasional grating | Passing tread and door light at a real traveller |
| plating | Solid square armor | Scars and breaks, no floor or post |
| wedge | Chamfered trim | Scars and breaks, no floor or post |
| airlock | Striped closed hatch | Doors part for a crossing bot |
| quarters | Empty bunk sockets | Docked crew and occupied berth lights |
| smallBotBay | Four bunk sockets | Docked crew at the smaller bay |
| storage | Twelve individual bays, filter and reservations in inspector | Actual stacks side by side from wall to wall, small counts and handling at a bay |
| command | Bridge console, empty post or pilot | Instrument sweep and console keys while running |
| automationCore | Processor and cooling blocks | Core and indicator lights when powered |
| radar | Parked scanner | Rotating sweep on the outer ring while running |
| reactor | Containment collar and reserve | Rotor and current collectors with operator, quiet at capacity |
| bigReactor | Three by three cells. Four hot chambers in a square with a cold cross between them, and a rack for packets on its free side | Heat goes round from chamber to chamber while it makes energy |
| batteryRoom | Ten cells along two walls, one light for every packet, the amount in the middle from near | Lights go on and off as bots bring and take packets |
| reactionWheel | Fixed housing and a dark, stationary rotor without power | The rim, index and spokes turn together while running. The inner arcs light up underway. Rotation shows operation only. The view carries no signed torque. |
| thruster | Dry nozzle and charge | Injectors and plume length and deflection from burn |
| mediumThruster | One wide bell between two pumps, and charge | As the small one, with a wider and longer plume |
| largeThruster | One bell over four cells of edge, four pumps, a braced frame and charge | As the small one, with the widest and longest plume |
| drill | Parked auger between two workplaces | Turning auger and cutting at a live assigned cell, both at the pace of the real cut |
| bigDrill | Three by three cells. A long boom that carries a toothed drum across the whole front, with two work places on each side | The drum rolls and the gear at its root turns with the cut, and stands when nobody is there |
| fab1 | Two by two cells. One pale block, dark furnace mouth, open press, product on its tray | Fire in the mouth and three strokes of the press a batch, driven by batch progress |
| fab2 | Three by two cells. Round table with six holders on open floor, an arm on each side | One turn of the table with six stops a batch, the arms work at every stop |
| fab3 | Four by three cells. Dark hall with two lines, a crane across both and one tall chamber | Lines, crane and the light in the chamber driven by batch progress |
| oldFab3 | Fabricator III of a ship from before, three by three cells: two arms and one belt under a round table. It is only on ships that already had it | Belt, gears and the piece on the table driven by batch progress |
| cannon | Steel feed and aimed mount, all the way round | Breech recoil on fire |
| heavyCannon | Two posts, twin feeds and a thick aimed barrel with a muzzle brake | Larger breech recoil, a thicker tracer |
| beam | Capacitor and aimed emitter | Discharge on fire |
| heavyBeam | Two posts, three capacitors and a wide aimed emitter | Larger discharge, a thicker beam |
| interceptor | Tracking mount | Paired firing lights on fire |
| shield | Standby coils | Field segments when active, impact at a confirmed absorption |
| heavyShield | Four corner emitters round a large crest, one post at the side | Eight field segments that go round while active, impact at a confirmed absorption |
| warpCore | Idle central chamber | Counter-rotating containment bands while running |
| manifold | Idle distribution pipes | Directed pulses through pipe branches while running |
| warpGnc | Parked guidance display | Tracking reticle and alignment marks while running |
| cabin | Only in a colony match, as all of the following. Two beds with quilts, two lockers with a suit each | Somebody asleep in the own bed, and an empty hook while the suit is worn |
| cafeteria | A counter with a stool at each of its five places, and marks where the next ones wait | Bowls and the water tank as full as they are, and those who eat |
| bathroom | A basin and a cubicle with an open door | The door is shut while somebody is in there |
| recHall | Tennis, a hoop and a bench with weights between heavy braces | Balls fly only between people who play |
| oxygen | A tank and one fan | The fan turns while it makes air |
| bigOxygen | Four glass columns between two fans | Fans turn and the columns glow while it makes air |
| greenhouse | Three long beds | Lamps, a bridge that waters, and plants that grow with the real work |
| smallStorage | Eight bays | As in the larger one of a warp race |
| largeStorage | Sixteen bays | As in the larger one of a warp race |
| denseStorage | Racks like steps on both walls, one step for each level, and the shaft of a lift | The platform moves while the host says that somebody rides it |
| smallBattery | As the battery room of a warp race | One light for every packet |
| latticeBattery | The same with a crystal between the cells | One light for every packet |

## Common state axes

| Signal | Treatment |
| --- | --- |
| ready, noTarget, stockTarget | Park mechanisms. A quiet dash or check distinguishes the two reasons. Retain any stored charge. |
| energy, staff | Actual segmented reserve and occupied sockets. Operators on the way leave sockets empty. |
| input, output, storage, incoming | Differentiate actual stock from a lit receiving rail. Never increment stock for a promise. Recipe symbols describe a process. |
| noEnergy, noMaterial | Dark power bus or intake with the missing pack or ingredient. |
| rockInWay, shipInWay | The sign shows a rock or a ship, and Systems the specific reason. Hold fire until the host sends a shot. |
| noOperator | Empty control sockets and the post warning. |
| none, waiting, coming, noRoute | Keep exact reasons in the inspector. The ring of the sign tells them apart: blue with a running light while something comes, yellow while it waits for a free bot, red when there is none or no way. No route adds a broken link. |
| off, noRecipe | Closed switch or blank feed, stopped tools. |
| unreachable, noCommand | Broken connection or disconnected controls. |
| outputFull | Stopped exit gate and output warning. |
| ready on a weapon | Charge strip counts down to the reported reload tick. A visible gun identity starts recoil. |
| damaged | 100 intact, 75–99 scuffs, 50–74 first split, 30–49 branching rupture, 25–29 disabled and scorched, 1–24 deep break. Use the host status to stop mechanisms. |
| repairing | Work at the real bot's tool. Restore the surface only at the health reported by the host. |
| moveTo, leaving | Reserved footprint or dismantling marks. Keep the existing structure until it moves or disappears. |
| ghost | Dashed plan. Separate delivered and inbound material. Distinguish waiting for materials, support, space or a stop. |
| destroyed | Drop the part from the skin. Brief debris only for confirmed destruction. Editing, separation and loss of sight do not imply a blast. |
| rival | Visible health, running, aim and burn only. No private cause, recipe, input, stock, post or target inferred. |

Signs in `signs.ts` stand on the middle of every affected room from 6 pixels a cell on, 12 to 25 pixels wide and always upright. A room shows up to three reasons, most important first, as far as they fit. Its inspector lists all of them with the same colors. Rooms that work or have nothing to do get no sign. Close up a small check or dash tells why an idle machine rests. Ore and wreck cells use the same live grid as collision. A dot is open space. Out-of-sight cells have no mineral art.


## Contacts, change and evidence

- The host sends a gun, a firing tick, a path and a result. A flying tracer covers only a short travelled segment. Interception stops it. A miss gets no hit mark. Rock, wreckage and protected hulls stop light without a damage mark. The shared cell traversal trims the visible line against the current poses. A shield produces a blue ring and actual hull damage produces amber. Both cues survive partial absorption on the same part.
- The shot's ship and module identify the actual victim. Its aimed-at module can be elsewhere. A shot outside sight never supplies a guessed victim. The hull health and events continue to control actual wear and destruction.
- Built and repaired modules get a settling outline. Moves also mark the old location. Removal contracts a dashed frame. Separation leaves a cut mark and the projected piece or wreck. Only a destruction event scatters sparks. The events expire after eight ticks. Lost crew leave with their quarters. No corpse or dropped goods are created by the renderer.
- On the rack a close grip aligns with the next adjacent receiving or withdrawing slot. A bot can stop at the rack's service point when the changing slot is too far to reach. Each changed bay then lights for eleven ticks, mint on receipt and gold on withdrawal. This uses consecutive visible stack counts, including split deliveries, and never colors an unfulfilled reservation as stock. A bot may briefly cover a stack and its count. Cargo and Systems always show the quantities.
- Tiny moving parts are suppressed below 15 CSS pixels per cell. The deck keeps colored stock marks from 6 to 9 pixels and goods from 10 on. Counts start at 38 pixels. [Rooms, doors and stores](room-edges.md) has the rest. At large scales berth and hand detail return. A bot that shares a service point with other technicians faces the same tool point from a spread stance.

The room artwork uses the hull camera and a local quarter turn. Grid and small world numerals share the discrete deck lettering scale. The control scale is defined once in base.css for body, control, heading, section and metadata text, plus the library title. At 956 × 440 those roles use 16, 16, 24, 18 and 14 CSS pixels. At 568 × 320 they use 14, 14, 20, 16 and 13. Inputs keep the mobile 16-pixel minimum. The editor says Edit Ship and the opening button says Build.

### Verification boundaries

- The overhead tests exercise geometry, resource silhouettes, job timing, cancellation, handoff selection, bay deltas, wear thresholds and actual impacts.
- The pixels script uses isolated drawing inputs in Chromium and WebKit. It compares passive and working mechanisms at all turns, all six damage levels, all blocker reasons, six event types, distant gait and every load. It checks recipe alignment from painted rows and columns. These inputs never enter player sessions.
- The handling and overhead scripts go through the library. The first-run and shipyard scripts record normal play when BELT_FILM points at a local directory. The encounter script observes two real browser players. Capture timestamps are wall-clock offsets. In development, a nearby host view annotates each sample. An update can land between observing the view and taking the screenshot. Installed production captures have no observer.
- Gameplay sequences are examples of reachable play. Rare project mechanisms, every possible blocker, all 19 products in hand and every health value have not each been filmed in a live match.
